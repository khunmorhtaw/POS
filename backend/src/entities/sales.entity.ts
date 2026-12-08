import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PaymentMethod, SalesStatus } from '../common/enums';
import { numericTransformer } from '../common/transformers/numeric.transformer';
import { Product, ProductUnit } from './catalog.entity';
import { Batch } from './inventory.entity';
import { User } from './user.entity';

@Entity('customers')
export class Customer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('sales')
@Index('idx_sales_created_at', ['createdAt'])
@Index('idx_sales_status', ['status'])
export class Sale {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'customer_id', nullable: true })
  customerId: string | null;

  @ManyToOne(() => Customer, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer | null;

  @Column({ type: 'varchar', length: 50, name: 'sale_number', unique: true })
  saleNumber: string;

  @Column({
    type: 'enum',
    enum: SalesStatus,
    enumName: 'sales_status',
    default: SalesStatus.COMPLETED,
  })
  status: SalesStatus;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    transformer: numericTransformer,
  })
  subtotal: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'discount_amount',
    default: 0,
    transformer: numericTransformer,
  })
  discountAmount: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'tax_amount',
    default: 0,
    transformer: numericTransformer,
  })
  taxAmount: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'total_amount',
    transformer: numericTransformer,
  })
  totalAmount: number;

  @Column({ type: 'uuid', name: 'created_by' })
  createdBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'uuid', name: 'voided_by', nullable: true })
  voidedBy: string | null;

  @Column({ type: 'timestamptz', name: 'voided_at', nullable: true })
  voidedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('sale_items')
export class SaleItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'sale_id' })
  saleId: string;

  @ManyToOne(() => Sale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  sale: Sale;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'uuid', name: 'unit_id' })
  unitId: string;

  @ManyToOne(() => ProductUnit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'unit_id' })
  unit: ProductUnit;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    transformer: numericTransformer,
  })
  quantity: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    name: 'factor_to_base_snapshot',
    transformer: numericTransformer,
  })
  factorToBaseSnapshot: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'base_quantity',
    transformer: numericTransformer,
  })
  baseQuantity: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'unit_price',
    transformer: numericTransformer,
  })
  unitPrice: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    name: 'cost_per_base_unit_snapshot',
    nullable: true,
    transformer: numericTransformer,
  })
  costPerBaseUnitSnapshot: number | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'discount_amount',
    default: 0,
    transformer: numericTransformer,
  })
  discountAmount: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'line_total',
    transformer: numericTransformer,
  })
  lineTotal: number;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;
}

@Entity('sale_item_batches')
@Index('uq_sale_item_batches', ['saleItemId', 'batchId'], { unique: true })
export class SaleItemBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'sale_item_id' })
  saleItemId: string;

  @ManyToOne(() => SaleItem, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_item_id' })
  saleItem: SaleItem;

  @Column({ type: 'uuid', name: 'batch_id' })
  batchId: string;

  @ManyToOne(() => Batch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id' })
  batch: Batch;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'base_quantity',
    transformer: numericTransformer,
  })
  baseQuantity: number;
}

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'sale_id' })
  saleId: string;

  @ManyToOne(() => Sale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  sale: Sale;

  @Column({
    type: 'enum',
    enum: PaymentMethod,
    enumName: 'payment_method',
    name: 'payment_method',
  })
  paymentMethod: PaymentMethod;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    transformer: numericTransformer,
  })
  amount: number;

  @Column({ type: 'varchar', length: 255, name: 'reference_number', nullable: true })
  referenceNumber: string | null;

  @Column({ type: 'timestamptz', name: 'paid_at' })
  paidAt: Date;
}
