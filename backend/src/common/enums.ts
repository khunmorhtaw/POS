export enum UserRole {
  OWNER = 'owner',
  MANAGER = 'manager',
  PHARMACIST = 'pharmacist',
  CASHIER = 'cashier',
}

export enum ProductType {
  MEDICINE = 'medicine',
  SUPPLEMENT = 'supplement',
  MEDICAL_DEVICE = 'medical_device',
  GENERAL = 'general',
}

export enum PurchaseStatus {
  DRAFT = 'draft',
  PENDING = 'pending',
  PARTIALLY_RECEIVED = 'partially_received',
  RECEIVED = 'received',
  CANCELLED = 'cancelled',
}

export enum OpeningStockStatus {
  DRAFT = 'draft',
  POSTED = 'posted',
  CANCELLED = 'cancelled',
  REVERSED = 'reversed',
}

export enum SalesStatus {
  COMPLETED = 'completed',
  VOIDED = 'voided',
  REFUNDED = 'refunded',
}

export enum StockMovementType {
  OPENING_STOCK = 'opening_stock',
  PURCHASE_RECEIPT = 'purchase_receipt',
  SALE = 'sale',
  SALE_RETURN = 'sale_return',
  PURCHASE_RETURN = 'purchase_return',
  ADJUSTMENT_IN = 'adjustment_in',
  ADJUSTMENT_OUT = 'adjustment_out',
  DAMAGE = 'damage',
  EXPIRED = 'expired',
}

export enum PaymentMethod {
  CASH = 'cash',
  CARD = 'card',
  MOBILE_WALLET = 'mobile_wallet',
  OTHER = 'other',
}

export const OUTBOUND_MOVEMENTS = new Set<StockMovementType>([
  StockMovementType.SALE,
  StockMovementType.PURCHASE_RETURN,
  StockMovementType.ADJUSTMENT_OUT,
  StockMovementType.DAMAGE,
  StockMovementType.EXPIRED,
]);

export const ALL_ROLES = Object.values(UserRole);
