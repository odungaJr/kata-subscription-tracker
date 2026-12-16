import { liveQuery, type Subscription as Watch } from 'dexie';
import { useSyncExternalStore } from 'react';
import { db, wipeAll, type Dismissed, type DismissedEnvelope, type Envelope } from './db';
import { blindKey, createVault, openVault, rewrapVault, seal, unseal, type Keys, type VaultRow } from './vault';
import type { Account, Subscription } from './types';

// The one way the app reads and writes its data. With the app lock off, rows are stored as they
// are. With it on, every row is sealed before it is written and opened after it is read, and the
// decrypted copy lives only in memory while the app is unlocked.
export type Phase = 'loading' | 'locked' | 'ready';
export interface State { phase: Phase; lockOn: boolean; subs: Subscription[]; accounts: Account[]; dismissed: Dismissed[] }
export interface Data { subscriptions: Subscription[]; accounts: Account[]; dismissed: Dismissed[] }
export class Locked extends Error { constructor() { super('Kata is locked'); } }

const EMPTY = { subs: [], accounts: [], dismissed: [] };
let state: State = { phase: 'loading', lockOn: false, ...EMPTY };
let keys: Keys | null = null;
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((l) => l()); };

// ---- reading ----
type Raw = { vault: VaultRow[]; s: unknown[]; a: unknown[]; d: unknown[] };
// One read transaction, so the lock record and the rows always come from the same moment.
const readRaw = (): Promise<Raw> => db.transaction('r', [db.vault, db.subscriptions, db.accounts, db.dismissed], async () => {
  const [vault, s, a, d] = await Promise.all([db.vault.toArray(), db.subscriptions.toArray(), db.accounts.toArray(), db.dismissed.toArray()]);
  return { vault, s, a, d };
});
const slot = (table: string, key: string) => `${table}:${key}`;

async function decode(raw: Raw, k: Keys | null): Promise<Data> {
  if (!raw.vault.length) return { subscriptions: raw.s as Subscription[], accounts: raw.a as Account[], dismissed: raw.d as Dismissed[] };
  if (!k) throw new Locked();
  const open = <T,>(table: string, pk: 'id' | 'key') => (r: unknown) => {
    const e = r as Envelope & DismissedEnvelope;
    return unseal<T>(k, slot(table, e[pk]), e);
  };
  const [subscriptions, accounts, dismissed] = await Promise.all([
    Promise.all(raw.s.map(open<Subscription>('subscriptions', 'id'))),
    Promise.all(raw.a.map(open<Account>('accounts', 'id'))),
    Promise.all(raw.d.map(open<Dismissed>('dismissed', 'key'))),
  ]);
  return { subscriptions, accounts, dismissed };
}

let seq = 0;
async function apply(raw: Raw) {
  const n = ++seq;
  const lockOn = raw.vault.length > 0;
  if (!lockOn) keys = null;
  try {
    const d = await decode(raw, keys);
    if (n === seq) set({ phase: 'ready', lockOn, subs: d.subscriptions, accounts: d.accounts, dismissed: d.dismissed });
  } catch {
    // Locked, or the keys in memory no longer fit (another tab reset the lock): ask for the passcode.
    keys = null;
    if (n === seq) set({ phase: 'locked', lockOn: true, ...EMPTY });
  }
}
export const refresh = async () => apply(await readRaw());

let watch: Watch | undefined;
function startWatching() {
  watch ??= liveQuery(readRaw).subscribe({ next: (raw) => void apply(raw), error: () => { watch = undefined; } });
}
function stopWatching() { watch?.unsubscribe(); watch = undefined; }

export function useStore(): State {
  return useSyncExternalStore((l) => { listeners.add(l); startWatching(); return () => listeners.delete(l); }, () => state);
}
export const getState = () => state;

// ---- writing ----
// Encryption runs before the write transaction opens: awaiting WebCrypto inside an IndexedDB
// transaction lets it auto-commit half way.
async function encodeRow(table: 'subscriptions' | 'accounts', row: { id: string }): Promise<object> {
  if (!keys) return row;
  return { id: row.id, ...(await seal(keys, slot(table, row.id), row)) };
}
async function encodeDismissed(row: Dismissed): Promise<object> {
  if (!keys) return row;
  const key = await blindKey(keys, row.key);
  return { key, ...(await seal(keys, slot('dismissed', key), row)) };
}
function guard() { if (state.lockOn && !keys) throw new Locked(); }

let askedPersist = false;
function persistOnce() {
  // Ask the browser not to clear Kata's storage under disk pressure. It may say no; that is fine.
  if (askedPersist) return;
  askedPersist = true;
  void navigator.storage?.persist?.().catch(() => undefined);
}

