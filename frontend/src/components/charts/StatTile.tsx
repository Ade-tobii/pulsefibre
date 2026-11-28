import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function StatTile({
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  tone?: 'neutral' | 'good' | 'critical'
}) {
  return (
    <div className="rounded-xl border border-hairline bg-surface p-4">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink-1">{value}</p>
      {detail ? (
        <p className={cn('mt-1 text-xs', tone === 'good' ? 'text-good-ink' : tone === 'critical' ? 'text-critical-ink' : 'text-ink-muted')}>
          {detail}
        </p>
      ) : null}
    </div>
  )
}
