// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { db } from './lib/db';
import { receiveShare } from './lib/share';

globalThis.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

afterEach(async () => { cleanup(); await db.subscriptions.clear(); await db.accounts.clear(); await db.dismissed.clear(); });

const SPOTIFY = 'Spotify\nYour receipt\nSpotify Premium Individual, billed monthly\nTotal  TZS 11,990\nDate: 03/12/2026\nYour next payment is on 03/01/2027.';

async function openImport() {
  render(<App />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Import' })[0]);
  return screen.findByLabelText('Paste the receipt email or payment message');
}

describe('email receipt import', () => {
  it('pasted text: reads, shows the source line, opens the form filled in, saves only on Save', async () => {
    const box = await openImport();
    fireEvent.change(box, { target: { value: SPOTIFY } });
    fireEvent.click(screen.getByRole('button', { name: 'Read receipt' }));
    expect(await screen.findByText('Spotify Premium')).toBeTruthy();
    expect(screen.getByText(/Read from: “Total TZS 11,990”/)).toBeTruthy();
    expect(await db.subscriptions.count()).toBe(0); // nothing saved yet

    fireEvent.click(screen.getByRole('button', { name: 'Check and add' }));
    expect(await screen.findByText(/Filled in from your receipt/)).toBeTruthy();
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('11990');
    expect((screen.getByLabelText('Next renewal') as HTMLInputElement).value).toBe('2027-01-03');
    fireEvent.change(screen.getByLabelText('Account name, e.g. CRDB Visa'), { target: { value: 'CRDB Visa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect(await db.subscriptions.count()).toBe(1));
    expect((await db.subscriptions.toArray())[0]).toMatchObject({ name: 'Spotify Premium', presetId: 'spotify', amount: 11990, currency: 'TZS', cycle: 'monthly', source: 'email' });
    expect(await screen.findByText(/already on your receipt/)).toBeTruthy();
  });

  it('a dollar receipt asks for the TZS amount before it can be saved', async () => {
    const box = await openImport();
    fireEvent.change(box, { target: { value: 'ChatGPT Plus\nTotal: $20.00\nRenews monthly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read receipt' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Check and add' }));
    expect((await screen.findByLabelText('What you pay in TZS, fees included') as HTMLInputElement).value).toBe('');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens a saved .eml file and renders hostile HTML only as text', async () => {
    await openImport();
    const eml = 'From: Showmax <billing@showmax.com>\r\nSubject: Receipt\r\nContent-Type: text/html\r\n\r\n<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script><p>Total TZS 12,900</p>';
    const input = document.getElementById('receipt-file') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([eml], 'receipt.eml', { type: 'message/rfc822' })] } });
    expect(await screen.findByText('Showmax')).toBeTruthy();
    expect(document.querySelector('.found img, .found script')).toBeNull();
    expect((window as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('says so when there is no amount', async () => {
    const box = await openImport();
    fireEvent.change(box, { target: { value: 'See you Friday' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read receipt' }));
    expect(await screen.findByText(/could not find an amount/)).toBeTruthy();
  });
});

describe('share target', () => {
  it('page side takes the shared item from the service worker and clears the URL', async () => {
    history.replaceState(null, '', '/?share=1');
    const handlers: ((e: MessageEvent) => void)[] = [];
    const sw = {
      controller: { postMessage: (m: string) => { if (m === 'kata-share-ready') handlers.forEach((h) => h(new MessageEvent('message', { data: { type: 'kata-share', title: 'Receipt', text: 'Total TZS 9,000', url: '', file: null } }))); } },
      ready: Promise.resolve({ active: null }), startMessages() {},
      addEventListener: (_: string, h: (e: MessageEvent) => void) => handlers.push(h), removeEventListener() {},
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
    const item = await receiveShare(1000);
    expect(item).toEqual({ title: 'Receipt', text: 'Total TZS 9,000', file: undefined });
    expect(location.search).toBe('');
  });
});
