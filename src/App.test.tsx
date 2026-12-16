// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { db } from './lib/db';

// jsdom lacks these browser APIs; stub them the way a phone would behave.
globalThis.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

afterEach(async () => { cleanup(); await db.subscriptions.clear(); await db.accounts.clear(); await db.dismissed.clear(); });

describe('Kata app', () => {
  it('starts with an empty receipt', async () => {
    render(<App />);
    expect(await screen.findByText('Nothing printed yet')).toBeTruthy();
  });

  it('imports the sample statement, adds a bill and cuts it', async () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Import' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Try a sample statement' }));
    const dstv = await screen.findByText('DStv');
    fireEvent.click(within(dstv.closest('.found') as HTMLElement).getByRole('button', { name: 'Add to receipt' }));
    await waitFor(async () => expect(await db.subscriptions.count()).toBe(1));

    fireEvent.click(screen.getByRole('button', { name: 'Receipt' }));
    expect((await screen.findAllByText('51,000')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cut' }));
    await waitFor(async () => expect((await db.subscriptions.toArray())[0].status).toBe('cut'));
    expect(await screen.findByText(/This is a prepaid package/)).toBeTruthy();
    expect(await screen.findByText(/612,000 saved a year/)).toBeTruthy();
  });

  it('adds a dollar subscription by hand with a new card account', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Netflix' }));
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '15.49' } });
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.change(await screen.findByLabelText('What you pay in TZS, fees included'), { target: { value: '41200' } });
    fireEvent.change(screen.getByLabelText('Account name, e.g. CRDB Visa'), { target: { value: 'CRDB Visa' } });
    fireEvent.change(screen.getByLabelText('Last 4 digits (optional)'), { target: { value: '4411' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect(await db.subscriptions.count()).toBe(1));
    const [s] = await db.subscriptions.toArray();
    expect(s).toMatchObject({ name: 'Netflix', currency: 'USD', amount: 15.49, amountTzs: 41200, presetId: 'netflix' });
    expect((await db.accounts.toArray())[0].label).toBe('CRDB Visa ••4411');
  });

  it('switches to Swahili', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'SW' }));
    expect(await screen.findByText('Bado hakuna kilichochapishwa')).toBeTruthy();
  });
});
