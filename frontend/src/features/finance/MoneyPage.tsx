import { useEffect, useState } from 'react'
import { BarChart } from '@/components/charts/BarChart'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { Input, Select, Textarea } from '@/components/ui/Field'
import type { Expense } from '@/types/api'
import { date, monthLabel, naira, nairaCompact } from '@/utils/format'
import { useBusiness, useCreateExpense, useDeleteExpense, useExpenses, useFinance, useUpdateBusiness, useUpdateFinanceSettings } from './api'
import { BreakEvenCard } from './BreakEvenCard'

const CATEGORY_LABEL: Record<Expense['category'], string> = { setup: 'Setup (one-time)', monthly: 'Running cost', other: 'Other' }

export default function MoneyPage() {
  const { data, isPending, error, refetch } = useFinance()
  if (isPending) return <Spinner />
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />

  return (
    <>
      <PageHeader title="Money" subtitle="Running costs, equipment you bought, and when PulseFibre pays for itself" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Revenue by month" subtitle={`Line ${naira(data.settings.lineMonthlyCostNaira)} + other ${naira(data.settings.otherMonthlyCostNaira)} a month`} />
            <BarChart
              ariaLabel="Revenue by month"
              data={data.history.map((h) => ({ key: h.month, label: monthLabel(h.month), value: h.revenue }))}
              format={naira}
              axisFormat={nairaCompact}
              reference={{ value: data.monthlyCost, label: `Running cost ${nairaCompact(data.monthlyCost)}` }}
            />
          </Card>
          <ExpensesCard />
        </div>
        <div className="space-y-6">
          <BreakEvenCard breakEven={data.breakEven} />
          <SettingsCard settings={data.settings} />
          <PaymentInstructionsCard />
        </div>
      </div>
    </>
  )
}

function SettingsCard({ settings }: { settings: { lineMonthlyCostNaira: number; otherMonthlyCostNaira: number; launchDate: string | null } }) {
  const save = useUpdateFinanceSettings()
  const [line, setLine] = useState(String(settings.lineMonthlyCostNaira))
  const [other, setOther] = useState(String(settings.otherMonthlyCostNaira))
  const [launch, setLaunch] = useState(settings.launchDate ?? '')
  return (
    <Card>
      <CardHeader title="Monthly costs" />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ lineMonthlyCostNaira: Number(line), otherMonthlyCostNaira: Number(other), launchDate: launch || null })
        }}
      >
        <Input label="MTN line (₦/month)" inputMode="numeric" value={line} onChange={(e) => setLine(e.target.value)} />
        <Input label="Other running costs (₦/month)" inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value)} hint="Reminders, electricity, airtime…" />
        <Input label="Launch date" type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} hint="Leave blank to use your first payment" />
        <Button type="submit" size="sm" loading={save.isPending}>
          Save
        </Button>
        {save.isSuccess ? <span className="ml-2 text-sm text-good-ink">✓ Saved</span> : null}
      </form>
    </Card>
  )
}

function PaymentInstructionsCard() {
  const { data } = useBusiness()
  const save = useUpdateBusiness()
  const [text, setText] = useState('')
  const [phone, setPhone] = useState('')
  useEffect(() => {
    setText(data?.paymentInstructions ?? '')
    setPhone(data?.ownerWhatsapp ?? '')
  }, [data])
  return (
    <Card>
      <CardHeader title="How tenants pay you" subtitle="Shown in renewal reminders and on the tenant portal" />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ paymentInstructions: text, ownerWhatsapp: phone })
        }}
      >
        <Textarea
          label="Payment instructions"
          placeholder="Transfer to GTBank 0123456789 (Your Name) and send the receipt here."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Input
          label="Your WhatsApp number"
          inputMode="tel"
          placeholder="0803 123 4567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          hint="Tenants' Buy and Help buttons in their portal message this number"
        />
        <Button type="submit" size="sm" loading={save.isPending}>
          Save
        </Button>
        {save.isSuccess ? <span className="ml-2 text-sm text-good-ink">✓ Saved</span> : null}
        {save.isError ? <p className="text-sm text-critical-ink">{save.error.message}</p> : null}
      </form>
    </Card>
  )
}

function ExpensesCard() {
  const { data: expenses = [], isPending } = useExpenses()
  const create = useCreateExpense()
  const remove = useDeleteExpense()
  const [form, setForm] = useState({ label: '', category: 'setup' as Expense['category'], amountNaira: '', incurredAt: new Date().toISOString().slice(0, 10) })
  const [err, setErr] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader title="Expenses" subtitle="Equipment and one-off costs (the monthly line cost is counted automatically)" />
      {isPending ? (
        <Spinner />
      ) : expenses.length === 0 ? (
        <EmptyState title="No expenses yet">e.g. Mini UPS ₦45,000, MikroTik hAP ax² ₦90,000</EmptyState>
      ) : (
        <ul className="divide-y divide-hairline text-sm">
          {expenses.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {e.label}
                <span className="block text-xs text-ink-muted">
                  {CATEGORY_LABEL[e.category]} · {date(e.incurredAt)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="font-medium tabular-nums">{naira(e.amountNaira)}</span>
                <button
                  type="button"
                  className="text-xs text-ink-2 hover:text-critical-ink"
                  aria-label={`Delete ${e.label}`}
                  onClick={() => confirm(`Delete "${e.label}"?`) && remove.mutate(e.id)}
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-4 grid gap-3 border-t border-hairline pt-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault()
          setErr(null)
          try {
            await create.mutateAsync({ ...form, amountNaira: Number(form.amountNaira), note: null })
            setForm((f) => ({ ...f, label: '', amountNaira: '' }))
          } catch (e2) {
            setErr(e2 instanceof Error ? e2.message : 'Could not add')
          }
        }}
      >
        <Input label="What" placeholder="Mini UPS (SKE POE-830P)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        <Input label="Amount (₦)" inputMode="numeric" value={form.amountNaira} onChange={(e) => setForm({ ...form, amountNaira: e.target.value })} />
        <Select label="Type" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Expense['category'] })}>
          {Object.entries(CATEGORY_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Input label="Date" type="date" value={form.incurredAt} onChange={(e) => setForm({ ...form, incurredAt: e.target.value })} />
        {err ? (
          <p role="alert" className="text-sm text-critical-ink sm:col-span-2">
            {err}
          </p>
        ) : null}
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" loading={create.isPending} disabled={!form.label || !form.amountNaira}>
            Add expense
          </Button>
        </div>
      </form>
    </Card>
  )
}
