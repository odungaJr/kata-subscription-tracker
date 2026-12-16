import { useMemo, useState } from 'react';
import type { Account, Currency, Cycle, Preset, Rail, Subscription } from '../lib/types';
import { PRESETS, presetById } from '../lib/presets';
import type { ReceiptDraft } from '../lib/email/receipt';
import { uid } from '../lib/db';
import { addAccount, patchSub, saveSub } from '../lib/store';
import { addCycle, today } from '../lib/dates';
import { useT } from '../lib/useLang';

const CURRENCIES: Currency[] = ['TZS', 'USD', 'KES', 'UGX', 'EUR', 'GBP'];
const CYCLES: Cycle[] = ['weekly', 'monthly', 'quarterly', 'yearly'];
const RAILS: Rail[] = ['card', 'mpesa', 'mixx', 'airtel', 'store', 'bank'];

// Add or edit one subscription. New users pick a preset first; "Something else" opens a blank form.
// A draft read from a receipt email opens straight on the form, filled in, for the user to check.
export function EditSheet({ sub, draft, accounts, onDone }: { sub?: Subscription; draft?: ReceiptDraft; accounts: Account[]; onDone: (id?: string) => void }) {
  const t = useT();
  const draftPreset = presetById(draft?.presetId);
  const [picked, setPicked] = useState<Preset | 'other' | undefined>(sub ? 'other' : draft ? draftPreset ?? 'other' : undefined);
  const [q, setQ] = useState('');
  const [f, setF] = useState(() => ({
    name: sub?.name ?? draft?.name.slice(0, 80) ?? '', amount: sub ? String(sub.amount) : draft ? String(draft.amount) : '',
    currency: sub?.currency ?? draft?.currency ?? ('TZS' as Currency),
    amountTzs: sub && sub.currency !== 'TZS' ? String(sub.amountTzs) : '', cycle: sub?.cycle ?? draft?.cycle ?? ('monthly' as Cycle),
    next: sub?.nextRenewal ?? draft?.nextRenewal ?? addCycle(today(), 'monthly'), accountId: sub?.accountId ?? accounts[0]?.id ?? 'new',
    accLabel: '', accRail: sub?.rail ?? draftPreset?.rail ?? ('card' as Rail), last4: '', trial: sub?.trialEndsOn ?? '',
  }));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const shown = useMemo(() => PRESETS.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())), [q]);

  const choose = (p: Preset | 'other') => {
    setPicked(p);
    if (p !== 'other') setF({ ...f, name: p.name, cycle: p.cycle, accRail: p.rail });
  };

  const amount = Number(f.amount.replace(/,/g, ''));
  const amountTzs = f.currency === 'TZS' ? amount : Number(f.amountTzs.replace(/,/g, ''));
  const sane = (n: number) => Number.isFinite(n) && n > 0 && n < 1e12; // rejects 1e309, NaN, negatives
  const valid = f.name.trim() && f.name.length <= 80 && sane(amount) && sane(amountTzs) && f.next && (f.accountId !== 'new' || f.accLabel.trim());

  async function save() {
    if (!valid) return;
    let accountId = f.accountId;
    let rail = accounts.find((a) => a.id === accountId)?.rail ?? f.accRail;
    if (accountId === 'new') {
      accountId = uid();
      rail = f.accRail;
      const last4 = f.last4.replace(/\D/g, '').slice(-4) || undefined; // never more than 4 digits
      await addAccount({ id: accountId, label: f.accLabel.trim() + (last4 ? ` ••${last4}` : ''), rail, last4 });
    }
    const data = {
      name: f.name.trim(), amount, currency: f.currency, amountTzs, cycle: f.cycle, nextRenewal: f.next,
      accountId, rail, trialEndsOn: f.trial || undefined,
      presetId: sub?.presetId ?? (picked && picked !== 'other' ? picked.id : undefined),
    };
    if (sub) { await patchSub(sub.id, data); onDone(sub.id); return; }
    const id = uid();
    await saveSub({ id, ...data, status: 'active', source: draft ? 'email' : 'manual', createdAt: new Date().toISOString() });
    onDone(id);
  }

  if (!picked) {
    return (
      <>
        <div className="sheet-head"><h2>{t.addTitle}</h2><button className="quiet" onClick={() => onDone()}>{t.close}</button></div>
        {/* The sheet is a modal dialog, so focus moving to its search field is expected. */}
        {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
        <input id="preset-search" type="search" placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <div className="presets">
          {shown.map((p) => <button key={p.id} onClick={() => choose(p)}>{p.name}</button>)}
          <button className="solid" onClick={() => choose('other')}>{t.other}</button>
        </div>
      </>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} style={{ display: 'grid', gap: 14 }}>
      <div className="sheet-head"><h2>{sub ? t.editTitle : t.addTitle}</h2><button type="button" className="quiet" onClick={() => onDone()}>{t.cancel}</button></div>
      {draft && <p className="small" style={{ margin: 0 }}>{t.checkDraft}</p>}
      <label>{t.name}<input id="f-name" maxLength={80} value={f.name} onChange={set('name')} required /></label>
      <div className="grid2">
        <label>{t.amount}<input id="f-amount" inputMode="decimal" value={f.amount} onChange={set('amount')} required /></label>
        <label>{t.currency}<select id="f-currency" value={f.currency} onChange={set('currency')}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      {f.currency !== 'TZS' && <label>{t.inTzs}<input id="f-tzs" inputMode="numeric" value={f.amountTzs} onChange={set('amountTzs')} required /></label>}
      <div className="grid2">
        <label>{t.cycle}<select id="f-cycle" value={f.cycle} onChange={set('cycle')}>{CYCLES.map((c) => <option key={c} value={c}>{t[c]}</option>)}</select></label>
        <label>{t.next}<input id="f-next" type="date" value={f.next} onChange={set('next')} required /></label>
      </div>
      <label>{t.account}
        <select id="f-account" value={f.accountId} onChange={set('accountId')}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          <option value="new">{t.newAccount}</option>
        </select>
      </label>
      {f.accountId === 'new' && (
        <div className="grid2">
          <label>{t.accountLabel}<input id="f-acc" maxLength={40} value={f.accLabel} onChange={set('accLabel')} /></label>
          <label>&nbsp;<select id="f-rail" value={f.accRail} onChange={set('accRail')}>{RAILS.map((r) => <option key={r} value={r}>{t.rails[r]}</option>)}</select></label>
          {(f.accRail === 'card' || f.accRail === 'bank') && <label>{t.last4}<input id="f-last4" inputMode="numeric" maxLength={4} value={f.last4} onChange={set('last4')} /></label>}
        </div>
      )}
      <label>{t.trial}<input id="f-trial" type="date" value={f.trial} onChange={set('trial')} /></label>
      <button className="solid" type="submit" disabled={!valid}>{t.save}</button>
    </form>
  );
}