// undefined means "remove this field", as Dexie's update() treats it.
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export async function saveSub(sub: Subscription) {
  guard();
  await db.subscriptions.put(await encodeRow('subscriptions', tidy(sub)) as Subscription);
  persistOnce();
}
export async function patchSub(id: string, patch: Partial<Subscription>) {
  const now = (await readAll()).subscriptions.find((s) => s.id === id);
  if (now) await saveSub({ ...now, ...patch });
}
export async function removeSub(id: string) { guard(); await db.subscriptions.delete(id); }
export async function addAccount(acc: Account) { guard(); await db.accounts.put(await encodeRow('accounts', tidy(acc)) as Account); }
export async function dismiss(key: string) { guard(); await db.dismissed.put(await encodeDismissed({ key, at: new Date().toISOString() }) as Dismissed); }

// Fresh from disk rather than from memory, so two quick writes in a row see each other.
export async function readAll(): Promise<Data> { return decode(await readRaw(), keys); }

export async function ensureAccount(label: string, rail: Account['rail']): Promise<string> {
  const existing = (await readAll()).accounts.find((a) => a.rail === rail && a.label === label);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await addAccount({ id, label, rail });
  return id;
}

// Restore from a backup: rows with the same id are replaced, the rest are added.
export async function importData(d: Data) {
  guard();
  const [s, a, x] = await Promise.all([
    Promise.all(d.subscriptions.map((r) => encodeRow('subscriptions', tidy(r)))),
    Promise.all(d.accounts.map((r) => encodeRow('accounts', tidy(r)))),
    Promise.all(d.dismissed.map(encodeDismissed)),
  ]);
  await db.transaction('rw', db.subscriptions, db.accounts, db.dismissed, async () => {
    await db.subscriptions.bulkPut(s as Subscription[]);
    await db.accounts.bulkPut(a as Account[]);
    await db.dismissed.bulkPut(x as Dismissed[]);
  });
  persistOnce();
}

// ---- the lock ----
async function rewriteAll(data: Data, vault: VaultRow | null) {
  const [s, a, x] = await Promise.all([
    Promise.all(data.subscriptions.map((r) => encodeRow('subscriptions', r))),
    Promise.all(data.accounts.map((r) => encodeRow('accounts', r))),
    Promise.all(data.dismissed.map(encodeDismissed)),
  ]);
  await db.transaction('rw', [db.subscriptions, db.accounts, db.dismissed, db.vault], async () => {
    await Promise.all([db.subscriptions.clear(), db.accounts.clear(), db.dismissed.clear(), db.vault.clear()]);
    await db.subscriptions.bulkPut(s as Subscription[]);
    await db.accounts.bulkPut(a as Account[]);
    await db.dismissed.bulkPut(x as Dismissed[]);
    if (vault) await db.vault.put(vault);
  });
}

export async function enableLock(passcode: string, iterations?: number) {
  if (state.lockOn) throw new Error('the lock is already on');
  const plain = await readAll();
  const made = await createVault(passcode, iterations);
  keys = made.keys;
  try { await rewriteAll(plain, made.row); } catch (e) { keys = null; throw e; }
  await refresh();
  persistOnce();
}

export async function unlock(passcode: string) {
  const row = await db.vault.get('main');
  if (!row) return refresh();
  keys = await openVault(row, passcode); // throws WrongPasscode
  await refresh();
}

export function lockNow() {
  if (!state.lockOn) return;
  keys = null;
  seq++; // drop any decrypt still in flight
  set({ phase: 'locked', lockOn: true, ...EMPTY });
}

export async function disableLock(passcode: string) {
  const row = await db.vault.get('main');
  if (!row) return;
  keys = await openVault(row, passcode); // proves the passcode even when already unlocked
  const plain = await readAll();
  keys = null;
  await rewriteAll(plain, null);
  await refresh();
}

export async function changePasscode(oldPasscode: string, newPasscode: string, iterations?: number) {
  const row = await db.vault.get('main');
  if (!row) throw new Error('the lock is off');
  await db.vault.put(await rewrapVault(row, oldPasscode, newPasscode, iterations));
}

// Delete everything, keys included. The watcher is restarted because the database is recreated.
export async function wipe() {
  keys = null;
  stopWatching();
  try { await wipeAll(); } finally {
    if (!db.isOpen()) db.open().catch(() => undefined); // queued behind a blocked delete; finishes when it does
    seq++;
    set({ phase: 'loading', lockOn: false, ...EMPTY });
    if (listeners.size) startWatching();
  }
}
