import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Package, Pencil, Plus, Search, Settings2, Trash2 } from 'lucide-react'
import { useT } from '../lib/i18n'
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
import { useAuth } from '../lib/auth'
import { formatNumber } from '../lib/format'
import type { Brand, Category, Paginated, Product } from '../lib/types'

type ProductType = Product['productType']

interface UnitDraft {
  id?: string
  name: string
  factorToBase: number
  isBaseUnit: boolean
  barcode: string
  sellingPrice: number
  isPurchaseUnit: boolean
  isSaleUnit: boolean
  isActive: boolean
}

interface ProductDraft {
  name: string
  categoryId: string
  brandId: string
  productType: ProductType
  manufacturer: string
  description: string
  reorderLevel: number
  genericName: string
  strength: string
  strengthUnit: string
  dosageForm: string
  units: UnitDraft[]
}

const emptyUnit = (isBase = false): UnitDraft => ({
  name: isBase ? 'Unit' : '',
  factorToBase: isBase ? 1 : 1,
  isBaseUnit: isBase,
  barcode: '',
  sellingPrice: 0,
  isPurchaseUnit: true,
  isSaleUnit: true,
  isActive: true,
})

const emptyProduct = (): ProductDraft => ({
  name: '',
  categoryId: '',
  brandId: '',
  productType: 'medicine',
  manufacturer: '',
  description: '',
  reorderLevel: 0,
  genericName: '',
  strength: '',
  strengthUnit: '',
  dosageForm: '',
  units: [emptyUnit(true)],
})

function toDraft(product: Product): ProductDraft {
  return {
    name: product.name,
    categoryId: product.categoryId,
    brandId: product.brandId ?? '',
    productType: product.productType,
    manufacturer: product.manufacturer ?? '',
    description: product.description ?? '',
    reorderLevel: product.reorderLevel,
    genericName: product.genericName ?? '',
    strength: product.strength ?? '',
    strengthUnit: product.strengthUnit ?? '',
    dosageForm: product.dosageForm ?? '',
    units: product.units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      factorToBase: unit.factorToBase,
      isBaseUnit: unit.isBaseUnit,
      barcode: unit.barcode ?? '',
      sellingPrice: unit.sellingPrice,
      isPurchaseUnit: unit.isPurchaseUnit,
      isSaleUnit: unit.isSaleUnit,
      isActive: unit.isActive,
    })),
  }
}

