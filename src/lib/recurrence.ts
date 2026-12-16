import type { Cycle, Transaction } from './types';
import { addCycle, daysBetween } from './dates';
import { foldLookalikes } from './lookalike';

export interface Candidate {
  key: string;
  name: string;
  amount: number; // typical amount in TZS
  cycle: Cycle;
  dates: string[];
  nextRenewal: string;
  example: string; // the newest statement line behind this suggestion, shown so the user can judge it
  confidence: number; // 0..1
}

// Strip the boilerplate mobile money and banks wrap around a merchant name.
const NOISE = [
  /\b(pay ?bill|merchant payment|lipa (kwa|na) m-?pesa|payment to|paid to|pay merchant|buy goods( and services)?|online payment( to)?|pos purchase|card purchase|debit card|visa|mastercard|purchase)\b/g,
  /\b(acc(ount)?|a\/c|ref(erence)?|txn|trans(action)? ?id|till|no\.?|number)\b[:.]?/g,
  /\+?\d[\d\s-]{5,}\d/g, // phone, account and reference numbers
  /\b[a-z]*\d[a-z\d]*\b/g, // tokens mixing letters and digits (receipt codes)
  /[^a-z\s&.*]/g,
];

export function merchantKey(details: string): string {
  let t = ` ${foldLookalikes(details).toLowerCase()} `;
  for (const re of NOISE) t = t.replace(re, ' ');
  return t.replace(/\b(to|from|for|kwa|na)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

// Keys are lower case, so every word is simply capitalised.
export const displayName = (key: string) =>
  key.split(' ').filter(Boolean).slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const CYCLES: { cycle: Cycle; min: number; max: number }[] = [
  { cycle: 'weekly', min: 6, max: 8 },
  { cycle: 'monthly', min: 26, max: 35 },
  { cycle: 'quarterly', min: 85, max: 97 },
  { cycle: 'yearly', min: 350, max: 380 },
];

// Find outgoing payments that repeat to the same merchant on a steady rhythm and amount.
export function findRecurring(txns: Transaction[], minCount = 2): Candidate[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (t.direction !== 'out' || t.amount <= 0) continue;
    const key = merchantKey(t.details);
    if (key.length < 3) continue;
    const list = groups.get(key);
    if (list) list.push(t); else groups.set(key, [t]); // push, not spread: spreading was quadratic
  }

  const out: Candidate[] = [];
  for (const [key, list] of groups) {
    // Several payments on one day (e.g. split top-ups) count once, at their total.
    const byDay = new Map<string, number>();
    for (const t of list) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
    const days = [...byDay.keys()].sort();
    if (days.length < minCount) continue;

    const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
    const gap = median(gaps);
    const fit = CYCLES.find((c) => gap >= c.min && gap <= c.max);
    if (!fit) continue;

    const amounts = days.map((d) => byDay.get(d)!);
    const typical = median(amounts);
    const steadyAmount = amounts.filter((a) => Math.abs(a - typical) <= typical * 0.15).length / amounts.length;
    const steadyGap = gaps.filter((g) => g >= fit.min && g <= fit.max).length / gaps.length;
    if (steadyAmount < 0.6 || steadyGap < 0.6) continue;

    const countScore = Math.min(1, days.length / 4);
    out.push({
      key,
      name: displayName(key),
      amount: Math.round(typical),
      cycle: fit.cycle,
      dates: days,
      example: list[list.length - 1].details.slice(0, 160),
      nextRenewal: addCycle(days[days.length - 1], fit.cycle),
      confidence: Math.round((0.4 * steadyAmount + 0.3 * steadyGap + 0.3 * countScore) * 100) / 100,
    });
  }
  return out.sort((a, b) => b.confidence - a.confidence || b.amount - a.amount);
}
