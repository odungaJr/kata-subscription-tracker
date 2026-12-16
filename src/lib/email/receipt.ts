import type { Currency, Cycle } from '../types';
import { matchPreset } from '../presets';
import { addCycle, daysBetween, nextOnOrAfter, toISO, today } from '../dates';
import type { Email } from './mime';

// Reads one payment receipt (email, pasted text, PDF receipt or a payment SMS) into a draft
// subscription for the user to check. Nothing is saved from here.
export interface ReceiptDraft {
  name: string;
  presetId?: string;
  amount: number;
  currency: Currency;
  cycle: Cycle;
  cycleGuessed: boolean; // no billing words found; monthly is a guess the user should check
  date?: string; // payment date, YYYY-MM-DD
  nextRenewal: string;
  evidence: string; // the line the amount came from, shown so the user can judge it
  sender?: string; // the From address, shown so the user can judge where the email came from
  choices?: { amount: number; currency: Currency; evidence: string }[]; // set when the email's two parts disagree
}

const NUM = String.raw`(?<![\d,.])(\d{1,3}(?:,\d{3}){1,4}(?:\.\d{1,2})?|\d{1,12}(?:\.\d{1,2})?)(?![\d,]\d)`;
const PRE = new RegExp(String.raw`(US\$|USD|TZS|TShs?\.?|Tshs?\.?|KES|KShs?\.?|UGX|USh|EUR|GBP|[$€£])\s?` + NUM, 'gi');
const POST = new RegExp(NUM + String.raw`\s?(USD|TZS|TShs?|Tshs?|KES|KShs?|UGX|EUR|GBP|/=)(?![A-Za-z])`, 'gi');

function currencyOf(tag: string): Currency | undefined {
  const t = tag.toLowerCase().replace(/[.\s]/g, '');
  if (t === '$' || t === 'us$' || t === 'usd') return 'USD';
  if (t.startsWith('tz') || t.startsWith('tsh') || t === '/=') return 'TZS';
  if (t.startsWith('k')) return 'KES';
  if (t === 'ugx' || t === 'ush') return 'UGX';
  if (t === 'eur' || t === '€') return 'EUR';
  if (t === 'gbp' || t === '£') return 'GBP';
  return undefined;
}

const sane = (n: number) => Number.isFinite(n) && n > 0 && n < 1e12;

export function amountsIn(line: string): { amount: number; currency: Currency }[] {
  const out: { amount: number; currency: Currency; at: number }[] = [];
  const seen = new Set<number>(); // start positions of the prefix matches, so the overlap check stays O(1)
  for (const m of line.matchAll(PRE)) {
    const c = currencyOf(m[1]); const n = Number(m[2].replace(/,/g, ''));
    if (c && sane(n)) { out.push({ amount: n, currency: c, at: m.index }); seen.add(m.index); }
  }
  const near = (at: number) => { for (let d = -5; d <= 5; d++) if (seen.has(at + d)) return true; return false; };
  for (const m of line.matchAll(POST)) {
    const c = currencyOf(m[2]); const n = Number(m[1].replace(/,/g, ''));
    if (c && sane(n) && !near(m.index)) out.push({ amount: n, currency: c, at: m.index });
  }
  return out.sort((a, b) => a.at - b.at).map(({ amount, currency }) => ({ amount, currency }));
}

function lineScore(l: string): number {
  const t = l.toLowerCase();
  let s = 0;
  if (/\b(total|grand total|amount (charged|paid|due)|you paid|charged|jumla|umelipa)\b/.test(t)) s += 5;
  else if (/\b(paid|payment|price|plan|subscription|membership|renewal|amount|kiasi|malipo|imelipwa)\b/.test(t)) s += 3;
  if (/\b(sub-?total|discount|balance|salio|fee|ada|credit|refund|reversal|limit|you saved|save)\b/.test(t)) s -= 4;
  if (/\b(tax|vat)\b/.test(t) && !/\bincl/.test(t)) s -= 4;
  return s;
}

