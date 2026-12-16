import Dexie, { type EntityTable } from 'dexie';
import type { Account, Subscription } from './types';

// Everything lives in IndexedDB on the device. Encryption at rest arrives with the app lock.
export const db = new Dexie('kata') as Dexie & {
  subscriptions: EntityTable<Subscription, 'id'>;
  accounts: EntityTable<Account, 'id'>;
  dismissed: EntityTable<{ key: string; at: string }, 'key'>;
};

db.version(1).stores({
  subscriptions: '&id, status, nextRenewal, merchantKey',
  accounts: '&id, rail',
  dismissed: '&key',
});

export const uid = () => crypto.randomUUID();

export async function ensureAccount(label: string, rail: Account['rail']): Promise<string> {
  const existing = await db.accounts.where('rail').equals(rail).filter((a) => a.label === label).first();
  if (existing) return existing.id;
  const id = uid();
  await db.accounts.add({ id, label, rail });
  return id;
}

// Full erase: delete the whole database (not just its rows, which can linger on disk until the
// browser compacts it), the boot probe, local settings, then reopen an empty store.
export async function wipeAll() {
  await db.delete();
  await new Promise<void>((done) => {
    const r = indexedDB.deleteDatabase('kata-probe');
    r.onsuccess = r.onerror = r.onblocked = () => done();
  });
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* private mode */ }
  await db.open();
}
