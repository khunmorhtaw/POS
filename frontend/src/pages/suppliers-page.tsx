import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search, Trash2, Truck } from 'lucide-react'
import { useT } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Textarea } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { formatDate } from '../lib/format'
import type { Paginated, Supplier } from '../lib/types'

export function SuppliersPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)

  const suppliers = useQuery({
    queryKey: ['suppliers', page, search],
    queryFn: () =>
      api.get<Paginated<Supplier>>(
        `/suppliers${toQuery({ page, limit: 15, search: search || undefined })}`,
      ),
  })

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/suppliers/${id}`),
    onSuccess: () => {
      toast.success(t('suppliers.deleted'))
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div>
      <PageHeader
        title={t('suppliers.title')}
        description={t('suppliers.description')}
        actions={
          <Button
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus className="h-4 w-4" /> {t('suppliers.new')}
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('suppliers.searchPlaceholder')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
        </div>
        {suppliers.isLoading ? (
          <LoadingBlock />
        ) : suppliers.data?.data.length === 0 ? (
          <EmptyState
            icon={<Truck className="h-7 w-7" />}
            title={t('suppliers.none')}
            description={t('suppliers.noneDesc')}
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('suppliers.supplier')}</TH>
                  <TH>{t('suppliers.phone')}</TH>
                  <TH>{t('suppliers.address')}</TH>
                  <TH className="text-right">{t('suppliers.purchases')}</TH>
                  <TH>{t('suppliers.added')}</TH>
                  <TH className="text-right">{t('suppliers.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {suppliers.data?.data.map((supplier) => (
                  <TR key={supplier.id}>
                    <TD className="font-medium text-slate-900">{supplier.name}</TD>
                    <TD>{supplier.phone || '—'}</TD>
                    <TD className="max-w-64 truncate">{supplier.address || '—'}</TD>
                    <TD className="text-right">{supplier.purchaseCount ?? 0}</TD>
                    <TD>{formatDate(supplier.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setEditing(supplier)
                            setOpen(true)
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            if (window.confirm(t('suppliers.deleteConfirm'))) remove.mutate(supplier.id)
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
        {suppliers.data?.meta ? (
          <Pagination
            page={suppliers.data.meta.page}
            totalPages={suppliers.data.meta.totalPages}
            total={suppliers.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <SupplierDialog
        open={open}
        supplier={editing}
        onOpenChange={setOpen}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['suppliers'] })
          setOpen(false)
          setEditing(null)
        }}
      />
    </div>
  )
}

function SupplierDialog({
  open,
  supplier,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  supplier: Supplier | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')

  useEffect(() => {
    if (!open) return
    setName(supplier?.name ?? '')
    setPhone(supplier?.phone ?? '')
    setAddress(supplier?.address ?? '')
  }, [open, supplier])

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
      }
      return supplier ? api.patch(`/suppliers/${supplier.id}`, payload) : api.post('/suppliers', payload)
    },
    onSuccess: () => {
      toast.success(t('suppliers.saved'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={supplier ? t('suppliers.editTitle') : t('suppliers.newTitle')}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('common.name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field label={t('suppliers.phone')}>
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label={t('suppliers.address')}>
            <Textarea value={address} onChange={(event) => setAddress(event.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('suppliers.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
