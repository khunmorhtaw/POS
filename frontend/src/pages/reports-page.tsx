import { useQuery } from '@tanstack/react-query'
import { BarChart3, Boxes, CalendarDays, Download, PackageSearch, Receipt, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Field, Input } from '../components/ui/input'
import { LoadingBlock, PageHeader, Tabs } from '../components/ui/page'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, toQuery } from '../lib/api'
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'

type Tab = 'sales' | 'inventory' | 'expiry' | 'purchases' | 'movements'

interface SalesReport {
  from: string
  to: string
  summary: {
    completedCount: number
    voidedCount: number
    refundedCount: number
    totalSales: number
    subtotal: number
    discount: number
    tax: number
    averageSale: number
  }
  daily: Array<{ date: string; salesCount: number; total: number; discount: number; tax: number }>
  topProducts: Array<{
    productId: string
    productName: string
    baseQuantity: number
    quantity: number
    revenue: number
    cogs: number
  }>
  payments: Array<{ paymentMethod: string; count: number; amount: number }>
  byUser: Array<{ userId: string; userName: string; count: number; total: number }>
}

interface InventoryReport {
  products: Array<{
    id: string
    name: string
    categoryName: string
    baseUnit: string
    quantity: number
    stockValue: number
    batchCount: number
    reorderLevel: number
    isLowStock: boolean
    nearestExpiry: string | null
  }>
  totals: { quantity: number; stockValue: number; lowStock: number; batches: number }
}

interface ExpiryReport {
  thresholdDays: number
  totals: { expired: number; nearExpiry: number; unknown: number; valueAtRisk: number }
  batches: Array<{
    id: string
    productName: string
    batchNumber: string | null
    expiryDate: string | null
    quantity: number
    stockValue: number
    daysToExpiry: number | null
    status: 'expired' | 'near_expiry' | 'unknown'
  }>
}

interface PurchaseReport {
  summary: {
    purchaseCount: number
    pending: number
    partiallyReceived: number
    received: number
    orderedValue: number
    receivedValue: number
    receiptCount: number
  }
  bySupplier: Array<{ supplierId: string; supplierName: string; purchaseCount: number; orderedValue: number }>
  purchases: Array<{
    id: string
    purchaseNumber: string
    status: string
    purchaseDate: string
    supplierName: string
    orderedValue: number
    orderedUnits: number
    receivedUnits: number
  }>
}

interface MovementReport {
  byType: Array<{
    movementType: string
    count: number
    netQuantity: number
    inQuantity: number
    outQuantity: number
  }>
  daily: Array<{ date: string; inQuantity: number; outQuantity: number; count: number }>
  recent: Array<{
    id: string
    movementType: string
    quantityChange: number
    productName: string
    batchNumber: string | null
    referenceType: string
    createdAt: string
    userName: string | null
  }>
}

function isoDaysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - (days - 1))
  return date.toISOString().slice(0, 10)
}

