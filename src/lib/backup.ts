import type { Account, Currency, Cycle, Rail, Status, Subscription } from './types';
import type { Data } from './store';

// Backup file: everything Kata keeps, as JSON, optionally sealed with a password. A restored file
// is treated as untrusted input: every row is checked field by field and anything odd is dropped.
export const BACKUP_LIMITS = { bytes: 5 * 1024 * 1024, subscriptions: 5000, accounts: 500, dismissed: 20_000 };
const ITERATIONS = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export type BackupProblem = 'notBackup' | 'tooBig' | 'needsPassword' | 'wrongPassword' | 'newer';
export class BackupError extends Error { constructor(readonly reason: BackupProblem) { super(reason); } }

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function passKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// ---- writing ----
export async function makeBackup(data: Data, password?: string, iterations = ITERATIONS): Promise<string> {
  const head = { format: 'kata-backup', version: 1, exportedAt: new Date().toISOString() };
  if (!password) return JSON.stringify({ ...head, data }, null, 1);
  const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode('kata-backup-v1') }, await passKey(password, salt, iterations), enc.encode(JSON.stringify(data))));
  return JSON.stringify({ ...head, encrypted: { kdf: 'PBKDF2-SHA256', iterations, salt: b64(salt), iv: b64(iv), data: b64(ct) } });
}

export const backupName = (d = new Date()) => `kata-backup-${d.toISOString().slice(0, 10)}.json`;

// ---- reading ----
export function isEncryptedBackup(text: string): boolean {
  try { return !!JSON.parse(text)?.encrypted; } catch { return false; }
}

export async function readBackup(text: string, password?: string): Promise<{ data: Data; skipped: number }> {
  if (text.length > BACKUP_LIMITS.bytes) throw new BackupError('tooBig');
  let file: { format?: unknown; version?: unknown; data?: unknown; encrypted?: { iterations?: unknown; salt?: unknown; iv?: unknown; data?: unknown } };
  try { file = JSON.parse(text); } catch { throw new BackupError('notBackup'); }
  if (!file || file.format !== 'kata-backup') throw new BackupError('notBackup');
  if (file.version !== 1) throw new BackupError('newer');
  let raw: unknown = file.data;
  if (file.encrypted) {
    if (!password) throw new BackupError('needsPassword');
    const e = file.encrypted;
    const iterations = Number(e.iterations);
    if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 10_000_000) throw new BackupError('notBackup');
    try {
      const key = await passKey(password, unb64(String(e.salt)), iterations);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(String(e.iv)), additionalData: enc.encode('kata-backup-v1') }, key, unb64(String(e.data)));
      raw = JSON.parse(dec.decode(pt));
    } catch { throw new BackupError('wrongPassword'); }
  }
  return clean(raw);
}

// ---- checking each row ----
const CURRENCIES: Currency[] = ['TZS', 'USD', 'KES', 'UGX', 'EUR', 'GBP'];
const CYCLES: Cycle[] = ['weekly', 'monthly', 'quarterly', 'yearly'];
const RAILS: Rail[] = ['card', 'mpesa', 'mixx', 'airtel', 'store', 'bank'];
const STATUSES: Status[] = ['active', 'review', 'cut'];
const SOURCES: Subscription['source'][] = ['manual', 'mpesa', 'bank', 'sample', 'email'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
// Printable text only, trimmed and capped; control characters and bidi overrides are removed.
// oxlint-disable-next-line no-control-regex -- matching control characters is the point
const text = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, '').trim().slice(0, max) : undefined;
const id = (v: unknown) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : undefined;
const date = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined;
const stamp = (v: unknown) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : undefined;
const money = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e12 ? v : undefined;
const oneOf = <T,>(list: readonly T[], v: unknown) => list.includes(v as T) ? (v as T) : undefined;

function sub(r: unknown): Subscription | undefined {
  if (!isObj(r)) return undefined;
  const s = {
    id: id(r.id), name: text(r.name, 80), amount: money(r.amount), currency: oneOf(CURRENCIES, r.currency), amountTzs: money(r.amountTzs),
    cycle: oneOf(CYCLES, r.cycle), nextRenewal: date(r.nextRenewal), rail: oneOf(RAILS, r.rail), status: oneOf(STATUSES, r.status),
    source: oneOf(SOURCES, r.source), createdAt: stamp(r.createdAt) ?? new Date().toISOString(),
  };
  if (Object.values(s).some((v) => v === undefined || v === '')) return undefined;
  const opt: Partial<Subscription> = {
    presetId: id(r.presetId), accountId: id(r.accountId), trialEndsOn: date(r.trialEndsOn), cutAt: stamp(r.cutAt),
    cancelConfirmed: r.cancelConfirmed === true ? true : undefined, merchantKey: text(r.merchantKey, 120) || undefined,
  };
  return Object.fromEntries(Object.entries({ ...s, ...opt }).filter(([, v]) => v !== undefined)) as unknown as Subscription;
}

function account(r: unknown): Account | undefined {
  if (!isObj(r)) return undefined;
  const a = { id: id(r.id), label: text(r.label, 60), rail: oneOf(RAILS, r.rail) };
  if (!a.id || !a.label || !a.rail) return undefined;
  const last4 = typeof r.last4 === 'string' && /^\d{4}$/.test(r.last4) ? r.last4 : undefined; // never more than four digits
  return { id: a.id, label: a.label, rail: a.rail, ...(last4 && { last4 }) };
}

function dismissed(r: unknown) {
  if (!isObj(r)) return undefined;
  const key = text(r.key, 120); const at = stamp(r.at);
  return key && at ? { key, at } : undefined;
}

function clean(raw: unknown): { data: Data; skipped: number } {
  if (!isObj(raw)) throw new BackupError('notBackup');
  let skipped = 0;
  const list = <T,>(v: unknown, max: number, check: (r: unknown) => T | undefined): T[] => {
    const rows = Array.isArray(v) ? v : [];
    if (rows.length > max) throw new BackupError('tooBig');
    const out: T[] = [];
    for (const r of rows) { const ok = check(r); if (ok) out.push(ok); else skipped++; }
    return out;
  };
  const data: Data = {
    subscriptions: list(raw.subscriptions, BACKUP_LIMITS.subscriptions, sub),
    accounts: list(raw.accounts, BACKUP_LIMITS.accounts, account),
    dismissed: list(raw.dismissed, BACKUP_LIMITS.dismissed, dismissed),
  };
  // A subscription pointing at an account that is not in the file keeps its rail but loses the link.
  const ids = new Set(data.accounts.map((a) => a.id));
  for (const s of data.subscriptions) if (s.accountId && !ids.has(s.accountId)) delete s.accountId;
  return { data, skipped };
}

// ---- reminder ----
const LAST = 'kata.lastBackup';
export const markBackedUp = () => { try { localStorage.setItem(LAST, new Date().toISOString()); } catch { /* private mode */ } };
export function backupDue(count: number, now = Date.now()): boolean {
  if (count < 3) return false;
  let last: string | null = null;
  try { last = localStorage.getItem(LAST); } catch { /* private mode */ }
  return !last || now - Date.parse(last) > 30 * 86_400_000;
}
