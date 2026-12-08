import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, PackageCheck, Plus, Search, Send, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Select, Textarea } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Paginated, Product, Purchase, Supplier } from '../lib/types'

const statusTone: Record<string, 'slate' | 'amber' | 'emerald' | 'red'> = {
  draft: 'slate',
  pending: 'amber',
  partially_received: 'amber',
  received: 'emerald',
  cancelled: 'red',
}

type DraftLine = {
  key: number
  productId: string
  unitId: string
  quantityOrdered: string
  costPrice: string
  sellingPrice: string
}

let lineKey = 0
const blankLine = (): DraftLine => ({
  key: ++lineKey,
  productId: '',
  unitId: '',
  quantityOrdered: '1',
  costPrice: '',
  sellingPrice: '',
})

export function PurchasesPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const purchases = useQuery({
    queryKey: ['purchases', page, search, status],
    queryFn: () =>
      api.get<Paginated<Purchase>>(
        `/purchases${toQuery({ page, limit: 15, search: search || undefined, status: status || undefined })}`,
      ),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['purchases'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
  }

  return (
    <div>
      <PageHeader
        title={t('purchases.title')}
        description={t('purchases.description')}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> {t('purchases.new')}
          </Button>
        }
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('purchases.searchPlaceholder')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('purchases.allStatuses')}</option>
            <option value="draft">{t('status.draft')}</option>
            <option value="pending">{t('status.pending')}</option>
            <option value="partially_received">{t('status.partially_received')}</option>
            <option value="received">{t('status.received')}</option>
            <option value="cancelled">{t('status.cancelled')}</option>
          </Select>
        </div>

        {purchases.isLoading ? (
          <LoadingBlock />
        ) : purchases.data?.data.length === 0 ? (
          <EmptyState
            icon={<PackageCheck className="h-7 w-7" />}
            title={t('purchases.none')}
            description={t('purchases.noneDesc')}
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('purchases.poNumber')}</TH>
                  <TH>{t('purchases.supplier')}</TH>
                  <TH>{t('purchases.date')}</TH>
                  <TH>{t('purchases.status')}</TH>
                  <TH className="text-right">{t('purchases.items')}</TH>
                  <TH className="text-right">{t('purchases.orderedValue')}</TH>
                  <TH className="text-right">{t('purchases.receipts')}</TH>
                  <TH className="text-right">{t('purchases.action')}</TH>
                </TR>
              </THead>
              <TBody>
                {purchases.data?.data.map((purchase) => (
                  <TR key={purchase.id}>
                    <TD className="font-medium text-slate-900">{purchase.purchaseNumber}</TD>
                    <TD>{purchase.supplierName}</TD>
                    <TD>{formatDate(purchase.purchaseDate)}</TD>
                    <TD>
                      <Badge tone={statusTone[purchase.status] ?? 'slate'}>
                        {titleCase(purchase.status)}
                      </Badge>
                    </TD>
                    <TD className="text-right">{purchase.itemCount ?? 0}</TD>
                    <TD className="text-right">{formatMoney(purchase.orderedValue ?? 0)}</TD>
                    <TD className="text-right">{purchase.receiptCount ?? 0}</TD>
                    <TD>
                      <div className="flex justify-end">
                        <Button size="sm" variant="outline" onClick={() => setSelectedId(purchase.id)}>
                          <Eye className="h-4 w-4" /> View
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
        {purchases.data?.meta ? (
          <Pagination
            page={purchases.data.meta.page}
            totalPages={purchases.data.meta.totalPages}
            total={purchases.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <CreatePurchaseDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(purchase) => {
          setCreateOpen(false)
          refresh()
          setSelectedId(purchase.id)
        }}
      />

      {selectedId ? (
        <PurchaseDialog
          id={selectedId}
          onOpenChange={(open) => !open && setSelectedId(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  )
}

function CreatePurchaseDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (purchase: Purchase) => void
}) {
  const today = new Date().toISOString().slice(0, 10)
  const [supplierId, setSupplierId] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(today)
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([blankLine()])

  const suppliers = useQuery({
    queryKey: ['suppliers', 'all'],
    queryFn: () => api.get<Paginated<Supplier>>('/suppliers?limit=200'),
    enabled: open,
  })
  const products = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => api.get<Paginated<Product>>('/products?limit=200'),
    enabled: open,
  })

  useEffect(() => {
    if (!open) return
    setSupplierId('')
    setPurchaseDate(today)
    setNotes('')
    setLines([blankLine()])
  }, [open, today])

  const updateLine = (key: number, patch: Partial<DraftLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))

  const mutation = useMutation({
    mutationFn: () =>
      api.post<Purchase>('/purchases', {
        supplierId,
        purchaseDate,
        notes: notes.trim() || undefined,
        items: lines.map((line) => ({
          productId: line.productId,
          unitId: line.unitId,
          quantityOrdered: Number(line.quantityOrdered),
          costPrice: Number(line.costPrice),
          sellingPrice: line.sellingPrice === '' ? undefined : Number(line.sellingPrice),
        })),
      }),
    onSuccess: (purchase) => {
      toast.success(`Purchase order ${purchase.purchaseNumber} created`)
      onCreated(purchase)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const valid =
    supplierId &&
    lines.every((line) => line.productId && line.unitId && Number(line.quantityOrdered) > 0 && line.costPrice !== '')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New purchase order" className="max-w-4xl">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier">
              <Select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required>
                <option value="">Select supplier</option>
                {suppliers.data?.data.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Purchase date">
              <Input
                type="date"
                value={purchaseDate}
                onChange={(event) => setPurchaseDate(event.target.value)}
                required
              />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-700">Items</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setLines((l) => [...l, blankLine()])}>
                <Plus className="h-4 w-4" /> Add line
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((line) => {
                const product = products.data?.data.find((item) => item.id === line.productId)
                const purchaseUnits = product?.units.filter((unit) => unit.isPurchaseUnit) ?? []
                return (
                  <div key={line.key} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <Select
                        value={line.productId}
                        onChange={(event) => {
                          const next = products.data?.data.find((item) => item.id === event.target.value)
                          const unit = next?.units.find((item) => item.isPurchaseUnit) ?? next?.units[0]
                          updateLine(line.key, {
                            productId: event.target.value,
                            unitId: unit?.id ?? '',
                          })
                        }}
                        required
                      >
                        <option value="">Product</option>
                        {products.data?.data.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="sm:col-span-2">
                      <Select
                        value={line.unitId}
                        onChange={(event) => updateLine(line.key, { unitId: event.target.value })}
                        required
                      >
                        <option value="">Unit</option>
                        {purchaseUnits.map((unit) => (
                          <option key={unit.id} value={unit.id}>
                            {unit.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min="0.001"
                        step="0.001"
                        placeholder="Qty"
                        value={line.quantityOrdered}
                        onChange={(event) => updateLine(line.key, { quantityOrdered: event.target.value })}
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.0001"
                        placeholder="Cost / unit"
                        value={line.costPrice}
                        onChange={(event) => updateLine(line.key, { costPrice: event.target.value })}
                        required
                      />
                    </div>
                    <div className="flex items-center gap-2 sm:col-span-2">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={lines.length === 1}
                        onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <Field label="Notes">
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending || !valid}>
              {mutation.isPending ? 'Creating…' : 'Create draft'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PurchaseDialog({
  id,
  onOpenChange,
  onChanged,
}: {
  id: string
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}) {
  const queryClient = useQueryClient()
  const [receiveOpen, setReceiveOpen] = useState(false)

  const detail = useQuery({
    queryKey: ['purchases', 'detail', id],
    queryFn: () => api.get<Purchase>(`/purchases/${id}`),
  })

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ['purchases'] })
    onChanged()
  }

  const submit = useMutation({
    mutationFn: () => api.post(`/purchases/${id}/submit`),
    onSuccess: () => {
      toast.success('Purchase submitted')
      reload()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const cancel = useMutation({
    mutationFn: () => api.post(`/purchases/${id}/cancel`),
    onSuccess: () => {
      toast.success('Purchase cancelled')
      reload()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const purchase = detail.data

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        title={purchase ? `Purchase · ${purchase.purchaseNumber}` : 'Purchase'}
        description={
          purchase
            ? `${purchase.supplierName} · ${formatDate(purchase.purchaseDate)} · ${titleCase(purchase.status)}`
            : undefined
        }
        className="max-w-4xl"
      >
        {detail.isLoading || !purchase ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Ordered</th>
                    <th className="px-3 py-2 text-right">Received</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                    <th className="px-3 py-2 text-right">Cost / unit</th>
                    <th className="px-3 py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {purchase.items.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-medium">{item.productName}</td>
                      <td className="px-3 py-2 text-right">
                        {formatNumber(item.quantityOrdered)} {item.unitName}
                      </td>
                      <td className="px-3 py-2 text-right">{formatNumber(item.quantityReceived)}</td>
                      <td className="px-3 py-2 text-right">{formatNumber(item.quantityOutstanding)}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(item.costPrice)}</td>
                      <td className="px-3 py-2 text-right">{formatMoney(item.orderedValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {purchase.notes ? <p className="text-sm text-slate-600">Notes: {purchase.notes}</p> : null}

            {purchase.receipts.length > 0 ? (
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Goods receipts</p>
                <div className="space-y-1">
                  {purchase.receipts.map((receipt) => (
                    <div
                      key={receipt.id}
                      className="flex flex-wrap items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <span className="font-medium">{receipt.receiptNumber}</span>
                      <span className="text-slate-500">
                        {formatDateTime(receipt.receivedAt)} · {receipt.itemCount} items ·{' '}
                        {receipt.receivedByName || 'unknown'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {purchase.status === 'draft' ? (
                <Button onClick={() => submit.mutate()} disabled={submit.isPending}>
                  <Send className="h-4 w-4" /> Submit to supplier
                </Button>
              ) : null}
              {['pending', 'partially_received'].includes(purchase.status) &&
              purchase.items.some((item) => item.quantityOutstanding > 0) ? (
                <Button onClick={() => setReceiveOpen(true)}>
                  <PackageCheck className="h-4 w-4" /> Receive goods
                </Button>
              ) : null}
              {['draft', 'pending'].includes(purchase.status) && purchase.receipts.length === 0 ? (
                <Button
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => {
                    if (window.confirm('Cancel this purchase order?')) cancel.mutate()
                  }}
                >
                  <XCircle className="h-4 w-4" /> Cancel purchase
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </DialogContent>

      {receiveOpen && purchase ? (
        <ReceiveDialog
          purchase={purchase}
          onClose={() => setReceiveOpen(false)}
          onDone={() => {
            setReceiveOpen(false)
            reload()
          }}
        />
      ) : null}
    </Dialog>
  )
}

function ReceiveDialog({
  purchase,
  onClose,
  onDone,
}: {
  purchase: Purchase
  onClose: () => void
  onDone: () => void
}) {
  const outstanding = purchase.items.filter((item) => item.quantityOutstanding > 0)
  const [rows, setRows] = useState(
    outstanding.map((item) => ({
      purchaseItemId: item.id,
      quantityReceived: String(item.quantityOutstanding),
      batchNumber: purchase.purchaseNumber,
      expiryDate: '',
      costPerBaseUnit: '',
    })),
  )

  const updateRow = (id: string, patch: Partial<(typeof rows)[number]>) =>
    setRows((current) => current.map((row) => (row.purchaseItemId === id ? { ...row, ...patch } : row)))

  const mutation = useMutation({
    mutationFn: () =>
      api.post(`/purchases/${purchase.id}/receipts`, {
        items: rows.map((row) => ({
          purchaseItemId: row.purchaseItemId,
          quantityReceived: Number(row.quantityReceived),
          batchNumber: row.batchNumber.trim() || undefined,
          expiryDate: row.expiryDate || undefined,
          costPerBaseUnit: row.costPerBaseUnit === '' ? undefined : Number(row.costPerBaseUnit),
        })),
      }),
    onSuccess: () => {
      toast.success('Goods received and stock updated')
      onDone()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Receive goods · ${purchase.purchaseNumber}`} className="max-w-4xl">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <p className="text-sm text-slate-600">
            Enter received quantities. Each line creates or updates a batch; leave expiry blank only when the
            product has no expiry.
          </p>
          <div className="space-y-2">
            {outstanding.map((item) => {
              const row = rows.find((entry) => entry.purchaseItemId === item.id)
              if (!row) return null
              return (
                <div key={item.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-slate-900">{item.productName}</p>
                    <p className="text-xs text-slate-500">
                      Outstanding {formatNumber(item.quantityOutstanding)} {item.unitName}
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <Field label="Quantity">
                      <Input
                        type="number"
                        min="0.001"
                        max={item.quantityOutstanding}
                        step="0.001"
                        value={row.quantityReceived}
                        onChange={(event) => updateRow(item.id, { quantityReceived: event.target.value })}
                        required
                      />
                    </Field>
                    <Field label="Batch number">
                      <Input
                        value={row.batchNumber}
                        onChange={(event) => updateRow(item.id, { batchNumber: event.target.value })}
                      />
                    </Field>
                    <Field label="Expiry date">
                      <Input
                        type="date"
                        value={row.expiryDate}
                        onChange={(event) => updateRow(item.id, { expiryDate: event.target.value })}
                      />
                    </Field>
                    <Field label="Cost / base">
                      <Input
                        type="number"
                        min="0"
                        step="0.0001"
                        value={row.costPerBaseUnit}
                        onChange={(event) => updateRow(item.id, { costPerBaseUnit: event.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              )
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Receiving…' : 'Receive goods'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
