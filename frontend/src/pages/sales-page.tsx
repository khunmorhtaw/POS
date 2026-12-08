import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Printer, ReceiptText, RotateCcw, Search, XCircle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge, statusTone } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Select, Textarea } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination as PaginationBar } from '../components/ui/pagination'
import { Table, TBody, TD, TH, THead, TR, TableWrap } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDateTime, formatMoney, formatNumber } from '../lib/format'
import { useT } from '../lib/i18n'
import type { Paginated, SaleDetail, SaleListItem } from '../lib/types'

export function SalesPage() {
  const t = useT()
  const { hasRole } = useAuth()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [action, setAction] = useState<{ type: 'void' | 'refund'; sale: SaleDetail } | null>(null)
  const [reason, setReason] = useState('')

  const query = useQuery({
    queryKey: ['sales', page, search, status],
    queryFn: () =>
      api.get<Paginated<SaleListItem>>(
        `/sales${toQuery({ page, limit: 15, search: search || undefined, status: status || undefined })}`,
      ),
  })

  const detailQuery = useQuery({
    queryKey: ['sale', selected],
    queryFn: () => api.get<SaleDetail>(`/sales/${selected}`),
    enabled: Boolean(selected),
  })

  const actionMutation = useMutation({
    mutationFn: () =>
      api.post<SaleDetail>(`/sales/${action?.sale.id}/${action?.type}`, { reason: reason.trim() || undefined }),
    onSuccess: (sale) => {
      toast.success(t('sales.saleStatus', { status: t('status.' + sale.status) }))
      setAction(null)
      setReason('')
      setSelected(sale.id)
      void queryClient.invalidateQueries({ queryKey: ['sales'] })
      void queryClient.invalidateQueries({ queryKey: ['sale', sale.id] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['inventory'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const canReverse = hasRole('owner', 'manager', 'pharmacist')

  return (
    <div>
      <PageHeader
        title={t('sales.title')}
        description={t('sales.description')}
        actions={
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ReceiptText className="h-4 w-4" /> {t('sales.count', { count: query.data?.meta.total ?? 0 })}
          </div>
        }
      />

      <Card className="mb-4">
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_180px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('sales.searchPlaceholder')}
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
            <option value="">{t('sales.allStatuses')}</option>
            <option value="completed">{t('status.completed')}</option>
            <option value="voided">{t('status.voided')}</option>
            <option value="refunded">{t('status.refunded')}</option>
          </Select>
        </div>
      </Card>

      <Card>
        {query.isLoading ? (
          <LoadingBlock label={t('sales.loading')} />
        ) : query.data?.data.length === 0 ? (
          <EmptyState title={t('sales.none')} description={t('sales.noneDesc')} />
        ) : (
          <>
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>{t('sales.sale')}</TH>
                    <TH>{t('common.customer')}</TH>
                    <TH>{t('sales.cashier')}</TH>
                    <TH>{t('sales.items')}</TH>
                    <TH>{t('common.status')}</TH>
                    <TH className="text-right">{t('common.total')}</TH>
                    <TH>{t('sales.created')}</TH>
                    <TH className="text-right">{t('common.actions')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {query.data?.data.map((sale) => (
                    <TR key={sale.id}>
                      <TD>
                        <span className="font-medium text-slate-900">{sale.saleNumber}</span>
                      </TD>
                      <TD>{sale.customerName || t('common.walkInShort')}</TD>
                      <TD>{sale.createdByName || '—'}</TD>
                      <TD>{sale.itemCount}</TD>
                      <TD>
                        <Badge tone={statusTone(sale.status)}>{t('status.' + sale.status)}</Badge>
                      </TD>
                      <TD className="text-right font-medium text-slate-900">{formatMoney(sale.totalAmount)}</TD>
                      <TD className="whitespace-nowrap text-xs">{formatDateTime(sale.createdAt)}</TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => setSelected(sale.id)} title={t('common.view')}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          {canReverse && sale.status === 'completed' ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              title={t('sales.voidAction')}
                              onClick={() => {
                                setSelected(sale.id)
                                void detailQuery.refetch()
                                setAction({ type: 'void', sale: { ...sale, items: [], payments: [], totals: { cogs: 0, grossProfit: 0, paidAmount: 0 }, updatedAt: sale.createdAt, voidedBy: null, voidedByName: null } })
                              }}
                            >
                              <XCircle className="h-4 w-4 text-red-500" />
                            </Button>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            <PaginationBar
              page={query.data?.meta.page ?? 1}
              totalPages={query.data?.meta.totalPages ?? 1}
              total={query.data?.meta.total ?? 0}
              onPage={setPage}
            />
          </>
        )}
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent
          title={detailQuery.data?.saleNumber ?? t('sales.saleDetail')}
          description={detailQuery.data ? formatDateTime(detailQuery.data.createdAt) : undefined}
          wide
        >
          {detailQuery.isLoading || !detailQuery.data ? (
            <LoadingBlock />
          ) : (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                {[
                  [t('common.status'), t('status.' + detailQuery.data.status)],
                  [t('common.subtotal'), formatMoney(detailQuery.data.subtotal)],
                  [t('common.discount'), formatMoney(detailQuery.data.discountAmount)],
                  [t('common.total'), formatMoney(detailQuery.data.totalAmount)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-slate-200 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">{value}</p>
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('sales.items')}</p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detailQuery.data.items.map((item) => (
                    <div key={item.id} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{item.productName}</p>
                          <p className="text-xs text-slate-500">
                            {formatNumber(item.quantity)} {item.unitName} · {formatMoney(item.unitPrice)}{' '}
                            {t('sales.each')}
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-slate-900">{formatMoney(item.lineTotal)}</p>
                      </div>
                      {item.allocations.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {item.allocations.map((allocation) => (
                            <span
                              key={allocation.batchId}
                              className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500"
                            >
                              {allocation.batchNumber || t('common.noBatch')} · {formatNumber(allocation.baseQuantity)}{' '}
                              {t('sales.base')}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payments</p>
                  <div className="space-y-1.5">
                    {detailQuery.data.payments.length === 0 ? (
                      <p className="text-sm text-slate-500">{t('sales.noPayments')}</p>
                    ) : (
                      detailQuery.data.payments.map((payment) => (
                        <div key={payment.id} className="flex justify-between text-sm">
                          <span className="text-slate-600">
                            {t('payments.' + payment.paymentMethod)}
                            {payment.referenceNumber ? ` · ${payment.referenceNumber}` : ''}
                          </span>
                          <span className="font-medium text-slate-900">{formatMoney(payment.amount)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('sales.profit')}</p>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">{t('sales.costOfGoods')}</span>
                      <span>{formatMoney(detailQuery.data.totals.cogs)}</span>
                    </div>
                    <div className="flex justify-between font-medium">
                      <span className="text-slate-600">{t('sales.grossProfit')}</span>
                      <span className="text-emerald-700">{formatMoney(detailQuery.data.totals.grossProfit)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {detailQuery.data.status !== 'completed' ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {t('sales.reversedOn', {
                    status: t('status.' + detailQuery.data.status),
                    by: detailQuery.data.voidedByName
                      ? t('sales.by', { name: detailQuery.data.voidedByName })
                      : '',
                    date: formatDateTime(detailQuery.data.voidedAt),
                  })}
                </div>
              ) : null}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> {t('common.print')}
            </Button>
            {canReverse && detailQuery.data?.status === 'completed' ? (
              <>
                <Button variant="outline" onClick={() => setAction({ type: 'refund', sale: detailQuery.data! })}>
                  <RotateCcw className="h-4 w-4" /> {t('sales.refund')}
                </Button>
                <Button variant="danger" onClick={() => setAction({ type: 'void', sale: detailQuery.data! })}>
                  <XCircle className="h-4 w-4" /> {t('sales.void')}
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(action)} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent
          title={action?.type === 'void' ? t('sales.voidTitle') : t('sales.refundTitle')}
          description={t('sales.reverseDesc')}
        >
          <Field label={t('common.reason')} hint={t('sales.reasonHint')}>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('sales.reasonPlaceholder')}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={action?.type === 'void' ? 'danger' : 'primary'}
              disabled={actionMutation.isPending}
              onClick={() => actionMutation.mutate()}
            >
              {actionMutation.isPending
                ? t('sales.reversing')
                : action?.type === 'void'
                  ? t('sales.voidSale')
                  : t('sales.refundSale')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
