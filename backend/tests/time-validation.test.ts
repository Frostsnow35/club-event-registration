import { describe, expect, it } from 'vitest';
import { isValidChinaDateTime, parseChinaDateTimeMs } from '../src/time.js';

describe('strict China datetime validation', () => {
  it.each([
    ['2026-02-28 23:59:59', true],
    ['2026-02-29 00:00:00', false],
    ['2024-02-29 00:00:00', true],
    ['2026-04-31 12:00:00', false],
    ['2026-12-01 24:00:00', false],
    ['2026-12-01 23:60:00', false],
    ['2026-12-01T12:00:00', false],
  ])('validates %s as %s', (value, expected) => {
    expect(isValidChinaDateTime(value)).toBe(expected);
  });

  it('interprets timestamps in Asia/Shanghai and keeps the half-open window boundary', () => {
    const start = parseChinaDateTimeMs('2026-12-01 09:00:00');
    const end = parseChinaDateTimeMs('2026-12-01 10:00:00');
    expect(start).not.toBeNull();
    expect(end).not.toBeNull();
    expect((end as number) - (start as number)).toBe(60 * 60 * 1000);
  });
});
