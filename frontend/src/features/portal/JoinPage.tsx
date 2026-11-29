import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { Badge } from '@/components/ui/Badge'
import { buttonClass } from '@/components/ui/button-styles'
import { ErrorState, Spinner } from '@/components/ui/Card'
import { describePlan } from '@/features/payments/plan-utils'
import { groupPlans } from '@/features/payments/planCategories'
import { api } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import type { Plan } from '@/types/api'
import { naira } from '@/utils/format'
import type { PortalPlan } from './api'

interface PublicPlans {
  business: { name: string; joinWhatsappLink: string | null }
  plans: PortalPlan[]
}

/**
 * Public page for people who aren't customers yet. The Wi-Fi login page links here, and the
 * router allows it before payment (walled garden).
 */
export default function JoinPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['portal', 'public-plans'],
    queryFn: () => api<PublicPlans>('/portal/plans', { as: 'tenant' }).then((r) => r.data),
  })

  if (isPending) return <Spinner />
  if (error) return <div className="p-4"><ErrorState error={error} onRetry={() => refetch()} /></div>

  const asPlans = data.plans.map((p) => ({ ...p, sellable: true, isActive: true, requiresMetering: false, upMbps: null, sortOrder: 0, code: p.id })) as unknown as Plan[]
  const links = new Map(data.plans.map((p) => [p.id, p.buyWhatsappLink]))

  return (
    <div className="min-h-dvh">
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <Logo />
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Fast home internet for our building</h1>
          <p className="text-sm text-ink-2">Pick a plan, pay by transfer, and you're online the same day.</p>
        </div>

        <ol className="grid gap-2 rounded-xl border border-hairline bg-surface p-4 text-sm sm:grid-cols-3">
          {['Choose a plan below and message us on WhatsApp', 'Pay by bank transfer and send the receipt', 'Get your username and password, then sign in on the Wi-Fi'].map(
            (step, i) => (
              <li key={step} className="flex gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-on-brand">{i + 1}</span>
                <span className="text-ink-2">{step}</span>
              </li>
            ),
          )}
        </ol>

        {groupPlans(asPlans).map((g) => (
          <section key={g.id} aria-labelledby={`join-${g.id}`}>
            <h2 id={`join-${g.id}`} className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
              {g.title}
            </h2>
            <p className="mb-2 text-xs text-ink-muted">{g.blurb}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {g.plans.map((p) => {
                const featured = p.kind === 'unlimited'
                return (
                  <div
                    key={p.id}
                    className={cn(
                      'flex flex-col rounded-xl border bg-surface p-4',
                      featured ? 'border-brand/50 ring-1 ring-brand/20' : 'border-hairline',
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        {p.name}
                        {featured ? <Badge tone="info">Best value</Badge> : null}
                      </span>
                      <span className="text-lg font-semibold">{naira(p.priceNaira)}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-2">{describePlan(p)}</p>
                    {links.get(p.id) ? (
                      <a href={links.get(p.id)!} target="_blank" rel="noreferrer" className={cn(buttonClass({ size: 'sm' }), 'mt-3')}>
                        I want this on WhatsApp
                      </a>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </section>
        ))}

        {data.business.joinWhatsappLink ? (
          <a href={data.business.joinWhatsappLink} target="_blank" rel="noreferrer" className={cn(buttonClass({ variant: 'secondary' }), 'w-full')}>
            Questions? Message {data.business.name} on WhatsApp
          </a>
        ) : null}
        <p className="rounded-xl border border-hairline bg-surface p-4 text-sm text-ink-2">
          <span className="font-medium text-ink-1">Sharing rules:</span> Unlimited and Day Pass are for your own devices only (Unlimited: 2 at once).
          Hotspot sharing on them is detected and blocked. Data plans and Flexi bundles can be shared with up to 5 devices, and everything used
          counts against your data.{' '}
          <Link to="/terms" className="font-medium underline">
            Read the terms
          </Link>
        </p>
        <p className="text-center text-sm text-ink-2">
          Already a customer?{' '}
          <Link to="/my/login" className="font-medium underline">
            Sign in to your account
          </Link>
        </p>
      </main>
    </div>
  )
}
