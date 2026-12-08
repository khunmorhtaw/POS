import { Languages } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import type { Locale } from '../lib/i18n'
import { cn } from '../lib/utils'

const OPTIONS: { value: Locale; labelKey: string }[] = [
  { value: 'en', labelKey: 'language.en' },
  { value: 'my', labelKey: 'language.my' },
]

interface LanguageSwitcherProps {
  tone?: 'light' | 'dark'
  className?: string
}

export function LanguageSwitcher({ tone = 'light', className }: LanguageSwitcherProps) {
  const { locale, setLocale, t } = useI18n()

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border p-0.5',
        tone === 'dark' ? 'border-white/15 bg-white/5' : 'border-slate-200 bg-slate-50',
        className,
      )}
    >
      <Languages
        className={cn(
          'ml-1.5 h-3.5 w-3.5',
          tone === 'dark' ? 'text-slate-400' : 'text-slate-500',
        )}
      />
      {OPTIONS.map((option) => {
        const active = locale === option.value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => setLocale(option.value)}
            aria-pressed={active}
            className={cn(
              'rounded-md px-2 py-1 text-xs font-medium transition',
              active
                ? 'bg-emerald-600 text-white shadow-sm'
                : tone === 'dark'
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-slate-900',
            )}
          >
            {t(option.labelKey)}
          </button>
        )
      })}
    </div>
  )
}
