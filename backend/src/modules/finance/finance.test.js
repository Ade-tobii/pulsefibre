import { describe, expect, test } from 'vitest';
import { billingCycleWindow } from '../../utils/time.js';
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

describe('billingCycleWindow', () => {
  test('computes calendar month window for resetDay=1', () => {
    const w = billingCycleWindow(new Date('2026-11-15T12:00:00Z'), 1, 'Africa/Lagos');
    expect(w).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-12-01',
      daysElapsed: 15,
      daysTotal: 30,
      daysRemaining: 15,
    });
  });

  test('uses previous month start when before resetDay', () => {
    const w = billingCycleWindow(new Date('2026-11-10T12:00:00Z'), 20, 'Africa/Lagos');
    expect(w).toEqual({
      startDate: '2026-10-20',
      endDate: '2026-11-20',
      daysElapsed: 22,
      daysTotal: 31,
      daysRemaining: 9,
    });
  });

  test('rolls forward across year boundary in December', () => {
    const w = billingCycleWindow(new Date('2026-12-25T12:00:00Z'), 20, 'Africa/Lagos');
    expect(w).toEqual({
      startDate: '2026-12-20',
      endDate: '2027-01-20',
      daysElapsed: 6,
      daysTotal: 31,
      daysRemaining: 25,
    });
  });

  test('rolls backward across year boundary in January', () => {
    const w = billingCycleWindow(new Date('2026-01-05T12:00:00Z'), 15, 'Africa/Lagos');
    expect(w).toEqual({
      startDate: '2025-12-15',
      endDate: '2026-01-15',
      daysElapsed: 22,
      daysTotal: 31,
      daysRemaining: 9,
    });
  });
});
