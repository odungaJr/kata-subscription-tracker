import type { Account, Subscription } from '../lib/types';
import { fmtNum, monthlyEquivalent, parseISO } from '../lib/dates';
import { PROVERBS } from '../lib/i18n';
import { useT } from '../lib/useLang';

const cycleMark = { weekly: '/wk', monthly: '', quarterly: '/3mo', yearly: '/yr' } as const;

export function Receipt({ subs, accounts, day, nextOf, selected, onOpen, onCut, onUndo, onAdd, onImport }: {
  subs: Subscription[]; accounts: Account[]; day: string; nextOf: (s: Subscription) => string; selected?: string;
  onOpen: (id: string) => void; onCut: (id: string) => void; onUndo: (id: string) => void;
  onAdd: () => void; onImport: () => void;
}) {
  const t = useT();
  const now = parseISO(day);
  const live = subs.filter((s) => s.status !== 'cut');
  const total = live.reduce((a, s) => a + monthlyEquivalent(s.amountTzs, s.cycle), 0);
  const acct = (id?: string) => accounts.find((a) => a.id === id)?.label ?? t.rails[subs.find((s) => s.accountId === id)?.rail ?? 'card'];
  const fd = (iso: string) => { const d = parseISO(iso); return `${d.getDate()} ${t.months[d.getMonth()].slice(0, 3)}`; };

  return (
    <section className="receipt" aria-label={t.receiptHead}>
      <div className="rhead">
        <b>{t.receipt.toUpperCase()} · {t.months[now.getMonth()].toUpperCase()} {now.getFullYear()}</b>
        <span className="soft small">{subs.length ? t.tapHint : t.receiptHead}</span>
      </div>

      {!subs.length ? (
        <div className="empty">
          <b>{t.emptyTitle}</b>
          <p className="soft small" style={{ margin: 0, maxWidth: '32ch' }}>{t.emptyText}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="solid" onClick={onAdd}>{t.add}</button>
            <button onClick={onImport}>{t.import}</button>
          </div>
        </div>
      ) : (
        <>
          <ul className="items">
            {subs.map((s) => (
              <li key={s.id} className={`item ${s.status}`} style={selected === s.id ? { background: 'var(--select)' } : undefined}>
                <button className="name" onClick={() => onOpen(s.id)}>
                  <b>{s.name}</b>
                  <span>
                    {acct(s.accountId)} · {t.renews} {fd(nextOf(s))}
                    {s.trialEndsOn && s.status !== 'cut' && <> · <em>{t.trialEnds} {fd(s.trialEndsOn)}</em></>}
                  </span>
                  {s.currency !== 'TZS' && <span>{s.currency} {s.amount.toFixed(2)}</span>}
                </button>
                <div className="amt">{fmtNum(s.amountTzs)}{cycleMark[s.cycle]}</div>
                <div>
                  {s.status === 'cut'
                    ? <button className="cutbtn" onClick={() => onUndo(s.id)}>{t.undo}</button>
                    : <button className="cutbtn" onClick={() => onCut(s.id)}>{t.cut}</button>}
                </div>
                <i className="stamp" aria-hidden="true">KATA</i>
              </li>
            ))}
          </ul>
          <div className="tot"><span>{t.totalMonth}</span><span>{live.length} / {subs.length}</span></div>
          <div className="tot big"><span>TZS</span><span>{fmtNum(total)}</span></div>
        </>
      )}
      <p className="proverb">{PROVERBS[now.getMonth() % PROVERBS.length]}</p>
    </section>
  );
}
