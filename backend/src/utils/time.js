import { config } from '../config/index.js';

export const HOUR = 3600 * 1000;
export const DAY = 24 * HOUR;

export const addHours = (date, hours) => new Date(new Date(date).getTime() + hours * HOUR);

/** "YYYY-MM" for a date in the business timezone (Africa/Lagos). */
export function monthKey(date, timeZone = config.timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(
    new Date(date),
  );
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}`;
}

export function monthsBetweenInclusive(fromKey, toKey) {
  const [y1, m1] = fromKey.split('-').map(Number);
  const [y2, m2] = toKey.split('-').map(Number);
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
}

export function addMonthsToKey(key, n) {
  const [y, m] = key.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Last n month keys ending at `key`, oldest first. */
export function lastMonthKeys(key, n) {
  return Array.from({ length: n }, (_, i) => addMonthsToKey(key, i - (n - 1)));
}

const pad2 = (n) => String(n).padStart(2, '0');
const fmtYmd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;

/** Calendar window [startDate, endDate) for an ISP monthly FUP reset day (1..28). */
export function billingCycleWindow(now = new Date(), resetDay = 1, timeZone = config.timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(now));
  const num = (t) => Number(parts.find((p) => p.type === t).value);
  const year = num('year');
  const month = num('month');
  const day = num('day');
  const reset = Math.min(28, Math.max(1, Math.trunc(Number(resetDay) || 1)));

  let startYear = year;
  let startMonth = month;
  let endYear = year;
  let endMonth = month;

  if (day >= reset) {
    endMonth += 1;
    if (endMonth > 12) {
      endMonth = 1;
      endYear += 1;
    }
  } else {
    startMonth -= 1;
    if (startMonth < 1) {
      startMonth = 12;
      startYear -= 1;
    }
  }

  const startUtc = Date.UTC(startYear, startMonth - 1, reset);
  const endUtc = Date.UTC(endYear, endMonth - 1, reset);
  const todayUtc = Date.UTC(year, month - 1, day);
  const daysTotal = Math.round((endUtc - startUtc) / DAY);
  const daysElapsed = Math.max(1, Math.round((todayUtc - startUtc) / DAY) + 1);
  const daysRemaining = Math.max(0, daysTotal - daysElapsed);

  return {
    startDate: fmtYmd(startYear, startMonth, reset),
    endDate: fmtYmd(endYear, endMonth, reset),
    daysElapsed,
    daysTotal,
    daysRemaining,
  };
}
