import { QueryTypes } from 'sequelize';
import { config } from '../../config/index.js';
import { Expense, Payment, sequelize } from '../../db/models.js';
import { AppError } from '../../utils/AppError.js';
import { addMonthsToKey, lastMonthKeys, monthKey, monthsBetweenInclusive } from '../../utils/time.js';
import { audit } from '../audit/audit.service.js';
import { getSetting, updateSetting } from '../settings/settings.service.js';

/**
 * Break-even = when everything tenants have paid covers every naira you've spent:
 *   net = revenue − (monthly running cost × months since launch) − setup purchases − other expenses
 * Projection uses the average monthly profit of the last 3 months.
 */
export function computeBreakEven({ revenueByMonth, launchKey, nowKey, monthlyCost, setupTotal, otherExpenses }) {
  const months = monthsBetweenInclusive(launchKey, nowKey);
  const revenueTotal = Object.entries(revenueByMonth)
    .filter(([k]) => k >= launchKey)
    .reduce((s, [, v]) => s + v, 0);
  const runningCostTotal = months * monthlyCost;
  const net = revenueTotal - runningCostTotal - setupTotal - otherExpenses;
  const operatingSurplus = revenueTotal - runningCostTotal - otherExpenses;
  const setupRecovered = Math.max(0, Math.min(setupTotal, operatingSurplus));

  const recent = lastMonthKeys(nowKey, Math.min(3, months)).map((k) => (revenueByMonth[k] ?? 0) - monthlyCost);
  const avgMonthlyProfit = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);

  let status;
  let monthsToBreakEven = null;
  let projectedMonth = null;
  if (net >= 0) status = 'profitable';
  else if (avgMonthlyProfit > 0) {
    status = 'on_track';
    monthsToBreakEven = Math.ceil(-net / avgMonthlyProfit);
    projectedMonth = addMonthsToKey(nowKey, monthsToBreakEven);
  } else status = 'not_covering_costs';

  return {
    status,
    launchMonth: launchKey,
    monthsSinceLaunch: months,
    revenueTotal,
    runningCostTotal,
    setupTotal,
    otherExpenses,
    setupRecovered,
    net,
    avgMonthlyProfit,
    monthsToBreakEven,
    projectedMonth,
  };
}

export async function summary(now = new Date()) {
  const fin = await getSetting('finance');
  const monthlyCost = fin.lineMonthlyCostNaira + fin.otherMonthlyCostNaira;

  const byMonth = await sequelize.query(
    `SELECT to_char(paid_at AT TIME ZONE :tz, 'YYYY-MM') AS month, SUM(amount_naira)::int AS total
       FROM payments GROUP BY 1`,
    { replacements: { tz: config.timezone }, type: QueryTypes.SELECT },
  );
  const revenueByMonth = Object.fromEntries(byMonth.map((r) => [r.month, r.total]));

  const expenses = await Expense.findAll();
  const setupTotal = expenses.filter((e) => e.category === 'setup').reduce((s, e) => s + e.amountNaira, 0);
  const otherExpenses = expenses.filter((e) => e.category !== 'setup').reduce((s, e) => s + e.amountNaira, 0);

  const nowKey = monthKey(now);
  const firstPayment = await Payment.min('paidAt');
  const firstExpense = expenses.length ? expenses.map((e) => e.incurredAt).sort()[0] : null;
  const launchKey = fin.launchDate
    ? fin.launchDate.slice(0, 7)
    : [firstPayment && monthKey(firstPayment), firstExpense?.slice(0, 7), nowKey].filter(Boolean).sort()[0];

  const thisMonthRevenue = revenueByMonth[nowKey] ?? 0;
  return {
    settings: fin,
    monthlyCost,
    thisMonth: {
      month: nowKey,
      revenue: thisMonthRevenue,
      cost: monthlyCost,
      profit: thisMonthRevenue - monthlyCost,
      coveragePercent: monthlyCost ? Math.round((thisMonthRevenue / monthlyCost) * 100) : null,
    },
    history: lastMonthKeys(nowKey, 6).map((k) => ({
      month: k,
      revenue: revenueByMonth[k] ?? 0,
      cost: k >= launchKey ? monthlyCost : 0,
    })),
    breakEven: computeBreakEven({ revenueByMonth, launchKey, nowKey, monthlyCost, setupTotal, otherExpenses }),
  };
}

export const updateSettings = (patch, { actorId }) =>
  updateSetting('finance', patch).then(async (v) => {
    await audit({ actorId, action: 'finance.settings', entityType: 'setting', entityId: 'finance', data: patch });
    return v;
  });

export const updateBusiness = (patch, { actorId }) =>
  updateSetting('business', patch).then(async (v) => {
    await audit({ actorId, action: 'finance.business', entityType: 'setting', entityId: 'business', data: patch });
    return v;
  });

export const listExpenses = () => Expense.findAll({ order: [['incurredAt', 'DESC']] });

export async function createExpense(input, { actorId }) {
  const e = await Expense.create(input);
  await audit({ actorId, action: 'expense.create', entityType: 'expense', entityId: e.id, data: input });
  return e;
}

export async function deleteExpense(id, { actorId }) {
  const e = await Expense.findByPk(id);
  if (!e) throw AppError.notFound('Expense');
  await e.destroy();
  await audit({ actorId, action: 'expense.delete', entityType: 'expense', entityId: id, data: e.toJSON() });
}
