import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { AppDataSource } from './data-source';

const SETTINGS: Record<string, unknown> = {
  pharmacy_name: 'My Pharmacy',
  currency: 'USD',
  near_expiry_days: 90,
  allow_sale_unknown_expiry: false,
  default_tax_rate: 0,
};

async function seed() {
  const dataSource = await AppDataSource.initialize();
  try {
    await dataSource.runMigrations();
    await dataSource.transaction(async (manager) => {
      const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? 'owner@pharmacy.local').toLowerCase();
      const ownerPassword = process.env.SEED_OWNER_PASSWORD ?? 'Owner123!';
      const ownerName = process.env.SEED_OWNER_NAME ?? 'Pharmacy Owner';

      const existingOwner = await manager.query('SELECT id FROM users WHERE email = $1', [ownerEmail]);
      if (existingOwner.length === 0) {
        const hash = await bcrypt.hash(ownerPassword, 12);
        await manager.query(
          `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, 'owner')`,
          [ownerName, ownerEmail, hash],
        );
      }

      for (const [key, value] of Object.entries(SETTINGS)) {
        await manager.query(
          `INSERT INTO settings (key, value) VALUES ($1, $2)
           ON CONFLICT (key) DO NOTHING`,
          [key, JSON.stringify(value)],
        );
      }

      const categories = ['Analgesics', 'Antibiotics', 'Supplements', 'Medical Devices'];
      for (const name of categories) {
        await manager.query(
          `INSERT INTO categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
          [name],
        );
      }
      const brands = ['Square', 'GSK', 'In-house'];
      for (const name of brands) {
        await manager.query(
          `INSERT INTO brands (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
          [name],
        );
      }

      const existingProducts = await manager.query('SELECT count(*)::int AS count FROM products');
      if (existingProducts[0].count === 0) {
        const cat = async (name: string) =>
          (await manager.query('SELECT id FROM categories WHERE name = $1', [name]))[0].id;
        const brand = async (name: string) =>
          (await manager.query('SELECT id FROM brands WHERE name = $1', [name]))[0].id;

        const product = async (data: {
          name: string;
          category: string;
          brand?: string;
          type: string;
          manufacturer?: string;
          reorder: number;
          medicine?: { genericName?: string; strength?: string; unit?: string; form?: string };
          units: Array<{
            name: string;
            factor: number;
            base?: boolean;
            barcode?: string;
            price: number;
          }>;
        }) => {
          const rows = await manager.query(
            `INSERT INTO products (category_id, brand_id, name, product_type, manufacturer, reorder_level)
             VALUES ($1, $2, $3, $4::product_type, $5, $6) RETURNING id`,
            [
              await cat(data.category),
              data.brand ? await brand(data.brand) : null,
              data.name,
              data.type,
              data.manufacturer ?? null,
              data.reorder,
            ],
          );
          const productId = rows[0].id;
          if (data.medicine) {
            await manager.query(
              `INSERT INTO medicine_details (product_id, generic_name, strength, strength_unit, dosage_form)
               VALUES ($1, $2, $3, $4, $5)`,
              [
                productId,
                data.medicine.genericName ?? null,
                data.medicine.strength ?? null,
                data.medicine.unit ?? null,
                data.medicine.form ?? null,
              ],
            );
          }
          for (const unit of data.units) {
            await manager.query(
              `INSERT INTO product_units (product_id, name, factor_to_base, is_base_unit, barcode, selling_price)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [productId, unit.name, unit.factor, !!unit.base, unit.barcode ?? null, unit.price],
            );
          }
        };

        await product({
          name: 'Paracetamol 500 mg',
          category: 'Analgesics',
          brand: 'Square',
          type: 'medicine',
          manufacturer: 'Square Pharmaceuticals',
          reorder: 100,
          medicine: { genericName: 'Paracetamol', strength: '500', unit: 'mg', form: 'tablet' },
          units: [
            { name: 'Tablet', factor: 1, base: true, barcode: '890000000001', price: 0.3 },
            { name: 'Strip', factor: 10, barcode: '890000000002', price: 2.8 },
            { name: 'Box', factor: 200, barcode: '890000000003', price: 52 },
          ],
        });

        await product({
          name: 'Amoxicillin 500 mg',
          category: 'Antibiotics',
          brand: 'GSK',
          type: 'medicine',
          manufacturer: 'GlaxoSmithKline',
          reorder: 60,
          medicine: { genericName: 'Amoxicillin', strength: '500', unit: 'mg', form: 'capsule' },
          units: [
            { name: 'Capsule', factor: 1, base: true, barcode: '890000000011', price: 0.45 },
            { name: 'Strip', factor: 10, barcode: '890000000012', price: 4.2 },
          ],
        });

        await product({
          name: 'Vitamin C 500 mg',
          category: 'Supplements',
          brand: 'In-house',
          type: 'supplement',
          reorder: 20,
          units: [
            { name: 'Bottle', factor: 1, base: true, barcode: '890000000021', price: 6.5 },
          ],
        });

        await product({
          name: 'Digital Thermometer',
          category: 'Medical Devices',
          type: 'medical_device',
          reorder: 5,
          units: [
            { name: 'Piece', factor: 1, base: true, barcode: '890000000031', price: 12 },
          ],
        });
      }

      const supplierCount = await manager.query('SELECT count(*)::int AS count FROM suppliers');
      if (supplierCount[0].count === 0) {
        await manager.query(
          `INSERT INTO suppliers (name, phone, address) VALUES
            ('MedSupply Co.', '+1-555-0100', '12 Market Street'),
            ('HealthLine Distributors', '+1-555-0111', '88 Industrial Road')`,
        );
      }

      const customerCount = await manager.query('SELECT count(*)::int AS count FROM customers');
      if (customerCount[0].count === 0) {
        await manager.query(
          `INSERT INTO customers (name, phone) VALUES
            ('Walk-in Customer', NULL),
            ('John Doe', '+1-555-0199')`,
        );
      }

      console.log('Seed completed.');
      console.log(`Owner login: ${ownerEmail}`);
      if (existingOwner.length === 0) console.log(`Owner password: ${ownerPassword}`);
    });
  } finally {
    await dataSource.destroy();
  }
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
