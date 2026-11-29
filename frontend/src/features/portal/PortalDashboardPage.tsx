import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { BarChart } from '@/components/charts/BarChart'
import { Meter } from '@/components/charts/Meter'
import { Logo } from '@/components/Logo'
import { Badge, OnlineDot } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/button-styles'
import { Card, CardHeader, ErrorState, Spinner } from '@/components/ui/Card'
import { useToast } from '@/components/ui/toast-context'
import { describePlan } from '@/features/payments/plan-utils'
import { groupPlans } from '@/features/payments/planCategories'
import { tenantTokenStore } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import type { Plan } from '@/types/api'
import { bytes, date, dateTime, duration, naira, relative, shortDay } from '@/utils/format'
import { portalApi, usePortal, type PortalBankDetails, type PortalDashboard, type PortalSubscription } from './api'
import { TermsContent } from './TermsContent'

export default function PortalDashboardPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data, isPending, error, refetch } = usePortal()

  const signOut = useCallback(() => {
    tenantTokenStore.clear()
    qc.removeQueries({ queryKey: ['portal'] })
    navigate('/my/login', { replace: true })
  }, [navigate, qc])

  useEffect(() => {
    window.addEventListener('portal:logout', signOut)
    return () => window.removeEventListener('portal:logout', signOut)
  }, [signOut])

  if (!tenantTokenStore.get()) return <Navigate to="/my/login" replace />
  if (isPending) return <Spinner />
  if (error) return <div className="p-4"><ErrorState error={error} onRetry={() => refetch()} /></div>
  if (data.terms.mustAccept) return <TermsGate version={data.terms.version} onSignOut={signOut} />

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Logo />
          <button type="button" onClick={signOut} className="cursor-pointer rounded-md px-2 py-1.5 text-sm font-medium text-ink-2 hover:text-ink-1">
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm text-ink-2">Hello,</p>
            <h1 className="text-2xl font-semibold tracking-tight">{data.tenant.fullName.split(' ')[0]}</h1>
            <p className="text-sm text-ink-muted">
              {data.tenant.flatLabel} · {data.tenant.username}
            </p>
          </div>
          {data.capabilities.liveSessions ? <OnlineDot online={data.online} /> : null}
        </div>

        {data.tenant.status === 'suspended' ? (
          <div role="alert" className="flex items-center gap-2.5 rounded-xl border border-warning bg-warning/15 p-4 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span>Your account is on hold. Please contact {data.business.name}.</span>
          </div>
        ) : null}

        <PlanHero current={data.current} queued={data.queued} />

        {data.capabilities.metering && data.usage.length ? (
          <Card>
            <CardHeader
              title="Your data use"
              subtitle={`Last 14 days · ${bytes(data.usage.reduce((s, d) => s + d.bytesDown + d.bytesUp, 0))}`}
            />
            <BarChart
              ariaLabel="Your daily data use for the last 14 days"
              data={data.usage.map((d) => ({ key: d.day, label: shortDay(d.day), value: d.bytesDown + d.bytesUp }))}
              format={bytes}
              height={140}
              labelEvery={3}
            />
          </Card>
        ) : null}

        <BuySection data={data} />

        {data.sessions.length ? (
          <Card>
            <CardHeader title="Recent connections" />
            <ul className="divide-y divide-hairline text-sm">
              {data.sessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {dateTime(s.startedAt)} {!s.endedAt ? <Badge tone="good">Now</Badge> : null}
                    <span className="block font-mono text-xs text-ink-muted">{s.macAddress}</span>
                  </span>
                  <span className="text-right text-ink-2">
                    {bytes(s.bytesDown + s.bytesUp)}
                    <span className="block text-xs text-ink-muted">{duration(s.startedAt, s.endedAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {data.payments.length ? (
          <Card>
            <CardHeader title="Your payments" />
            <ul className="divide-y divide-hairline text-sm">
              {data.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-2 py-2">
                  <span>
                    {p.planName}
                    <span className="block text-xs text-ink-muted">{date(p.paidAt)}</span>
                  </span>
                  <span className="font-medium tabular-nums">{naira(p.amountNaira)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {data.business.contactWhatsappLink ? (
          <a href={data.business.contactWhatsappLink} target="_blank" rel="noreferrer" className={cn(buttonClass({ variant: 'secondary' }), 'w-full')}>
            Need help? Message {data.business.name} on WhatsApp
          </a>
        ) : null}
        <p className="text-center text-xs text-ink-muted">
          <Link to="/terms" className="underline">
            Terms of use
          </Link>
          {data.terms.acceptedAt ? ` · accepted ${date(data.terms.acceptedAt)}` : ''}
        </p>
      </main>
    </div>
  )
}

function PlanHero({ current, queued }: { current: PortalSubscription | null; queued: PortalSubscription[] }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  if (!current) {
    return (
      <Card className="text-center">
        <p className="text-lg font-semibold">You don't have an active plan</p>
        <p className="mt-1 text-sm text-ink-2">Choose a plan below to get connected.</p>
      </Card>
    )
  }

  const msLeft = new Date(current.endsAt).getTime() - now
  const daysLeft = Math.max(0, Math.ceil(msLeft / 86_400_000))
  const hoursLeft = Math.max(0, Math.ceil(msLeft / 3_600_000))
  const timeLeft = daysLeft > 1 ? `${daysLeft} days` : `${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}`
  const capped = current.dataCapBytes != null
  const left = capped ? Math.max(0, current.dataCapBytes! - current.bytesUsed) : 0
  const exhausted = current.status === 'exhausted'

  return (
    <Card className={cn('p-5 sm:p-6', exhausted && 'border-critical/50')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-ink-2">{current.planName}</p>
        {exhausted ? <Badge tone="critical">Data used up</Badge> : <Badge tone="good">Active</Badge>}
      </div>

      {capped ? (
        <>
          <p className="mt-2 text-5xl font-semibold tracking-tight">{bytes(left)}</p>
          <p className="mt-1 text-sm text-ink-2">left of {bytes(current.dataCapBytes)}</p>
          <div className="mt-4">
            <Meter
              value={current.bytesUsed}
              max={current.dataCapBytes!}
              label="Data used"
              valueText={`${bytes(current.bytesUsed)} used · valid until ${dateTime(current.endsAt)} (${timeLeft})`}
            />
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-5xl font-semibold tracking-tight">{timeLeft}</p>
          <p className="mt-1 text-sm text-ink-2">
            left · unlimited data until {dateTime(current.endsAt)}
          </p>
          {current.bytesUsed > 0 ? <p className="mt-3 text-xs text-ink-muted">{bytes(current.bytesUsed)} used on this plan</p> : null}
        </>
      )}

      <p className="mt-4 text-xs text-ink-muted">
        {[current.downMbps && `Up to ${current.downMbps} Mbps`, current.maxDevices && `${current.maxDevices} device(s) at once`]
          .filter(Boolean)
          .join(' · ')}
      </p>

      {queued.length ? (
        <div className="mt-4 rounded-lg bg-surface-2 p-3 text-sm">
          ✓ Renewal ready: <span className="font-medium">{queued[0]!.planName}</span> starts {relative(queued[0]!.startsAt, now)}
        </div>
      ) : null}
    </Card>
  )
}

function BuySection({ data }: { data: PortalDashboard }) {
  // Reuse the admin grouping by giving portal plans the fields groupPlans/describePlan read.
  const plans = data.plans.map((p) => ({ ...p, sellable: true, isActive: true, requiresMetering: false, upMbps: null, sortOrder: 0, code: p.id })) as unknown as Plan[]
  const groups = groupPlans(plans)
  const byId = new Map(data.plans.map((p) => [p.id, p]))

  return (
    <section aria-labelledby="buy-heading" className="space-y-4">
      <div>
        <h2 id="buy-heading" className="text-lg font-semibold">
          {data.current ? 'Renew or top up' : 'Choose a plan'}
        </h2>
        {data.business.bankDetails || data.business.paymentInstructions ? (
          <PaymentDetailsBox bank={data.business.bankDetails} note={data.business.paymentInstructions} />
        ) : null}
      </div>
      {groups.map((g) => (
        <div key={g.id}>
          <p className="text-xs font-semibold tracking-wide text-ink-2 uppercase">{g.title}</p>
          <p className="mb-2 text-xs text-ink-muted">{g.blurb}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {g.plans.map((p) => {
              const link = byId.get(p.id)?.buyWhatsappLink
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
                  {p.description ? <p className="mt-1 text-xs text-ink-muted">{p.description}</p> : null}
                  {link ? (
                    <a href={link} target="_blank" rel="noreferrer" className={cn(buttonClass({ size: 'sm' }), 'mt-3')}>
                      Buy on WhatsApp
                    </a>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ))}
      <p className="text-xs text-ink-muted">Your plan is switched on as soon as your payment is confirmed.</p>
    </section>
  )
}

async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fallback below */
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(ta)
  return ok
}

function PaymentDetailsBox({ bank, note }: { bank: PortalBankDetails | null; note: string | null }) {
  const [copied, setCopied] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  return (
    <div className="mt-2 rounded-xl border border-hairline bg-surface p-4 text-sm">
      <p className="text-xs font-semibold tracking-wide text-ink-2 uppercase">How to pay</p>
      {bank ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <dl className="space-y-0.5">
            {bank.bankName ? (
              <div className="flex gap-2">
                <dt className="text-ink-muted">Bank:</dt>
                <dd className="font-medium">{bank.bankName}</dd>
              </div>
            ) : null}
            {bank.accountNumber ? (
              <div className="flex items-baseline gap-2">
                <dt className="text-ink-muted">Account:</dt>
                <dd className="font-mono text-base font-semibold tabular-nums">{bank.accountNumber}</dd>
              </div>
            ) : null}
            {bank.accountName ? (
              <div className="flex gap-2">
                <dt className="text-ink-muted">Name:</dt>
                <dd>{bank.accountName}</dd>
              </div>
            ) : null}
          </dl>
          {bank.accountNumber ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-live="polite"
              onClick={async () => {
                if (await copyText(bank.accountNumber!)) {
                  setCopied(true)
                  toast('Account number copied')
                }
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? 'Copied' : 'Copy account number'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {note ? <p className={cn('text-ink-2', bank && 'mt-2 border-t border-hairline pt-2')}>{note}</p> : null}
    </div>
  )
}

/** First visit (or after the terms change): read and accept before seeing the dashboard. */
function TermsGate({ version, onSignOut }: { version: string; onSignOut: () => void }) {
  const qc = useQueryClient()
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <Logo />
        <button type="button" onClick={onSignOut} className="cursor-pointer text-sm text-ink-2">
          Sign out
        </button>
      </div>
      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
        <p className="mb-4 rounded-lg bg-brand-soft/50 p-3 text-sm font-medium">Before you continue, please read and accept our terms of use.</p>
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          <TermsContent />
        </div>
        <label className="mt-5 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--brand)]" />
          <span>I have read and agree to the PulseFibre Terms of Use, including the rules on sharing and devices.</span>
        </label>
        {err ? <p role="alert" className="mt-2 text-sm text-critical-ink">{err}</p> : null}
        <Button
          className="mt-4 w-full"
          size="lg"
          disabled={!agreed}
          loading={busy}
          onClick={async () => {
            setBusy(true)
            setErr(null)
            try {
              await portalApi.acceptTerms(version)
              await qc.invalidateQueries({ queryKey: ['portal'] })
            } catch (e) {
              setErr(e instanceof Error ? e.message : 'Could not save')
            } finally {
              setBusy(false)
            }
          }}
        >
          Accept and continue
        </Button>
      </div>
    </main>
  )
}
