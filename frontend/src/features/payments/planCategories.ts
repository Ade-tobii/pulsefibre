import type { Plan, PlanCategory } from '@/types/api'

export const PLAN_CATEGORIES: { id: PlanCategory; title: string; blurb: string }[] = [
  { id: 'time', title: 'Time passes', blurb: 'No data limit for a set time' },
  { id: 'monthly_data', title: 'Monthly data', blurb: 'A data allowance for 30 days' },
  {
    id: 'bundle',
    title: 'Flexi bundles',
    blurb: 'Pay for data, not time. Long expiry, so power cuts never waste what you paid for',
  },
  { id: 'topup', title: 'Top-ups', blurb: 'Add data to an active data plan or Flexi bundle' },
]

export function groupPlans(plans: Plan[]) {
  return PLAN_CATEGORIES.map((c) => ({
    ...c,
    plans: plans.filter((p) => p.category === c.id).sort((a, b) => a.priceNaira - b.priceNaira),
  })).filter((g) => g.plans.length > 0)
}
