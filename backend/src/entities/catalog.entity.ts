import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductType } from '../common/enums';
import { numericTransformer } from '../common/transformers/numeric.transformer';

@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('brands')
export class Brand {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('products')
@Index('idx_products_name', ['name'])
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'category_id' })
  categoryId: string;

  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: Category;

  @Column({ type: 'uuid', name: 'brand_id', nullable: true })
  brandId: string | null;

  @ManyToOne(() => Brand, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'brand_id' })
  brand: Brand | null;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({
    type: 'enum',
    enum: ProductType,
    enumName: 'product_type',
    name: 'product_type',
    default: ProductType.GENERAL,
  })
  productType: ProductType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  manufacturer: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'reorder_level',
    default: 0,
    transformer: numericTransformer,
  })
  reorderLevel: number;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;

  @OneToOne(() => MedicineDetail, (detail) => detail.product)
  medicineDetails?: Relation<MedicineDetail>;
}

@Entity('medicine_details')
export class MedicineDetail {
  @Column({ type: 'uuid', name: 'product_id', primary: true })
  productId: string;

  @OneToOne(() => Product, (product) => product.medicineDetails, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'product_id' })
  product: Relation<Product>;

  @Column({ type: 'varchar', length: 255, name: 'generic_name', nullable: true })
  genericName: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  strength: string | null;

  @Column({ type: 'varchar', length: 50, name: 'strength_unit', nullable: true })
  strengthUnit: string | null;

  @Column({ type: 'varchar', length: 100, name: 'dosage_form', nullable: true })
  dosageForm: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('product_units')
@Index('uq_product_units_product_name', ['productId', 'name'], { unique: true })
export class ProductUnit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    name: 'factor_to_base',
    transformer: numericTransformer,
  })
  factorToBase: number;

  @Column({ name: 'is_base_unit', default: false })
  isBaseUnit: boolean;

  @Column({ type: 'varchar', length: 100, unique: true, nullable: true })
  barcode: string | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'selling_price',
    default: 0,
    transformer: numericTransformer,
  })
  sellingPrice: number;

  @Column({ name: 'is_purchase_unit', default: true })
  isPurchaseUnit: boolean;

  @Column({ name: 'is_sale_unit', default: true })
  isSaleUnit: boolean;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}
