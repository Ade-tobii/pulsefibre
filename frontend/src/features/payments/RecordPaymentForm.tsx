import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, buttonClass } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Field'
import { ApiError } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import type { Plan, Subscription } from '@/types/api'
import { bytes, dateTime, naira, PAYMENT_METHOD_LABELS } from '@/utils/format'
import { usePlans, useRecordPayment, type RecordPaymentResult } from './api'
import { groupPlans } from './planCategories'

const schema = z.object({
  planId: z.string().min(1, 'Choose a plan'),
  amountNaira: z.string().trim().regex(/^\d+$/, 'Enter a whole naira amount'),
  method: z.enum(['bank_transfer', 'cash', 'pos', 'other']),
  reference: z.string().max(80).optional(),
  note: z.string().max(300).optional(),
  startMode: z.enum(['now', 'after_current']),
})
type Values = z.infer<typeof schema>

export function describePlan(p: Plan) {
  const parts = [p.dataCapMb ? bytes(p.dataCapMb * 1024 * 1024) : p.kind === 'topup' ? null : 'No data limit']
  if (p.durationHours) {
    const days = Math.round(p.durationHours / 24)
    parts.push(p.durationHours === 24 ? '24 hours' : p.category === 'bundle' ? `valid ${days} days` : `${days} days`)
  }
  if (p.downMbps) parts.push(`${p.downMbps} Mbps`)
  if (p.maxDevices) parts.push(`${p.maxDevices} device${p.maxDevices > 1 ? 's' : ''}`)
  return parts.filter(Boolean).join(' · ')
}

export function RecordPaymentForm({
  tenantId,
  tenantName,
  activeSubscription,
  onDone,
}: {
  tenantId: string
  tenantName: string
  activeSubscription: Subscription | null
  onDone?: () => void
}) {
  const { data: plans = [] } = usePlans()
  const record = useRecordPayment()
  const [result, setResult] = useState<RecordPaymentResult | null>(null)

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { planId: '', amountNaira: '', method: 'bank_transfer', startMode: 'after_current' },
  })

  const planId = watch('planId')
  const startMode = watch('startMode')
  const plan = useMemo(() => plans.find((p) => p.id === planId), [plans, planId])
  const activePlans = plans.filter((p) => p.isActive)

  useEffect(() => {
    if (plan) setValue('amountNaira', String(plan.priceNaira))
  }, [plan, setValue])

  const showStartMode = Boolean(activeSubscription && plan && plan.kind !== 'topup')

  const onSubmit = handleSubmit(async (values) => {
    try {
      const r = await record.mutateAsync({
        tenantId,
        planId: values.planId,
        amountNaira: Number(values.amountNaira),
        method: values.method,
        reference: values.reference?.trim() || undefined,
        note: values.note?.trim() || undefined,
        startMode: showStartMode ? values.startMode : 'now',
      })
      setResult(r.data)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'DUPLICATE_PAYMENT') setError('reference', { message: e.message })
      else setError('root', { message: e instanceof Error ? e.message : 'Could not record payment' })
    }
  })

  if (result) {
    const { outcome, subscription, sync, receiptWhatsappLink } = result
    return (
      <div className="space-y-4" role="status">
        <div className="rounded-lg bg-good/10 p-4">
          <p className="font-semibold text-good-ink">✓ Payment recorded</p>
          <p className="mt-1 text-sm text-ink-1">
            {outcome === 'topped_up'
              ? `${tenantName}'s data was topped up.`
              : outcome === 'scheduled'
                ? `${subscription.planName} is queued: starts ${dateTime(subscription.startsAt)}, ends ${dateTime(subscription.endsAt)}.`
                : `${subscription.planName} is active until ${dateTime(subscription.endsAt)}.`}
          </p>
          {sync && !sync.ok ? (
            <p className="mt-2 text-sm text-critical-ink">
              ■ The router could not be updated ({sync.error}). PulseFibre will retry automatically every 5 minutes.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {receiptWhatsappLink ? (
            <a href={receiptWhatsappLink} target="_blank" rel="noreferrer" className={buttonClass({ variant: 'primary' })}>
              Send receipt on WhatsApp
            </a>
          ) : null}
          <Button variant="secondary" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Plan</legend>
        <div className="space-y-4">
          {groupPlans(activePlans).map((group) => (
            <div key={group.id} role="group" aria-labelledby={`cat-${group.id}`}>
              <p id={`cat-${group.id}`} className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
                {group.title}
              </p>
              <p className="mb-2 text-xs text-ink-muted">{group.blurb}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {group.plans.map((p) => (
                  <label
                    key={p.id}
                    className={cn(
                      'flex cursor-pointer flex-col rounded-lg border p-3 text-sm transition-colors',
                      planId === p.id ? 'border-brand bg-brand-soft/40' : 'border-hairline hover:bg-surface-2',
                      !p.sellable && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium">
                        <input type="radio" value={p.id} disabled={!p.sellable} className="accent-[var(--brand)]" {...register('planId')} />
                        {p.name}
                      </span>
                      <span className="font-semibold">{naira(p.priceNaira)}</span>
                    </span>
                    <span className="mt-1 pl-6 text-xs text-ink-2">{describePlan(p)}</span>
                    {!p.sellable && p.requiresMetering ? (
                      <span className="mt-1 pl-6 text-xs text-ink-muted">Available once the MikroTik is connected</span>
                    ) : null}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {errors.planId ? (
          <p role="alert" className="mt-1 text-sm text-critical-ink">
            {errors.planId.message}
          </p>
        ) : null}
      </fieldset>

      {showStartMode && activeSubscription ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">When should it start?</legend>
          <div className="space-y-2 text-sm">
            <label className="flex items-start gap-2">
              <input type="radio" value="after_current" className="mt-1 accent-[var(--brand)]" {...register('startMode')} />
              <span>
                After the current plan ends <span className="text-ink-2">({activeSubscription.planName}, ends {dateTime(activeSubscription.endsAt)})</span>
                <span className="block text-xs text-ink-muted">Recommended for renewals: no days are lost.</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" value="now" className="mt-1 accent-[var(--brand)]" {...register('startMode')} />
              <span>
                Now, replacing the current plan
                {startMode === 'now' ? (
                  <span className="block text-xs text-critical-ink">The remaining time on {activeSubscription.planName} will be lost.</span>
                ) : null}
              </span>
            </label>
          </div>
        </fieldset>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Amount received (₦)"
          inputMode="numeric"
          error={errors.amountNaira?.message}
          hint={plan && Number(watch('amountNaira')) !== plan.priceNaira ? `Plan price is ${naira(plan.priceNaira)}` : undefined}
          {...register('amountNaira')}
        />
        <Select label="Paid by" {...register('method')}>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <Input
        label="Transfer reference (optional)"
        placeholder="e.g. last 6 digits of the session ID"
        hint="Stops the same transfer being recorded twice."
        error={errors.reference?.message}
        {...register('reference')}
      />
      <Textarea label="Note (optional)" {...register('note')} />

      {errors.root ? (
        <p role="alert" className="text-sm text-critical-ink">
          {errors.root.message}
        </p>
      ) : null}
      <Button type="submit" className="w-full sm:w-auto" loading={isSubmitting}>
        Record payment{plan ? ` · ${naira(Number(watch('amountNaira')) || 0)}` : ''}
      </Button>
    </form>
  )
}
