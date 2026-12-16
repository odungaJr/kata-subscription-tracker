import { describe, expect, it } from 'vitest';
import { parseMpesaLines } from './mpesa-tz';
import { SAMPLE_STATEMENT } from '../sample';

describe('parseMpesaLines', () => {
  it('reads signed amounts, balances and wrapped details', () => {
    const t = parseMpesaLines([
      'RL21ABC123\t2026-12-21 09:14:02\tPay Bill to 400700 - DSTV\tCompleted\t-51,000.00\t149,000.00',
      'Tanzania Acc. 7012345678',
      'RL20XYZ999\t2026-12-20 18:00:00\tReceived from MARY 0700000002\tCompleted\t200,000.00\t200,000.00',
      'RL19FAIL01\t2026-12-19 10:00:00\tPay Bill to 400700\tFailed\t-5,000.00\t0.00',
    ]);
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ direction: 'in', amount: 200000 });
    expect(t[1]).toMatchObject({ direction: 'out', amount: 51000, date: '2026-12-21', details: 'Pay Bill to 400700 - DSTV Tanzania Acc. 7012345678' });
  });

  it('uses balance movement when amounts carry no sign', () => {
    const t = parseMpesaLines([
      'RA01AAAAAA\t01/11/2026 08:00\tReceived from EMPLOYER\tCompleted\t300,000.00\t300,000.00',
      'RA02BBBBBB\t03/11/2026 08:00\tMerchant Payment to ZUKU\tCompleted\t65,000.00\t235,000.00',
    ]);
    expect(t.map((x) => x.direction)).toEqual(['in', 'out']);
    expect(t[1].date).toBe('2026-11-03');
  });

  it('parses the built-in sample statement', () => {
    const t = parseMpesaLines(SAMPLE_STATEMENT);
    expect(t.length).toBeGreaterThan(20);
    expect(t.every((x) => x.amount > 0)).toBe(true);
  });
});
