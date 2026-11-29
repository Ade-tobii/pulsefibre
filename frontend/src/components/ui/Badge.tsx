import { AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { SubscriptionStatus, TenantStatus } from '@/types/api'

type Tone = 'neutral' | 'good' | 'warning' | 'critical' | 'info'

const toneClass: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2',
  good: 'bg-good/12 text-good-ink',
  warning: 'bg-warning/20 text-ink-1',
  critical: 'bg-critical/12 text-critical-ink',
  info: 'bg-brand-soft text-ink-1',
}

/** Status is never colour alone: every tone carries an icon/shape and a word. */
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', toneClass[tone], className)}
    >
      {tone === 'good' ? <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden /> : null}
      {tone === 'warning' ? <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden /> : null}
      {tone === 'critical' ? <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden /> : null}
      {children}
    </span>
  )
}

export function SubscriptionBadge({ status }: { status: SubscriptionStatus }) {
  const map: Record<SubscriptionStatus, [Tone, string]> = {
    active: ['good', 'Active'],
    scheduled: ['info', 'Queued'],
    exhausted: ['critical', 'Data used up'],
    expired: ['neutral', 'Expired'],
    cancelled: ['neutral', 'Cancelled'],
  }
  const [tone, label] = map[status]
  return <Badge tone={tone}>{label}</Badge>
}

export function TenantStatusBadge({ status }: { status: TenantStatus }) {
  if (status === 'active') return null
  return <Badge tone={status === 'suspended' ? 'warning' : 'neutral'}>{status === 'suspended' ? 'Suspended' : 'Archived'}</Badge>
}

export function OnlineDot({ online }: { online: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <span
        aria-hidden
        className={cn('h-2 w-2 rounded-full', online ? 'bg-good' : 'border border-baseline bg-transparent')}
      />
      {online ? 'Online' : 'Offline'}
    </span>
  )
}
