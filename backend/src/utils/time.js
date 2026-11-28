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
