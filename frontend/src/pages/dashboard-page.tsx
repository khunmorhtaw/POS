import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  CircleDollarSign,
  PackageX,
  ReceiptText,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, statusTone } from '../components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { api, errorMessage } from '../lib/api'
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Movement, SaleListItem } from '../lib/types'

interface DashboardData {
  today: {
    salesCount: number
    totalSales: number
    totalDiscount: number
    totalTax: number
    payments: number
  }
  series: Array<{ date: string; salesCount: number; total: number }>
  lowStock: Array<{
    id: string
    name: string
    stockQuantity: number
    reorderLevel: number
    baseUnit: string
  }>
  lowStockCount: number
  expiry: { expired: number; nearExpiry: number; unknown: number; thresholdDays: number }
  inventory: { quantity: number; value: number; activeBatches: number }
  recentSales: SaleListItem[]
  recentMovements: Movement[]
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  hint?: string
  icon: typeof CircleDollarSign
  tone: string
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}>
          <Icon className="h-5 w-5" />
        </div>
      </CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const t = useT()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/reports/dashboard'),
  })

  if (isLoading) return <LoadingBlock label={t('dashboard.loading')} />
  if (error || !data) {
    return (
      <EmptyState
        title={t('dashboard.unable')}
        description={errorMessage(error)}
        action={<Link className="text-sm font-medium text-emerald-600" to="/">{t('common.retry')}</Link>}
      />
    )
  }

  const maxSeries = Math.max(...data.series.map((point) => point.total), 1)

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        description={t('dashboard.description')}
        actions={
          <Link
            to="/pos"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
          >
            {t('dashboard.openPos')} <ArrowUpRight className="h-4 w-4" />
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('dashboard.todaysSales')}
          value={formatMoney(data.today.totalSales)}
          hint={t('dashboard.completedTransactions', {
            count: data.today.salesCount,
            s: data.today.salesCount === 1 ? '' : 's',
          })}
          icon={CircleDollarSign}
          tone="bg-emerald-50 text-emerald-600"
        />
        <StatCard
          label={t('dashboard.paymentsCollected')}
          value={formatMoney(data.today.payments)}
          hint={t('dashboard.taxDiscount', {
            tax: formatMoney(data.today.totalTax),
            discount: formatMoney(data.today.totalDiscount),
          })}
          icon={ReceiptText}
          tone="bg-blue-50 text-blue-600"
        />
        <StatCard
          label={t('dashboard.stockOnHand')}
          value={t('dashboard.units', { count: formatNumber(data.inventory.quantity, 0) })}
          hint={t('dashboard.activeBatches', { count: data.inventory.activeBatches })}
          icon={Boxes}
          tone="bg-violet-50 text-violet-600"
        />
        <StatCard
          label={t('dashboard.inventoryValue')}
          value={formatMoney(data.inventory.value)}
          hint={t('dashboard.belowReorder', {
            count: data.lowStockCount,
            s: data.lowStockCount === 1 ? '' : 's',
          })}
          icon={PackageX}
          tone={data.lowStockCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500'}
        />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <CardTitle>{t('dashboard.last7')}</CardTitle>
            <span className="text-xs text-slate-400">{t('dashboard.completedOnly')}</span>
          </CardHeader>
          <CardContent>
            <div className="flex h-52 items-end gap-3">
              {data.series.map((point) => {
                const height = Math.max((point.total / maxSeries) * 100, 3)
                return (
                  <div key={point.date} className="group flex flex-1 flex-col items-center gap-2">
                    <div className="relative flex h-40 w-full items-end">
                      <div
                        className="w-full rounded-t-md bg-emerald-500/80 transition group-hover:bg-emerald-600"
                        style={{ height: `${height}%` }}
                        title={`${formatMoney(point.total)} · ${t('sales.count', { count: point.salesCount })}`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400">
                      {new Date(point.date).toLocaleDateString(undefined, { weekday: 'short' })}
                    </span>
                    <span className="text-[10px] font-medium text-slate-600">
                      {formatMoney(point.total)}
                    </span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>{t('dashboard.expiryWatch')}</CardTitle>
            <CalendarClock className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-red-50 px-3 py-2.5">
              <span className="text-sm text-red-700">{t('dashboard.expiredBatches')}</span>
              <span className="text-sm font-semibold text-red-800">{data.expiry.expired}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2.5">
              <span className="text-sm text-amber-700">
                {t('dashboard.expiringIn', { days: data.expiry.thresholdDays })}
              </span>
              <span className="text-sm font-semibold text-amber-800">{data.expiry.nearExpiry}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5">
              <span className="text-sm text-slate-600">{t('dashboard.unknownExpiry')}</span>
              <span className="text-sm font-semibold text-slate-800">{data.expiry.unknown}</span>
            </div>
            <Link
              to="/inventory"
              className="mt-2 flex items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {t('dashboard.reviewInventory')} <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>{t('dashboard.lowStock')}</CardTitle>
            <Badge tone={data.lowStockCount ? 'amber' : 'emerald'}>
              {t('dashboard.flagged', { count: data.lowStockCount })}
            </Badge>
          </CardHeader>
          {data.lowStock.length === 0 ? (
            <EmptyState title={t('dashboard.healthy')} />
          ) : (
            <div className="divide-y divide-slate-100">
              {data.lowStock.map((product) => (
                <div key={product.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{product.name}</p>
                    <p className="text-xs text-slate-500">
                      {t('dashboard.reorderAt', { count: formatNumber(product.reorderLevel, 0) })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-amber-700">
                      {formatNumber(product.stockQuantity)} {product.baseUnit}
                    </p>
                    <p className="text-[11px] text-slate-400">{t('dashboard.onHandLower')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>{t('dashboard.recentSales')}</CardTitle>
            <Link to="/sales" className="text-xs font-medium text-emerald-600 hover:text-emerald-700">
              {t('dashboard.viewAll')}
            </Link>
          </CardHeader>
          {data.recentSales.length === 0 ? (
            <EmptyState title={t('dashboard.noSalesYet')} description={t('dashboard.noSalesDesc')} />
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentSales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-slate-900">{sale.saleNumber}</p>
                      <Badge tone={statusTone(sale.status)}>{t('status.' + sale.status)}</Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      {sale.customerName || t('common.walkIn')} · {formatDateTime(sale.createdAt)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{formatMoney(sale.totalAmount)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex items-center justify-between">
          <CardTitle>{t('dashboard.recentMovements')}</CardTitle>
          <Link to="/inventory" className="text-xs font-medium text-emerald-600 hover:text-emerald-700">
            {t('dashboard.openInventory')}
          </Link>
        </CardHeader>
        {data.recentMovements.length === 0 ? (
          <EmptyState title={t('dashboard.noMovements')} />
        ) : (
          <div className="divide-y divide-slate-100">
            {data.recentMovements.map((movement) => (
              <div key={movement.id} className="flex items-center justify-between px-5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full ${
                      movement.quantityChange >= 0
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-red-50 text-red-600'
                    }`}
                  >
                    {movement.quantityChange >= 0 ? '+' : '−'}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{movement.productName}</p>
                    <p className="text-xs text-slate-500">
                      {t('movements.' + movement.movementType)} · {movement.batchNumber || t('common.noBatch')} ·{' '}
                      {formatDate(movement.createdAt)}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-sm font-semibold ${
                    movement.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {movement.quantityChange >= 0 ? '+' : ''}
                  {formatNumber(movement.quantityChange)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {data.expiry.expired > 0 ? (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">{t('dashboard.expiredAttention')}</p>
            <p className="text-red-700">
              {t('dashboard.expiredDesc', {
                count: data.expiry.expired,
                es: data.expiry.expired === 1 ? '' : 'es',
              })}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}