export function ProductsPage() {
  const t = useT()
  const { hasRole } = useAuth()
  const queryClient = useQueryClient()
  const canManage = hasRole('owner', 'manager', 'pharmacist')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [lowStock, setLowStock] = useState('')
  const [editing, setEditing] = useState<Product | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [unitProduct, setUnitProduct] = useState<Product | null>(null)

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories'),
  })
  const brands = useQuery({
    queryKey: ['brands'],
    queryFn: () => api.get<Brand[]>('/brands'),
  })
  const products = useQuery({
    queryKey: ['products', page, search, categoryId, lowStock],
    queryFn: () =>
      api.get<Paginated<Product>>(
        `/products${toQuery({
          page,
          limit: 15,
          search: search || undefined,
          categoryId: categoryId || undefined,
          lowStock: lowStock || undefined,
        })}`,
      ),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/products/${id}/status`, { isActive }),
    onSuccess: () => {
      toast.success(t('products.statusUpdated'))
      void queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div>
      <PageHeader
        title={t('products.title')}
        description={t('products.description')}
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus className="h-4 w-4" /> {t('products.new')}
            </Button>
          ) : null
        }
      />

      <Card className="mb-4">
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_190px_160px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('products.searchPlaceholder')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
          <Select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('products.allCategories')}</option>
            {categories.data?.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            value={lowStock}
            onChange={(event) => {
              setLowStock(event.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('products.allStock')}</option>
            <option value="true">{t('products.lowStockOnly')}</option>
          </Select>
        </div>
      </Card>

      <Card>
        {products.isLoading ? (
          <LoadingBlock label={t('products.loading')} />
        ) : products.data?.data.length === 0 ? (
          <EmptyState title={t('products.none')} description={t('products.noneDesc')} />
        ) : (
          <>
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>{t('products.product')}</TH>
                    <TH>{t('products.category')}</TH>
                    <TH>{t('common.type')}</TH>
                    <TH className="text-right">{t('products.stock')}</TH>
                    <TH className="text-right">{t('products.reorder')}</TH>
                    <TH>{t('products.status')}</TH>
                    <TH className="text-right">{t('common.actions')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {products.data?.data.map((product) => (
                    <TR key={product.id}>
                      <TD>
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                            <Package className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">{product.name}</p>
                            <p className="text-xs text-slate-500">
                              {product.genericName || product.manufacturer || '—'}
                              {product.strength ? ` · ${product.strength}${product.strengthUnit ?? ''}` : ''}
                            </p>
                          </div>
                        </div>
                      </TD>
                      <TD>{product.categoryName}</TD>
                      <TD className="capitalize">{product.productType === 'medical_device' ? t('products.medicalDevice') : t(`products.${product.productType}` as const)}</TD>
                      <TD className="text-right font-medium">
                        <span className={product.stockQuantity < product.reorderLevel ? 'text-amber-700' : 'text-slate-900'}>
                          {formatNumber(product.stockQuantity)}
                        </span>
                        <span className="ml-1 text-xs text-slate-400">
                          {product.units.find((unit) => unit.isBaseUnit)?.name}
                        </span>
                      </TD>
                      <TD className="text-right">{formatNumber(product.reorderLevel, 0)}</TD>
                      <TD>
                        <Badge tone={product.isActive ? 'emerald' : 'slate'}>
                          {product.isActive ? t('products.active') : t('products.inactive')}
                        </Badge>
                      </TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          {canManage ? (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                title={t('products.editProduct')}
                                onClick={() => {
                                  setEditing(product)
                                  setFormOpen(true)
                                }}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                title={t('products.manageUnits')}
                                onClick={() => setUnitProduct(product)}
                              >
                                <Settings2 className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                title={product.isActive ? t('products.archive') : t('products.restore')}
                                onClick={() =>
                                  statusMutation.mutate({ id: product.id, isActive: !product.isActive })
                                }
                              >
                                <Archive className="h-4 w-4" />
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            <Pagination
              page={products.data?.meta.page ?? 1}
              totalPages={products.data?.meta.totalPages ?? 1}
              total={products.data?.meta.total ?? 0}
              onPage={setPage}
            />
          </>
        )}
      </Card>

      <ProductFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        product={editing}
        categories={categories.data ?? []}
        brands={brands.data ?? []}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['products'] })
          setFormOpen(false)
          setEditing(null)
        }}
      />

      <UnitDialog
        product={unitProduct}
        onOpenChange={(open) => !open && setUnitProduct(null)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['products'] })
          setUnitProduct(null)
        }}
      />
    </div>
  )
}

function ProductFormDialog({
  open,
  onOpenChange,
  product,
  categories,
  brands,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  product: Product | null
  categories: Category[]
  brands: Brand[]
  onSaved: () => void
}) {
  const t = useT()
  const [draft, setDraft] = useState<ProductDraft>(emptyProduct())

  useEffect(() => {
    if (!open) return
    setDraft(product ? toDraft(product) : emptyProduct())
  }, [open, product])

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: draft.name.trim(),
        categoryId: draft.categoryId,
        brandId: draft.brandId || null,
        productType: draft.productType,
        manufacturer: draft.manufacturer.trim() || null,
        description: draft.description.trim() || null,
        reorderLevel: draft.reorderLevel,
        medicineDetails:
          draft.productType === 'medicine'
            ? {
                genericName: draft.genericName.trim() || null,
                strength: draft.strength.trim() || null,
                strengthUnit: draft.strengthUnit.trim() || null,
                dosageForm: draft.dosageForm.trim() || null,
              }
            : undefined,
      }
      if (product) return api.patch(`/products/${product.id}`, payload)
      return api.post('/products', {
        ...payload,
        units: draft.units.map((unit) => ({
          name: unit.name.trim(),
          factorToBase: unit.factorToBase,
          isBaseUnit: unit.isBaseUnit,
          barcode: unit.barcode.trim() || null,
          sellingPrice: unit.sellingPrice,
          isPurchaseUnit: unit.isPurchaseUnit,
          isSaleUnit: unit.isSaleUnit,
        })),
      })
    },
    onSuccess: () => {
      toast.success(product ? t('products.updated') : t('products.created'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const updateUnit = (index: number, patch: Partial<UnitDraft>) => {
    setDraft((current) => ({
      ...current,
      units: current.units.map((unit, unitIndex) => (unitIndex === index ? { ...unit, ...patch } : unit)),
    }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={product ? t('products.editTitle') : t('products.newTitle')}
        description={product ? t('products.editDesc') : t('products.newDesc')}
        wide
      >
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            if (!product && draft.units.filter((unit) => unit.isBaseUnit).length !== 1) {
              toast.error(t('products.chooseBase'))
              return
            }
            mutation.mutate()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('products.name')}>
              <Input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                required
              />
            </Field>
            <Field label={t('products.category')}>
              <Select
                value={draft.categoryId}
                onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}
                required
              >
                <option value="">{t('common.selectCategory')}</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('products.brand')}>
              <Select
                value={draft.brandId}
                onChange={(event) => setDraft({ ...draft, brandId: event.target.value })}
              >
                <option value="">{t('products.noBrand')}</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('products.productType')}>
              <Select
                value={draft.productType}
                onChange={(event) => setDraft({ ...draft, productType: event.target.value as ProductType })}
              >
                <option value="medicine">{t('products.medicine')}</option>
                <option value="supplement">{t('products.supplement')}</option>
                <option value="medical_device">{t('products.medicalDevice')}</option>
                <option value="general">{t('products.general')}</option>
              </Select>
            </Field>
            <Field label={t('products.manufacturer')}>
              <Input
                value={draft.manufacturer}
                onChange={(event) => setDraft({ ...draft, manufacturer: event.target.value })}
              />
            </Field>
            <Field label={t('products.reorderLevel')} hint={t('products.reorderHint')}>
              <Input
                type="number"
                min={0}
                step="0.001"
                value={draft.reorderLevel}
                onChange={(event) => setDraft({ ...draft, reorderLevel: Number(event.target.value) })}
              />
            </Field>
          </div>

          {draft.productType === 'medicine' ? (
            <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-4">
              <Field label={t('products.genericName')}>
                <Input
                  value={draft.genericName}
                  onChange={(event) => setDraft({ ...draft, genericName: event.target.value })}
                />
              </Field>
              <Field label={t('products.strength')}>
                <Input
                  value={draft.strength}
                  onChange={(event) => setDraft({ ...draft, strength: event.target.value })}
                  placeholder="500"
                />
              </Field>
              <Field label={t('products.strengthUnit')}>
                <Input
                  value={draft.strengthUnit}
                  onChange={(event) => setDraft({ ...draft, strengthUnit: event.target.value })}
                  placeholder="mg"
                />
              </Field>
              <Field label={t('products.dosageForm')}>
                <Input
                  value={draft.dosageForm}
                  onChange={(event) => setDraft({ ...draft, dosageForm: event.target.value })}
                  placeholder="tablet"
                />
              </Field>
            </div>
          ) : null}

          <Field label={t('products.descriptionLabel')}>
            <Textarea
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </Field>

          {!product ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('products.units')}</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDraft({ ...draft, units: [...draft.units, emptyUnit()] })}
                >
                  <Plus className="h-3.5 w-3.5" /> {t('products.addUnit')}
                </Button>
              </div>
              <div className="space-y-2">
                {draft.units.map((unit, index) => (
                  <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1.2fr_0.8fr_1fr_0.8fr]">
                    <Field label={t('products.nameLabel')}>
                      <Input
                        value={unit.name}
                        onChange={(event) => updateUnit(index, { name: event.target.value })}
                        required
                      />
                    </Field>
                    <Field label={t('products.factorToBase')}>
                      <Input
                        type="number"
                        min="0.0001"
                        step="0.0001"
                        value={unit.factorToBase}
                        onChange={(event) => updateUnit(index, { factorToBase: Number(event.target.value) })}
                        required
                      />
                    </Field>
                    <Field label={t('products.barcode')}>
                      <Input
                        value={unit.barcode}
                        onChange={(event) => updateUnit(index, { barcode: event.target.value })}
                      />
                    </Field>
                    <Field label={t('products.sellingPrice')}>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={unit.sellingPrice}
                        onChange={(event) => updateUnit(index, { sellingPrice: Number(event.target.value) })}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={unit.isBaseUnit}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            units: draft.units.map((candidate, candidateIndex) => ({
                              ...candidate,
                              isBaseUnit: candidateIndex === index ? event.target.checked : false,
                              factorToBase: candidateIndex === index && event.target.checked ? 1 : candidate.factorToBase,
                            })),
                          })
                        }
                      />
                      {t('products.baseUnit')}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={unit.isSaleUnit}
                        onChange={(event) => updateUnit(index, { isSaleUnit: event.target.checked })}
                      />
                      {t('products.saleUnit')}
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={unit.isPurchaseUnit}
                        onChange={(event) => updateUnit(index, { isPurchaseUnit: event.target.checked })}
                      />
                      {t('products.purchaseUnit')}
                    </label>
                    {draft.units.length > 1 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDraft({ ...draft, units: draft.units.filter((_unit, unitIndex) => unitIndex !== index) })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" /> {t('products.remove')}
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : product ? t('common.savingChanges') : t('products.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function UnitDialog({
  product,
  onOpenChange,
  onSaved,
}: {
  product: Product | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [units, setUnits] = useState<UnitDraft[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (product) setUnits(product.units.map((unit) => ({ ...unit, barcode: unit.barcode ?? '' })))
  }, [product])

  const update = (index: number, patch: Partial<UnitDraft>) =>
    setUnits((current) => current.map((unit, unitIndex) => (unitIndex === index ? { ...unit, ...patch } : unit)))

  const save = async () => {
    if (!product) return
    setSaving(true)
    try {
      for (const unit of units) {
        if (!unit.name.trim()) throw new Error(t('products.unitNameRequired'))
        const payload = {
          name: unit.name.trim(),
          barcode: unit.barcode.trim() || null,
          sellingPrice: unit.sellingPrice,
          isPurchaseUnit: unit.isPurchaseUnit,
          isSaleUnit: unit.isSaleUnit,
          isActive: unit.isActive,
        }
        if (unit.id) {
          await api.patch(`/products/${product.id}/units/${unit.id}`, {
            ...payload,
            factorToBase: unit.isBaseUnit ? undefined : unit.factorToBase,
          })
        } else {
          await api.post(`/products/${product.id}/units`, {
            ...payload,
            factorToBase: unit.factorToBase,
            isBaseUnit: false,
          })
        }
      }
      toast.success(t('products.unitsSaved'))
      onSaved()
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const removeUnit = async (unit: UnitDraft, index: number) => {
    if (!product) return
    if (!unit.id) {
      setUnits((current) => current.filter((_unit, unitIndex) => unitIndex !== index))
      return
    }
    if (!window.confirm(t('products.deleteUnitConfirm', { name: unit.name }))) return
    try {
      await api.delete(`/products/${product.id}/units/${unit.id}`)
      setUnits((current) => current.filter((_unit, unitIndex) => unitIndex !== index))
      toast.success(t('products.unitDeleted'))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <Dialog open={Boolean(product)} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('products.unitsTitle', { name: product?.name ?? '' })}
        description={t('products.unitsDesc')}
        wide
      >
        <div className="space-y-2">
          {units.map((unit, index) => (
            <div key={unit.id ?? index} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1.2fr_0.8fr_1fr_0.8fr]">
              <Field label={t('products.nameLabel')}>
                <Input value={unit.name} onChange={(event) => update(index, { name: event.target.value })} />
              </Field>
              <Field label={t('products.factorToBase')}>
                <Input
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  value={unit.factorToBase}
                  disabled={unit.isBaseUnit}
                  onChange={(event) => update(index, { factorToBase: Number(event.target.value) })}
                />
              </Field>
              <Field label={t('products.barcode')}>
                <Input value={unit.barcode} onChange={(event) => update(index, { barcode: event.target.value })} />
              </Field>
              <Field label={t('products.sellingPrice')}>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={unit.sellingPrice}
                  onChange={(event) => update(index, { sellingPrice: Number(event.target.value) })}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium">
                  {unit.isBaseUnit ? t('products.baseUnit') : t('products.factorSummary', { unit: unit.name || t('common.unit'), factor: unit.factorToBase })}
                </span>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={unit.isSaleUnit}
                    onChange={(event) => update(index, { isSaleUnit: event.target.checked })}
                  />
                  {t('products.sale')}
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={unit.isPurchaseUnit}
                    onChange={(event) => update(index, { isPurchaseUnit: event.target.checked })}
                  />
                  {t('products.purchase')}
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={unit.isActive}
                    disabled={unit.isBaseUnit}
                    onChange={(event) => update(index, { isActive: event.target.checked })}
                  />
                  {t('products.activeLabel')}
                </label>
              </div>
              <div className="flex items-center justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => void removeUnit(unit, index)}>
                  <Trash2 className="h-3.5 w-3.5" /> {t('products.delete')}
                </Button>
              </div>
            </div>
          ))}
        </div>
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={() => setUnits((current) => [...current, emptyUnit()])}
        >
          <Plus className="h-3.5 w-3.5" /> {t('products.addUnit')}
        </Button>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? t('common.saving') : t('products.saveUnits')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
