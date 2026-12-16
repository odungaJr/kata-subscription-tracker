import { useRef, useState } from 'react';
import type { Subscription } from '../lib/types';
import { findRecurring, type Candidate } from '../lib/recurrence';
import { looksLikeMpesa, parseMpesaLines } from '../lib/parsers/mpesa-tz';
import { SAMPLE_STATEMENT } from '../lib/sample';
import { matchPreset } from '../lib/presets';
import { db, ensureAccount, uid } from '../lib/db';
import { fmtTzs, parseISO } from '../lib/dates';
import { useT } from '../lib/useLang';
import { ReceiptImport } from './ReceiptImport';
import type { ReceiptDraft } from '../lib/email/receipt';
import type { SharedItem } from '../lib/share';

// Statement import: open on the device, find repeating payments, let the user confirm each one.
export function ImportView({ subs, incoming, onDraft }: { subs: Subscription[]; incoming?: SharedItem; onDraft: (d: ReceiptDraft) => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [needPw, setNeedPw] = useState<'ask' | 'wrong'>();
  const [pw, setPw] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [found, setFound] = useState<Candidate[]>();
  const [busy, setBusy] = useState(false);

  async function analyse(lines: string[], sample = false) {
    const say = (s: string) => setLog((l) => [...l, s]);
    if (!sample && !looksLikeMpesa(lines.join(' '))) say(t.notMpesa);
    const txns = parseMpesaLines(lines);
    say(`${txns.length} transactions`);
    const dismissed = new Set((await db.dismissed.toArray()).map((d) => d.key));
    const known = new Set(subs.map((s) => s.merchantKey).filter(Boolean));
    const c = findRecurring(txns).filter((x) => !dismissed.has(x.key) && !known.has(x.key));
    say(c.length ? `${c.length} repeating` : t.noneFound);
    setFound(c);
  }

  async function open(f: File, password?: string) {
    setBusy(true); setLog([]); setFound(undefined);
    try {
      const { pdfToLines, NeedsPassword, TooBig } = await import('../lib/pdf'); // pdf.js loads only when needed
      try {
        const buf = await f.arrayBuffer();
        const lines = await pdfToLines(buf, password);
        setNeedPw(undefined); setPw('');
        await analyse(lines);
      } catch (e) {
        if (e instanceof NeedsPassword) setNeedPw(e.wrong ? 'wrong' : 'ask');
        else if (e instanceof TooBig) { setLog([t.tooBig]); setFile(undefined); setPw(''); }
        else { setLog([t.readFail]); setFile(undefined); setPw(''); }
      }
    } finally { setBusy(false); }
  }

  async function accept(c: Candidate) {
    const preset = matchPreset(c.key);
    const accountId = await ensureAccount('M-Pesa line', 'mpesa');
    await db.subscriptions.add({
      id: uid(), name: preset?.name ?? c.name, presetId: preset?.id, amount: c.amount, currency: 'TZS', amountTzs: c.amount,
      cycle: c.cycle, nextRenewal: c.nextRenewal, accountId, rail: 'mpesa', status: 'active', source: 'mpesa',
      merchantKey: c.key, createdAt: new Date().toISOString(),
    });
    setFound((l) => l?.filter((x) => x.key !== c.key));
  }
  async function reject(c: Candidate) {
    await db.dismissed.put({ key: c.key, at: new Date().toISOString() });
    setFound((l) => l?.filter((x) => x.key !== c.key));
  }
  const fd = (iso: string) => { const d = parseISO(iso); return `${d.getDate()} ${t.months[d.getMonth()].slice(0, 3)}`; };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
    <div className="card" style={{ display: 'grid', gap: 12 }}>
      <h2>{t.importTitle}</h2>
      <p className="soft" style={{ margin: 0 }}>{t.importText}</p>
      <input ref={fileRef} id="statement-file" type="file" accept="application/pdf,.pdf" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setFile(f); open(f); } }} />
      <div className="row">
        <button className="solid" disabled={busy} onClick={() => fileRef.current?.click()}>{t.chooseFile}</button>
        <button disabled={busy} onClick={() => { setLog([]); setNeedPw(undefined); analyse(SAMPLE_STATEMENT, true); }}>{t.trySample}</button>
      </div>
      {needPw && file && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); open(file, pw); }}>
          <label style={{ flex: 1 }}>{t.password}<input id="statement-password" type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <button className="solid" type="submit" disabled={!pw || busy} style={{ alignSelf: 'end' }}>{t.open}</button>
          {needPw === 'wrong' && <p className="small" style={{ color: 'var(--cut)', margin: 0, width: '100%' }}>{t.wrongPassword}</p>}
        </form>
      )}
      {log.length > 0 && <div className="log" aria-live="polite">{log.map((l, i) => <div key={i}>&gt; {l}</div>)}</div>}
      {found?.map((c) => (
        <div className="found" key={c.key}>
          <b>{matchPreset(c.key)?.name ?? c.name}</b>
          <span className="soft small">{fmtTzs(c.amount)} · {t[c.cycle]} · {t.seen} {c.dates.slice(-3).map(fd).join(', ')}</span>
          <div className="row">
            <button className="solid" onClick={() => accept(c)}>{t.addToReceipt}</button>
            <button onClick={() => reject(c)}>{t.notSub}</button>
          </div>
        </div>
      ))}
      <p className="soft small" style={{ margin: 0 }}>{t.draftNote}</p>
    </div>
    <ReceiptImport subs={subs} incoming={incoming} onDraft={onDraft} />
    </div>
  );
}
