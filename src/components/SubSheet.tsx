import { useState } from 'react';
import type { Account, Subscription } from '../lib/types';
import { draftCancelMessage, presetById } from '../lib/presets';
import { patchSub, removeSub } from '../lib/store';
import { fill } from '../lib/i18n';
import { fmtTzs } from '../lib/dates';
import { useLang, useT } from '../lib/useLang';

// One subscription: how to cancel it, plus keep, review, cut, edit and remove.
export function SubSheet({ sub, accounts, onEdit, onClose, onCut }: {
  sub: Subscription; accounts: Account[]; onEdit: () => void; onClose: () => void; onCut: (id: string) => void;
}) {
  const t = useT();
  const lang = useLang();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const preset = presetById(sub.presetId);
  const route = preset?.route ?? { kind: 'message' as const };
  const msg = draftCancelMessage(sub.name, lang);
  const status = (s: Subscription['status']) => patchSub(sub.id, { status: s, ...(s !== 'cut' && { cutAt: undefined, cancelConfirmed: false }) });

  return (
    <>
      <div className="sheet-head">
        <div><h2>{sub.name}</h2><div className="soft small">{fmtTzs(sub.amountTzs)} · {t[sub.cycle]} · {accounts.find((a) => a.id === sub.accountId)?.label ?? t.rails[sub.rail]}</div></div>
        <button className="quiet" onClick={onClose}>{t.close}</button>
      </div>

      <div>
        <h3>{t.howToCancel}</h3>
        {route.kind === 'steps' && <ol style={{ margin: '0 0 8px', paddingLeft: 20 }}>{route.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
        {route.kind === 'stop' && <p style={{ margin: '0 0 8px' }}>{route.note}</p>}
        {route.kind === 'link' && route.note && <p style={{ margin: '0 0 8px' }}>{route.note}</p>}
        {(route.kind === 'link' || (route.kind === 'steps' && route.url)) && (
          <p style={{ margin: '0 0 8px' }}><a href={route.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ink)', fontWeight: 700 }}>{route.url!.replace(/^https:\/\/(www\.)?/, '')}</a></p>
        )}
        {route.kind === 'message' && (
          <>
            <p className="soft small" style={{ margin: '0 0 6px' }}>{t.messageIntro}</p>
            <pre className="msg">{msg}</pre>
            <div className="row" style={{ marginTop: 8 }}>
              <button onClick={() => navigator.clipboard?.writeText(msg).then(() => setCopied(true)).catch(() => undefined)}>{copied ? t.copied : t.copy}</button>
            </div>
          </>
        )}
        {preset && !preset.lastChecked && <p className="soft small" style={{ margin: 0 }}>{t.notChecked}</p>}
      </div>

      <div className="row">
        {sub.status === 'cut' ? (
          <>
            <button onClick={() => status('active')}>{t.undo}</button>
            {!sub.cancelConfirmed && <button className="solid" onClick={() => patchSub(sub.id, { cancelConfirmed: true })}>{t.confirmCancelled}</button>}
          </>
        ) : (
          <>
            <button className="danger" onClick={() => onCut(sub.id)}>{t.cut}</button>
            {sub.status === 'review' ? <button onClick={() => status('active')}>{t.keep}</button> : <button onClick={() => status('review')}>{t.review}</button>}
          </>
        )}
      </div>
      {sub.cancelConfirmed && <p className="soft small" style={{ margin: 0 }}>{t.confirmed}</p>}

      {!asking ? (
        <div className="row">
          <button className="quiet" onClick={onEdit}>{t.edit}</button>
          <button className="quiet" style={{ color: 'var(--cut)' }} onClick={() => setAsking(true)}>{t.remove}</button>
        </div>
      ) : (
        <div className="found">
          <span>{fill(t.removeAsk, { name: sub.name })}</span>
          <div className="row">
            <button className="danger" onClick={async () => { await removeSub(sub.id); onClose(); }}>{t.remove}</button>
            <button onClick={() => setAsking(false)}>{t.cancel}</button>
          </div>
        </div>
      )}
    </>
  );
}
