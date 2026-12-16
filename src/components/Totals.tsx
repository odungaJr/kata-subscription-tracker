import type { Rail, Subscription } from '../lib/types';
import { fmtTzs, monthlyEquivalent } from '../lib/dates';
import { useCountUp } from '../lib/useCountUp';
import { useT } from '../lib/useLang';

const RAILS: Rail[] = ['card', 'mpesa', 'mixx', 'airtel', 'store', 'bank'];

export function Totals({ subs }: { subs: Subscription[] }) {
  const t = useT();
  const m = (s: Subscription) => monthlyEquivalent(s.amountTzs, s.cycle);
  const live = subs.filter((s) => s.status !== 'cut');
  const month = live.reduce((a, s) => a + m(s), 0);
  const saved = subs.filter((s) => s.status === 'cut').reduce((a, s) => a + m(s), 0) * 12;
  const shown = useCountUp(month);
  const byRail = RAILS.map((r) => ({ r, v: live.filter((s) => s.rail === r).reduce((a, s) => a + m(s), 0) })).filter((x) => x.v > 0);
  const max = Math.max(1, ...byRail.map((x) => x.v));

  return (
    <div className="card">
      <div className="soft">{t.payMonthly}</div>
      <div className="figure" aria-live="polite">{fmtTzs(shown)}</div>
      <div className="soft">{fmtTzs(month * 12)} {t.aYear}</div>
      {saved > 0 && <span className="saved">{fmtTzs(saved)} {t.savedYear}</span>}
      <div style={{ marginTop: 14 }}>
        {byRail.map(({ r, v }) => (
          <div className="bar" key={r}>
            <span>{t.rails[r]}</span>
            <span><i style={{ width: `${(v / max) * 100}%` }} /></span>
            <span>{Math.round(v / 1000)}k</span>
          </div>
        ))}
      </div>
    </div>
  );
}
