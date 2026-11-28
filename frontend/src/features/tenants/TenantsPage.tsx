import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Meter } from '@/components/charts/Meter'
import { OnlineDot, SubscriptionBadge, TenantStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { useNetworkStatus } from '@/features/network/api'
import type { TenantListItem } from '@/types/api'
import { bytes, dateTime, relative } from '@/utils/format'
import { useCreateTenant, useTenants } from './api'
import { TenantForm } from './TenantForm'

function PlanCell({ t }: { t: TenantListItem }) {
  const s = t.currentSubscription
  if (!s) return <span className="text-sm text-ink-muted">No active plan</span>
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{s.planName}</span>
        {s.status !== 'active' ? <SubscriptionBadge status={s.status} /> : null}
        {t.queuedSubscriptions ? <span className="text-xs text-ink-muted">+{t.queuedSubscriptions} queued</span> : null}
      </div>
      <p className="text-xs text-ink-2" title={dateTime(s.endsAt)}>
        Ends {relative(s.endsAt)}
      </p>
      {s.dataCapBytes ? (
        <Meter
          size="sm"
          value={s.bytesUsed}
          max={s.dataCapBytes}
          label={`${t.fullName} data used`}
          valueText={`${bytes(s.bytesUsed)} of ${bytes(s.dataCapBytes)}`}
        />
      ) : null}
    </div>
  )
}

export default function TenantsPage() {
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const { data, isPending, error, refetch } = useTenants({ search })
  const { data: network } = useNetworkStatus()
  const create = useCreateTenant()
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const tenants = data?.data ?? []
  const showOnline = network?.capabilities.liveSessions

  return (
    <>
      <PageHeader
        title="Tenants"
        subtitle={`${tenants.length} ${tenants.length === 1 ? 'tenant' : 'tenants'}`}
        action={<Button onClick={() => setAdding(true)}>Add tenant</Button>}
      />

      <input
        type="search"
        aria-label="Search tenants"
        placeholder="Search name, flat or phone…"
        value={search}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
        className="mb-4 h-10 w-full rounded-lg border border-hairline bg-surface px-3 text-sm sm:max-w-sm"
      />

      {isPending ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : tenants.length === 0 ? (
        <EmptyState title={search ? 'No matches' : 'No tenants yet'}>
          {search ? null : 'Add the people in your building who will buy PulseFibre.'}
        </EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-hairline">
            {tenants.map((t) => (
              <li key={t.id}>
                <Link to={`/tenants/${t.id}`} className="grid gap-3 px-4 py-3 hover:bg-surface-2 sm:grid-cols-[1.2fr_1.5fr_auto] sm:items-center sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{t.fullName}</span>
                      <TenantStatusBadge status={t.status} />
                      {t.networkSyncError ? <span className="text-xs text-critical-ink">■ router sync failed</span> : null}
                    </div>
                    <p className="text-sm text-ink-2">
                      {t.flatLabel} · {t.phone}
                    </p>
                  </div>
                  <PlanCell t={t} />
                  {showOnline ? <OnlineDot online={t.online} /> : <span />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add tenant">
        <TenantForm
          submitLabel="Add tenant"
          onSubmit={async (input) => {
            const r = await create.mutateAsync(input)
            setAdding(false)
            navigate(`/tenants/${r.data.id}`)
          }}
        />
      </Modal>
    </>
  )
}
