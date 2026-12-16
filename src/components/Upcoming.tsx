import type { Account, Subscription } from '../lib/types';
import { addCycle, fmtNum, nextOnOrAfter, parseISO } from '../lib/dates';
import { useT } from '../lib/useLang';

// Every renewal in the next 30 days, as ticket stubs in date order.
export function Upcoming({ subs, accounts, day, onOpen }: { subs: Subscription[]; accounts: Account[]; day: string; onOpen: (id: string) => void }) {
  const t = useT();
  const from = day;
  const until = addCycle(from, 'monthly');
  const due = subs
    .filter((s) => s.status !== 'cut')
    .flatMap((s) => {
      const dates: string[] = [];
      for (let d = nextOnOrAfter(s.nextRenewal, s.cycle, from), i = 0; d <= until && i < 6; i++) { dates.push(d); d = addCycle(d, s.cycle); }
      return dates.map((d) => ({ s, d }));
    })
    .sort((a, b) => a.d.localeCompare(b.d));

  if (!due.length) return <div className="card"><p className="soft" style={{ margin: 0 }}>{t.emptyText}</p></div>;
  return (
    <div className="tickets">
      {due.map(({ s, d }) => {
        const dt = parseISO(d);
        return (
          <button key={s.id + d} className="ticket" style={{ textAlign: 'start', minHeight: 0, borderRadius: 10, fontWeight: 400 }} onClick={() => onOpen(s.id)}>
            <span className="day">{dt.getDate()}<small>{t.months[dt.getMonth()].slice(0, 3)}</small></span>
            <span><b>{s.name}</b><span className="soft small" style={{ display: 'block' }}>{accounts.find((a) => a.id === s.accountId)?.label ?? t.rails[s.rail]}</span></span>
            <span className="mono" style={{ fontWeight: 600 }}>{fmtNum(s.amountTzs)}</span>
          </button>
        );
      })}
    </div>
  );
}
