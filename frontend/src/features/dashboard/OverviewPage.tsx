import { Link } from 'react-router-dom'
import { BarChart } from '@/components/charts/BarChart'
import { StatTile } from '@/components/charts/StatTile'
import { Badge } from '@/components/ui/Badge'
import { buttonClass } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { BreakEvenCard } from '@/features/finance/BreakEvenCard'
import { useDismissNotification, useLiveSessions, useOverview, useRefreshNetwork } from '@/features/network/api'
import { NetworkStatusCard } from '@/features/network/NetworkStatusCard'
import { bytes, dateTime, duration, monthLabel, naira, nairaCompact, relative } from '@/utils/format'

export default function OverviewPage() {
  const { data, isPending, error, refetch } = useOverview()
  const live = useLiveSessions(Boolean(data?.network.capabilities.liveSessions))
  const dismiss = useDismissNotification()
  const refresh = useRefreshNetwork()

  if (isPending) return <Spinner />
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />

  const { thisMonth, breakEven, history } = data.finance
  const metered = data.network.capabilities.metering

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={`${monthLabel(thisMonth.month)} · ${data.tenants.withActivePlan} of ${data.tenants.active} tenants on an active plan`}
        action={
          data.network.capabilities.liveSessions ? (
            <button type="button" onClick={() => refresh.mutate()} className={buttonClass({ variant: 'secondary', size: 'sm' })} disabled={refresh.isPending}>
              {refresh.isPending ? 'Refreshing…' : 'Refresh from router'}
            </button>
          ) : null
        }
      />

      {data.pendingTasks > 0 ? (
        <Link
          to="/tasks"
          className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-warning bg-warning/15 px-4 py-3 text-sm font-medium"
        >
          <span>
            ▲ {data.pendingTasks} router change{data.pendingTasks > 1 ? 's' : ''} waiting for you on the MTN router
          </span>
          <span aria-hidden>→</span>
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Revenue this month"
          value={nairaCompact(thisMonth.revenue)}
          detail={`${thisMonth.coveragePercent ?? 0}% of ${naira(thisMonth.cost)} running cost`}
          tone={thisMonth.revenue >= thisMonth.cost ? 'good' : 'neutral'}
        />
        <StatTile
          label="Profit this month"
          value={nairaCompact(thisMonth.profit)}
          detail={thisMonth.profit >= 0 ? '▲ Line cost covered' : `${naira(-thisMonth.profit)} to cover the line`}
          tone={thisMonth.profit >= 0 ? 'good' : 'critical'}
        />
        <StatTile
          label="Online now"
          value={data.online ? data.online.tenants : '—'}
          detail={data.online ? `${data.online.devices} device${data.online.devices === 1 ? '' : 's'} connected` : 'Needs the MikroTik'}
        />
        <StatTile label="Data used today" value={metered ? bytes(data.usageTodayBytes) : '—'} detail={metered ? 'All tenants' : 'Needs the MikroTik'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Expiring in the next 3 days" subtitle="Remind them before they lose access" />
            {data.expiringSoon.length === 0 ? (
              <EmptyState title="Nobody is expiring soon" />
            ) : (
              <ul className="divide-y divide-hairline">
                {data.expiringSoon.map((s) => (
                  <li key={s.subscriptionId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <Link to={`/tenants/${s.tenant.id}`} className="min-w-0">
                      <span className="font-medium hover:underline">{s.tenant.fullName}</span>{' '}
                      <span className="text-sm text-ink-2">
                        · {s.tenant.flatLabel} · {s.planName}
                      </span>
                    </Link>
                    <span className="flex items-center gap-2 text-sm">
                      <span className="text-ink-2" title={dateTime(s.endsAt)}>
                        ends {relative(s.endsAt)}
                      </span>
                      {s.renewed ? <Badge tone="good">Renewed</Badge> : <Badge tone="warning">Not renewed</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Revenue by month" subtitle="Payments recorded, against your monthly running cost" />
            <BarChart
              ariaLabel="Revenue by month for the last six months"
              data={history.map((h) => ({ key: h.month, label: monthLabel(h.month), value: h.revenue }))}
              format={naira}
              axisFormat={nairaCompact}
              reference={{ value: thisMonth.cost, label: `Running cost ${nairaCompact(thisMonth.cost)}` }}
            />
          </Card>

          {data.network.capabilities.liveSessions ? (
            <Card>
              <CardHeader title="Connected right now" subtitle={`${live.data?.length ?? 0} device(s)`} />
              {!live.data?.length ? (
                <EmptyState title="No devices connected" />
              ) : (
                <div className="-mx-4 overflow-x-auto sm:mx-0">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead className="text-left text-xs text-ink-muted">
                      <tr>
                        <th className="px-4 py-2 font-medium sm:px-0">Tenant</th>
                        <th className="py-2 font-medium">Device</th>
                        <th className="py-2 font-medium">Connected for</th>
                        <th className="py-2 text-right font-medium">Downloaded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {live.data.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-2 sm:px-0">
                            {s.tenant ? (
                              <Link className="hover:underline" to={`/tenants/${s.tenant.id}`}>
                                {s.tenant.fullName} <span className="text-ink-muted">· {s.tenant.flatLabel}</span>
                              </Link>
                            ) : (
                              s.username
                            )}
                          </td>
                          <td className="py-2 font-mono text-xs text-ink-2">{s.macAddress ?? '—'}</td>
                          <td className="py-2 text-ink-2">{duration(s.startedAt, null)}</td>
                          <td className="py-2 text-right tabular-nums">{bytes(s.bytesDown)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <BreakEvenCard breakEven={breakEven} />
          <NetworkStatusCard status={data.network} />

          <Card>
            <CardHeader title="Reminders" subtitle="Tap to message the tenant on WhatsApp" />
            {data.notifications.length === 0 ? (
              <EmptyState title="All caught up" />
            ) : (
              <ul className="space-y-3">
                {data.notifications.map((n) => (
                  <li key={n.id} className="rounded-lg border border-hairline p-3 text-sm">
                    <p>{n.message}</p>
                    <p className="mt-1 text-xs text-ink-muted">{relative(n.createdAt)}</p>
                    <div className="mt-2 flex gap-2">
                      {n.whatsappLink ? (
                        <a href={n.whatsappLink} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                          WhatsApp
                        </a>
                      ) : null}
                      <button type="button" onClick={() => dismiss.mutate(n.id)} className={buttonClass({ variant: 'ghost', size: 'sm' })}>
                        Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {data.planMix.length ? (
            <Card>
              <CardHeader title="Active plans" />
              <ul className="space-y-1.5 text-sm">
                {data.planMix.map((p) => (
                  <li key={p.plan} className="flex justify-between">
                    <span className="text-ink-2">{p.plan}</span>
                    <span className="font-medium tabular-nums">{p.count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  )
}