export function ReportsPage() {
  const t = useT()
  const [tab, setTab] = useState<Tab>('sales')
  const [from, setFrom] = useState(isoDaysAgo(30))
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))

  const range = useMemo(() => toQuery({ from, to }), [from, to])

  const sales = useQuery({
    queryKey: ['reports', 'sales', from, to],
    queryFn: () => api.get<SalesReport>(`/reports/sales${range}`),
    enabled: tab === 'sales',
  })
  const inventory = useQuery({
    queryKey: ['reports', 'inventory', from, to],
    queryFn: () => api.get<InventoryReport>(`/reports/inventory${range}`),
    enabled: tab === 'inventory',
  })
  const expiry = useQuery({
    queryKey: ['reports', 'expiry', from, to],
    queryFn: () => api.get<ExpiryReport>(`/reports/expiry${range}`),
    enabled: tab === 'expiry',
  })
  const purchases = useQuery({
    queryKey: ['reports', 'purchases', from, to],
    queryFn: () => api.get<PurchaseReport>(`/reports/purchases${range}`),
    enabled: tab === 'purchases',
  })
  const movements = useQuery({
    queryKey: ['reports', 'movements', from, to],
    queryFn: () => api.get<MovementReport>(`/reports/stock-movements${range}`),
    enabled: tab === 'movements',
  })

  return (
    <div>
      <PageHeader
        title={t('reports.title')}
        description={t('reports.description')}
        actions={
          <Button variant="outline" onClick={() => window.print()}>
            <Download className="h-4 w-4" /> {t('reports.print')}
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Field label={t('reports.from')}>
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
          </div>
          <div className="w-40">
            <Field label={t('reports.to')}>
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
          </div>
          <div className="flex gap-1 pb-0.5">
            {[7, 30, 90].map((days) => (
              <Button
                key={days}
                size="sm"
                variant="outline"
                onClick={() => {
                  setFrom(isoDaysAgo(days))
                  setTo(new Date().toISOString().slice(0, 10))
                }}
              >
                {t('reports.days', { count: days })}
              </Button>
            ))}
          </div>
          <p className="ml-auto flex items-center gap-1 text-xs text-slate-500">
            <CalendarDays className="h-3.5 w-3.5" /> {formatDate(from)} → {formatDate(to)}
          </p>
        </div>
      </Card>

      <Tabs<Tab>
        tabs={[
          { value: 'sales', label: t('reports.sales') },
          { value: 'inventory', label: t('reports.inventory') },
          { value: 'expiry', label: t('reports.expiry') },
          { value: 'purchases', label: t('reports.purchases') },
          { value: 'movements', label: t('reports.movements') },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'sales' ? (
        sales.isLoading || !sales.data ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={t('reports.netSales')} value={formatMoney(sales.data.summary.totalSales)} icon={<TrendingUp />} />
              <Stat label={t('reports.completedSales')} value={formatNumber(sales.data.summary.completedCount, 0)} icon={<Receipt />} />
              <Stat label={t('reports.averageSale')} value={formatMoney(sales.data.summary.averageSale)} icon={<BarChart3 />} />
              <Stat label={t('reports.discounts')} value={formatMoney(sales.data.summary.discount)} icon={<PackageSearch />} />
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.dailySales')}</h2>
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.date')}</TH>
                        <TH className="text-right">{t('reports.salesCol')}</TH>
                        <TH className="text-right">{t('reports.discount')}</TH>
                        <TH className="text-right">{t('reports.tax')}</TH>
                        <TH className="text-right">{t('reports.total')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {sales.data.daily.map((day) => (
                        <TR key={day.date}>
                          <TD>{formatDate(day.date)}</TD>
                          <TD className="text-right">{day.salesCount}</TD>
                          <TD className="text-right">{formatMoney(day.discount)}</TD>
                          <TD className="text-right">{formatMoney(day.tax)}</TD>
                          <TD className="text-right font-medium">{formatMoney(day.total)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              </Card>
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.topProducts')}</h2>
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.product')}</TH>
                        <TH className="text-right">{t('reports.qty')}</TH>
                        <TH className="text-right">{t('reports.revenue')}</TH>
                        <TH className="text-right">{t('reports.margin')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {sales.data.topProducts.length === 0 ? (
                        <TR>
                          <TD colSpan={4} className="py-8 text-center text-slate-500">
                            {t('reports.noSalesPeriod')}
                          </TD>
                        </TR>
                      ) : (
                        sales.data.topProducts.map((product) => (
                          <TR key={product.productId}>
                            <TD className="font-medium">{product.productName}</TD>
                            <TD className="text-right">{formatNumber(product.baseQuantity)}</TD>
                            <TD className="text-right">{formatMoney(product.revenue)}</TD>
                            <TD className="text-right text-emerald-700">
                              {formatMoney(product.revenue - product.cogs)}
                            </TD>
                          </TR>
                        ))
                      )}
                    </TBody>
                  </Table>
                </TableWrap>
              </Card>
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.payments')}</h2>
                <div className="space-y-2 p-4">
                  {sales.data.payments.length === 0 ? (
                    <p className="text-sm text-slate-500">{t('reports.noPayments')}</p>
                  ) : (
                    sales.data.payments.map((payment) => (
                      <div key={payment.paymentMethod} className="flex justify-between text-sm">
                        <span>
                          {t('payments.' + payment.paymentMethod)}{' '}
                          <span className="text-slate-400">({payment.count})</span>
                        </span>
                        <span className="font-medium">{formatMoney(payment.amount)}</span>
                      </div>
                    ))
                  )}
                </div>
              </Card>
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.byCashier')}</h2>
                <div className="space-y-2 p-4">
                  {sales.data.byUser.length === 0 ? (
                    <p className="text-sm text-slate-500">{t('reports.noSales')}</p>
                  ) : (
                    sales.data.byUser.map((user) => (
                      <div key={user.userId} className="flex justify-between text-sm">
                        <span>
                          {user.userName} <span className="text-slate-400">({user.count})</span>
                        </span>
                        <span className="font-medium">{formatMoney(user.total)}</span>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </div>
        )
      ) : null}

      {tab === 'inventory' ? (
        inventory.isLoading || !inventory.data ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={t('reports.stockValue')} value={formatMoney(inventory.data.totals.stockValue)} icon={<Boxes />} />
              <Stat label={t('reports.baseUnits')} value={formatNumber(inventory.data.totals.quantity)} icon={<PackageSearch />} />
              <Stat label={t('reports.activeBatches')} value={formatNumber(inventory.data.totals.batches, 0)} icon={<Boxes />} />
              <Stat label={t('reports.lowStockItems')} value={formatNumber(inventory.data.totals.lowStock, 0)} icon={<TrendingUp />} />
            </div>
            <Card>
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.product')}</TH>
                      <TH>{t('reports.category')}</TH>
                      <TH className="text-right">{t('reports.onHand')}</TH>
                      <TH className="text-right">{t('reports.reorder')}</TH>
                      <TH className="text-right">{t('reports.batches')}</TH>
                      <TH className="text-right">{t('reports.value')}</TH>
                      <TH>{t('reports.nearestExpiry')}</TH>
                      <TH>{t('reports.status')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {inventory.data.products.map((product) => (
                      <TR key={product.id}>
                        <TD className="font-medium">{product.name}</TD>
                        <TD>{product.categoryName}</TD>
                        <TD className="text-right">
                          {formatNumber(product.quantity)} {product.baseUnit}
                        </TD>
                        <TD className="text-right">{formatNumber(product.reorderLevel, 0)}</TD>
                        <TD className="text-right">{product.batchCount}</TD>
                        <TD className="text-right">{formatMoney(product.stockValue)}</TD>
                        <TD>{formatDate(product.nearestExpiry)}</TD>
                        <TD>
                          <Badge tone={product.isLowStock ? 'amber' : 'emerald'}>
                            {product.isLowStock ? t('reports.low') : t('reports.ok')}
                          </Badge>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
          </div>
        )
      ) : null}

      {tab === 'expiry' ? (
        expiry.isLoading || !expiry.data ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={t('reports.expiredBatches')} value={String(expiry.data.totals.expired)} icon={<PackageSearch />} />
              <Stat label={t('reports.nearExpiry')} value={String(expiry.data.totals.nearExpiry)} icon={<CalendarDays />} />
              <Stat label={t('reports.unknownExpiry')} value={String(expiry.data.totals.unknown)} icon={<PackageSearch />} />
              <Stat label={t('reports.valueAtRisk')} value={formatMoney(expiry.data.totals.valueAtRisk)} icon={<TrendingUp />} />
            </div>
            <Card>
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.product')}</TH>
                      <TH>{t('reports.batch')}</TH>
                      <TH>{t('reports.expiryCol')}</TH>
                      <TH className="text-right">{t('reports.daysCol')}</TH>
                      <TH className="text-right">{t('reports.qty')}</TH>
                      <TH className="text-right">{t('reports.value')}</TH>
                      <TH>{t('reports.status')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {expiry.data.batches.length === 0 ? (
                      <TR>
                        <TD colSpan={7} className="py-8 text-center text-slate-500">
                          No expiring stock
                        </TD>
                      </TR>
                    ) : (
                      expiry.data.batches.map((batch) => (
                        <TR key={batch.id}>
                          <TD className="font-medium">{batch.productName}</TD>
                          <TD>{batch.batchNumber || '—'}</TD>
                          <TD>{formatDate(batch.expiryDate)}</TD>
                          <TD className="text-right">{batch.daysToExpiry ?? '—'}</TD>
                          <TD className="text-right">{formatNumber(batch.quantity)}</TD>
                          <TD className="text-right">{formatMoney(batch.stockValue)}</TD>
                          <TD>
                            <Badge tone={batch.status === 'expired' ? 'red' : batch.status === 'unknown' ? 'slate' : 'amber'}>
                              {t('status.' + batch.status)}
                            </Badge>
                          </TD>
                        </TR>
                      ))
                    )}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
          </div>
        )
      ) : null}

      {tab === 'purchases' ? (
        purchases.isLoading || !purchases.data ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={t('reports.purchases')} value={String(purchases.data.summary.purchaseCount)} icon={<Receipt />} />
              <Stat label={t('reports.orderedValue')} value={formatMoney(purchases.data.summary.orderedValue)} icon={<TrendingUp />} />
              <Stat label={t('reports.receivedValue')} value={formatMoney(purchases.data.summary.receivedValue)} icon={<Boxes />} />
              <Stat label={t('reports.pendingPartial')} value={String(purchases.data.summary.pending + purchases.data.summary.partiallyReceived)} icon={<PackageSearch />} />
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.bySupplier')}</h2>
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.supplier')}</TH>
                        <TH className="text-right">{t('reports.pos')}</TH>
                        <TH className="text-right">{t('reports.orderedValue')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {purchases.data.bySupplier.map((supplier) => (
                        <TR key={supplier.supplierId}>
                          <TD>{supplier.supplierName}</TD>
                          <TD className="text-right">{supplier.purchaseCount}</TD>
                          <TD className="text-right">{formatMoney(supplier.orderedValue)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              </Card>
              <Card>
                <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.purchaseOrders')}</h2>
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>{t('reports.po')}</TH>
                        <TH>{t('reports.supplier')}</TH>
                        <TH>{t('reports.status')}</TH>
                        <TH className="text-right">{t('reports.value')}</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {purchases.data.purchases.map((purchase) => (
                        <TR key={purchase.id}>
                          <TD className="font-medium">{purchase.purchaseNumber}</TD>
                          <TD>{purchase.supplierName}</TD>
                          <TD>{t('status.' + purchase.status)}</TD>
                          <TD className="text-right">{formatMoney(purchase.orderedValue)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              </Card>
            </div>
          </div>
        )
      ) : null}

      {tab === 'movements' ? (
        movements.isLoading || !movements.data ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <Card>
              <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.byMovementType')}</h2>
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.type')}</TH>
                      <TH className="text-right">{t('reports.count')}</TH>
                      <TH className="text-right">{t('reports.inQty')}</TH>
                      <TH className="text-right">{t('reports.outQty')}</TH>
                      <TH className="text-right">{t('reports.net')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {movements.data.byType.map((entry) => (
                      <TR key={entry.movementType}>
                        <TD>{t('movements.' + entry.movementType)}</TD>
                        <TD className="text-right">{entry.count}</TD>
                        <TD className="text-right text-emerald-700">{formatNumber(entry.inQuantity)}</TD>
                        <TD className="text-right text-red-700">{formatNumber(entry.outQuantity)}</TD>
                        <TD className="text-right">{formatNumber(entry.netQuantity)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
            <Card>
              <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">{t('reports.recentMovements')}</h2>
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>{t('reports.date')}</TH>
                      <TH>{t('reports.product')}</TH>
                      <TH>{t('reports.type')}</TH>
                      <TH className="text-right">{t('reports.change')}</TH>
                      <TH>{t('reports.user')}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {movements.data.recent.map((entry) => (
                      <TR key={entry.id}>
                        <TD className="whitespace-nowrap text-xs">{formatDateTime(entry.createdAt)}</TD>
                        <TD className="font-medium">{entry.productName}</TD>
                        <TD>{t('movements.' + entry.movementType)}</TD>
                        <TD className={`text-right ${entry.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {entry.quantityChange >= 0 ? '+' : ''}
                          {formatNumber(entry.quantityChange)}
                        </TD>
                        <TD>{entry.userName || '—'}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
          </div>
        )
      ) : null}
    </div>
  )
}

function Stat({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
        </div>
        <span className="text-slate-300 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      </div>
    </Card>
  )
}
