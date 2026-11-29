import { useState } from 'react'
import { BarChart } from '@/components/charts/BarChart'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { Input, Select, Textarea } from '@/components/ui/Field'
import { useToast } from '@/components/ui/toast-context'
import type { Expense, FinanceSummary } from '@/types/api'
import { date, monthLabel, naira, nairaCompact } from '@/utils/format'
import {
  useBusiness,
  useCreateExpense,
  useDeleteExpense,
  useExpenses,
  useFinance,
  useUpdateBusiness,
  useUpdateFinanceSettings,
  type BusinessSettings,
} from './api'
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
          <SettingsCard key={JSON.stringify(data.settings)} settings={data.settings} />
          <PaymentInstructionsCard />
        </div>
      </div>
    </>
  )
}

function SettingsCard({ settings }: { settings: FinanceSummary['settings'] }) {
  const save = useUpdateFinanceSettings()
  const { toast } = useToast()
  const [line, setLine] = useState(String(settings.lineMonthlyCostNaira))
  const [other, setOther] = useState(String(settings.otherMonthlyCostNaira))
  const [launch, setLaunch] = useState(settings.launchDate ?? '')
  const [capGb, setCapGb] = useState(settings.lineMonthlyCapGb != null ? String(settings.lineMonthlyCapGb) : '')
  const [resetDay, setResetDay] = useState(String(settings.lineResetDay ?? 1))
  return (
    <Card>
      <CardHeader title="Monthly costs & line cap" />
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(
            {
              lineMonthlyCostNaira: Number(line),
              otherMonthlyCostNaira: Number(other),
              launchDate: launch || null,
              lineMonthlyCapGb: capGb.trim() ? Number(capGb) : null,
              lineResetDay: Math.min(28, Math.max(1, Number(resetDay) || 1)),
            },
            {
              onSuccess: () => toast('Monthly costs & line cap saved'),
              onError: (err) => toast(err instanceof Error ? err.message : 'Could not save settings', 'error'),
            },
          )
        }}
      >
        <Input label="Internet line (₦/month)" inputMode="numeric" value={line} onChange={(e) => setLine(e.target.value)} />
        <Input label="Other running costs (₦/month)" inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value)} hint="Reminders, electricity, airtime…" />
        <Input
          label="Monthly data cap / FUP (GB)"
          inputMode="numeric"
          placeholder="1000"
          value={capGb}
          onChange={(e) => setCapGb(e.target.value)}
          hint="e.g. 1000 for a 1 TB fair-use limit. Leave blank if unlimited."
        />
        <Input
          label="Billing reset day (1–28)"
          inputMode="numeric"
          value={resetDay}
          onChange={(e) => setResetDay(e.target.value)}
          hint="Day of the month your ISP data allowance resets."
        />
        <Input label="Launch date" type="date" value={launch} onChange={(e) => setLaunch(e.target.value)} hint="Leave blank to use your first payment" />
        <Button type="submit" size="sm" loading={save.isPending}>
          Save
        </Button>
        {save.isSuccess ? <span className="ml-2 text-sm text-good-ink">✓ Saved</span> : null}
        {save.isError ? <p className="text-sm text-critical-ink">{save.error.message}</p> : null}
      </form>
    </Card>
  )
}

function PaymentInstructionsCard() {
  const { data } = useBusiness()
  const key = data ? JSON.stringify(data) : 'loading'
  return (
    <Card>
      <CardHeader title="How tenants pay you" subtitle="Shown in renewal reminders and on the tenant portal" />
      <PaymentInstructionsForm key={key} initial={data} />
    </Card>
  )
}

function PaymentInstructionsForm({ initial }: { initial?: BusinessSettings }) {
  const save = useUpdateBusiness()
  const { toast } = useToast()
  const [bankName, setBankName] = useState(initial?.bankName ?? '')
  const [accountNumber, setAccountNumber] = useState(initial?.accountNumber ?? '')
  const [accountName, setAccountName] = useState(initial?.accountName ?? '')
  const [text, setText] = useState(initial?.paymentInstructions ?? '')
  const [phone, setPhone] = useState(initial?.ownerWhatsapp ?? '')

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(
          { bankName, accountNumber, accountName, paymentInstructions: text, ownerWhatsapp: phone },
          { onSuccess: () => toast('Payment details saved') },
        )
      }}
    >
      <Input
        label="Bank name"
        placeholder="e.g. GTBank, OPay, Moniepoint"
        value={bankName}
        onChange={(e) => setBankName(e.target.value)}
      />
      <Input
        label="Account number"
        inputMode="numeric"
        placeholder="0123456789"
        value={accountNumber}
        onChange={(e) => setAccountNumber(e.target.value)}
      />
      <Input
        label="Account name"
        placeholder="Your account name"
        value={accountName}
        onChange={(e) => setAccountName(e.target.value)}
      />
      <Textarea
        label="Payment note (optional)"
        placeholder="e.g. Send your transfer receipt on WhatsApp after paying."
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
      <Button type="submit" size="sm" loading={save.isPending} disabled={!initial}>
        Save
      </Button>
      {save.isSuccess ? <span className="ml-2 text-sm text-good-ink">✓ Saved</span> : null}
      {save.isError ? <p className="text-sm text-critical-ink">{save.error.message}</p> : null}
    </form>
  )
}

function ExpensesCard() {
  const { data: expenses = [], isPending } = useExpenses()
  const create = useCreateExpense()
  const remove = useDeleteExpense()
  const { toast } = useToast()
  const [form, setForm] = useState(() => ({
    label: '',
    category: 'setup' as Expense['category'],
    amountNaira: '',
    incurredAt: new Date().toISOString().slice(0, 10),
  }))
  const [err, setErr] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; label: string } | null>(null)

  return (
    <Card>
      <CardHeader title="Expenses" subtitle="Equipment and one-off costs (the monthly line cost is counted automatically)" />
      {isPending ? (
        <Spinner />
      ) : expenses.length === 0 ? (
        <EmptyState title="No expenses yet">e.g. Mini UPS ₦45,000, MikroTik hAP ax² ₦120,000</EmptyState>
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
              <span className="flex items-center gap-2">
                <span className="font-medium tabular-nums">{naira(e.amountNaira)}</span>
                <button
                  type="button"
                  className="cursor-pointer rounded-md px-2.5 py-2 text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-critical-ink"
                  aria-label={`Delete ${e.label}`}
                  onClick={() => setDeleting({ id: e.id, label: e.label })}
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
            toast('Expense added')
          } catch (e2) {
            setErr(e2 instanceof Error ? e2.message : 'Could not add')
          }
        }}
      >
        <Input label="What" placeholder="Mini UPS (SKE POE-930P-LFP)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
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

      <ConfirmModal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete expense?"
        description={deleting ? `Remove "${deleting.label}" from your expense records?` : ''}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleting) return
          await remove.mutateAsync(deleting.id)
          setDeleting(null)
          toast('Expense deleted', 'info')
        }}
      />
    </Card>
  )
}
