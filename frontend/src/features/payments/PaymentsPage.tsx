import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SubscriptionBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { dateTime, naira, PAYMENT_METHOD_LABELS } from '@/utils/format'
import { usePayments } from './api'

export default function PaymentsPage() {
  const [page, setPage] = useState(1)
  const { data, isPending, error, refetch } = usePayments({ page })
  const rows = data?.data ?? []
  const meta = data?.meta

  return (
    <>
      <PageHeader
        title="Payments"
        subtitle={meta ? `${meta.total} payments · ${naira(meta.totalNaira ?? 0)} collected` : undefined}
        action={
          <Link to="/tenants" className="text-sm font-medium text-ink-2 hover:underline">
            Record a payment from a tenant's page →
          </Link>
        }
      />
      {isPending ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="No payments yet" />
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-hairline text-left text-xs text-ink-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="py-3 font-medium">Tenant</th>
                  <th className="py-3 font-medium">Plan</th>
                  <th className="py-3 font-medium">Method</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-2.5 whitespace-nowrap">{dateTime(p.paidAt)}</td>
                    <td className="py-2.5">
                      {p.tenant ? (
                        <Link to={`/tenants/${p.tenant.id}`} className="hover:underline">
                          {p.tenant.fullName} <span className="text-ink-muted">· {p.tenant.flatLabel}</span>
                        </Link>
                      ) : null}
                    </td>
                    <td className="py-2.5">
                      <span className="mr-2">{p.plan?.name}</span>
                      {p.subscription ? <SubscriptionBadge status={p.subscription.status} /> : null}
                    </td>
                    <td className="py-2.5 text-ink-2">
                      {PAYMENT_METHOD_LABELS[p.method]}
                      {p.reference ? <span className="block text-xs text-ink-muted">{p.reference}</span> : null}
                    </td>
                    <td className="px-5 py-2.5 text-right font-medium tabular-nums">{naira(p.amountNaira)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {meta && meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Newer
          </Button>
          <span className="text-ink-2">
            Page {page} of {meta.pages}
          </span>
          <Button size="sm" variant="secondary" disabled={page >= meta.pages} onClick={() => setPage((p) => p + 1)}>
            Older
          </Button>
        </div>
      ) : null}
    </>
  )
}
