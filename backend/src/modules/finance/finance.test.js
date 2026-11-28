import { describe, expect, test } from 'vitest';
import { computeBreakEven } from './finance.service.js';

const base = { monthlyCost: 32000, setupTotal: 45000, otherExpenses: 0 };

describe('computeBreakEven', () => {
  test('6 tenants on Unlimited recover a ₦45k UPS in month 2', () => {
    const r = computeBreakEven({ ...base, revenueByMonth: { '2026-12': 60000 }, launchKey: '2026-12', nowKey: '2026-12' });
    expect(r).toMatchObject({ net: -17000, avgMonthlyProfit: 28000, status: 'on_track', monthsToBreakEven: 1, projectedMonth: '2027-01' });
    expect(r.setupRecovered).toBe(28000);
  });

  test('profitable once cumulative revenue covers everything', () => {
    const r = computeBreakEven({
      ...base,
      revenueByMonth: { '2026-12': 60000, '2027-01': 60000 },
      launchKey: '2026-12',
      nowKey: '2027-01',
    });
    expect(r).toMatchObject({ status: 'profitable', net: 11000, setupRecovered: 45000, monthsSinceLaunch: 2 });
  });

  test('flags when revenue does not cover running costs', () => {
    const r = computeBreakEven({ ...base, revenueByMonth: { '2026-12': 20000 }, launchKey: '2026-12', nowKey: '2026-12' });
    expect(r).toMatchObject({ status: 'not_covering_costs', monthsToBreakEven: null });
  });

  test('ignores revenue recorded before the launch month', () => {
    const r = computeBreakEven({
      ...base,
      setupTotal: 0,
      revenueByMonth: { '2026-10': 99999, '2026-12': 32000 },
      launchKey: '2026-12',
      nowKey: '2026-12',
    });
    expect(r.revenueTotal).toBe(32000);
    expect(r.net).toBe(0);
  });
});
