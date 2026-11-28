import { describe, expect, test } from 'vitest';
import { formatBytes, normalizeMac, parseRouterOsDuration, toIntlPhone } from './format.js';

describe('format helpers', () => {
  test.each([
    ['08031234567', '2348031234567'],
    ['+234 803 123 4567', '2348031234567'],
    ['8031234567', '2348031234567'],
  ])('toIntlPhone(%s)', (input, out) => expect(toIntlPhone(input)).toBe(out));

  test('normalizeMac accepts common formats', () => {
    expect(normalizeMac('a4-5e-60-12-34-56')).toBe('A4:5E:60:12:34:56');
    expect(normalizeMac('a45e.6012.3456')).toBe('A4:5E:60:12:34:56');
    expect(normalizeMac('not a mac')).toBeNull();
  });

  test('parseRouterOsDuration', () => {
    expect(parseRouterOsDuration('1w2d3h4m5s')).toBe(604800 + 2 * 86400 + 3 * 3600 + 4 * 60 + 5);
    expect(parseRouterOsDuration('2d03:04:05')).toBe(2 * 86400 + 3 * 3600 + 4 * 60 + 5);
    expect(parseRouterOsDuration('')).toBe(0);
  });

  test('formatBytes', () => {
    expect(formatBytes(10 * 1024 ** 3)).toBe('10GB');
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5GB');
    expect(formatBytes(300 * 1024 ** 2)).toBe('300MB');
  });
});
