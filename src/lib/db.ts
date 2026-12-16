import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Account, Subscription } from './types';
import type { Sealed, VaultRow } from './vault';

// Everything lives in IndexedDB on the device. With the app lock on, each row is an AES-GCM
// envelope (see vault.ts and store.ts) and only its id is readable.
export type Dismissed = { key: string; at: string };
export type Envelope = Sealed & { id: string };
export type DismissedEnvelope = Sealed & { key: string };

export const db = new Dexie('kata') as Dexie & {
  subscriptions: EntityTable<Subscription, 'id'>;
  accounts: EntityTable<Account, 'id'>;
  dismissed: EntityTable<Dismissed, 'key'>;
  vault: Table<VaultRow, string>;
};

db.version(1).stores({
  subscriptions: '&id, status, nextRenewal, merchantKey',
  accounts: '&id, rail',
  dismissed: '&key',
});
// v2: no indexes on row contents, since encrypted rows have none to index; plus the lock record.
db.version(2).stores({
  subscriptions: '&id',
  accounts: '&id',
  dismissed: '&key',
  vault: '&id',
});

export const uid = () => crypto.randomUUID();

export class WipeBlocked extends Error { constructor() { super('another Kata tab is holding the database open'); } }

// Full erase: delete the whole database (not just its rows, which can linger on disk until the
// browser compacts it), the boot probe, local settings, then reopen an empty store. If another
// tab keeps the database open, deleteDatabase waits silently, so give up after a few seconds.
export async function wipeAll(timeoutMs = 5000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const blocked = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new WipeBlocked()), timeoutMs); });
  try {
    await Promise.race([db.delete(), blocked]);
  } finally { clearTimeout(timer); }
  await new Promise<void>((done) => {
    const r = indexedDB.deleteDatabase('kata-probe');
    for (const ev of ['success', 'error', 'blocked']) r.addEventListener(ev, () => done());
  });
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* private mode */ }
  await db.open();
}
