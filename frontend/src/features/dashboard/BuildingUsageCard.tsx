import { Link } from 'react-router-dom'
import { Meter } from '@/components/charts/Meter'
import { Badge } from '@/components/ui/Badge'
import { Card, CardHeader } from '@/components/ui/Card'
import type { BuildingUsage } from '@/types/api'
import { bytes, shortDay } from '@/utils/format'

export function BuildingUsageCard({ usage, metered }: { usage: BuildingUsage; metered: boolean }) {
  const capGbLabel = usage.capGb ? `${usage.capGb.toLocaleString('en-NG')} GB` : null
  const overPace = Boolean(usage.capBytes && usage.projectedBytes > usage.capBytes)
  const pct = usage.percent ?? 0

  const badge =
    !metered || !usage.capBytes
      ? null
      : pct >= 100
        ? { tone: 'critical' as const, label: 'Cap reached' }
        : pct >= 80
          ? { tone: 'warning' as const, label: 'High usage' }
          : overPace
            ? { tone: 'warning' as const, label: 'Pace over cap' }
            : { tone: 'good' as const, label: 'On track' }

  const remainingText =
    usage.capBytes == null
      ? `${bytes(usage.usedBytes)} used this cycle`
      : usage.usedBytes >= usage.capBytes
        ? `${bytes(usage.usedBytes - usage.capBytes)} over the ${capGbLabel} cap`
        : `${bytes(usage.capBytes - usage.usedBytes)} left of ${capGbLabel}`

  return (
    <Card>
      <CardHeader
        title="Building monthly data"
        subtitle={`Resets ${shortDay(usage.cycleEnd)} · ${usage.daysRemaining}d left`}
        action={
          <Link to="/money" className="text-xs font-medium text-brand hover:underline">
            Edit cap
          </Link>
        }
      />

      {!metered ? (
        <div className="space-y-1.5 text-sm text-ink-2">
          <p>Live building data usage starts once the MikroTik router is connected.</p>
          {capGbLabel ? <p className="text-xs text-ink-muted">Configured FUP limit: {capGbLabel}/month</p> : null}
        </div>
      ) : usage.capBytes && capGbLabel ? (
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-ink-1 tabular-nums">
              {bytes(usage.usedBytes)} <span className="font-normal text-ink-muted">/ {capGbLabel}</span>
            </p>
            {badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : null}
          </div>
          <Meter
            value={usage.usedBytes}
            max={usage.capBytes}
            warnAt={0.8}
            label="Building monthly data usage"
            valueText={`${pct}% · ${remainingText}`}
          />
          <p className={pct >= 100 ? 'text-xs text-critical-ink' : overPace ? 'text-xs text-warning-ink' : 'text-xs text-ink-muted'}>
            At this pace: ~{bytes(usage.projectedBytes)} by {shortDay(usage.cycleEnd)}
          </p>
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <p className="font-medium text-ink-1 tabular-nums">{bytes(usage.usedBytes)} used this cycle</p>
          <p className="text-xs text-ink-muted">No monthly FUP cap configured</p>
        </div>
      )}
    </Card>
  )
}
