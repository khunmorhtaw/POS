export type Role = 'owner' | 'manager' | 'pharmacist' | 'cashier'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  isActive?: boolean
  createdAt?: string
}

export interface LoginResponse {
  accessToken: string
  user: User
}

export interface Paginated<T> {
  data: T[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface Category {
  id: string
  name: string
  description: string | null
  productCount?: number
  createdAt: string
}

export interface Brand {
  id: string
  name: string
  description: string | null
  productCount?: number
  createdAt: string
}

export interface ProductUnit {
  id: string
  name: string
  factorToBase: number
  isBaseUnit: boolean
  barcode: string | null
  sellingPrice: number
  isPurchaseUnit: boolean
  isSaleUnit: boolean
  isActive: boolean
}

export interface Product {
  id: string
  categoryId: string
  brandId: string | null
  name: string
  productType: 'medicine' | 'supplement' | 'medical_device' | 'general'
  manufacturer: string | null
  description: string | null
  reorderLevel: number
  isActive: boolean
  categoryName: string
  brandName: string | null
  genericName: string | null
  strength: string | null
  strengthUnit: string | null
  dosageForm: string | null
  stockQuantity: number
  units: ProductUnit[]
  createdAt: string
  updatedAt: string
}

export interface StockOverviewRow {
  productId: string
  name: string
  categoryName: string
  baseUnit: string
  reorderLevel: number
  stockQuantity: number
  stockValue: number
  batchCount: number
  isLowStock: boolean
  isActive: boolean
}

export interface Batch {
  id: string
  productId: string
  productName: string
  categoryName: string
  batchNumber: string | null
  expiryDate: string | null
  quantity: number
  costPerBaseUnit: number | null
  stockValue: number
  daysToExpiry: number | null
  createdAt: string
  updatedAt: string
}

export interface Movement {
  id: string
  productId: string
  productName: string
  batchId: string | null
  batchNumber: string | null
  movementType: string
  quantityChange: number
  referenceType: string | null
  referenceId: string | null
  notes: string | null
  createdByName: string | null
  userName?: string | null
  expiryDate?: string | null
  createdAt: string
}

export interface Supplier {
  id: string
  name: string
  phone: string | null
  address: string | null
  createdAt: string
  updatedAt?: string
  purchaseCount?: number
}

export interface Customer {
  id: string
  name: string | null
  phone: string | null
  createdAt: string
  saleCount?: number
  totalSpent?: number
}

export interface SaleListItem {
  id: string
  saleNumber: string
  status: 'completed' | 'voided' | 'refunded'
  customerId: string | null
  customerName: string | null
  customerPhone: string | null
  subtotal: number
  discountAmount: number
  taxAmount: number
  totalAmount: number
  paidAmount: number
  itemCount: number
  unitCount: number
  createdBy: string
  createdByName: string | null
  createdAt: string
  voidedAt: string | null
}

export interface SaleAllocation {
  batchId: string
  batchNumber: string | null
  expiryDate: string | null
  baseQuantity: number
}

export interface SaleItem {
  id: string
  productId: string
  productName: string
  unitId: string
  unitName: string
  quantity: number
  factorToBase: number
  baseQuantity: number
  unitPrice: number
  costPerBaseUnitSnapshot: number | null
  discountAmount: number
  lineTotal: number
  allocations: SaleAllocation[]
}

export interface Payment {
  id: string
  paymentMethod: 'cash' | 'card' | 'mobile_wallet' | 'other'
  amount: number
  referenceNumber: string | null
  paidAt: string
}

export interface SaleDetail extends SaleListItem {
  updatedAt: string
  voidedBy: string | null
  voidedByName: string | null
  items: SaleItem[]
  payments: Payment[]
  totals: { cogs: number; grossProfit: number; paidAmount: number }
}

export interface PurchaseItem {
  id: string
  productId: string
  productName: string
  unitId: string
  unitName: string
  quantityOrdered: number
  quantityReceived: number
  quantityOutstanding: number
  factorToBaseSnapshot: number
  costPrice: number
  sellingPrice: number | null
  orderedValue: number
}

export interface Purchase {
  id: string
  purchaseNumber: string
  status: 'draft' | 'pending' | 'partially_received' | 'received' | 'cancelled'
  purchaseDate: string
  supplierId: string
  supplierName: string
  notes: string | null
  createdBy: string
  createdByName: string | null
  createdAt: string
  updatedAt: string
  itemCount?: number
  receiptCount?: number
  orderedValue?: number
  items: PurchaseItem[]
  receipts: Array<{
    id: string
    receiptNumber: string
    receivedAt: string
    notes: string | null
    receivedByName: string | null
    itemCount: number
  }>
}

export interface OpeningStockItem {
  id: string
  productId: string
  productName: string
  batchId: string
  batchNumber: string | null
  expiryDate: string | null
  batchQuantity: number
  unitId: string
  unitName: string
  quantity: number
  factorToBaseSnapshot: number
  baseQuantity: number
  costPerBaseUnit: number | null
  costValue: number
}

export interface OpeningStockSession {
  id: string
  referenceNumber: string
  status: 'draft' | 'posted' | 'cancelled' | 'reversed'
  stockDate: string
  notes: string | null
  createdBy: string
  createdByName: string | null
  postedBy: string | null
  postedByName: string | null
  postedAt: string | null
  reversedBy?: string | null
  reversedByName?: string | null
  reversedAt?: string | null
  reversalReason?: string | null
  createdAt: string
  updatedAt: string
  itemCount?: number
  totalQuantity?: number
  totalBaseQuantity?: number
  totals?: { baseQuantity: number; costValue: number }
  items?: OpeningStockItem[]
  movements?: Movement[]
}

export interface Settings {
  pharmacy_name?: string
  currency?: string
  near_expiry_days?: number
  allow_sale_unknown_expiry?: boolean
  default_tax_rate?: number
}


export interface AuditLog {
  id: string
  userId: string | null
  userName: string | null
  action: string
  tableName: string
  recordId: string
  oldValues: Record<string, unknown> | null
  newValues: Record<string, unknown> | null
  createdAt: string
}
