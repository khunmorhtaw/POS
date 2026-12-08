import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import type { Role } from '../lib/types'
import { Spinner } from '../components/ui/page'

export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-7 w-7" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { hasRole } = useAuth()
  const t = useT()
  if (!hasRole(...roles)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <p className="text-lg font-semibold text-slate-900">{t('restrictions.title')}</p>
        <p className="mt-1 text-sm text-slate-500">{t('restrictions.description')}</p>
      </div>
    )
  }
  return <Outlet />
}
