import { useMutation } from '@tanstack/react-query'
import { Activity, ArrowRight, LockKeyhole, Mail } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { Button } from '../components/ui/button'
import { Field, Input } from '../components/ui/input'
import { LanguageSwitcher } from '../components/language-switcher'

export function LoginPage() {
  const { user, login } = useAuth()
  const t = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('owner@pharmacy.local')
  const [password, setPassword] = useState('Owner123!')
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: () => login(email.trim(), password),
    onSuccess: () => {
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  })

  if (user) return <Navigate to="/" replace />

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-slate-950 px-4 py-10">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-0 h-96 w-96 rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="absolute right-4 top-4 z-10">
        <LanguageSwitcher tone="dark" />
      </div>
      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60 shadow-2xl backdrop-blur lg:grid-cols-2">
        <div className="hidden flex-col justify-between p-10 lg:flex">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-white">{t('nav.brand')}</p>
              <p className="text-xs text-slate-400">{t('login.brandSubtitle')}</p>
            </div>
          </div>
          <div>
            <h1 className="text-3xl font-semibold leading-tight text-white">
              {t('login.heroTitle1')}
              <br />
              {t('login.heroTitle2')}
            </h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
              {t('login.heroText')}
            </p>
            <div className="mt-8 grid grid-cols-3 gap-3 text-center">
              {[
                [t('login.badgeFefoTitle'), t('login.badgeFefoSub')],
                [t('login.badgeRolesTitle'), t('login.badgeRolesSub')],
                [t('login.badgeAuditTitle'), t('login.badgeAuditSub')],
              ].map(([title, subtitle]) => (
                <div key={title} className="rounded-lg border border-white/10 bg-white/5 px-3 py-3">
                  <p className="text-sm font-semibold text-emerald-300">{title}</p>
                  <p className="text-[11px] text-slate-400">{subtitle}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500">{t('login.secure')}</p>
        </div>

        <div className="bg-white p-6 sm:p-10">
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Activity className="h-4 w-4" />
              </div>
              <span className="font-semibold">{t('nav.brand')}</span>
            </div>
          </div>
          <h2 className="text-xl font-semibold text-slate-900">{t('login.welcome')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('login.subtitle')}</p>

          <form
            className="mt-8 space-y-5"
            onSubmit={(event) => {
              event.preventDefault()
              setError('')
              mutation.mutate()
            }}
          >
            <Field label={t('login.email')}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="email"
                  autoComplete="email"
                  className="pl-9"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
            </Field>
            <Field label={t('login.password')}>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="password"
                  autoComplete="current-password"
                  className="pl-9"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
            </Field>

            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            ) : null}

            <Button className="w-full" size="lg" type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('login.signingIn') : t('login.signIn')}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-8 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            {t('login.seedOwner')}: <span className="font-medium text-slate-700">owner@pharmacy.local</span> /{' '}
            <span className="font-medium text-slate-700">Owner123!</span>
          </div>
        </div>
      </div>
    </div>
  )
}
