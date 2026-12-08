import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { useT } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import type { Customer, Paginated } from '../lib/types'

export function CustomersPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)

  const customers = useQuery({
    queryKey: ['customers', page, search],
    queryFn: () =>
      api.get<Paginated<Customer>>(
        `/customers${toQuery({ page, limit: 15, search: search || undefined })}`,
      ),
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/customers/${id}`),
    onSuccess: () => {
      toast.success(t('customers.deleted'))
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div>
      <PageHeader
        title={t('customers.title')}
        description={t('customers.description')}
        actions={
          <Button
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus className="h-4 w-4" /> {t('customers.new')}
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('customers.searchPlaceholder')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
        </div>
        {customers.isLoading ? (
          <LoadingBlock />
        ) : customers.data?.data.length === 0 ? (
          <EmptyState
            icon={<Users className="h-7 w-7" />}
            title={t('customers.none')}
            description={t('customers.noneDesc')}
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('customers.name')}</TH>
                  <TH>{t('customers.phone')}</TH>
                  <TH className="text-right">{t('customers.sales')}</TH>
                  <TH className="text-right">{t('customers.totalSpent')}</TH>
                  <TH>{t('customers.added')}</TH>
                  <TH className="text-right">{t('customers.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {customers.data?.data.map((customer) => (
                  <TR key={customer.id}>
                    <TD className="font-medium text-slate-900">{customer.name || t('common.walkInShort')}</TD>
                    <TD>{customer.phone || '—'}</TD>
                    <TD className="text-right">{customer.saleCount ?? 0}</TD>
                    <TD className="text-right">{formatMoney(customer.totalSpent ?? 0)}</TD>
                    <TD>{formatDate(customer.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setEditing(customer)
                            setOpen(true)
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            if (window.confirm(t('customers.deleteConfirm'))) remove.mutate(customer.id)
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
        {customers.data?.meta ? (
          <Pagination
            page={customers.data.meta.page}
            totalPages={customers.data.meta.totalPages}
            total={customers.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <CustomerDialog
        open={open}
        customer={editing}
        onOpenChange={setOpen}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['customers'] })
          setOpen(false)
          setEditing(null)
        }}
      />
    </div>
  )
}

function CustomerDialog({
  open,
  customer,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  customer: Customer | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')

  useEffect(() => {
    if (!open) return
    setName(customer?.name ?? '')
    setPhone(customer?.phone ?? '')
  }, [open, customer])

  const mutation = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim() || null, phone: phone.trim() || null }
      return customer ? api.patch(`/customers/${customer.id}`, payload) : api.post('/customers', payload)
    },
    onSuccess: () => {
      toast.success(t('customers.saved'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={customer ? t('customers.editTitle') : t('customers.newTitle')}
        description={t('customers.editDesc')}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('customers.name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label={t('customers.phone')}>
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('customers.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
