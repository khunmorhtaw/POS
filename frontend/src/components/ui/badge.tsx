import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

type Tone =
  | 'slate'
  | 'emerald'
  | 'amber'
  | 'red'
  | 'blue'
  | 'violet'
  | 'cyan'
  | 'orange'

const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  orange: 'bg-orange-50 text-orange-700 ring-orange-200',
}

export function Badge({
  tone = 'slate',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}

export function statusTone(status: string): Tone {
  switch (status) {
    case 'completed':
    case 'posted':
    case 'received':
    case 'active':
      return 'emerald'
    case 'draft':
      return 'slate'
    case 'pending':
    case 'partially_received':
    case 'near_expiry':
      return 'amber'
    case 'voided':
    case 'refunded':
    case 'cancelled':
    case 'reversed':
    case 'expired':
      return 'red'
    default:
      return 'slate'
  }
}
