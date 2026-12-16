// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { db } from './lib/db';
import { enableLock, getState, lockNow, refresh, saveSub, wipe } from './lib/store';
import { offerUpdate } from './lib/update';
import { useToday } from './lib/useToday';
import { useAutoLock, AWAY_MS, IDLE_MS } from './lib/useAutoLock';
import type { Subscription } from './lib/types';

globalThis.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: 'sub-1', name: 'Netflix', amount: 32000, currency: 'TZS', amountTzs: 32000, cycle: 'monthly', nextRenewal: '2027-01-05',
  rail: 'mpesa', status: 'active', source: 'manual', createdAt: '2026-12-01T10:00:00.000Z', ...over,
});

afterEach(async () => { cleanup(); vi.useRealTimers(); lockNow(); await wipe(); await refresh(); });

describe('remove asks first (code review, Low)', () => {
  it('needs a second tap before anything is deleted', async () => {
    await saveSub(sub());
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /^Netflix/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await db.subscriptions.count()).toBe(1);
    const ask = screen.getByText('Remove Netflix from your receipt? This cannot be undone.').closest('.found') as HTMLElement;
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(await db.subscriptions.count()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(within(screen.getByText(/Remove Netflix/).closest('.found') as HTMLElement).getByRole('button', { name: 'Remove' }));
    await waitFor(async () => expect(await db.subscriptions.count()).toBe(0));
  });
});

describe('app lock on screen (security #2)', () => {
  it('turns on, hides the list when locked, refuses a wrong passcode and opens with the right one', async () => {
    await saveSub(sub());
    render(<App />);
    expect(await screen.findByText(/without encryption/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on app lock' }));
    fireEvent.change(document.getElementById('lock-new')!, { target: { value: '123456' } });
    expect(screen.getByText(/Six or seven digits are quick to guess/)).toBeTruthy();
    fireEvent.change(document.getElementById('lock-new')!, { target: { value: 'kata-pass-1' } });
    fireEvent.change(document.getElementById('lock-again')!, { target: { value: 'kata-pass-1' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Turn on app lock' }).at(-1)!);
    await screen.findByText(/App lock is on/, undefined, { timeout: 10_000 });
    expect(await db.vault.count()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(await screen.findByText('Kata is locked')).toBeTruthy();
    expect(screen.queryByText('Netflix')).toBeNull();

    fireEvent.change(document.getElementById('unlock-passcode')!, { target: { value: 'kata-pass-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('That passcode is not right.', undefined, { timeout: 10_000 })).toBeTruthy();
    fireEvent.change(document.getElementById('unlock-passcode')!, { target: { value: 'kata-pass-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByRole('button', { name: /^Netflix/ }, { timeout: 10_000 })).toBeTruthy();
  }, 30_000);

  it('locks by itself after time away or time idle', async () => {
    await enableLock('kata-pass-1', 1000);
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const { unmount } = renderHook(() => useAutoLock(true));
    vi.advanceTimersByTime(IDLE_MS + 10_000);
    expect(getState().phase).toBe('locked');
    unmount();
    vi.useRealTimers();

    await (await import('./lib/store')).unlock('kata-pass-1');
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    renderHook(() => useAutoLock(true));
    const hidden = (v: boolean) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    hidden(true);
    vi.setSystemTime(Date.now() + AWAY_MS + 1000); // timers barely run in the background; the check on return catches it
    hidden(false);
    expect(getState().phase).toBe('locked');
  });
});

describe('backup on screen (code review, Medium)', () => {
  it('saves a backup file and restores it after everything is deleted', async () => {
    let saved: Blob | undefined;
    URL.createObjectURL = (b: Blob) => { saved = b; return 'blob:kata'; };
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;
    await saveSub(sub({ trialEndsOn: '2026-12-30', presetId: 'netflix' }));
    render(<App />);
    await screen.findByRole('button', { name: /^Netflix/ }); // the button stays disabled until the list has loaded
    fireEvent.click(screen.getByRole('button', { name: 'Save a backup' }));
    fireEvent.click(within(document.querySelector('form.found') as HTMLElement).getByRole('button', { name: 'Save a backup' }));
    await waitFor(() => expect(saved).toBeTruthy());
    const text = await saved!.text();
    expect(JSON.parse(text).data.subscriptions[0]).toMatchObject({ name: 'Netflix', trialEndsOn: '2026-12-30', presetId: 'netflix' });

    await db.subscriptions.clear();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Netflix/ })).toBeNull());
    fireEvent.change(document.getElementById('backup-file')!, { target: { files: [new File([text], 'kata-backup.json', { type: 'application/json' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByRole('button', { name: /^Netflix/ })).toBeTruthy();
  });
});

describe('statement suggestions (security #9) and PDF browser check (security #10)', () => {
  it('shows the source line for each suggestion and marks names Kata does not know', async () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Try a sample statement' }));
    const dstv = (await screen.findByText('DStv')).closest('.found') as HTMLElement;
    expect(within(dstv).getByText(/^From your statement: “.*DSTV/i)).toBeTruthy();
    expect(within(dstv).queryByText(/Not in Kata’s list/)).toBeNull();
  });

  it('explains instead of failing when the browser cannot run the PDF reader', async () => {
    const P = Promise as unknown as { try?: unknown };
    const saved = P.try;
    P.try = undefined;
    try {
      render(<App />);
      fireEvent.click(screen.getAllByRole('button', { name: 'Import' })[0]);
      const input = (await screen.findByRole('button', { name: 'Choose statement PDF' })) && document.getElementById('statement-file')!;
      fireEvent.change(input, { target: { files: [new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })] } });
      expect(await screen.findByText(/This browser is too old to open PDFs/)).toBeTruthy();
    } finally { P.try = saved; }
  });
});

describe('update prompt (security #4)', () => {
  it('waits for a tap before swapping in the new version', async () => {
    const apply = vi.fn<() => Promise<void>>(async () => undefined);
    render(<App />);
    act(() => offerUpdate(apply));
    fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
    expect(screen.queryByText('A new version of Kata is ready.')).toBeNull();
    act(() => offerUpdate(apply));
    fireEvent.click(await screen.findByRole('button', { name: 'Update now' }));
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe('today moves on (code review, Low)', () => {
  it('rolls over at midnight and when the app comes back to the front', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(2026, 11, 16, 23, 59, 50));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-12-16');
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(result.current).toBe('2026-12-17');
    vi.setSystemTime(new Date(2026, 11, 20, 9, 0, 0)); // asleep for days, no timer fired
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(result.current).toBe('2026-12-20');
  });
});
