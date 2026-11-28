import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import type { Plan, PlanCategory } from '@/types/api'
import { naira } from '@/utils/format'
import { useCreatePlan, usePlans, useUpdatePlan } from './api'
import { groupPlans, PLAN_CATEGORIES } from './planCategories'
import { describePlan } from './RecordPaymentForm'

export default function PlansPage() {
  const { data: plans = [], isPending, error, refetch } = usePlans()
  const [editing, setEditing] = useState<Plan | null>(null)
  const [creating, setCreating] = useState(false)

  if (isPending) return <Spinner />
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />

  return (
    <>
      <PageHeader
        title="Plans"
        subtitle="Tenants pick whichever suits them. Edits apply to new purchases; existing plans keep what was paid for."
        action={<Button onClick={() => setCreating(true)}>New plan</Button>}
      />
      <div className="space-y-8">
        {groupPlans(plans).map((group) => (
          <section key={group.id} aria-labelledby={`plans-${group.id}`}>
            <h2 id={`plans-${group.id}`} className="text-lg font-semibold">
              {group.title}
            </h2>
            <p className="mb-3 text-sm text-ink-2">{group.blurb}</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.plans.map((p) => (
                <Card key={p.id} className="flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold">{p.name}</h3>
                    {!p.isActive ? (
                      <Badge>Hidden</Badge>
                    ) : !p.sellable ? (
                      <Badge tone="warning">Needs MikroTik</Badge>
                    ) : (
                      <Badge tone="good">On sale</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-2xl font-semibold">{naira(p.priceNaira)}</p>
                  <p className="mt-1 text-sm text-ink-2">{describePlan(p)}</p>
                  {p.dataCapMb ? (
                    <p className="mt-0.5 text-xs text-ink-muted">{naira(p.priceNaira / (p.dataCapMb / 1024))} per GB</p>
                  ) : null}
                  {p.description ? <p className="mt-2 text-sm text-ink-muted">{p.description}</p> : null}
                  <div className="mt-auto pt-4">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                      Edit
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? ''}`}>
        {editing ? <PlanForm plan={editing} onDone={() => setEditing(null)} /> : null}
      </Modal>
      <Modal open={creating} onClose={() => setCreating(false)} title="New plan">
        {creating ? <PlanForm onDone={() => setCreating(false)} /> : null}
      </Modal>
    </>
  )
}

function PlanForm({ plan, onDone }: { plan?: Plan; onDone: () => void }) {
  const update = useUpdatePlan()
  const create = useCreatePlan()
  const [category, setCategory] = useState<PlanCategory>(plan?.category ?? 'bundle')
  const [v, setV] = useState({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    priceNaira: plan ? String(plan.priceNaira) : '',
    dataGb: plan?.dataCapMb ? String(plan.dataCapMb / 1024) : '',
    days: plan?.durationHours ? String(plan.durationHours / 24) : '60',
    downMbps: String(plan?.downMbps ?? 10),
    upMbps: String(plan?.upMbps ?? 3),
    maxDevices: String(plan?.maxDevices ?? 2),
    isActive: plan?.isActive ?? true,
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s))

  const hasData = category !== 'time'
  const hasTime = category !== 'topup'

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setErr(null)
        try {
          const body: Partial<Plan> = {
            name: v.name,
            description: v.description || null,
            priceNaira: num(v.priceNaira),
            isActive: v.isActive,
          }
          if (hasData) body.dataCapMb = Math.round((num(v.dataGb) ?? 0) * 1024)
          if (hasTime) {
            body.durationHours = Math.round((num(v.days) ?? 0) * 24)
            body.downMbps = num(v.downMbps)
            body.upMbps = num(v.upMbps)
            body.maxDevices = num(v.maxDevices)
          }
          if (plan) await update.mutateAsync({ id: plan.id, ...body })
          else await create.mutateAsync({ ...body, category })
          onDone()
        } catch (e2) {
          setErr(e2 instanceof Error ? e2.message : 'Could not save')
        }
      }}
    >
      {plan ? null : (
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as PlanCategory)}>
          {PLAN_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}: {c.blurb}
            </option>
          ))}
        </Select>
      )}
      <Input label="Name" placeholder={category === 'bundle' ? 'e.g. Flexi 50GB' : undefined} value={v.name} onChange={set('name')} />
      <Input label="Short description (optional)" value={v.description} onChange={set('description')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Price (₦)" inputMode="numeric" value={v.priceNaira} onChange={set('priceNaira')} />
        {hasData ? <Input label="Data (GB)" inputMode="decimal" value={v.dataGb} onChange={set('dataGb')} /> : null}
        {hasTime ? (
          <>
            <Input
              label={category === 'time' ? 'Length (days)' : 'Expires after (days)'}
              inputMode="decimal"
              value={v.days}
              onChange={set('days')}
              hint={category === 'time' ? '1 = 24 hours' : 'Unused data is lost after this'}
            />
            <Input label="Download speed (Mbps)" inputMode="numeric" value={v.downMbps} onChange={set('downMbps')} />
            <Input label="Upload speed (Mbps)" inputMode="numeric" value={v.upMbps} onChange={set('upMbps')} />
            <Input label="Devices at once" inputMode="numeric" value={v.maxDevices} onChange={set('maxDevices')} />
          </>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.isActive} onChange={set('isActive')} className="accent-[var(--brand)]" />
        On sale
      </label>
      {err ? (
        <p role="alert" className="text-sm text-critical-ink">
          {err}
        </p>
      ) : null}
      <Button type="submit" loading={update.isPending || create.isPending}>
        {plan ? 'Save plan' : 'Create plan'}
      </Button>
    </form>
  )
}
