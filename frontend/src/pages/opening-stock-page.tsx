import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, CheckCircle2, Eye, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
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
import type { OpeningStockSession, Paginated, Product } from '../lib/types'

const statusTone: Record<string, 'slate' | 'amber' | 'emerald' | 'red'> = {
  draft: 'amber',
  posted: 'emerald',
  reversed: 'red',
  cancelled: 'slate',
}

export function OpeningStockPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const sessions = useQuery({
    queryKey: ['opening-stock', page, search, status],
    queryFn: () =>
      api.get<Paginated<OpeningStockSession>>(
        `/opening-stock${toQuery({ page, limit: 15, search: search || undefined, status: status || undefined })}`,
      ),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['opening-stock'] })
    void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }

  return (
    <div>
      <PageHeader
        title={t('openingStock.title')}
        description={t('openingStock.description')}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> {t('openingStock.newSession')}
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_190px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('openingStock.searchPlaceholder')}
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
            <option value="">{t('common.allStatuses')}</option>
            <option value="draft">{t('status.draft')}</option>
            <option value="posted">{t('status.posted')}</option>
            <option value="reversed">{t('status.reversed')}</option>
            <option value="cancelled">{t('status.cancelled')}</option>
          </Select>
        </div>

        {sessions.isLoading ? (
          <LoadingBlock />
        ) : sessions.data?.data.length === 0 ? (
          <EmptyState title={t('openingStock.none')} description={t('openingStock.noneDesc')} />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('openingStock.reference')}</TH>
                  <TH>{t('openingStock.stockDate')}</TH>
                  <TH>{t('openingStock.status')}</TH>
                  <TH className="text-right">{t('openingStock.items')}</TH>
                  <TH className="text-right">{t('openingStock.baseQty')}</TH>
                  <TH>{t('openingStock.createdBy')}</TH>
                  <TH>{t('openingStock.created')}</TH>
                  <TH className="text-right">{t('openingStock.action')}</TH>
                </TR>
              </THead>
              <TBody>
                {sessions.data?.data.map((session) => (
                  <TR key={session.id}>
                    <TD className="font-medium text-slate-900">{session.referenceNumber}</TD>
                    <TD>{formatDate(session.stockDate)}</TD>
                    <TD>
                      <Badge tone={statusTone[session.status] ?? 'slate'}>{t('status.' + session.status)}</Badge>
                    </TD>
                    <TD className="text-right">{session.itemCount ?? session.items?.length ?? 0}</TD>
                    <TD className="text-right">{formatNumber(session.totalBaseQuantity ?? 0)}</TD>
                    <TD>{session.createdByName || '—'}</TD>
                    <TD className="text-xs">{formatDateTime(session.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end">
                        <Button size="sm" variant="outline" onClick={() => setSelectedId(session.id)}>
                          <Eye className="h-4 w-4" /> {t('openingStock.view')}
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}

        {sessions.data?.meta ? (
          <Pagination
            page={sessions.data.meta.page}
            totalPages={sessions.data.meta.totalPages}
            total={sessions.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <CreateSessionDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => {
          setCreateOpen(false)
          refresh()
          setSelectedId(id)
        }}
      />

      {selectedId ? (
        <SessionDialog
          id={selectedId}
          onOpenChange={(open) => !open && setSelectedId(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  )
}

function CreateSessionDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (id: string) => void
}) {
  const t = useT()
  const today = new Date().toISOString().slice(0, 10)
  const [stockDate, setStockDate] = useState(today)
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (open) {
      setStockDate(today)
      setNotes('')
    }
  }, [open, today])

  const mutation = useMutation({
    mutationFn: () =>
      api.post<OpeningStockSession>('/opening-stock', { stockDate, notes: notes.trim() || undefined }),
    onSuccess: (session) => {
      toast.success(t('openingStock.sessionCreated', { ref: session.referenceNumber }))
      onCreated(session.id)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('openingStock.createTitle')}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('openingStock.stockDate')}>
            <Input type="date" value={stockDate} onChange={(event) => setStockDate(event.target.value)} required />
          </Field>
          <Field label={t('openingStock.notes')}>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.creating') : t('openingStock.createSession')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SessionDialog({
  id,
  onOpenChange,
  onChanged,
}: {
  id: string
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [reverseOpen, setReverseOpen] = useState(false)

  const detail = useQuery({
    queryKey: ['opening-stock', 'detail', id],
    queryFn: () => api.get<OpeningStockSession>(`/opening-stock/${id}`),
  })

  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ['opening-stock'] })
    onChanged()
  }

  const post = useMutation({
    mutationFn: () => api.post(`/opening-stock/${id}/post`),
    onSuccess: () => {
      toast.success(t('openingStock.posted'))
      reload()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: () => api.delete(`/opening-stock/${id}`),
    onSuccess: () => {
      toast.success(t('openingStock.sessionDeleted'))
      reload()
      onOpenChange(false)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const removeItem = useMutation({
    mutationFn: (itemId: string) => api.delete(`/opening-stock/${id}/items/${itemId}`),
    onSuccess: () => {
      toast.success(t('openingStock.itemRemoved'))
      reload()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const session = detail.data
  const isDraft = session?.status === 'draft'

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        title={session ? `${t('openingStock.openingStock')} · ${session.referenceNumber}` : t('openingStock.openingStock')}
        description={
          session
            ? t('openingStock.sessionSubtitle', {
                date: formatDate(session.stockDate),
                status: t('status.' + session.status),
                name: session.createdByName || t('common.unknown'),
              })
            : undefined
        }
        className="max-w-4xl"
      >
        {detail.isLoading || !session ? (
          <LoadingBlock />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">{t('openingStock.items')}</p>
                <p className="mt-1 text-lg font-semibold">{session.items?.length ?? 0}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">{t('openingStock.baseQuantity')}</p>
                <p className="mt-1 text-lg font-semibold">{formatNumber(session.totals?.baseQuantity ?? 0)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs text-slate-500">{t('openingStock.costValue')}</p>
                <p className="mt-1 text-lg font-semibold">{formatMoney(session.totals?.costValue ?? 0)}</p>
              </div>
            </div>

            {session.reversalReason ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {t('openingStock.reversedNotice', {
                  date: session.reversedAt ? formatDateTime(session.reversedAt) : '',
                  name: session.reversedByName || t('common.unknown'),
                  reason: session.reversalReason,
                })}
              </div>
            ) : null}

            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
              {session.items && session.items.length > 0 ? (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2">{t('openingStock.product')}</th>
                      <th className="px-3 py-2">{t('openingStock.batchExpiry')}</th>
                      <th className="px-3 py-2 text-right">{t('openingStock.qty')}</th>
                      <th className="px-3 py-2 text-right">{t('openingStock.baseQtyCol')}</th>
                      <th className="px-3 py-2 text-right">{t('openingStock.costValueCol')}</th>
                      {isDraft ? <th className="px-3 py-2" /> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {session.items.map((item) => (
                      <tr key={item.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-medium">{item.productName}</td>
                        <td className="px-3 py-2">
                          {item.batchNumber || t('common.noBatch')} · {formatDate(item.expiryDate)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatNumber(item.quantity)} {item.unitName}
                        </td>
                        <td className="px-3 py-2 text-right">{formatNumber(item.baseQuantity)}</td>
                        <td className="px-3 py-2 text-right">{formatMoney(item.costValue)}</td>
                        {isDraft ? (
                          <td className="px-3 py-2 text-right">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => removeItem.mutate(item.id)}
                              title={t('openingStock.removeItem')}
                            >
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  {t('openingStock.noItems')}
                </div>
              )}
            </div>

            {isDraft ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" /> {t('openingStock.addItem')}
                </Button>
                <Button onClick={() => post.mutate()} disabled={post.isPending || !session.items?.length}>
                  <CheckCircle2 className="h-4 w-4" /> {t('openingStock.postSession')}
                </Button>
                <Button
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => {
                    if (window.confirm(t('openingStock.deleteDraftConfirm'))) remove.mutate()
                  }}
                >
                  <Trash2 className="h-4 w-4" /> {t('openingStock.deleteDraft')}
                </Button>
              </div>
            ) : session.status === 'posted' ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setReverseOpen(true)}>
                  <RotateCcw className="h-4 w-4" /> {t('openingStock.reverseSession')}
                </Button>
              </div>
            ) : null}

            {session.status === 'posted' ? (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Archive className="h-4 w-4" />{' '}
                {t('openingStock.postedAt', {
                  date: formatDateTime(session.postedAt),
                  by: session.postedByName ? ` by ${session.postedByName}` : '',
                })}
              </p>
            ) : null}
          </div>
        )}
      </DialogContent>

      {addOpen ? (
        <AddItemDialog
          sessionId={id}
          onClose={() => setAddOpen(false)}
          onAdded={() => {
            setAddOpen(false)
            reload()
          }}
        />
      ) : null}

      <ReverseDialog
        open={reverseOpen}
        sessionId={id}
        onClose={() => setReverseOpen(false)}
        onDone={() => {
          setReverseOpen(false)
          reload()
        }}
      />
    </Dialog>
  )
}

function AddItemDialog({
  sessionId,
  onClose,
  onAdded,
}: {
  sessionId: string
  onClose: () => void
  onAdded: () => void
}) {
  const t = useT()
  const [productId, setProductId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [batchNumber, setBatchNumber] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [cost, setCost] = useState('')

  const products = useQuery({
    queryKey: ['opening-products'],
    queryFn: () => api.get<Paginated<Product>>('/products?limit=200'),
  })
  const product = products.data?.data.find((item) => item.id === productId)

  useEffect(() => {
    const base = product?.units.find((unit) => unit.isBaseUnit)
    setUnitId(base?.id ?? '')
  }, [product])

  const mutation = useMutation({
    mutationFn: () =>
      api.post(`/opening-stock/${sessionId}/items`, {
        productId,
        unitId,
        quantity: Number(quantity),
        batchNumber: batchNumber.trim() || undefined,
        expiryDate: expiryDate || undefined,
        costPerBaseUnit: cost === '' ? undefined : Number(cost),
      }),
    onSuccess: () => {
      toast.success(t('openingStock.itemAdded'))
      onAdded()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t('openingStock.addItemTitle')}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('openingStock.product')}>
            <Select value={productId} onChange={(event) => setProductId(event.target.value)} required>
              <option value="">{t('openingStock.selectProduct')}</option>
              {products.data?.data.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </Field>

          {product ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('openingStock.unit')}>
                <Select value={unitId} onChange={(event) => setUnitId(event.target.value)} required>
                  {product.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name} (×{unit.factorToBase})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('openingStock.quantity')}>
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
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('openingStock.batchNumber')}>
              <Input value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} />
            </Field>
            <Field label={t('openingStock.expiryDate')}>
              <Input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} />
            </Field>
            <Field label={t('openingStock.costPerBase')}>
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
            <Button variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.adding') : t('openingStock.addItemButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ReverseDialog({
  open,
  sessionId,
  onClose,
  onDone,
}: {
  open: boolean
  sessionId: string
  onClose: () => void
  onDone: () => void
}) {
  const t = useT()
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (open) setReason('')
  }, [open])

  const mutation = useMutation({
    mutationFn: () => api.post(`/opening-stock/${sessionId}/reverse`, { reason: reason.trim() }),
    onSuccess: () => {
      toast.success(t('openingStock.reversed'))
      onDone()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent title={t('openingStock.reverseTitle')}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <p className="text-sm text-slate-600">
            {t('openingStock.reverseText')}
          </p>
          <Field label={t('openingStock.reason')}>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} required />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.reversing') : t('openingStock.reverseButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
