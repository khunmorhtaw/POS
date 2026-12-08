import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Banknote,
  Barcode,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Select } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader, Spinner } from '../components/ui/page'
import { api, errorMessage, toQuery } from '../lib/api'
import { formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Customer, Paginated, Product, ProductUnit, SaleDetail } from '../lib/types'

interface CartLine {
  key: string
  product: Product
  unit: ProductUnit
  quantity: number
  discountAmount: number
}

const paymentMethods = [
  { value: 'cash', label: 'payments.cash', icon: Banknote },
  { value: 'card', label: 'payments.card', icon: CreditCard },
  { value: 'mobile_wallet', label: 'payments.mobile_wallet', icon: Wallet },
  { value: 'other', label: 'payments.other', icon: Banknote },
] as const

export function PosPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [barcode, setBarcode] = useState('')
  const [lines, setLines] = useState<CartLine[]>([])
  const [customerId, setCustomerId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'mobile_wallet' | 'other'>('cash')
  const [paymentReference, setPaymentReference] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [receipt, setReceipt] = useState<SaleDetail | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const productsQuery = useQuery({
    queryKey: ['pos-products', debouncedSearch],
    queryFn: () =>
      api.get<Paginated<Product>>(
        `/products${toQuery({ forSale: true, search: debouncedSearch || undefined, limit: 24 })}`,
      ),
  })

  const customersQuery = useQuery({
    queryKey: ['pos-customers'],
    queryFn: () => api.get<Paginated<Customer>>('/customers?limit=200'),
  })

  const subtotal = useMemo(
    () =>
      lines.reduce((sum, line) => sum + line.quantity * line.unit.sellingPrice - line.discountAmount, 0),
    [lines],
  )
  const total = Math.max(Number(subtotal.toFixed(2)), 0)

  useEffect(() => {
    setPayAmount(total > 0 ? total.toFixed(2) : '')
  }, [total])

  const addProduct = (product: Product, unitId?: string) => {
    const unit =
      product.units.find((candidate) => candidate.id === unitId) ??
      product.units.find((candidate) => candidate.isSaleUnit && candidate.isActive) ??
      product.units.find((candidate) => candidate.isBaseUnit)
    if (!unit) {
      toast.error(t('pos.noSaleUnit'))
      return
    }
    setLines((current) => {
      const existing = current.find(
        (line) => line.product.id === product.id && line.unit.id === unit.id,
      )
      if (existing) {
        return current.map((line) =>
          line.key === existing.key ? { ...line, quantity: line.quantity + 1 } : line,
        )
      }
      return [
        ...current,
        {
          key: `${product.id}-${unit.id}`,
          product,
          unit,
          quantity: 1,
          discountAmount: 0,
        },
      ]
    })
  }

  const barcodeMutation = useMutation({
    mutationFn: (code: string) => api.get<Product & { matchedUnitId: string }>(`/products/barcode/${encodeURIComponent(code)}`),
    onSuccess: (product) => {
      addProduct(product, product.matchedUnitId)
      setBarcode('')
      toast.success(t('pos.added', { name: product.name }))
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const saleMutation = useMutation({
    mutationFn: () =>
      api.post<SaleDetail>('/sales', {
        customerId: customerId || undefined,
        items: lines.map((line) => ({
          productId: line.product.id,
          unitId: line.unit.id,
          quantity: line.quantity,
          discountAmount: line.discountAmount || undefined,
        })),
        payments:
          total > 0
            ? [
                {
                  paymentMethod,
                  amount: Number(payAmount),
                  referenceNumber: paymentReference.trim() || undefined,
                },
              ]
            : [],
      }),
    onSuccess: (sale) => {
      setReceipt(sale)
      setLines([])
      setCustomerId('')
      setPaymentReference('')
      setSearch('')
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['sales'] })
      void queryClient.invalidateQueries({ queryKey: ['inventory'] })
      void queryClient.invalidateQueries({ queryKey: ['pos-products'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const checkout = () => {
    if (lines.length === 0) {
      toast.error(t('pos.addAtLeastOne'))
      return
    }
    if (total > 0 && Math.abs(Number(payAmount) - total) > 0.004) {
      toast.error(t('pos.paymentMustEqual', { amount: formatMoney(total) }))
      return
    }
    saleMutation.mutate()
  }

  return (
    <div>
      <PageHeader
        title={t('pos.title')}
        description={t('pos.description')}
        actions={
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShoppingBag className="h-4 w-4" />
            {t('pos.lineCount', { count: lines.length, s: lines.length === 1 ? '' : 's' })}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <Card>
            <CardContent className="grid gap-3 sm:grid-cols-[1fr_260px]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder={t('pos.searchPlaceholder')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <form
                className="relative"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (barcode.trim()) barcodeMutation.mutate(barcode.trim())
                }}
              >
                <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9 pr-20"
                  placeholder={t('pos.scanBarcode')}
                  value={barcode}
                  onChange={(event) => setBarcode(event.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="ghost"
                  className="absolute right-1 top-1/2 -translate-y-1/2"
                  disabled={barcodeMutation.isPending}
                >
                  {t('pos.add')}
                </Button>
              </form>
            </CardContent>
          </Card>

          {productsQuery.isLoading ? (
            <Card>
              <LoadingBlock label={t('pos.loadingProducts')} />
            </Card>
          ) : productsQuery.data?.data.length === 0 ? (
            <Card>
              <EmptyState
                title={t('pos.noProducts')}
                description={t('pos.noProductsDesc')}
              />
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {productsQuery.data?.data.map((product) => {
                const saleUnit =
                  product.units.find((unit) => unit.isSaleUnit && unit.isActive) ?? product.units[0]
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProduct(product)}
                    className="group rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{product.name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {product.categoryName}
                          {product.strength ? ` · ${product.strength}${product.strengthUnit ?? ''}` : ''}
                        </p>
                      </div>
                      {product.stockQuantity <= 0 ? (
                        <Badge tone="red">{t('pos.out')}</Badge>
                      ) : product.stockQuantity < product.reorderLevel ? (
                        <Badge tone="amber">{t('pos.low')}</Badge>
                      ) : (
                        <Badge tone="emerald">{t('pos.inStock')}</Badge>
                      )}
                    </div>
                    <div className="mt-4 flex items-end justify-between">
                      <div>
                        <p className="text-lg font-semibold text-slate-900">
                          {formatMoney(saleUnit?.sellingPrice)}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {t('pos.perUnit', { unit: saleUnit?.name ?? '' })}
                        </p>
                      </div>
                      <div className="text-right text-[11px] text-slate-500">
                        <p>{t('pos.baseUnits', { count: formatNumber(product.stockQuantity, 0) })}</p>
                        <p className="text-slate-400">{t('pos.unitsCount', { count: product.units.length })}</p>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <Card className="sticky top-4">
            <CardHeader className="flex items-center justify-between">
              <CardTitle>{t('pos.currentSale')}</CardTitle>
              {lines.length > 0 ? (
                <button
                  type="button"
                  className="text-xs font-medium text-red-600 hover:text-red-700"
                  onClick={() => setLines([])}
                >
                  {t('pos.clearAll')}
                </button>
              ) : null}
            </CardHeader>

            <div className="max-h-[45vh] divide-y divide-slate-100 overflow-y-auto">
              {lines.length === 0 ? (
                <EmptyState title={t('pos.cartEmpty')} description={t('pos.cartEmptyDesc')} />
              ) : (
                lines.map((line) => (
                  <div key={line.key} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">{line.product.name}</p>
                        <p className="text-xs text-slate-500">
                          {formatMoney(line.unit.sellingPrice)} / {line.unit.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center rounded-lg border border-slate-200">
                        <button
                          type="button"
                          className="px-2 py-1.5 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setLines((current) =>
                              current.map((item) =>
                                item.key === line.key
                                  ? { ...item, quantity: Math.max(item.quantity - 1, 0.001) }
                                  : item,
                              ),
                            )
                          }
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          className="w-14 border-x border-slate-200 bg-transparent px-1 py-1 text-center text-sm focus:outline-none"
                          type="number"
                          min="0.001"
                          step="1"
                          value={line.quantity}
                          onChange={(event) =>
                            setLines((current) =>
                              current.map((item) =>
                                item.key === line.key
                                  ? { ...item, quantity: Math.max(Number(event.target.value) || 0, 0.001) }
                                  : item,
                              ),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="px-2 py-1.5 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setLines((current) =>
                              current.map((item) =>
                                item.key === line.key ? { ...item, quantity: item.quantity + 1 } : item,
                              ),
                            )
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <select
                        className="max-w-28 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600"
                        value={line.unit.id}
                        onChange={(event) => {
                          const unit = line.product.units.find((item) => item.id === event.target.value)
                          if (!unit) return
                          setLines((current) =>
                            current.map((item) =>
                              item.key === line.key ? { ...item, unit, key: `${item.product.id}-${unit.id}` } : item,
                            ),
                          )
                        }}
                      >
                        {line.product.units
                          .filter((unit) => unit.isActive && unit.isSaleUnit)
                          .map((unit) => (
                            <option key={unit.id} value={unit.id}>
                              {unit.name}
                            </option>
                          ))}
                      </select>
                      <p className="text-sm font-semibold text-slate-900">
                        {formatMoney(line.quantity * line.unit.sellingPrice - line.discountAmount)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3 border-t border-slate-100 p-4">
              <Field label={t('pos.customerOptional')}>
                <Select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">{t('common.walkIn')}</option>
                  {customersQuery.data?.data.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name || t('common.unnamed')} {customer.phone ? `· ${customer.phone}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>

              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between text-slate-500">
                  <span>{t('pos.subtotal')}</span>
                  <span>{formatMoney(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-base font-semibold text-slate-900">
                  <span>{t('pos.totalDue')}</span>
                  <span>{formatMoney(total)}</span>
                </div>
              </div>

              {total > 0 ? (
                <>
                  <Field label={t('pos.paymentMethod')}>
                    <div className="grid grid-cols-2 gap-2">
                      {paymentMethods.map((method) => {
                        const Icon = method.icon
                        return (
                          <button
                            key={method.value}
                            type="button"
                            onClick={() => setPaymentMethod(method.value)}
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                              paymentMethod === method.value
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" /> {t(method.label)}
                          </button>
                        )
                      })}
                    </div>
                  </Field>
                  <Field label={t('pos.amountTendered')}>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={payAmount}
                      onChange={(event) => setPayAmount(event.target.value)}
                    />
                  </Field>
                  {paymentMethod !== 'cash' ? (
                    <Field label={t('pos.reference')}>
                      <Input
                        value={paymentReference}
                        onChange={(event) => setPaymentReference(event.target.value)}
                        placeholder={t('pos.referencePlaceholder')}
                      />
                    </Field>
                  ) : null}
                </>
              ) : null}

              <Button className="w-full" size="lg" onClick={checkout} disabled={saleMutation.isPending}>
                {saleMutation.isPending ? <Spinner className="h-4 w-4 border-white/40 border-t-white" /> : <CheckCircle2 className="h-4 w-4" />}
                {saleMutation.isPending
                  ? t('pos.completing')
                  : t('pos.completeSale', { amount: formatMoney(total) })}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(receipt)} onOpenChange={(open) => !open && setReceipt(null)}>
        <DialogContent
          title={t('pos.saleCompleted')}
          description={t('pos.saleCompletedDesc')}
        >
          {receipt ? (
            <div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{receipt.saleNumber}</p>
                    <p className="text-xs text-slate-500">{receipt.customerName || t('common.walkIn')}</p>
                  </div>
                  <Badge tone="emerald">{t('status.' + receipt.status)}</Badge>
                </div>
                <div className="mt-4 space-y-2 border-t border-slate-200 pt-3">
                  {receipt.items.map((item) => (
                    <div key={item.id} className="flex justify-between gap-2 text-sm">
                      <span className="text-slate-600">
                        {item.productName} × {formatNumber(item.quantity)}
                      </span>
                      <span className="font-medium text-slate-900">{formatMoney(item.lineTotal)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-base font-semibold">
                  <span>{t('common.total')}</span>
                  <span>{formatMoney(receipt.totalAmount)}</span>
                </div>
                <div className="mt-1 flex justify-between text-xs text-slate-500">
                  <span>{t('pos.paid')}</span>
                  <span>{formatMoney(receipt.totals.paidAmount)}</span>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <UserRound className="h-3.5 w-3.5" />{' '}
                {t('pos.servedBy', { name: receipt.createdByName || 'staff' })}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceipt(null)}>
              {t('common.close')}
            </Button>
            <Button
              onClick={() => {
                setReceipt(null)
                setSearch('')
              }}
            >
              {t('pos.newSale')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
