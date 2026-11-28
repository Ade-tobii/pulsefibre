import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BarChart } from '@/components/charts/BarChart'
import { Meter } from '@/components/charts/Meter'
import { Badge, OnlineDot, SubscriptionBadge, TenantStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, ErrorState, Spinner } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useNetworkStatus } from '@/features/network/api'
import { useCancelSubscription } from '@/features/payments/api'
import { RecordPaymentForm } from '@/features/payments/RecordPaymentForm'
import { ApiError } from '@/lib/api-client'
import type { NetworkStatus, TenantDetail } from '@/types/api'
import { bytes, date, dateTime, duration, naira, PAYMENT_METHOD_LABELS, relative, shortDay } from '@/utils/format'
import {
  tenantsApi,
  useAddDevice,
  useRemoveDevice,
  useTenant,
  useTenantAction,
  useTenantSessions,
  useTenantUsage,
  useUpdateTenant,
  type Credentials,
} from './api'
import { TenantForm } from './TenantForm'

export default function TenantDetailPage() {
  const { id = '' } = useParams()
  const { data: t, isPending, error, refetch } = useTenant(id)
  const { data: network } = useNetworkStatus()
  const [paying, setPaying] = useState(false)
  const [editing, setEditing] = useState(false)
  const action = useTenantAction(id)
  const update = useUpdateTenant(id)

  if (isPending) return <Spinner />
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />

  return (
    <>
      <Link to="/tenants" className="text-sm text-ink-2 hover:underline">
        ← Tenants
      </Link>
      <header className="mt-2 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{t.fullName}</h1>
            <TenantStatusBadge status={t.status} />
            {network?.capabilities.liveSessions ? <OnlineDot online={t.online} /> : null}
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {t.flatLabel} ·{' '}
            <a href={`tel:${t.phone}`} className="hover:underline">
              {t.phone}
            </a>
            {t.email ? ` · ${t.email}` : ''}
          </p>
          {t.notes ? <p className="mt-1 text-sm text-ink-muted">{t.notes}</p> : null}
          <p className="mt-1 text-xs text-ink-muted">
            {t.termsAcceptedAt ? `✓ Accepted terms ${dateTime(t.termsAcceptedAt)} (v${t.termsVersion})` : '○ Has not accepted the terms yet (asked on first portal sign-in)'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {t.status === 'active' ? <Button onClick={() => setPaying(true)}>Record payment</Button> : null}
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
          {t.status === 'active' ? (
            <Button
              variant="ghost"
              loading={action.isPending && action.variables === 'suspend'}
              onClick={() => {
                if (confirm(`Suspend ${t.fullName}? Their internet will be cut off until you reactivate them.`)) action.mutate('suspend')
              }}
            >
              Suspend
            </Button>
          ) : (
            <Button variant="secondary" loading={action.isPending} onClick={() => action.mutate('reactivate')}>
              Reactivate
            </Button>
          )}
        </div>
      </header>

      {t.sharingFlaggedAt && Date.now() - new Date(t.sharingFlaggedAt).getTime() < 14 * 86_400_000 ? (
        <div role="status" className="mb-6 rounded-xl border border-warning bg-warning/15 px-4 py-3 text-sm">
          ▲ <span className="font-medium">Hotspot sharing detected</span> on their time pass, last seen {relative(t.sharingFlaggedAt)}. Check the
          reminders on the Overview for a ready-made WhatsApp warning.
        </div>
      ) : null}

      {t.networkSyncError ? (
        <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-critical/40 bg-critical/5 px-4 py-3 text-sm">
          <span className="text-critical-ink">■ Router update failed: {t.networkSyncError}</span>
          <Button size="sm" variant="secondary" loading={action.isPending && action.variables === 'sync'} onClick={() => action.mutate('sync')}>
            Retry now
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <CurrentPlanCard tenant={t} onRenew={() => setPaying(true)} />
          {network?.capabilities.metering ? <UsageCard tenantId={id} /> : null}
          {network?.capabilities.liveSessions ? <SessionsCard tenantId={id} /> : null}
          <PaymentsCard tenant={t} />
        </div>
        <div className="space-y-6">
          <CredentialsCard tenantId={id} />
          <DevicesCard tenant={t} network={network} />
          <PlanHistoryCard tenant={t} />
        </div>
      </div>

      <Modal open={paying} onClose={() => setPaying(false)} title={`Record payment · ${t.fullName}`}>
        <RecordPaymentForm tenantId={t.id} tenantName={t.fullName} activeSubscription={t.activeSubscription} onDone={() => setPaying(false)} />
      </Modal>
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit tenant">
        <TenantForm
          initial={t}
          submitLabel="Save changes"
          onSubmit={async (input) => {
            await update.mutateAsync(input)
            setEditing(false)
          }}
        />
      </Modal>
    </>
  )
}

function CurrentPlanCard({ tenant: t, onRenew }: { tenant: TenantDetail; onRenew: () => void }) {
  const s = t.activeSubscription ?? t.subscriptions.find((x) => x.status === 'exhausted' && new Date(x.endsAt) > new Date()) ?? null
  const cancel = useCancelSubscription()
  return (
    <Card>
      <CardHeader title="Current plan" action={s ? <SubscriptionBadge status={s.status} /> : null} />
      {!s ? (
        <EmptyState title="No active plan">
          {t.status === 'active' ? (
            <Button size="sm" className="mt-3" onClick={onRenew}>
              Record a payment to connect them
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xl font-semibold">{s.planName}</p>
              <p className="text-sm text-ink-2">
                {[s.downMbps && `${s.downMbps} Mbps`, s.maxDevices && `${s.maxDevices} device(s)`, naira(s.priceNaira)].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm text-ink-2">Ends</p>
              <p className="font-medium">{dateTime(s.endsAt)}</p>
              <p className="text-xs text-ink-muted">{relative(s.endsAt)}</p>
            </div>
          </div>
          {s.dataCapBytes ? (
            <Meter
              value={s.bytesUsed}
              max={s.dataCapBytes}
              label="Data used"
              valueText={`${bytes(s.bytesUsed)} used of ${bytes(s.dataCapBytes)} · ${bytes(Math.max(0, s.dataCapBytes - s.bytesUsed))} left`}
            />
          ) : s.bytesUsed > 0 ? (
            <p className="text-sm text-ink-2">{bytes(s.bytesUsed)} used this plan (no limit)</p>
          ) : null}
          {t.scheduledSubscriptions.length ? (
            <div className="rounded-lg bg-surface-2 p-3 text-sm">
              <p className="font-medium">Queued renewals</p>
              <ul className="mt-1 space-y-0.5 text-ink-2">
                {t.scheduledSubscriptions.map((q) => (
                  <li key={q.id}>
                    {q.planName}: {date(q.startsAt)} → {date(q.endsAt)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onRenew}>
              {s.status === 'exhausted' ? 'Top up / renew' : 'Renew or top up'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={cancel.isPending}
              onClick={() => {
                if (confirm(`Cancel ${s.planName}? Access stops now. The payment stays on record.`)) cancel.mutate(s.id)
              }}
            >
              Cancel plan
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function UsageCard({ tenantId }: { tenantId: string }) {
  const { data = [], isPending } = useTenantUsage(tenantId, 30)
  const total = data.reduce((s, d) => s + d.bytesDown + d.bytesUp, 0)
  return (
    <Card>
      <CardHeader title="Daily data use" subtitle={`Last 30 days · ${bytes(total)} total`} />
      {isPending ? (
        <Spinner />
      ) : (
        <BarChart
          ariaLabel="Daily data usage for the last 30 days"
          data={data.map((d) => ({ key: d.day, label: shortDay(d.day), value: d.bytesDown + d.bytesUp }))}
          format={bytes}
          labelEvery={7}
        />
      )}
    </Card>
  )
}

function SessionsCard({ tenantId }: { tenantId: string }) {
  const [page, setPage] = useState(1)
  const { data, isPending } = useTenantSessions(tenantId, page)
  const rows = data?.data ?? []
  const pages = data?.meta?.pages ?? 1
  return (
    <Card>
      <CardHeader title="Connection history" subtitle="Every time one of their devices connected" />
      {isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState title="No connections yet" />
      ) : (
        <>
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr>
                  <th className="px-4 py-2 font-medium sm:px-0">Started</th>
                  <th className="py-2 font-medium">Device</th>
                  <th className="py-2 font-medium">Duration</th>
                  <th className="py-2 text-right font-medium">Down / Up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2 sm:px-0">
                      {dateTime(s.startedAt)} {!s.endedAt ? <Badge tone="good">Live</Badge> : null}
                    </td>
                    <td className="py-2 font-mono text-xs text-ink-2">{s.macAddress ?? '—'}</td>
                    <td className="py-2 text-ink-2">{duration(s.startedAt, s.endedAt ?? s.lastSeenAt)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {bytes(s.bytesDown)} / {bytes(s.bytesUp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Newer
              </Button>
              <span className="text-ink-2">
                {page} / {pages}
              </span>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Older
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  )
}

function PaymentsCard({ tenant }: { tenant: TenantDetail }) {
  return (
    <Card>
      <CardHeader title="Payments" subtitle={`${naira(tenant.payments.reduce((s, p) => s + p.amountNaira, 0))} paid in total`} />
      {tenant.payments.length === 0 ? (
        <EmptyState title="No payments yet" />
      ) : (
        <ul className="divide-y divide-hairline text-sm">
          {tenant.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                {dateTime(p.paidAt)} · <span className="text-ink-2">{PAYMENT_METHOD_LABELS[p.method]}</span>
                {p.reference ? <span className="text-ink-muted"> · {p.reference}</span> : null}
              </span>
              <span className="font-medium tabular-nums">{naira(p.amountNaira)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function CredentialsCard({ tenantId }: { tenantId: string }) {
  const [creds, setCreds] = useState<Credentials | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const run = async (fn: () => Promise<{ data: Credentials }>) => {
    setBusy(true)
    setErr(null)
    try {
      setCreds((await fn()).data)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Wi-Fi login" />
      {creds ? (
        <div className="space-y-2 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-ink-2">Username</dt>
            <dd className="font-mono">{creds.username}</dd>
            <dt className="text-ink-2">Password</dt>
            <dd className="font-mono">{creds.password}</dd>
          </dl>
          <p className="text-xs text-ink-muted">{creds.howToConnect}</p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={() => setCreds(null)}>
              Hide
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={busy}
              onClick={() => confirm('Generate a new password? The old one stops working.') && run(() => tenantsApi.resetCredentials(tenantId))}
            >
              New password
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => tenantsApi.credentials(tenantId))}>
          Show login details
        </Button>
      )}
      {err ? <p className="mt-2 text-sm text-critical-ink">{err}</p> : null}
    </Card>
  )
}

function DevicesCard({ tenant, network }: { tenant: TenantDetail; network?: NetworkStatus }) {
  const add = useAddDevice(tenant.id)
  const remove = useRemoveDevice(tenant.id)
  const [mac, setMac] = useState('')
  const [label, setLabel] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const manual = network?.mode === 'manual'
  const limit = tenant.activeSubscription?.maxDevices

  return (
    <Card>
      <CardHeader
        title="Devices"
        subtitle={
          manual
            ? 'Register each phone/laptop so you can allow it on the MTN router'
            : 'Discovered automatically when they log in'
        }
      />
      {tenant.devices.length === 0 ? (
        <p className="text-sm text-ink-muted">No devices yet.</p>
      ) : (
        <ul className="divide-y divide-hairline text-sm">
          {tenant.devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="block font-mono text-xs">{d.macAddress}</span>
                <span className="text-xs text-ink-muted">
                  {d.label ?? (d.source === 'discovered' ? 'Discovered' : 'Device')}
                  {d.lastSeenAt ? ` · seen ${relative(d.lastSeenAt)}` : ''}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove device ${d.macAddress}`}
                className="text-xs text-ink-2 hover:text-critical-ink"
                onClick={() => confirm('Remove this device?') && remove.mutate(d.id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {limit && tenant.devices.length > limit ? (
        <p className="mt-2 text-xs text-ink-2">▲ Plan allows {limit} at once; {tenant.devices.length} registered.</p>
      ) : null}

      <form
        className="mt-4 space-y-2"
        onSubmit={async (e) => {
          e.preventDefault()
          setErr(null)
          try {
            await add.mutateAsync({ macAddress: mac, label: label || undefined })
            setMac('')
            setLabel('')
          } catch (e2) {
            setErr(e2 instanceof ApiError ? e2.message : 'Could not add device')
          }
        }}
      >
        <Input label="Wi-Fi (MAC) address" placeholder="A4:5E:60:12:34:56" value={mac} onChange={(e) => setMac(e.target.value)} error={err ?? undefined} />
        <Input label="Label (optional)" placeholder="e.g. Ada's iPhone" value={label} onChange={(e) => setLabel(e.target.value)} />
        <Button type="submit" size="sm" variant="secondary" loading={add.isPending} disabled={!mac.trim()}>
          Add device
        </Button>
      </form>
    </Card>
  )
}

function PlanHistoryCard({ tenant }: { tenant: TenantDetail }) {
  return (
    <Card>
      <CardHeader title="Plan history" />
      {tenant.subscriptions.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing yet.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {tenant.subscriptions.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-2">
              <span>
                <span className="font-medium">{s.planName}</span>
                <span className="block text-xs text-ink-muted">
                  {date(s.startsAt)} → {date(s.endsAt)}
                  {s.dataCapBytes ? ` · ${bytes(s.bytesUsed)} of ${bytes(s.dataCapBytes)}` : ''}
                </span>
              </span>
              <SubscriptionBadge status={s.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
