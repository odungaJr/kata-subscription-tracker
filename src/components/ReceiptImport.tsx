import { useEffect, useRef, useState } from 'react';
import type { Subscription } from '../lib/types';
import type { ReceiptDraft } from '../lib/email/receipt';
import type { ReadResult } from '../lib/email/read';
import type { SharedItem } from '../lib/share';
import { parseISO } from '../lib/dates';
import { useT } from '../lib/useLang';
import { foldLookalikes, mixedScript } from '../lib/lookalike';

const fmtAmount = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// Receipt emails: paste, open a saved file, or receive one from the share menu. The result is a
// suggestion the user checks in the add form; nothing is saved from this card.
export function ReceiptImport({ subs, incoming, onDraft }: { subs: Subscription[]; incoming?: SharedItem; onDraft: (d: ReceiptDraft) => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const [draft, setDraft] = useState<ReceiptDraft>();

  function show(r: ReadResult) {
    if (r.ok) { setDraft(r.draft); setNote(undefined); return; }
    setDraft(undefined);
    setNote({ empty: t.emptyPaste, tooBig: t.tooBig, noAmount: t.noAmount, unreadable: t.readFail, statement: t.isStatement }[r.reason]);
  }
  async function readText(value: string, subject = '') {
    const { readReceiptText } = await import('../lib/email/read');
    show(readReceiptText(value, subject));
  }
  async function readFile(f: File) {
    setBusy(true);
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        const { pdfSupported } = await import('../lib/pdf');
        if (!pdfSupported()) { setDraft(undefined); setNote(t.oldBrowser); return; }
      }
      const { readReceiptFile } = await import('../lib/email/read');
      show(await readReceiptFile(f));
    }
    catch { show({ ok: false, reason: 'unreadable' }); }
    finally { setBusy(false); }
  }

  // A share from another app arrives from outside React, so it is read in an effect keyed on it alone.
  /* oxlint-disable react/set-state-in-effect, react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps */
  useEffect(() => {
    if (!incoming) return;
    cardRef.current?.scrollIntoView?.({ block: 'start' });
    if (incoming.tooBig) show({ ok: false, reason: 'tooBig' });
    else if (incoming.file) readFile(incoming.file);
    else { setText(incoming.text); readText(incoming.text, incoming.title); }
  }, [incoming]);
  /* oxlint-enable react/set-state-in-effect, react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps */

  const name = draft?.name || t.receiptFallback;
  const same = (a: string, b: string) => foldLookalikes(a).toLowerCase() === foldLookalikes(b).toLowerCase();
  const known = draft && subs.some((s) => s.status !== 'cut' && (same(s.name, name) || (draft.presetId && s.presetId === draft.presetId)));
  const mixed = draft && (mixedScript(draft.name) || mixedScript(draft.sender ?? ''));
  const fd = (iso: string) => { const d = parseISO(iso); return `${d.getDate()} ${t.months[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };

  return (
    <div className="card" ref={cardRef} style={{ display: 'grid', gap: 12 }}>
      <h2>{t.emailTitle}</h2>
      <p className="soft" style={{ margin: 0 }}>{t.emailText}</p>
      {incoming && <p className="small" style={{ margin: 0 }}>{t.sharedIn}</p>}
      <label>{t.pasteLabel}
        <textarea id="receipt-text" rows={5} maxLength={200_000} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </label>
      <input ref={fileRef} id="receipt-file" type="file" hidden
        accept=".eml,message/rfc822,.pdf,application/pdf,.txt,text/plain,.html,.htm,text/html"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readFile(f); }} />
      <div className="row">
        <button className="solid" disabled={busy || !text.trim()} onClick={() => readText(text)}>{t.readReceipt}</button>
        <button disabled={busy} onClick={() => fileRef.current?.click()}>{t.openEmailFile}</button>
      </div>
      {note && <div className="log" aria-live="polite"><div>&gt; {note}</div></div>}
      {draft && (
        <div className="found" aria-live="polite">
          <span className="small">{t.receiptFound}</span>
          <b>{name}</b>
          {draft.sender && <span className="soft small">{t.sentBy} {draft.sender}</span>}
          <span className="soft small">
            {!draft.choices && `${draft.currency} ${fmtAmount(draft.amount)} · `}{t[draft.cycle]}{draft.cycleGuessed ? ` (${t.cycleGuess})` : ''}
            {draft.date ? ` · ${t.paidOn} ${fd(draft.date)}` : ''} · {t.next.toLowerCase()} {fd(draft.nextRenewal)}
          </span>
          {draft.choices ? (
            <div role="group" aria-label={t.amountsDiffer} style={{ display: 'grid', gap: 6 }}>
              <span className="small" style={{ color: 'var(--cut)' }}>{t.amountsDiffer}</span>
              {draft.choices.map((c) => (
                <button key={c.currency + c.amount + c.evidence} style={{ textAlign: 'start' }}
                  onClick={() => setDraft({ ...draft, amount: c.amount, currency: c.currency, evidence: c.evidence, choices: undefined })}>
                  {c.currency} {fmtAmount(c.amount)} <span className="soft small">“{c.evidence}”</span>
                </button>
              ))}
            </div>
          ) : draft.evidence && <span className="soft small" style={{ fontFamily: 'var(--font-mono)' }}>{t.fromLine}: “{draft.evidence}”</span>}
          {known && <span className="small" style={{ color: 'var(--cut)' }}>{t.alreadyOn}</span>}
          {mixed && <span className="small" style={{ color: 'var(--cut)' }}>{t.mixedScript}</span>}
          <div className="row">
            <button className="solid" disabled={!!draft.choices} onClick={() => onDraft({ ...draft, name: draft.name || t.receiptFallback })}>{t.checkAdd}</button>
            <button onClick={() => { setDraft(undefined); setText(''); }}>{t.notSub}</button>
          </div>
        </div>
      )}
    </div>
  );
}
