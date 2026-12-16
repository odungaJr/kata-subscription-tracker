import { describe, expect, it } from 'vitest';
import { findRecurring, merchantKey } from './recurrence';
import type { Transaction } from './types';

const tx = (date: string, details: string, amount: number, direction: 'out' | 'in' = 'out'): Transaction =>
  ({ ref: date + details, date, details, amount, direction });

describe('merchantKey', () => {
  it('strips mobile money boilerplate and reference numbers', () => {
    expect(merchantKey('Pay Bill to 400700 - DSTV Tanzania Acc. 7012345678')).toBe(merchantKey('PAY BILL TO 400700 DSTV TANZANIA ACC 7019998887'));
    expect(merchantKey('Merchant Payment to AZAM MEDIA LTD 123456')).toBe('azam media ltd');
  });
});

describe('findRecurring', () => {
  it('finds a monthly bill with a steady amount', () => {
    const c = findRecurring([
      tx('2026-10-21', 'Pay Bill to 400700 DSTV Acc 701', 51000),
      tx('2026-11-20', 'Pay Bill to 400700 DSTV Acc 701', 51000),
      tx('2026-12-21', 'Pay Bill to 400700 DSTV Acc 701', 51000),
      tx('2026-11-02', 'Send Money to JOHN 0700000001', 20000),
      tx('2026-11-05', 'Received from MARY 0700000002', 50000, 'in'),
    ]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ cycle: 'monthly', amount: 51000, nextRenewal: '2027-01-21' });
  });

  it('ignores one-offs, incoming money and wildly different amounts', () => {
    const c = findRecurring([
      tx('2026-10-01', 'Buy Goods SHOPRITE', 12000),
      tx('2026-11-01', 'Buy Goods SHOPRITE', 95000),
      tx('2026-12-01', 'Buy Goods SHOPRITE', 4000),
      tx('2026-10-10', 'Received from BANK', 500000, 'in'),
      tx('2026-11-10', 'Received from BANK', 500000, 'in'),
    ]);
    expect(c).toHaveLength(0);
  });

  it('merges same-day split payments and spots weekly ones', () => {
    const c = findRecurring([
      tx('2026-11-02', 'Merchant Payment to GYM FIT', 10000),
      tx('2026-11-09', 'Merchant Payment to GYM FIT', 6000),
      tx('2026-11-09', 'Merchant Payment to GYM FIT', 4000),
      tx('2026-11-16', 'Merchant Payment to GYM FIT', 10000),
    ]);
    expect(c[0]).toMatchObject({ cycle: 'weekly', amount: 10000 });
  });
});

import { parseMpesaLines } from './parsers/mpesa-tz';
import { SAMPLE_STATEMENT } from './sample';

describe('sample statement end to end', () => {
  it('finds the three bills and skips the supermarket', () => {
    const names = findRecurring(parseMpesaLines(SAMPLE_STATEMENT)).map((c) => c.key);
    expect(names).toEqual(expect.arrayContaining([expect.stringContaining('dstv'), expect.stringContaining('zuku'), expect.stringContaining('azam')]));
    expect(names.some((n) => n.includes('shoprite'))).toBe(false);
    expect(names.some((n) => n.includes('salary'))).toBe(false);
  });
});

import { displayName } from './recurrence';

describe('findRecurring at scale (code review, Low)', () => {
  it('groups 20,000 transactions in linear time', () => {
    const many: Transaction[] = [];
    for (let i = 0; i < 20_000; i++) many.push(tx(`2026-${String((i % 12) + 1).padStart(2, '0')}-05`, 'Pay Bill to 400700 DSTV', 51000));
    const t0 = performance.now();
    findRecurring(many);
    expect(performance.now() - t0).toBeLessThan(400); // was 1.6 s with the array copy
  });
  it('keeps the newest statement line as an example', () => {
    const c = findRecurring([tx('2026-10-21', 'Pay Bill to 400700 DSTV Acc 1', 51000), tx('2026-11-21', 'Pay Bill to 400700 DSTV Acc 2', 51000)]);
    expect(c[0].example).toBe('Pay Bill to 400700 DSTV Acc 2');
  });
  it('capitalises each word of a key', () => {
    expect(displayName('azam media ltd')).toBe('Azam Media Ltd');
    expect(displayName('  tv  ')).toBe('Tv');
  });
});
