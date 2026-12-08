import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, PackageCheck, Pencil, Search, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Select, Textarea } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader, Tabs } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Batch, Movement, Paginated, Product, StockOverviewRow } from '../lib/types'

type Tab = 'stock' | 'batches' | 'movements'

interface ExpiryAlerts {
  thresholdDays: number
  expired: Batch[]
  nearExpiry: Batch[]
  counts: { expired: number; nearExpiry: number; unknownExpiry: number }
}

export function InventoryPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('stock')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [lowStock, setLowStock] = useState('')
  const [batchStatus, setBatchStatus] = useState('')
  const [movementType, setMovementType] = useState('')
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustPreset, setAdjustPreset] = useState<{ productId?: string; batchId?: string }>({})
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null)

  const alerts = useQuery({
    queryKey: ['inventory', 'expiry-alerts'],
    queryFn: () => api.get<ExpiryAlerts>('/inventory/expiry-alerts'),
  })

  const stock = useQuery({
    queryKey: ['inventory', 'stock', page, search, lowStock],
    queryFn: () =>
      api.get<Paginated<StockOverviewRow>>(
        `/inventory/overview${toQuery({ page, limit: 15, search: search || undefined, lowStock: lowStock || undefined })}`,
      ),
    enabled: tab === 'stock',
  })

  const batches = useQuery({
    queryKey: ['inventory', 'batches', page, search, batchStatus],
    queryFn: () =>
      api.get<Paginated<Batch>>(
        `/inventory/batches${toQuery({ page, limit: 15, search: search || undefined, status: batchStatus || undefined })}`,
      ),
    enabled: tab === 'batches',
  })

  const movements = useQuery({
    queryKey: ['inventory', 'movements', page, search, movementType],
    queryFn: () =>
      api.get<Paginated<Movement>>(
        `/inventory/movements${toQuery({ page, limit: 15, search: search || undefined, movementType: movementType || undefined })}`,
      ),
    enabled: tab === 'movements',
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const activeMeta =
    tab === 'stock' ? stock.data?.meta : tab === 'batches' ? batches.data?.meta : movements.data?.meta

  return (
    <div>
      <PageHeader
        title={t('inventory.title')}
        description={t('inventory.description')}
        actions={
          <Button
            onClick={() => {
              setAdjustPreset({})
              setAdjustOpen(true)
            }}
          >
            <SlidersHorizontal className="h-4 w-4" /> {t('inventory.adjustStock')}
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-red-600">{t('inventory.expired')}</p>
            <p className="mt-1 text-xl font-semibold text-red-800">{alerts.data?.counts.expired ?? 0}</p>
          </div>
          <AlertTriangle className="h-6 w-6 text-red-400" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
              {t('inventory.expiringSoon')}
            </p>
            <p className="mt-1 text-xl font-semibold text-amber-800">{alerts.data?.counts.nearExpiry ?? 0}</p>
          </div>
          <PackageCheck className="h-6 w-6 text-amber-400" />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('inventory.unknownExpiry')}</p>
            <p className="mt-1 text-xl font-semibold text-slate-800">
              {alerts.data?.counts.unknownExpiry ?? 0}
            </p>
          </div>
          <PackageCheck className="h-6 w-6 text-slate-300" />
        </div>
      </div>

      <Tabs<Tab>
        tabs={[
          { value: 'stock', label: t('inventory.stockOverview') },
          { value: 'batches', label: t('inventory.batches') },
          { value: 'movements', label: t('inventory.movements') },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value)
          setPage(1)
          setSearch('')
          setBatchStatus('')
          setMovementType('')
        }}
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={tab === 'movements' ? t('inventory.searchMovements') : t('inventory.searchProduct')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
          {tab === 'stock' ? (
            <Select
              value={lowStock}
              onChange={(event) => {
                setLowStock(event.target.value)
                setPage(1)
              }}
            >
              <option value="">{t('inventory.allStockLevels')}</option>
              <option value="true">{t('inventory.lowStockOnly')}</option>
            </Select>
          ) : tab === 'batches' ? (
            <Select
              value={batchStatus}
              onChange={(event) => {
                setBatchStatus(event.target.value)
                setPage(1)
              }}
            >
              <option value="">{t('inventory.allBatches')}</option>
              <option value="valid">{t('inventory.valid')}</option>
              <option value="near_expiry">{t('inventory.nearExpiry')}</option>
              <option value="expired">{t('inventory.expiredStatus')}</option>
              <option value="unknown">{t('inventory.unknownStatus')}</option>
            </Select>
          ) : (
            <Select
              value={movementType}
              onChange={(event) => {
                setMovementType(event.target.value)
                setPage(1)
              }}
            >
              <option value="">{t('inventory.allMovements')}</option>
              {[
                'opening_stock',
                'purchase_receipt',
                'sale',
                'sale_return',
                'adjustment_in',
                'adjustment_out',
                'damage',
                'expired',
              ].map((type) => (
                <option key={type} value={type}>
                  {t('movements.' + type)}
                </option>
              ))}
            </Select>
          )}
        </div>

        {stock.isLoading || batches.isLoading || movements.isLoading ? (
          <LoadingBlock />
        ) : tab === 'stock' ? (
          stock.data?.data.length === 0 ? (
            <EmptyState title={t('inventory.noStock')} />
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>{t('inventory.product')}</TH>
                    <TH>{t('inventory.category')}</TH>
                    <TH className="text-right">{t('inventory.onHand')}</TH>
                    <TH className="text-right">{t('inventory.reorder')}</TH>
                    <TH className="text-right">{t('inventory.batchesCol')}</TH>
                    <TH className="text-right">{t('inventory.stockValue')}</TH>
                    <TH>{t('inventory.status')}</TH>
                    <TH className="text-right">{t('inventory.action')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {stock.data?.data.map((row) => (
                    <TR key={row.productId}>
                      <TD className="font-medium text-slate-900">{row.name}</TD>
                      <TD>{row.categoryName}</TD>
                      <TD className="text-right font-medium">
                        {formatNumber(row.stockQuantity)} {row.baseUnit}
                      </TD>
                      <TD className="text-right">{formatNumber(row.reorderLevel, 0)}</TD>
                      <TD className="text-right">{row.batchCount}</TD>
                      <TD className="text-right">{formatMoney(row.stockValue)}</TD>
                      <TD>
                        <Badge tone={!row.isActive ? 'slate' : row.isLowStock ? 'amber' : 'emerald'}>
                          {!row.isActive ? t('inventory.inactive') : row.isLowStock ? t('inventory.lowStock') : t('inventory.inStock')}
                        </Badge>
                      </TD>
                      <TD>
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAdjustPreset({ productId: row.productId })
                              setAdjustOpen(true)
                            }}
                          >
                            {t('inventory.adjust')}
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )
        ) : tab === 'batches' ? (
          batches.data?.data.length === 0 ? (
            <EmptyState title={t('inventory.noBatches')} />
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>{t('inventory.product')}</TH>
                    <TH>{t('inventory.batch')}</TH>
                    <TH>{t('inventory.expiry')}</TH>
                    <TH className="text-right">{t('inventory.qty')}</TH>
                    <TH className="text-right">{t('inventory.costPerBase')}</TH>
                    <TH className="text-right">{t('inventory.value')}</TH>
                    <TH>{t('inventory.status')}</TH>
                    <TH className="text-right">{t('inventory.action')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {batches.data?.data.map((batch) => (
                    <TR key={batch.id}>
                      <TD className="font-medium text-slate-900">{batch.productName}</TD>
                      <TD>{batch.batchNumber || '—'}</TD>
                      <TD>{formatDate(batch.expiryDate)}</TD>
                      <TD className="text-right font-medium">{formatNumber(batch.quantity)}</TD>
                      <TD className="text-right">{formatMoney(batch.costPerBaseUnit)}</TD>
                      <TD className="text-right">{formatMoney(batch.stockValue)}</TD>
                      <TD>
                        {batch.daysToExpiry === null ? (
                          <Badge tone="slate">{t('common.unknown')}</Badge>
                        ) : batch.daysToExpiry < 0 ? (
                          <Badge tone="red">{t('inventory.expiredStatus')}</Badge>
                        ) : batch.daysToExpiry <= 90 ? (
                          <Badge tone="amber">{t('inventory.days', { count: batch.daysToExpiry })}</Badge>
                        ) : (
                          <Badge tone="emerald">{t('inventory.days', { count: batch.daysToExpiry })}</Badge>
                        )}
                      </TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title={t('inventory.editBatch')}
                            onClick={() => setEditingBatch(batch)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title={t('inventory.adjustBatch')}
                            onClick={() => {
                              setAdjustPreset({ productId: batch.productId, batchId: batch.id })
                              setAdjustOpen(true)
                            }}
                          >
                            <SlidersHorizontal className="h-4 w-4" />
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )
        ) : movements.data?.data.length === 0 ? (
          <EmptyState title={t('inventory.noMovements')} />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('inventory.date')}</TH>
                  <TH>{t('inventory.product')}</TH>
                  <TH>{t('inventory.batch')}</TH>
                  <TH>{t('inventory.type')}</TH>
                  <TH className="text-right">{t('inventory.change')}</TH>
                  <TH>{t('inventory.user')}</TH>
                  <TH>{t('inventory.notes')}</TH>
                </TR>
              </THead>
              <TBody>
                {movements.data?.data.map((movement) => (
                  <TR key={movement.id}>
                    <TD className="whitespace-nowrap text-xs">{formatDateTime(movement.createdAt)}</TD>
                    <TD className="font-medium text-slate-900">{movement.productName}</TD>
                    <TD>{movement.batchNumber || '—'}</TD>
                    <TD>
                      <span className="inline-flex items-center gap-1">
                        {movement.quantityChange >= 0 ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5 text-red-600" />
                        )}
                        {t('movements.' + movement.movementType)}
                      </span>
                    </TD>
                    <TD
                      className={`text-right font-semibold ${
                        movement.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {movement.quantityChange >= 0 ? '+' : ''}
                      {formatNumber(movement.quantityChange)}
                    </TD>
                    <TD>{movement.createdByName || movement.userName || '—'}</TD>
                    <TD className="max-w-64 truncate text-xs">{movement.notes || '—'}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}

        {activeMeta ? (
          <Pagination
            page={activeMeta.page}
            totalPages={activeMeta.totalPages}
            total={activeMeta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <AdjustDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        preset={adjustPreset}
        onSaved={() => {
          setAdjustOpen(false)
          refresh()
        }}
      />

      <BatchEditDialog
        batch={editingBatch}
        onOpenChange={(open) => !open && setEditingBatch(null)}
        onSaved={() => {
          setEditingBatch(null)
          refresh()
        }}
      />
    </div>
  )
}

function AdjustDialog({
  open,
  onOpenChange,
  preset,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preset: { productId?: string; batchId?: string }
  onSaved: () => void
}) {
  const t = useT()
  const [productId, setProductId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [movementType, setMovementType] = useState('adjustment_in')
  const [quantity, setQuantity] = useState('1')
  const [batchNumber, setBatchNumber] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [costPerBaseUnit, setCostPerBaseUnit] = useState('')
  const [notes, setNotes] = useState('')

  const products = useQuery({
    queryKey: ['adjust-products'],
    queryFn: () => api.get<Paginated<Product>>('/products?limit=200'),
    enabled: open,
  })

  const batches = useQuery({
    queryKey: ['adjust-batches', productId],
    queryFn: () => api.get<Paginated<Batch>>(`/inventory/batches${toQuery({ productId, limit: 100 })}`),
    enabled: open && Boolean(productId),
  })

  useEffect(() => {
    if (!open) return
    setProductId(preset.productId ?? '')
    setBatchId(preset.batchId ?? '')
    setMovementType('adjustment_in')
    setQuantity('1')
    setBatchNumber('')
    setExpiryDate('')
    setCostPerBaseUnit('')
    setNotes('')
  }, [open, preset])

  const outbound = movementType !== 'adjustment_in'
  const selectedProduct = products.data?.data.find((product) => product.id === productId)

  const mutation = useMutation({
    mutationFn: () =>
      api.post('/inventory/adjustments', {
        productId,
        batchId: batchId || undefined,
        movementType,
        quantity: Number(quantity),
        batchNumber: outbound ? undefined : batchNumber.trim() || undefined,
        expiryDate: outbound ? undefined : expiryDate || undefined,
        costPerBaseUnit: costPerBaseUnit ? Number(costPerBaseUnit) : undefined,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t('inventory.adjustSuccess'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('inventory.adjustTitle')}
        description={t('inventory.adjustDesc')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (outbound && !batchId) {
              toast.error(t('inventory.chooseBatch'))
              return
            }
            mutation.mutate()
          }}
        >
          <Field label={t('inventory.productLabel')}>
            <Select
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value)
                setBatchId('')
              }}
              required
            >
              <option value="">{t('common.selectProduct')}</option>
              {products.data?.data.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('inventory.movementType')}>
              <Select
                value={movementType}
                onChange={(event) => {
                  setMovementType(event.target.value)
                  if (!event.target.value.startsWith('adjustment')) setBatchId('')
                }}
              >
                <option value="adjustment_in">{t('inventory.adjustmentIn')}</option>
                <option value="adjustment_out">{t('inventory.adjustmentOut')}</option>
                <option value="damage">{t('inventory.damage')}</option>
                <option value="expired">{t('inventory.expiredDisposal')}</option>
              </Select>
            </Field>
            <Field
              label={outbound ? t('inventory.qtyRemove') : t('inventory.qtyAdd')}
              hint={selectedProduct ? t('inventory.baseUnitsHint') : undefined}
            >
              <Input
                type="number"
                min="0.001"
                step="0.001"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                required
              />
            </Field>
          </div>

          <Field label={outbound ? t('inventory.batchRequired') : t('inventory.existingBatch')}>
            <Select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
              <option value="">{outbound ? t('common.selectBatch') : t('inventory.createNewBatch')}</option>
              {batches.data?.data.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {t('inventory.batchOnHand', {
                    batch: batch.batchNumber || t('common.noBatch'),
                    date: formatDate(batch.expiryDate),
                    qty: formatNumber(batch.quantity),
                  })}
                </option>
              ))}
            </Select>
          </Field>

          {!outbound && !batchId ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('inventory.batchNumber')}>
                <Input value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} />
              </Field>
              <Field label={t('inventory.expiryDate')}>
                <Input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
              </Field>
              <Field label={t('inventory.costPerBaseShort')}>
                <Input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={costPerBaseUnit}
                  onChange={(event) => setCostPerBaseUnit(event.target.value)}
                />
              </Field>
            </div>
          ) : null}

          <Field label={t('inventory.notes')}>
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t('inventory.notesPlaceholder')}
            />
          </Field>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('inventory.applyAdjustment')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function BatchEditDialog({
  batch,
  onOpenChange,
  onSaved,
}: {
  batch: Batch | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [batchNumber, setBatchNumber] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [cost, setCost] = useState('')

  useEffect(() => {
    if (!batch) return
    setBatchNumber(batch.batchNumber ?? '')
    setExpiryDate(batch.expiryDate ? batch.expiryDate.slice(0, 10) : '')
    setCost(batch.costPerBaseUnit !== null ? String(batch.costPerBaseUnit) : '')
  }, [batch])

  const mutation = useMutation({
    mutationFn: () =>
      api.patch(`/inventory/batches/${batch?.id}`, {
        batchNumber: batchNumber.trim() || null,
        expiryDate: expiryDate || null,
        costPerBaseUnit: cost === '' ? null : Number(cost),
      }),
    onSuccess: () => {
      toast.success(t('inventory.batchUpdated'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={Boolean(batch)} onOpenChange={onOpenChange}>
      <DialogContent title={t('inventory.editBatchTitle', { name: batch?.productName ?? '' })}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('inventory.batchNumber')}>
            <Input value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('inventory.expiryDate')}>
              <Input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
            </Field>
            <Field label={t('inventory.costPerBaseUnit')}>
              <Input
                type="number"
                min="0"
                step="0.0001"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('inventory.saveBatch')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
