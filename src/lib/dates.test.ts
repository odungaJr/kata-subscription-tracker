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
