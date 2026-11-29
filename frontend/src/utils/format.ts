const TZ = 'Africa/Lagos'
const GB = 1024 ** 3
const MB = 1024 ** 2

export const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`

/** ₦1,284 / ₦12.9K / ₦4.2M for tiles and axes */
export function nairaCompact(n: number) {
  const abs = Math.abs(n)
  if (abs >= 1_000_000) return `${n < 0 ? '-' : ''}₦${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (abs >= 10_000) return `${n < 0 ? '-' : ''}₦${(abs / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return naira(n)
}

export function bytes(n: number | null | undefined) {
  const v = Number(n ?? 0)
  if (v >= GB) return `${(v / GB).toFixed(v >= 10 * GB ? 0 : 1)} GB`
  if (v >= MB) return `${Math.round(v / MB)} MB`
  if (v > 0) return `${Math.max(1, Math.round(v / 1024))} KB`
  return '0 MB'
}

export const dateTime = (d: string | Date) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(
    new Date(d),
  )

export const date = (d: string | Date) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d))

export const shortDay = (isoDay: string) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${isoDay}T00:00:00Z`))

export const monthLabel = (key: string) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', month: 'short', year: '2-digit' }).format(new Date(`${key}-01T00:00:00Z`))

/** "in 3 days", "in 5 hours", "2 days ago" */
export function relative(d: string | Date, now = Date.now()) {
  const diff = new Date(d).getTime() - now
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 3600_000) return rtf.format(Math.round(diff / 60_000), 'minute')
  if (abs < 48 * 3600_000) return rtf.format(Math.round(diff / 3600_000), 'hour')
  return rtf.format(Math.round(diff / 86_400_000), 'day')
}

export function duration(fromIso: string, toIso: string | null) {
  const ms = (toIso ? new Date(toIso).getTime() : Date.now()) - new Date(fromIso).getTime()
  const m = Math.max(0, Math.round(ms / 60_000))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  cash: 'Cash',
  pos: 'POS',
  other: 'Other',
}

/** Normalize a Nigerian phone number into digits suitable for https://wa.me/<digits>. */
export function toIntlPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('0') && digits.length === 11) return `234${digits.slice(1)}`
  if (digits.length === 10) return `234${digits}`
  return digits
}
