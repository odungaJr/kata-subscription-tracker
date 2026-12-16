import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { db, wipeAll, WipeBlocked } from './db';
import { changePasscode, disableLock, dismiss, enableLock, ensureAccount, getState, importData, Locked, lockNow, patchSub, readAll, refresh, saveSub, unlock, wipe } from './store';
import { WrongPasscode } from './vault';
import type { Subscription } from './types';

const FAST = 1000;
const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: 'sub-1', name: 'Netflix', amount: 32000, currency: 'TZS', amountTzs: 32000, cycle: 'monthly', nextRenewal: '2027-01-05',
  rail: 'mpesa', status: 'active', source: 'manual', createdAt: '2026-12-01T10:00:00.000Z', ...over,
});
// Everything IndexedDB holds for Kata, as text, to look for plaintext in.
const onDisk = async () => {
  const rows = [...await db.subscriptions.toArray(), ...await db.accounts.toArray(), ...await db.dismissed.toArray()];
  return rows.map((r) => Object.entries(r).map(([k, v]) => `${k}=${v instanceof Uint8Array ? String.fromCharCode(...v) : v}`).join(' ')).join('\n');
};

afterEach(async () => { lockNow(); await wipe(); await refresh(); });

describe('store with the app lock (security #2)', () => {
  it('keeps rows readable when the lock is off', async () => {
    await saveSub(sub());
    expect(await onDisk()).toContain('Netflix');
  });

  it('encrypts every row when the lock goes on, and drops the data on lock', async () => {
    await saveSub(sub());
    await ensureAccount('M-Pesa line', 'mpesa');
    await dismiss('dstv multichoice');
    await enableLock('correct horse', FAST);

    const disk = await onDisk();
    for (const plain of ['Netflix', '32000', 'M-Pesa line', 'dstv', 'mpesa']) expect(disk).not.toContain(plain);
    expect(await db.vault.count()).toBe(1);
    expect(getState()).toMatchObject({ phase: 'ready', lockOn: true });
    expect(getState().subs[0].name).toBe('Netflix');
    expect((await readAll()).dismissed[0].key).toBe('dstv multichoice');

    lockNow();
    expect(getState()).toMatchObject({ phase: 'locked', subs: [], accounts: [] });
    await expect(saveSub(sub({ id: 'sub-2' }))).rejects.toBeInstanceOf(Locked);
    await expect(readAll()).rejects.toBeInstanceOf(Locked);
  });

  it('unlocks with the right passcode only', async () => {
    await saveSub(sub());
    await enableLock('correct horse', FAST);
    lockNow();
    await expect(unlock('wrong horse')).rejects.toBeInstanceOf(WrongPasscode);
    expect(getState().phase).toBe('locked');
    await unlock('correct horse');
    expect(getState().subs.map((s) => s.name)).toEqual(['Netflix']);
  });

  it('writes while unlocked stay encrypted, and dismissing twice keeps one row', async () => {
    await enableLock('correct horse', FAST);
    await saveSub(sub({ name: 'Showmax' }));
    await patchSub('sub-1', { status: 'cut', cutAt: '2026-12-16T08:00:00.000Z' });
    await patchSub('sub-1', { status: 'active', cutAt: undefined });
    await dismiss('zuku');
    await dismiss('zuku');
    expect(await onDisk()).not.toContain('Showmax');
    expect(await db.dismissed.count()).toBe(1);
    const back = (await readAll()).subscriptions[0];
    expect(back.status).toBe('active');
    expect('cutAt' in back).toBe(false);
  });

  it('changes the passcode and turns the lock off again', async () => {
    await saveSub(sub());
    await enableLock('first-pass', FAST);
    await changePasscode('first-pass', 'second-pass', FAST);
    lockNow();
    await expect(unlock('first-pass')).rejects.toBeInstanceOf(WrongPasscode);
    await unlock('second-pass');
    await expect(disableLock('first-pass')).rejects.toBeInstanceOf(WrongPasscode);
    await disableLock('second-pass');
    expect(await db.vault.count()).toBe(0);
    expect(await onDisk()).toContain('Netflix');
    expect(getState()).toMatchObject({ phase: 'ready', lockOn: false });
  });

  it('restores a backup into a locked store encrypted', async () => {
    await enableLock('correct horse', FAST);
    await importData({ subscriptions: [sub({ name: 'Azam TV' })], accounts: [{ id: 'acc-1', label: 'CRDB Visa', rail: 'card' }], dismissed: [] });
    expect(await onDisk()).not.toContain('Azam');
    expect((await readAll()).subscriptions[0].name).toBe('Azam TV');
  });

  it('erasing everything removes the lock and the data', async () => {
    await saveSub(sub());
    await enableLock('correct horse', FAST);
    await wipe();
    await refresh();
    expect(await db.vault.count()).toBe(0);
    expect(await db.subscriptions.count()).toBe(0);
    expect(getState()).toMatchObject({ phase: 'ready', lockOn: false, subs: [] });
  });
});

describe('delete everything when another tab holds the database (code review, Low)', () => {
  it('reports the block instead of waiting forever, then finishes once the tab lets go', async () => {
    await saveSub(sub());
    const other = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('kata'); r.onsuccess = () => done(r.result); });
    await expect(wipeAll(200)).rejects.toBeInstanceOf(WipeBlocked);
    other.close();
    await db.open(); // queued behind the delete, so it opens a fresh, empty database
    expect(await db.subscriptions.count()).toBe(0);
  });
});
