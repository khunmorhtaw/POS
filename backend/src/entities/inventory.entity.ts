import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OpeningStockStatus, StockMovementType } from '../common/enums';
import { numericTransformer } from '../common/transformers/numeric.transformer';
import { Product, ProductUnit } from './catalog.entity';
import { User } from './user.entity';

@Entity('batches')
@Index('idx_batches_product_expiry', ['productId', 'expiryDate'])
export class Batch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 100, name: 'batch_number', nullable: true })
  batchNumber: string | null;

  @Column({ type: 'date', name: 'expiry_date', nullable: true })
  expiryDate: string | null;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    default: 0,
    transformer: numericTransformer,
  })
  quantity: number;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 4,
    name: 'cost_per_base_unit',
    nullable: true,
    transformer: numericTransformer,
  })
  costPerBaseUnit: number | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('opening_stock_sessions')
export class OpeningStockSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50, name: 'reference_number', unique: true })
  referenceNumber: string;

  @Column({
    type: 'enum',
    enum: OpeningStockStatus,
    enumName: 'opening_stock_status',
    default: OpeningStockStatus.DRAFT,
  })
  status: OpeningStockStatus;

  @Column({ type: 'date', name: 'stock_date' })
  stockDate: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'uuid', name: 'created_by' })
  createdBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'uuid', name: 'posted_by', nullable: true })
  postedBy: string | null;

  @Column({ type: 'timestamptz', name: 'posted_at', nullable: true })
  postedAt: Date | null;

  @Column({ type: 'uuid', name: 'reversed_by', nullable: true })
  reversedBy: string | null;

  @Column({ type: 'timestamptz', name: 'reversed_at', nullable: true })
  reversedAt: Date | null;

  @Column({ type: 'text', name: 'reversal_reason', nullable: true })
  reversalReason: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;
}

@Entity('opening_stock_items')
@Index('idx_opening_stock_items_session', ['openingStockSessionId'])
export class OpeningStockItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'opening_stock_session_id' })
  openingStockSessionId: string;

  @ManyToOne(() => OpeningStockSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'opening_stock_session_id' })
  session: OpeningStockSession;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'uuid', name: 'batch_id' })
  batchId: string;

  @ManyToOne(() => Batch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id' })
  batch: Batch;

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
    scale: 4,
    name: 'cost_per_base_unit',
    nullable: true,
    transformer: numericTransformer,
  })
  costPerBaseUnit: number | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;
}

@Entity('stock_movements')
@Index('idx_movements_product_created', ['productId', 'createdAt'])
@Index('idx_movements_batch_created', ['batchId', 'createdAt'])
@Index('idx_movements_reference', ['referenceType', 'referenceId'])
export class StockMovement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'uuid', name: 'batch_id' })
  batchId: string;

  @ManyToOne(() => Batch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id' })
  batch: Batch;

  @Column({
    type: 'enum',
    enum: StockMovementType,
    enumName: 'stock_movement_type',
    name: 'movement_type',
  })
  movementType: StockMovementType;

  @Column({
    type: 'numeric',
    precision: 14,
    scale: 3,
    name: 'quantity_change',
    transformer: numericTransformer,
  })
  quantityChange: number;

  @Column({ type: 'varchar', length: 50, name: 'reference_type' })
  referenceType: string;

  @Column({ type: 'uuid', name: 'reference_id' })
  referenceId: string;

  @Column({ type: 'uuid', name: 'created_by' })
  createdBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: User;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;
}
