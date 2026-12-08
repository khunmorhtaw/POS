import {
  BarChart3,
  CheckCircle2,
  Lightbulb,
  Package,
  Pill,
  Rocket,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  Users,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { PageHeader } from '../components/ui/page'
import { useT } from '../lib/i18n'

const QUICK_STEPS = [1, 2, 3, 4, 5]

const SECTIONS = [
  { key: 'pos', icon: ShoppingCart, points: ['point1', 'point2', 'point3', 'point4'] },
  { key: 'products', icon: Pill, points: ['point1', 'point2', 'point3'] },
  { key: 'inventory', icon: Package, points: ['point1', 'point2', 'point3', 'point4'] },
  { key: 'purchases', icon: Truck, points: ['point1', 'point2', 'point3', 'point4'] },
  { key: 'customers', icon: Users, points: ['point1', 'point2', 'point3'] },
  { key: 'reports', icon: BarChart3, points: ['point1', 'point2', 'point3'] },
  { key: 'admin', icon: SlidersHorizontal, points: ['point1', 'point2', 'point3', 'point4'] },
]

const TIPS = [1, 2, 3, 4]

export function GuidePage() {
  const t = useT()

  return (
    <div>
      <PageHeader title={t('guide.title')} description={t('guide.description')} />

      <Card className="mb-6 overflow-hidden">
        <CardHeader className="bg-emerald-50/60">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Rocket className="h-4 w-4" />
            </span>
            <CardTitle>{t('guide.quickStartTitle')}</CardTitle>
          </div>
          <p className="mt-1 text-xs text-slate-500">{t('guide.quickStartDesc')}</p>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_STEPS.map((step) => (
              <li
                key={step}
                className="flex gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                  {step}
                </span>
                <p className="text-sm leading-relaxed text-slate-600">{t(`guide.step${step}`)}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
        {t('guide.sectionsTitle')}
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map(({ key, icon: Icon, points }) => (
          <Card key={key}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Icon className="h-4 w-4" />
                </span>
                <CardTitle>{t(`guide.${key}.title`)}</CardTitle>
              </div>
              <p className="mt-1 text-xs text-slate-500">{t(`guide.${key}.body`)}</p>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {points.map((point) => (
                  <li key={point} className="flex gap-2 text-sm leading-relaxed text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{t(`guide.${key}.${point}`)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6 border-amber-200 bg-amber-50/60">
        <CardContent>
          <div className="flex items-center gap-2 text-amber-800">
            <Lightbulb className="h-4 w-4" />
            <p className="text-sm font-semibold">{t('guide.tipsTitle')}</p>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {TIPS.map((tip) => (
              <li key={tip} className="flex gap-2 text-sm leading-relaxed text-amber-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>{t(`guide.tip${tip}`)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-amber-700">{t('guide.footer')}</p>
        </CardContent>
      </Card>
    </div>
  )
}
