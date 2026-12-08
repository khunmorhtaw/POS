import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save, Settings2, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Field, Input, Select } from '../components/ui/input'
import { LoadingBlock, PageHeader } from '../components/ui/page'
import { api, errorMessage } from '../lib/api'
import type { Settings } from '../lib/types'
import { useT } from '../lib/i18n'

export function SettingsPage() {
  const t = useT()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<Settings>({})

  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<Settings>('/settings'),
  })

  useEffect(() => {
    if (settings.data) setForm(settings.data)
  }, [settings.data])

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const save = useMutation({
    mutationFn: async () => {
      const entries: Array<[string, unknown]> = [
        ['pharmacy_name', form.pharmacy_name],
        ['currency', form.currency],
        ['near_expiry_days', Number(form.near_expiry_days)],
        ['allow_sale_unknown_expiry', Boolean(form.allow_sale_unknown_expiry)],
        ['default_tax_rate', Number(form.default_tax_rate)],
      ]
      for (const [key, value] of entries) {
        await api.patch(`/settings/${key}`, { value })
      }
    },
    onSuccess: () => {
      toast.success(t('settings.saved'))
      void queryClient.invalidateQueries({ queryKey: ['settings'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div>
      <PageHeader
        title={t('settings.title')}
        description={t('settings.description')}
      />

      {settings.isLoading ? (
        <LoadingBlock />
      ) : (
        <form
          className="grid gap-4 xl:grid-cols-[1fr_360px]"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Settings2 className="h-4 w-4" /> {t('settings.profile')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('settings.pharmacyName')}>
                <Input
                  value={form.pharmacy_name ?? ''}
                  onChange={(event) => update('pharmacy_name', event.target.value)}
                  required
                />
              </Field>
              <Field label={t('settings.currency')}>
                <Select value={form.currency ?? 'USD'} onChange={(event) => update('currency', event.target.value)}>
                  <option value="USD">USD — $</option>
                  <option value="EUR">EUR — €</option>
                  <option value="GBP">GBP — £</option>
                  <option value="MMK">MMK — K</option>
                  <option value="THB">THB — ฿</option>
                  <option value="SGD">SGD — S$</option>
                </Select>
              </Field>
              <Field label={t('settings.nearExpiry')} hint={t('settings.nearExpiryHint')}>
                <Input
                  type="number"
                  min="1"
                  max="3650"
                  value={form.near_expiry_days ?? 90}
                  onChange={(event) => update('near_expiry_days', Number(event.target.value))}
                  required
                />
              </Field>
              <Field label={t('settings.defaultTax')}>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={form.default_tax_rate ?? 0}
                  onChange={(event) => update('default_tax_rate', Number(event.target.value))}
                  required
                />
              </Field>
              <Field label={t('settings.unknownExpirySales')}>
                <Select
                  value={form.allow_sale_unknown_expiry ? 'true' : 'false'}
                  onChange={(event) => update('allow_sale_unknown_expiry', event.target.value === 'true')}
                >
                  <option value="false">{t('settings.blockUnknown')}</option>
                  <option value="true">{t('settings.allowUnknown')}</option>
                </Select>
              </Field>
            </div>
            <div className="mt-5 flex justify-end">
              <Button type="submit" disabled={save.isPending}>
                <Save className="h-4 w-4" /> {save.isPending ? t('common.saving') : t('settings.saveSettings')}
              </Button>
            </div>
          </Card>

          <Card className="h-fit p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4" /> {t('settings.operationalNotes')}
            </h2>
            <ul className="space-y-3 text-sm text-slate-600">
              <li>{t('settings.note1')}</li>
              <li>{t('settings.note2')}</li>
              <li>{t('settings.note3')}</li>
              <li>{t('settings.note4')}</li>
            </ul>
          </Card>
        </form>
      )}
    </div>
  )
}
