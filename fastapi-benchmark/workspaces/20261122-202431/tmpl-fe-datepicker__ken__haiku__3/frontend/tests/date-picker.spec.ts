import { expect, test } from '@playwright/test';
import { fromInputValue, toInputValue } from '../src/lib/date';

test.describe('date helpers', () => {
  test('toInputValue formats local date as YYYY-MM-DD', () => {
    expect(toInputValue(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toInputValue(new Date(2026, 10, 22))).toBe('2026-11-22');
  });

  test('toInputValue returns empty string for missing or invalid dates', () => {
    expect(toInputValue(undefined)).toBe('');
    expect(toInputValue(null)).toBe('');
    expect(toInputValue(new Date('not a date'))).toBe('');
  });

  test('fromInputValue parses YYYY-MM-DD as a local date', () => {
    const d = fromInputValue('2026-11-22');
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(10);
    expect(d?.getDate()).toBe(22);
  });

  test('fromInputValue rejects empty, malformed and overflowing dates', () => {
    expect(fromInputValue('')).toBeUndefined();
    expect(fromInputValue('22/11/2026')).toBeUndefined();
    expect(fromInputValue('2026-02-31')).toBeUndefined();
  });

  test('round trip is lossless', () => {
    expect(toInputValue(fromInputValue('2028-02-29'))).toBe('2028-02-29');
  });
});
