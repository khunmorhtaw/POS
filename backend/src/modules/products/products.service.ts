import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Decimal from 'decimal.js';
import { DataSource } from 'typeorm';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { paginate } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit-logs/audit.service';
import {
  CreateProductDto,
  CreateUnitDto,
  ListProductsDto,
  ProductUnitInputDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './dto/products.dto';

const UNIT_JSON = `json_build_object(
  'id', u.id, 'name', u.name, 'factorToBase', u.factor_to_base::float8,
  'isBaseUnit', u.is_base_unit, 'barcode', u.barcode,
  'sellingPrice', u.selling_price::float8, 'isPurchaseUnit', u.is_purchase_unit,
  'isSaleUnit', u.is_sale_unit, 'isActive', u.is_active
)`;

const PRODUCT_SELECT = `
  p.id, p.category_id AS "categoryId", p.brand_id AS "brandId", p.name,
  p.product_type AS "productType", p.manufacturer, p.description,
  p.reorder_level::float8 AS "reorderLevel", p.is_active AS "isActive",
  p.created_at AS "createdAt", p.updated_at AS "updatedAt",
  c.name AS "categoryName", b.name AS "brandName",
  md.generic_name AS "genericName", md.strength, md.strength_unit AS "strengthUnit",
  md.dosage_form AS "dosageForm",
  COALESCE(stock.quantity, 0)::float8 AS "stockQuantity",
  COALESCE(units.data, '[]'::json) AS units
`;

const PRODUCT_FROM = `
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN medicine_details md ON md.product_id = p.id
  LEFT JOIN LATERAL (
    SELECT sum(ba.quantity) AS quantity FROM batches ba WHERE ba.product_id = p.id
  ) stock ON true
  LEFT JOIN LATERAL (
    SELECT json_agg(${UNIT_JSON} ORDER BY u.is_base_unit DESC, u.factor_to_base) AS data
    FROM product_units u WHERE u.product_id = p.id
  ) units ON true
`;

@Injectable()
export class ProductsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private normalizeBarcode(value?: string | null) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  }

  private validateUnits(units: ProductUnitInputDto[]) {
    const bases = units.filter((u) => u.isBaseUnit);
    if (bases.length !== 1) {
      throw new BadRequestException('Exactly one unit must be designated as the base unit');
    }
    if (!new Decimal(bases[0].factorToBase).eq(1)) {
      throw new BadRequestException('The base unit must have a conversion factor of 1');
    }
    const names = units.map((u) => u.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) {
      throw new BadRequestException('Unit names must be unique within a product');
    }
    const barcodes = units.map((u) => this.normalizeBarcode(u.barcode)).filter(Boolean);
    if (new Set(barcodes).size !== barcodes.length) {
      throw new BadRequestException('Unit barcodes must be unique');
    }
  }

  private buildFilters(query: ListProductsDto) {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (query.search) {
      params.push(`%${query.search.trim()}%`);
      const p = `$${params.length}`;
      where.push(
        `(p.name ILIKE ${p} OR c.name ILIKE ${p} OR b.name ILIKE ${p} OR md.generic_name ILIKE ${p}
          OR EXISTS (SELECT 1 FROM product_units pu WHERE pu.product_id = p.id AND pu.barcode ILIKE ${p}))`,
      );
    }
    if (query.categoryId) add('p.category_id = ?', query.categoryId);
    if (query.brandId) add('p.brand_id = ?', query.brandId);
    if (query.productType) add('p.product_type = ?::product_type', query.productType);
    if (query.isActive !== undefined) add('p.is_active = ?', query.isActive);
    if (query.lowStock) {
      where.push('(COALESCE(stock.quantity, 0) < p.reorder_level)');
    }
    if (query.forSale) {
      where.push(
        `p.is_active = true AND EXISTS (
          SELECT 1 FROM product_units su WHERE su.product_id = p.id AND su.is_active AND su.is_sale_unit
        )`,
      );
    }
    return {
      where: where.length ? `WHERE ${where.join(' AND ')}` : '',
      params,
    };
  }

  async findAll(query: ListProductsDto) {
    const filters = this.buildFilters(query);
    const count = await this.dataSource.query(
      `SELECT count(*)::int AS count ${PRODUCT_FROM} ${filters.where}`,
      filters.params,
    );
    const dataParams = [...filters.params, query.limit, (query.page - 1) * query.limit];
    const rows = await this.dataSource.query(
      `SELECT ${PRODUCT_SELECT} ${PRODUCT_FROM} ${filters.where}
       ORDER BY p.name ASC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );
    return paginate(rows, count[0].count, query.page, query.limit);
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(
      `SELECT ${PRODUCT_SELECT} ${PRODUCT_FROM} WHERE p.id = $1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Product not found');
    return rows[0];
  }

  async findByBarcode(barcode: string) {
    const rows = await this.dataSource.query(
      `SELECT id, product_id AS "productId" FROM product_units
       WHERE barcode = $1 AND is_active = true AND is_sale_unit = true`,
      [barcode.trim()],
    );
    if (!rows[0]) throw new NotFoundException('No active sale unit matches this barcode');
    const product = await this.findOne(rows[0].productId);
    return { ...product, matchedUnitId: rows[0].id };
  }

  async create(dto: CreateProductDto, actor: AuthUser) {
    this.validateUnits(dto.units);
    const id = await this.dataSource.transaction(async (manager) => {
      const category = await manager.query(`SELECT id FROM categories WHERE id = $1`, [dto.categoryId]);
      if (!category[0]) throw new NotFoundException('Category not found');
      if (dto.brandId) {
        const brand = await manager.query(`SELECT id FROM brands WHERE id = $1`, [dto.brandId]);
        if (!brand[0]) throw new NotFoundException('Brand not found');
      }
      const productRows = await manager.query(
        `INSERT INTO products (category_id, brand_id, name, product_type, manufacturer, description, reorder_level)
         VALUES ($1, $2, $3, $4::product_type, $5, $6, $7) RETURNING id`,
        [
          dto.categoryId,
          dto.brandId ?? null,
          dto.name.trim(),
          dto.productType,
          dto.manufacturer?.trim() || null,
          dto.description?.trim() || null,
          dto.reorderLevel ?? 0,
        ],
      );
      const productId = productRows[0].id;

      if (dto.medicineDetails) {
        await manager.query(
          `INSERT INTO medicine_details (product_id, generic_name, strength, strength_unit, dosage_form)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            productId,
            dto.medicineDetails.genericName?.trim() || null,
            dto.medicineDetails.strength?.trim() || null,
            dto.medicineDetails.strengthUnit?.trim() || null,
            dto.medicineDetails.dosageForm?.trim() || null,
          ],
        );
      }

      for (const unit of dto.units) {
        await manager.query(
          `INSERT INTO product_units
             (product_id, name, factor_to_base, is_base_unit, barcode, selling_price, is_purchase_unit, is_sale_unit)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            productId,
            unit.name.trim(),
            unit.factorToBase,
            !!unit.isBaseUnit,
            this.normalizeBarcode(unit.barcode),
            unit.sellingPrice ?? 0,
            unit.isPurchaseUnit ?? true,
            unit.isSaleUnit ?? true,
          ],
        );
      }
      await this.audit.record({
        userId: actor.id,
        action: 'product.created',
        tableName: 'products',
        recordId: productId,
        newValues: { ...dto },
        manager,
      });
      return productId;
    });
    return this.findOne(id);
  }

  async update(id: string, dto: UpdateProductDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(`SELECT * FROM products WHERE id = $1`, [id]);
      if (!rows[0]) throw new NotFoundException('Product not found');
      const current = rows[0];

      const fields: string[] = [];
      const values: unknown[] = [];
      const set = (column: string, value: unknown, cast = '') => {
        values.push(value);
        fields.push(`${column} = $${values.length}${cast}`);
      };
      if (dto.categoryId !== undefined) set('category_id', dto.categoryId);
      if (dto.brandId !== undefined) set('brand_id', dto.brandId);
      if (dto.name !== undefined) set('name', dto.name.trim());
      if (dto.productType !== undefined) set('product_type', dto.productType, '::product_type');
      if (dto.manufacturer !== undefined) set('manufacturer', dto.manufacturer?.trim() || null);
      if (dto.description !== undefined) set('description', dto.description?.trim() || null);
      if (dto.reorderLevel !== undefined) set('reorder_level', dto.reorderLevel);
      if (dto.isActive !== undefined) set('is_active', dto.isActive);
      if (fields.length > 0) {
        values.push(id);
        await manager.query(
          `UPDATE products SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
          values,
        );
      }

      if (dto.medicineDetails) {
        const existing = await manager.query(`SELECT * FROM medicine_details WHERE product_id = $1`, [id]);
        const old = existing[0] ?? {};
        await manager.query(
          `INSERT INTO medicine_details (product_id, generic_name, strength, strength_unit, dosage_form)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (product_id) DO UPDATE SET
             generic_name = EXCLUDED.generic_name, strength = EXCLUDED.strength,
             strength_unit = EXCLUDED.strength_unit, dosage_form = EXCLUDED.dosage_form,
             updated_at = now()`,
          [
            id,
            dto.medicineDetails.genericName !== undefined
              ? dto.medicineDetails.genericName?.trim() || null
              : old.generic_name ?? null,
            dto.medicineDetails.strength !== undefined
              ? dto.medicineDetails.strength?.trim() || null
              : old.strength ?? null,
            dto.medicineDetails.strengthUnit !== undefined
              ? dto.medicineDetails.strengthUnit?.trim() || null
              : old.strength_unit ?? null,
            dto.medicineDetails.dosageForm !== undefined
              ? dto.medicineDetails.dosageForm?.trim() || null
              : old.dosage_form ?? null,
          ],
        );
      }

      await this.audit.record({
        userId: actor.id,
        action: 'product.updated',
        tableName: 'products',
        recordId: id,
        oldValues: current,
        newValues: { ...dto },
        manager,
      });
    });
    return this.findOne(id);
  }

  async setStatus(id: string, isActive: boolean, actor: AuthUser) {
    return this.update(id, { isActive }, actor);
  }

  async getUnits(productId: string) {
    const product = await this.dataSource.query(`SELECT id FROM products WHERE id = $1`, [productId]);
    if (!product[0]) throw new NotFoundException('Product not found');
    return this.dataSource.query(
      `SELECT id, product_id AS "productId", name, factor_to_base::float8 AS "factorToBase",
              is_base_unit AS "isBaseUnit", barcode, selling_price::float8 AS "sellingPrice",
              is_purchase_unit AS "isPurchaseUnit", is_sale_unit AS "isSaleUnit",
              is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM product_units WHERE product_id = $1 ORDER BY is_base_unit DESC, factor_to_base`,
      [productId],
    );
  }

  private async getUnit(productId: string, unitId: string) {
    const rows = await this.dataSource.query(
      `SELECT * FROM product_units WHERE id = $1 AND product_id = $2`,
      [unitId, productId],
    );
    if (!rows[0]) throw new NotFoundException('Product unit not found');
    return rows[0];
  }

  private async unitReferenceCount(unitId: string) {
    const rows = await this.dataSource.query(
      `SELECT (
        (SELECT count(*) FROM sale_items WHERE unit_id = $1) +
        (SELECT count(*) FROM purchase_items WHERE unit_id = $1) +
        (SELECT count(*) FROM opening_stock_items WHERE unit_id = $1)
      )::int AS count`,
      [unitId],
    );
    return rows[0].count as number;
  }

  async addUnit(productId: string, dto: CreateUnitDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const product = await manager.query(`SELECT id FROM products WHERE id = $1`, [productId]);
      if (!product[0]) throw new NotFoundException('Product not found');
      const base = await manager.query(
        `SELECT id FROM product_units WHERE product_id = $1 AND is_base_unit AND is_active`,
        [productId],
      );
      if (dto.isBaseUnit && base[0]) {
        throw new BadRequestException('This product already has a base unit');
      }
      if (dto.isBaseUnit && !new Decimal(dto.factorToBase).eq(1)) {
        throw new BadRequestException('The base unit must have a conversion factor of 1');
      }
      const rows = await manager.query(
        `INSERT INTO product_units
           (product_id, name, factor_to_base, is_base_unit, barcode, selling_price, is_purchase_unit, is_sale_unit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          productId,
          dto.name.trim(),
          dto.factorToBase,
          !!dto.isBaseUnit,
          this.normalizeBarcode(dto.barcode),
          dto.sellingPrice ?? 0,
          dto.isPurchaseUnit ?? true,
          dto.isSaleUnit ?? true,
        ],
      );
      await this.audit.record({
        userId: actor.id,
        action: 'product_unit.created',
        tableName: 'product_units',
        recordId: rows[0].id,
        newValues: { ...dto, productId },
        manager,
      });
    });
    return this.getUnits(productId);
  }

  async updateUnit(productId: string, unitId: string, dto: UpdateUnitDto, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const current = await manager.query(
        `SELECT * FROM product_units WHERE id = $1 AND product_id = $2`,
        [unitId, productId],
      );
      if (!current[0]) throw new NotFoundException('Product unit not found');
      const unit = current[0];

      if (dto.factorToBase !== undefined && !new Decimal(dto.factorToBase).eq(unit.factor_to_base)) {
        if (unit.is_base_unit) {
          throw new BadRequestException('The base unit conversion factor must remain 1');
        }
        const references = await this.unitReferenceCount(unitId);
        if (references > 0) {
          throw new ConflictException(
            'This unit is used by existing transactions; its conversion factor cannot be changed',
          );
        }
      }
      if (dto.isActive === false && unit.is_base_unit) {
        throw new BadRequestException('The base unit cannot be deactivated');
      }

      const fields: string[] = [];
      const values: unknown[] = [];
      const set = (column: string, value: unknown) => {
        values.push(value);
        fields.push(`${column} = $${values.length}`);
      };
      if (dto.name !== undefined) set('name', dto.name.trim());
      if (dto.factorToBase !== undefined) set('factor_to_base', dto.factorToBase);
      if (dto.barcode !== undefined) set('barcode', this.normalizeBarcode(dto.barcode));
      if (dto.sellingPrice !== undefined) set('selling_price', dto.sellingPrice);
      if (dto.isPurchaseUnit !== undefined) set('is_purchase_unit', dto.isPurchaseUnit);
      if (dto.isSaleUnit !== undefined) set('is_sale_unit', dto.isSaleUnit);
      if (dto.isActive !== undefined) set('is_active', dto.isActive);
      if (fields.length === 0) return;
      values.push(unitId);
      await manager.query(
        `UPDATE product_units SET ${fields.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
        values,
      );
      await this.audit.record({
        userId: actor.id,
        action: 'product_unit.updated',
        tableName: 'product_units',
        recordId: unitId,
        oldValues: unit,
        newValues: { ...dto },
        manager,
      });
    });
    return this.getUnits(productId);
  }

  async deactivateUnit(productId: string, unitId: string, actor: AuthUser) {
    return this.updateUnit(productId, unitId, { isActive: false }, actor);
  }

  async setBaseUnit(productId: string, unitId: string, actor: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const units = await manager.query(
        `SELECT * FROM product_units WHERE product_id = $1 ORDER BY created_at`,
        [productId],
      );
      if (units.length === 0) throw new NotFoundException('Product not found');
      const target = units.find((u) => u.id === unitId);
      if (!target) throw new NotFoundException('Product unit not found');
      if (!target.is_active) throw new BadRequestException('An inactive unit cannot become the base unit');
      if (target.is_base_unit) return;

      const refs = await manager.query(
        `SELECT (
          (SELECT count(*) FROM stock_movements WHERE product_id = $1) +
          (SELECT count(*) FROM batches WHERE product_id = $1 AND quantity <> 0) +
          (SELECT count(*) FROM sale_items WHERE product_id = $1) +
          (SELECT count(*) FROM purchase_items WHERE product_id = $1) +
          (SELECT count(*) FROM opening_stock_items WHERE product_id = $1)
        )::int AS count`,
        [productId],
      );
      if (refs[0].count > 0) {
        throw new ConflictException(
          'The base unit cannot be changed after inventory or transactions exist for this product',
        );
      }

      const divisor = new Decimal(target.factor_to_base);
      const oldBase = units.find((u) => u.is_base_unit);
      await manager.query(`UPDATE product_units SET is_base_unit = false WHERE product_id = $1`, [productId]);
      for (const unit of units) {
        const factor = new Decimal(unit.factor_to_base).div(divisor).toDecimalPlaces(4);
        if (factor.lte(0)) throw new BadRequestException('Conversion factors would become invalid');
        await manager.query(
          `UPDATE product_units SET factor_to_base = $1, is_base_unit = $2, updated_at = now() WHERE id = $3`,
          [factor.toNumber(), unit.id === unitId, unit.id],
        );
      }
      await this.audit.record({
        userId: actor.id,
        action: 'product_unit.base_changed',
        tableName: 'product_units',
        recordId: unitId,
        oldValues: oldBase,
        newValues: { productId, baseUnitId: unitId },
        manager,
      });
    });
    return this.getUnits(productId);
  }
}