// ---- dates ----
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12,
};
const MON = String.raw`(jan|feb|mar|apr|may|mei|jun|jul|aug|ago|sep|oct|okt|nov|dec|des)[a-z]{0,7}\.?`;
const DATE_RES = [
  /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, // 2026-12-01
  /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, // 01/12/2026, 1/12/26
  new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+` + MON + String.raw`,?\s+(\d{4})\b`, 'gi'), // 1 Dec 2026
  new RegExp(String.raw`\b` + MON + String.raw`\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`, 'gi'), // Dec 1, 2026
];

const valid = (y: number, m: number, d: number) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > new Date(y, m, 0).getDate()) return null;
  return toISO(new Date(y, m - 1, d));
};

export function datesIn(line: string): string[] {
  const found: { iso: string; at: number }[] = [];
  const add = (iso: string | null, at: number) => { if (iso) found.push({ iso, at }); };
  for (const m of line.matchAll(DATE_RES[0])) add(valid(+m[1], +m[2], +m[3]), m.index);
  for (const m of line.matchAll(DATE_RES[1])) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const a = +m[1], b = +m[2];
    add(b > 12 ? valid(y, a, b) : valid(y, b, a), m.index); // day first (East Africa), unless that cannot be
  }
  for (const m of line.matchAll(DATE_RES[2])) add(valid(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), m.index);
  for (const m of line.matchAll(DATE_RES[3])) add(valid(+m[3], MONTHS[m[1].toLowerCase()], +m[2]), m.index);
  return found.sort((a, b) => a.at - b.at).map((f) => f.iso);
}

// ---- billing cycle ----
const CYCLE_WORDS: [Cycle, RegExp][] = [
  ['yearly', /\b(annual(ly)?|yearly|per year|a year|\/ ?(yr|year)|12 months|kila mwaka|kwa mwaka)\b/g],
  ['quarterly', /\b(quarterly|every 3 months|3 months|kila miezi (3|mitatu))\b/g],
  ['weekly', /\b(weekly|per week|a week|\/ ?(wk|week)|kila wiki)\b/g],
  ['monthly', /\b(monthly|per month|a month|\/ ?(mo|month)|kila mwezi|kwa mwezi|30 days|siku 30)\b/g],
];
const CYCLE_DAYS: [Cycle, number, number][] = [['weekly', 6, 8], ['monthly', 26, 35], ['quarterly', 85, 97], ['yearly', 350, 380]];

function cycleFromWords(text: string): Cycle | undefined {
  const t = text.toLowerCase();
  let best: Cycle | undefined; let n = 0;
  for (const [c, re] of CYCLE_WORDS) {
    const k = t.match(re)?.length ?? 0;
    if (k > n) { best = c; n = k; }
  }
  return best;
}

// ---- merchant ----
// Control, zero-width and text-direction characters can make a name look like another or read backwards.
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g;
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const clean = (s: string) => s.replace(INVISIBLE, '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const NOISE_NAME = /\b(no-?reply|do-?not-?reply|receipts?|billing|payments?|team|support|notifications?|info|account|accounts|mail|service|customer care)\b/gi;
const titleCase = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);

function nameFromAddress(address: string): string {
  const host = address.split('@')[1] ?? '';
  const labels = host.split('.').filter(Boolean);
  if (labels.length < 2) return '';
  // mail.netflix.com -> netflix; something.co.tz -> something
  const sld = /^(co|com|ac|go|or|ne)$/.test(labels[labels.length - 2]) && labels.length >= 3 ? labels[labels.length - 3] : labels[labels.length - 2];
  return /^(gmail|yahoo|outlook|hotmail|icloud)$/.test(sld) ? '' : titleCase(sld);
}

function merchant(email: Partial<Email>, lines: string[]): { name: string; presetId?: string } {
  const top = lines.slice(0, 25).join('\n');
  for (const where of [email.fromName, email.fromAddress, email.subject, top]) {
    const p = where ? matchPreset(where.replace(INVISIBLE, '')) : undefined;
    if (p) return { name: p.name, presetId: p.id };
  }
  const fromName = clean((email.fromName ?? '').replace(NOISE_NAME, ' ').replace(/["'|,-]+/g, ' '));
  if (fromName.length >= 2) return { name: fromName };
  const fromAddr = nameFromAddress(email.fromAddress ?? '');
  if (fromAddr) return { name: fromAddr };
  const said = /\b(?:receipt from|payment to|paid to|purchase at|subscription to)\s+([A-Za-z0-9][A-Za-z0-9&.' -]{1,40}?)(?=\s+(?:on|for|at|acc|account|ref)\b|[.,;:\n]|$)/i.exec(`${email.subject ?? ''}\n${top}`);
  if (said) return { name: clean(said[1]) };
  const labelled = /^(?:service|plan|product|item|description|subscription|huduma|kifurushi)\s*[:-]\s*(.{2,40})$/im.exec(top);
  if (labelled) return { name: clean(labelled[1]) };
  return { name: '' }; // the screen shows a generic name in the user's language
}

// ---- the reader ----
const RENEW = /\b(renews?|renewal|next (billing|payment|charge|bill|invoice)|will be (charged|billed|renewed)|billed on|valid (until|till|to)|expires?|expiry|until|inalipwa|itaisha|inaisha|kinaisha|kitaisha|hadi)\b/i;

export function parseReceipt(email: Partial<Email> & { text: string }): ReceiptDraft | undefined {
  // Lines, then sentences: a payment SMS packs the payment, the balance and the fee into one line.
  const lines = email.text.slice(0, 200_000).split(/\r?\n/)
    .flatMap((l) => l.replace(/\t/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/))
    .flatMap((l) => (l.length > 1000 ? l.match(/[\s\S]{1,1000}/g)! : [l])) // a receipt line is short; cap the work per line
    .map((l) => l.trim()).filter(Boolean).slice(0, 4000);

  // The amount: the best-scored line that names a currency; among equals, the larger figure (a total).
  let best: { amount: number; currency: Currency; score: number; line: string } | undefined;
  lines.forEach((line, i) => {
    const score = lineScore(line);
    let found = amountsIn(line);
    // "Total" on one line and its figure on the next is common in table layouts.
    if (!found.length && score >= 5 && lines[i + 1]) found = amountsIn(lines[i + 1]);
    for (const f of found) {
      if (!best || score > best.score || (score === best.score && f.amount > best.amount)) best = { ...f, score, line };
    }
  });
  if (!best) return undefined;

  // The payment date: the Date header, else the first date in the text.
  const headerDate = email.date ? datesIn(email.date)[0] : undefined;
  const dateLines = lines.slice(0, 200);
  const date = headerDate ?? dateLines.map(datesIn).find((d) => d.length)?.[0];

  // The next renewal: a date on a line that talks about renewing or expiry, after the payment date.
  let next: string | undefined;
  for (const l of lines) {
    if (!RENEW.test(l)) continue;
    next = datesIn(l).find((d) => !date || d > date);
    if (next) break;
  }

  let cycle = cycleFromWords(`${email.subject ?? ''}\n${lines.join('\n')}`);
  if (date && next) {
    const gap = daysBetween(date, next);
    const fit = CYCLE_DAYS.find(([, lo, hi]) => gap >= lo && gap <= hi);
    if (fit) cycle = fit[0];
  }
  const cycleGuessed = !cycle;
  const finalCycle = cycle ?? 'monthly';
  const nextRenewal = next ?? nextOnOrAfter(addCycle(date ?? today(), finalCycle), finalCycle);

  const m = merchant(email, lines);
  return {
    ...m, amount: best.amount, currency: best.currency, cycle: finalCycle, cycleGuessed, date, nextRenewal,
    evidence: clean(best.line).slice(0, 120), sender: email.fromAddress ? clean(email.fromAddress).slice(0, 120) : undefined,
  };
}
