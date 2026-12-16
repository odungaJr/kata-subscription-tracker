import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupDue, BackupError, isEncryptedBackup, makeBackup, markBackedUp, readBackup } from './backup';
import type { Data } from './store';

const DATA: Data = {
  subscriptions: [{
    id: 'sub-1', name: 'DStv Compact', presetId: 'dstv', amount: 51000, currency: 'TZS', amountTzs: 51000, cycle: 'monthly', nextRenewal: '2027-01-02',
    accountId: 'acc-1', rail: 'mpesa', status: 'cut', trialEndsOn: '2026-12-20', cutAt: '2026-12-10T09:00:00.000Z', cancelConfirmed: true,
    source: 'mpesa', merchantKey: 'dstv multichoice', createdAt: '2026-11-01T08:00:00.000Z',
  }],
  accounts: [{ id: 'acc-1', label: 'M-Pesa line', rail: 'mpesa' }, { id: 'acc-2', label: 'CRDB Visa ••4242', rail: 'card', last4: '4242' }],
  dismissed: [{ key: 'zuku', at: '2026-12-01T00:00:00.000Z' }],
};
const reason = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof BackupError ? e.reason : String(e)));

describe('backup and restore (code review, Medium)', () => {
  it('keeps every field the CSV left out', async () => {
    const { data, skipped } = await readBackup(await makeBackup(DATA));
    expect(data).toEqual(DATA);
    expect(skipped).toBe(0);
  });

  it('seals a backup with a password', async () => {
    const text = await makeBackup(DATA, 'backup-pass', 100_000);
    expect(isEncryptedBackup(text)).toBe(true);
    expect(text).not.toContain('DStv');
    expect(await reason(readBackup(text))).toBe('needsPassword');
    expect(await reason(readBackup(text, 'wrong-pass'))).toBe('wrongPassword');
    expect((await readBackup(text, 'backup-pass')).data).toEqual(DATA);
  });

  it('turns away files that are not backups', async () => {
    expect(await reason(readBackup('not json'))).toBe('notBackup');
    expect(await reason(readBackup('{"format":"something"}'))).toBe('notBackup');
    expect(await reason(readBackup('{"format":"kata-backup","version":2,"data":{}}'))).toBe('newer');
    expect(await reason(readBackup('x'.repeat(5 * 1024 * 1024 + 1)))).toBe('tooBig');
    const many = JSON.stringify({ format: 'kata-backup', version: 1, data: { subscriptions: Array.from({ length: 5001 }, () => ({})) } });
    expect(await reason(readBackup(many))).toBe('tooBig');
    const lowKdf = JSON.stringify({ format: 'kata-backup', version: 1, encrypted: { iterations: 1, salt: '', iv: '', data: '' } });
    expect(await reason(readBackup(lowKdf, 'x'))).toBe('notBackup');
  });

  it('checks each restored row as untrusted input', async () => {
    const hostile = {
      format: 'kata-backup', version: 1, data: {
        subscriptions: [
          { ...DATA.subscriptions[0], id: 'ok-1', name: '  Netflix‮\u0007 ', accountId: 'gone', cancelConfirmed: 'yes' },
          { ...DATA.subscriptions[0], id: 'bad-amount', amount: 1e13 },
          { ...DATA.subscriptions[0], id: 'bad-cycle', cycle: 'daily' },
          { ...DATA.subscriptions[0], id: '../../etc' },
          { ...DATA.subscriptions[0], id: 'bad-date', nextRenewal: '2027-13-45' },
          'not a row',
        ],
        accounts: [{ id: 'acc-9', label: 'Card', rail: 'card', last4: '4111111111111111' }, { id: 'acc-8', label: '', rail: 'card' }],
        dismissed: [{ key: 'x', at: 'never' }],
      },
    };
    const { data, skipped } = await readBackup(JSON.stringify(hostile));
    expect(data.subscriptions.map((s) => s.id)).toEqual(['ok-1']);
    const s = data.subscriptions[0];
    expect(s.name).toBe('Netflix');
    expect(s.accountId).toBeUndefined(); // pointed at an account not in the file
    expect(s.cancelConfirmed).toBeUndefined();
    expect(data.accounts).toEqual([{ id: 'acc-9', label: 'Card', rail: 'card' }]); // a full card number is never kept
    expect(data.dismissed).toEqual([]);
    expect(skipped).toBe(7);
  });
});

describe('backup reminder', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('asks once there are three or more subscriptions and no backup in 30 days', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    expect(backupDue(2)).toBe(false);
    expect(backupDue(3)).toBe(true);
    markBackedUp();
    expect(backupDue(3)).toBe(false);
    expect(backupDue(3, Date.now() + 31 * 86_400_000)).toBe(true);
  });
});
