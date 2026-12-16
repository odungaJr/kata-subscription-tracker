import { describe, expect, it } from 'vitest';
import { addCycle, monthlyEquivalent, nextOnOrAfter } from './dates';

describe('dates', () => {
  it('clamps month-end renewals', () => {
    expect(addCycle('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(addCycle('2028-01-31', 'monthly')).toBe('2028-02-29');
    expect(addCycle('2027-01-31', 'monthly', 2)).toBe('2027-03-31');
  });
  it('rolls past renewals forward', () => {
    expect(nextOnOrAfter('2026-10-15', 'monthly', '2026-12-13')).toBe('2026-12-15');
    expect(nextOnOrAfter('2026-12-20', 'monthly', '2026-12-13')).toBe('2026-12-20');
    expect(nextOnOrAfter('2025-03-01', 'yearly', '2026-12-13')).toBe('2027-03-01');
  });
  it('converts cycles to a monthly figure', () => {
    expect(monthlyEquivalent(120000, 'yearly')).toBe(10000);
    expect(Math.round(monthlyEquivalent(10000, 'weekly'))).toBe(43333);
  });
});

describe('nextOnOrAfter far in the past (code review, Low)', () => {
  it('reaches today for a weekly subscription started in 2010', () => {
    const n = nextOnOrAfter('2010-01-04', 'weekly', '2026-12-16');
    expect(n >= '2026-12-16' && n <= '2026-12-22').toBe(true);
    expect(n).toBe('2026-12-21'); // 4 Jan 2010 was a Monday, so is 21 Dec 2026
  });
  it('keeps month-end clamping over many years', () => {
    expect(nextOnOrAfter('2001-01-31', 'monthly', '2026-02-10')).toBe('2026-02-28');
    expect(nextOnOrAfter('2001-01-31', 'monthly', '2026-03-01')).toBe('2026-03-31');
    expect(nextOnOrAfter('2005-11-30', 'quarterly', '2026-12-01')).toBe('2027-02-28');
  });
  it('is fast', () => {
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) nextOnOrAfter('1990-01-01', 'weekly', '2026-12-16');
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
