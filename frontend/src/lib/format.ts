export function formatMoney(value: number | string | null | undefined): string {
  const amount = Number(value ?? 0)
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)
}

export function formatNumber(value: number | string | null | undefined, digits = 2): string {
  const amount = Number(value ?? 0)
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(
    Number.isFinite(amount) ? amount : 0,
  )
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null
  const expiry = new Date(`${value.slice(0, 10)}T00:00:00Z`).getTime()
  const now = new Date(`${today()}T00:00:00Z`).getTime()
  return Math.round((expiry - now) / 86_400_000)
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?'
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
