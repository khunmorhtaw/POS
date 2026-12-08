import { Link } from 'react-router-dom'
import { useT } from '../lib/i18n'

export function NotFoundPage() {
  const t = useT()
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{t('notFound.title')}</h1>
      <p className="mt-1 text-sm text-slate-500">{t('notFound.description')}</p>
      <Link
        to="/"
        className="mt-5 inline-flex h-9 items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700"
      >
        {t('notFound.back')}
      </Link>
    </div>
  )
}
