import type { Cycle } from './types';

// All dates are local calendar dates stored as YYYY-MM-DD. Never use toISOString for "today".
export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseISO = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => toISO(new Date());
export const daysBetween = (a: string, b: string) =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);

export function addCycle(iso: string, cycle: Cycle, times = 1): string {
  const d = parseISO(iso);
  if (cycle === 'weekly') d.setDate(d.getDate() + 7 * times);
  else {
    const months = cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : 12;
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months * times);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last)); // 31 Jan + 1 month = 28/29 Feb, not 3 Mar
  }
  return toISO(d);
}

// A stored renewal date in the past rolls forward to the next one on or after `from`.
// The number of whole cycles is worked out arithmetically, so a renewal from years ago costs the
// same as last month's; stepping is always from the original date so month-end clamping holds.
export function nextOnOrAfter(iso: string, cycle: Cycle, from = today()): string {
  if (iso >= from) return iso;
  let times: number;
  if (cycle === 'weekly') times = Math.floor(daysBetween(iso, from) / 7);
  else {
    const [y1, m1] = iso.split('-').map(Number);
    const [y2, m2] = from.split('-').map(Number);
    const months = cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : 12;
    times = Math.floor(((y2 - y1) * 12 + (m2 - m1)) / months);
  }
  let n = addCycle(iso, cycle, Math.max(0, times));
  while (n < from) n = addCycle(iso, cycle, ++times); // at most one or two steps
  return n;
}

export const monthlyEquivalent = (amount: number, cycle: Cycle) =>
  cycle === 'weekly' ? (amount * 52) / 12 : cycle === 'quarterly' ? amount / 3 : cycle === 'yearly' ? amount / 12 : amount;

export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtTzs = (n: number) => `TZS ${fmtNum(n)}`;
