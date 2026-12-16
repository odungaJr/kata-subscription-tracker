import { describe, expect, it } from 'vitest';
import { readReceiptText } from './read';

const eml = (plain: string, html: string) => [
  'From: Shop <billing@shop.example>', 'Subject: Your receipt', 'Date: Mon, 1 Dec 2026 09:00:00 +0000', 'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="b1"', '',
  '--b1', 'Content-Type: text/plain; charset=utf-8', '', plain,
  '--b1', 'Content-Type: text/html; charset=utf-8', '', html,
  '--b1--', '',
].join('\r\n');

describe('plain and HTML parts that disagree (security R2)', () => {
  it('offers both amounts and picks neither', () => {
    const r = readReceiptText(eml('Plan: Pro, billed monthly\nTotal: USD 9.99', '<p>Plan: Pro, billed monthly and paid in full for this month</p><p>Total: <b>USD 99.99</b></p>'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.choices?.map((c) => `${c.currency} ${c.amount}`).sort()).toEqual(['USD 9.99', 'USD 99.99']);
  });

  it('says nothing when both parts agree', () => {
    const r = readReceiptText(eml('Total: TZS 11,990', '<p>Spotify Premium</p><p>Total: <b>TZS 11,990</b></p>'));
    expect(r.ok && r.draft.choices).toBeFalsy();
    expect(r.ok && r.draft.amount).toBe(11990);
  });

  it('uses the part that has an amount when the other has none', () => {
    const r = readReceiptText(eml('Thanks for your payment.', '<p>Total: <b>KES 1,500</b></p>'));
    expect(r.ok && r.draft.amount).toBe(1500);
    expect(r.ok && r.draft.choices).toBeFalsy();
  });
});
