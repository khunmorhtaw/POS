import { Brand, Category, MedicineDetail, Product, ProductUnit } from './catalog.entity';
import { Batch, OpeningStockItem, OpeningStockSession, StockMovement } from './inventory.entity';
import { AuditLog, Setting } from './misc.entity';
import {
  GoodsReceipt,
  GoodsReceiptItem,
  Purchase,
  PurchaseItem,
  Supplier,
} from './purchasing.entity';
import {
  Customer,
  Payment,
  Sale,
  SaleItem,
  SaleItemBatch,
} from './sales.entity';
import { User } from './user.entity';

export * from './catalog.entity';
export * from './inventory.entity';
export * from './misc.entity';
export * from './purchasing.entity';
export * from './sales.entity';
export * from './user.entity';

export const entities = [
  User,
  Category,
  Brand,
  Product,
  MedicineDetail,
  ProductUnit,
  Batch,
  OpeningStockSession,
  OpeningStockItem,
  StockMovement,
  Supplier,
  Purchase,
  PurchaseItem,
  GoodsReceipt,
  GoodsReceiptItem,
  Customer,
  Sale,
  SaleItem,
  SaleItemBatch,
  Payment,
  AuditLog,
  Setting,
];
