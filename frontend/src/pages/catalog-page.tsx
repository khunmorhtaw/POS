import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react'
import { useT } from '../lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Textarea } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader, Tabs } from '../components/ui/page'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage } from '../lib/api'
import { formatDate } from '../lib/format'
import type { Brand, Category } from '../lib/types'

type Tab = 'categories' | 'brands'

export function CatalogPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('categories')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Category | Brand | null>(null)
  const [open, setOpen] = useState(false)

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories'),
  })
  const brands = useQuery({
    queryKey: ['brands'],
    queryFn: () => api.get<Brand[]>('/brands'),
  })

  const items = useMemo(() => {
    const source = tab === 'categories' ? categories.data ?? [] : brands.data ?? []
    const term = search.trim().toLowerCase()
    return term ? source.filter((item) => item.name.toLowerCase().includes(term)) : source
  }, [tab, categories.data, brands.data, search])

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/${tab}/${id}`),
    onSuccess: () => {
      toast.success(t('catalog.deleted', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') }))
      void queryClient.invalidateQueries({ queryKey: [tab] })
      void queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div>
      <PageHeader
        title={t('catalog.title')}
        description={t('catalog.description')}
        actions={
          <Button
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus className="h-4 w-4" /> {t('catalog.new', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') })}
          </Button>
        }
      />

      <Tabs<Tab>
        tabs={[
          { value: 'categories', label: t('catalog.categories'), count: categories.data?.length },
          { value: 'brands', label: t('catalog.brands'), count: brands.data?.length },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value)
          setSearch('')
        }}
      />

      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('catalog.search', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') })}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        {categories.isLoading || brands.isLoading ? (
          <LoadingBlock />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('catalog.none', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') })}
            description={t('catalog.noneDesc', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') })}
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t(tab === 'categories' ? 'catalog.category' : 'catalog.brand')}</TH>
                  {tab === 'categories' ? <TH>{t('catalog.descriptionLabel')}</TH> : null}
                  <TH className="text-right">{t('catalog.products')}</TH>
                  <TH>{t('catalog.created')}</TH>
                  <TH className="text-right">{t('common.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {items.map((item) => (
                  <TR key={item.id}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          {tab === 'categories' ? <Boxes className="h-4 w-4" /> : <Tag className="h-4 w-4" />}
                        </div>
                        <span className="font-medium text-slate-900">{item.name}</span>
                      </div>
                    </TD>
                    {tab === 'categories' ? (
                      <TD>{(item as Category).description || '—'}</TD>
                    ) : null}
                    <TD className="text-right">{item.productCount ?? 0}</TD>
                    <TD className="text-xs">{formatDate(item.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t('catalog.edit')}
                          onClick={() => {
                            setEditing(item)
                            setOpen(true)
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t('catalog.delete')}
                          onClick={() => {
                            if (window.confirm(t('catalog.deleteConfirm', { name: item.name }))) deleteMutation.mutate(item.id)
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
      </Card>

      <CatalogDialog
        open={open}
        onOpenChange={setOpen}
        tab={tab}
        editing={editing}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: [tab] })
          void queryClient.invalidateQueries({ queryKey: ['products'] })
          setOpen(false)
          setEditing(null)
        }}
      />
    </div>
  )
}

function CatalogDialog({
  open,
  onOpenChange,
  tab,
  editing,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tab: Tab
  editing: Category | Brand | null
  onSaved: () => void
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (!open) return
    setName(editing?.name ?? '')
    setDescription(tab === 'categories' ? ((editing as Category | null)?.description ?? '') : '')
  }, [open, editing, tab])

  const mutation = useMutation({
    mutationFn: () => {
      const payload =
        tab === 'categories'
          ? { name: name.trim(), description: description.trim() || null }
          : { name: name.trim() }
      if (editing) return api.patch(`/${tab}/${editing.id}`, payload)
      return api.post(`/${tab}`, payload)
    },
    onSuccess: () => {
      toast.success(t('catalog.saved', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') }))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t(editing ? 'catalog.editTitle' : 'catalog.newTitle', { type: t(tab === 'categories' ? 'catalog.category' : 'catalog.brand') })}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('catalog.name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          {tab === 'categories' ? (
            <Field label={t('catalog.descriptionLabel')}>
              <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
            </Field>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
