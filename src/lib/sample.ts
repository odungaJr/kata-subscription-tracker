// A made-up M-Pesa statement for the "Try a sample" button and tests. Names, numbers and
// references are fictional; the 0700 000 0NN numbers are placeholders, not real subscribers.
const rows: [string, string, string, number, number][] = [];
let bal = 0;
let n = 0;
const add = (date: string, details: string, amount: number) => {
  bal += amount;
  rows.push([`SMP${String(++n).padStart(7, '0')}`, `${date} 09:${String(n % 60).padStart(2, '0')}:00`, details, amount, bal]);
};
for (const m of ['09', '10', '11', '12']) {
  add(`2026-${m}-01`, 'Received from SALARY EMPLOYER LTD', 1_200_000);
  add(`2026-${m}-03`, 'Pay Bill to 888999 ZUKU FIBRE Acc. 55120', -65_000);
  add(`2026-${m}-${m === '10' ? '14' : '15'}`, 'Merchant Payment to AZAM MEDIA LTD', -28_000);
  add(`2026-${m}-21`, 'Pay Bill to 400700 DSTV TANZANIA Acc. 7012345678', -51_000);
  add(`2026-${m}-0${(Number(m) % 5) + 4}`, 'Buy Goods SHOPRITE MLIMANI', -[ 23_500, 61_200, 9_800, 112_400 ][Number(m) - 9]);
  add(`2026-${m}-12`, `Send Money to JOHN M 07000000${m}`, -(20_000 + Number(m) * 1_000));
  add(`2026-${m}-25`, 'Airtime Purchase', -5_000);
}
export const SAMPLE_STATEMENT: string[] = rows
  .sort((a, b) => b[1].localeCompare(a[1]))
  .map(([ref, when, details, amt, b]) =>
    [ref, when, details, 'Completed', amt.toLocaleString('en-US', { minimumFractionDigits: 2 }), b.toLocaleString('en-US', { minimumFractionDigits: 2 })].join('\t'));
