import { Link } from 'react-router-dom'
import { Meter } from '@/components/charts/Meter'
import { Badge } from '@/components/ui/Badge'
import { Card, CardHeader } from '@/components/ui/Card'
import type { BreakEven } from '@/types/api'
import { monthLabel, naira } from '@/utils/format'

export function BreakEvenCard({ breakEven: b }: { breakEven: BreakEven }) {
  const status =
    b.status === 'profitable' ? (
      <Badge tone="good">Broken even</Badge>
    ) : b.status === 'on_track' ? (
      <Badge tone="info">On track</Badge>
    ) : (
      <Badge tone="critical">Not covering costs</Badge>
    )

  return (
    <Card>
      <CardHeader title="Break-even" subtitle={`Since ${monthLabel(b.launchMonth)}`} action={status} />
      <p className="text-3xl font-semibold">{b.net >= 0 ? naira(b.net) : `−${naira(-b.net)}`}</p>
      <p className="mt-1 text-sm text-ink-2">
        {b.status === 'profitable'
          ? 'Profit after paying back every cost so far.'
          : b.status === 'on_track'
            ? `About ${b.monthsToBreakEven} more month${b.monthsToBreakEven === 1 ? '' : 's'} at ${naira(b.avgMonthlyProfit)}/month — around ${monthLabel(b.projectedMonth!)}.`
            : 'Monthly revenue is below the running cost. Sign up more tenants or move people to Unlimited.'}
      </p>

      {b.setupTotal > 0 ? (
        <div className="mt-4">
          <p className="mb-1.5 text-sm text-ink-2">Setup purchases paid back</p>
          <Meter
            value={b.setupRecovered}
            max={b.setupTotal}
            warnAt={2} // progress, not a warning: keep it the accent colour
            label="Setup purchases paid back"
            valueText={`${naira(b.setupRecovered)} of ${naira(b.setupTotal)}`}
          />
        </div>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">
          Add what you spent on equipment (UPS, MikroTik) on the{' '}
          <Link to="/money" className="underline">
            Money
          </Link>{' '}
          page to track pay-back.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-ink-2">Collected</dt>
        <dd className="text-right tabular-nums">{naira(b.revenueTotal)}</dd>
        <dt className="text-ink-2">Running costs</dt>
        <dd className="text-right tabular-nums">−{naira(b.runningCostTotal)}</dd>
        <dt className="text-ink-2">Setup</dt>
        <dd className="text-right tabular-nums">−{naira(b.setupTotal)}</dd>
        {b.otherExpenses ? (
          <>
            <dt className="text-ink-2">Other</dt>
            <dd className="text-right tabular-nums">−{naira(b.otherExpenses)}</dd>
          </>
        ) : null}
      </dl>
    </Card>
  )
}
