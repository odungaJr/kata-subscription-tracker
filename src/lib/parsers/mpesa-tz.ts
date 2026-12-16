import type { Transaction } from '../types';

// Reads M-Pesa statement rows from text lines (cells separated by tabs, as produced by pdf/extract.ts).
// DRAFT: written against the common M-Pesa layout (Receipt No, Completion Time, Details, Status,
// Paid In, Withdrawn, Balance). It must be checked against real Vodacom Tanzania statements.
const REF = /^[A-Z0-9]{8,12}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$|^(\d{2})[/.-](\d{2})[/.-](\d{4})(?: \d{2}:\d{2}(?::\d{2})?)?$/;
const NUM = /^-?\(?[\d,]+(?:\.\d{1,2})?\)?$/;
const SKIP_STATUS = /^(failed|reversed|cancelled|declined)$/i;
const OUT_WORDS = /\b(pay|paid|payment|merchant|lipa|buy|send|sent|withdraw|airtime|bundle|transfer to)\b/i;
const IN_WORDS = /\b(received|deposit|reversal|refund|transfer from)\b/i;

const num = (s: string) => {
  const neg = s.startsWith('-') || s.startsWith('(');
  const v = Number(s.replace(/[(),-]/g, ''));
  return neg ? -v : v;
};

interface Row { ref: string; date: string; details: string; nums: number[]; failed: boolean }

function parseDate(s: string): string | null {
  const m = s.match(DATE);
  if (!m) return null;
  return m[1] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[6]}-${m[5]}-${m[4]}`;
}

export function parseMpesaLines(lines: string[]): Transaction[] {
  const rows: Row[] = [];
  for (const line of lines) {
    const cells = line.split('\t').map((c) => c.trim()).filter(Boolean);
    if (!cells.length) continue;

    // A date may sit in one cell or be split across date and time cells.
    const dateIdx = cells.findIndex((c, i) => i <= 2 && parseDate(c) !== null);
    const refIdx = cells.findIndex((c, i) => i < 2 && REF.test(c) && !/^\d+$/.test(c));
    if (refIdx === -1 || dateIdx === -1) {
      // Wrapped details continue on the next line with no receipt number or amounts.
      const prev = rows[rows.length - 1];
      if (prev && prev.details.length < 300 && !cells.some((c) => NUM.test(c)) && cells.join(' ').length < 120) prev.details += ' ' + cells.join(' ');
      continue;
    }

    const rest = cells.slice(Math.max(refIdx, dateIdx) + 1).filter((c) => !/^\d{2}:\d{2}(:\d{2})?$/.test(c));
    let n = rest.length;
    while (n > 0 && NUM.test(rest[n - 1])) n--;
    const nums = rest.slice(n).map(num);
    const words = rest.slice(0, n);
    const failed = words.some((w) => SKIP_STATUS.test(w));
    const details = words.filter((w) => !/^(completed|success(ful)?)$/i.test(w) && !SKIP_STATUS.test(w)).join(' ');
    rows.push({ ref: cells[refIdx], date: parseDate(cells[dateIdx])!, details, nums, failed });
  }

  // Statements list newest first; walk oldest first so balances show which way money moved.
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const out: Transaction[] = [];
  let prevBalance: number | undefined;
  for (const r of rows) {
    if (r.failed || !r.nums.length) continue;
    const balance = r.nums.length >= 2 ? r.nums[r.nums.length - 1] : undefined;
    const amounts = r.nums.slice(0, balance === undefined ? 1 : -1).filter((x) => x !== 0);
    if (!amounts.length) { prevBalance = balance; continue; }
    const raw = amounts.length === 1 ? amounts[0] : amounts.find((a) => a < 0) ?? amounts[amounts.length - 1];
    const amount = Math.abs(raw);

    let direction: 'in' | 'out';
    if (raw < 0) direction = 'out';
    else if (amounts.length === 2) direction = amounts[1] !== 0 && amounts[0] === 0 ? 'out' : 'in';
    else if (prevBalance !== undefined && balance !== undefined && Math.abs(prevBalance - amount - balance) < 1) direction = 'out';
    else if (prevBalance !== undefined && balance !== undefined && Math.abs(prevBalance + amount - balance) < 1) direction = 'in';
    else direction = IN_WORDS.test(r.details) ? 'in' : OUT_WORDS.test(r.details) ? 'out' : 'in';

    out.push({ ref: r.ref, date: r.date, details: r.details, amount, direction, balance });
    if (balance !== undefined) prevBalance = balance;
  }
  return out;
}

// True when the text looks like an M-Pesa statement at all, so we can warn early on the wrong file.
export const looksLikeMpesa = (text: string) => /m-?pesa/i.test(text);
