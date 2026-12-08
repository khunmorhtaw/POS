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
import { PurchaseStatus } from '../common/enums';
import { numericTransformer } from '../common/transformers/numeric.transformer';
import { Product, ProductUnit } from './catalog.entity';
import { Batch } from './inventory.entity';
import { User } from './user.entity';

@Entity('suppliers')
export class Supplier {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone: string | null;

  @Column({ type: 'text', nullable: true })
  address: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('purchases')
@Index('idx_purchases_status_date', ['status', 'purchaseDate'])
export class Purchase {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'supplier_id' })
  supplierId: string;

  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier;

  @Column({ type: 'varchar', length: 50, name: 'purchase_number', unique: true })
  purchaseNumber: string;

  @Column({
    type: 'enum',
    enum: PurchaseStatus,
    enumName: 'purchase_status',
    default: PurchaseStatus.DRAFT,
  })
  status: PurchaseStatus;

  @Column({ type: 'date', name: 'purchase_date' })
  purchaseDate: string;

  @Column({ type: 'uuid', name: 'created_by' })
  createdBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('purchase_items')
export class PurchaseItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'purchase_id' })
  purchaseId: string;

  @ManyToOne(() => Purchase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'purchase_id' })
  purchase: Purchase;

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
    name: 'quantity_ordered',
    transformer: numericTransformer,
  })
  quantityOrdered: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'quantity_received',
    default: 0,
    transformer: numericTransformer,
  })
  quantityReceived: number;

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
    scale: 4,
    name: 'cost_price',
    transformer: numericTransformer,
  })
  costPrice: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    name: 'selling_price',
    nullable: true,
    transformer: numericTransformer,
  })
  sellingPrice: number | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('goods_receipts')
export class GoodsReceipt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'purchase_id' })
  purchaseId: string;

  @ManyToOne(() => Purchase, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'purchase_id' })
  purchase: Purchase;

  @Column({ type: 'varchar', length: 50, name: 'receipt_number', unique: true })
  receiptNumber: string;

  @Column({ type: 'timestamptz', name: 'received_at' })
  receivedAt: Date;

  @Column({ type: 'uuid', name: 'received_by' })
  receivedBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'received_by' })
  receiver: User;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;
}

@Entity('goods_receipt_items')
export class GoodsReceiptItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'goods_receipt_id' })
  goodsReceiptId: string;

  @ManyToOne(() => GoodsReceipt, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'goods_receipt_id' })
  receipt: GoodsReceipt;

  @Column({ type: 'uuid', name: 'purchase_item_id' })
  purchaseItemId: string;

  @ManyToOne(() => PurchaseItem, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'purchase_item_id' })
  purchaseItem: PurchaseItem;

  @Column({ type: 'uuid', name: 'batch_id' })
  batchId: string;

  @ManyToOne(() => Batch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id' })
  batch: Batch;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'quantity_received',
    transformer: numericTransformer,
  })
  quantityReceived: number;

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
    scale: 4,
    name: 'cost_per_base_unit',
    transformer: numericTransformer,
  })
  costPerBaseUnit: number;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;
}
