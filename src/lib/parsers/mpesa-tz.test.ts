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

describe('same-day rows (code review, Medium)', () => {
  // Three rows on one day, newest first as the statement prints them. Sorting by date alone kept
  // this order, so the balance walk read the money in as money out and the Netflix payment as money in.
  const sameDay = [
    'RC03CCCCCC\t2026-12-05 18:30:00\tNETFLIX.COM SUBSCRIPTION\tCompleted\t32,000.00\t118,000.00',
    'RC02BBBBBB\t2026-12-05 12:00:00\tFunds received from JOHN 0700000003\tCompleted\t50,000.00\t150,000.00',
    'RC01AAAAAA\t2026-12-05 08:15:00\tAirtime Purchase\tCompleted\t5,000.00\t100,000.00',
    'RB99ZZZZZZ\t2026-12-04 20:00:00\tReceived from MARY 0700000004\tCompleted\t105,000.00\t105,000.00',
  ];
  const dirs = (t: { details: string; direction: string }[]) => Object.fromEntries(t.map((x) => [x.details.split(' ').slice(-2).join(' '), x.direction]));

  it('reads direction from the balance in time order, newest-first statement', () => {
    const d = dirs(parseMpesaLines(sameDay));
    expect(d['NETFLIX.COM SUBSCRIPTION']).toBe('out');
    expect(d['JOHN 0700000003']).toBe('in');
    expect(d['Airtime Purchase']).toBe('out');
  });

  it('gives the same answer for an oldest-first statement', () => {
    expect(dirs(parseMpesaLines([...sameDay].toReversed()))).toEqual(dirs(parseMpesaLines(sameDay)));
  });

  it('uses a time printed in its own cell', () => {
    const split = sameDay.map((l) => l.replace(/ (\d{2}:\d{2}:\d{2})/, '\t$1'));
    expect(dirs(parseMpesaLines(split))).toEqual(dirs(parseMpesaLines(sameDay)));
  });

  it('keeps statement order for rows with no time', () => {
    const noTime = sameDay.map((l) => l.replace(/ \d{2}:\d{2}:\d{2}/, ''));
    const d = dirs(parseMpesaLines(noTime));
    expect(d['NETFLIX.COM SUBSCRIPTION']).toBe('out');
    expect(d['JOHN 0700000003']).toBe('in');
  });
});
