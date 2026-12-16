import { useRef, useState } from 'react';
import type { Account, Subscription } from '../lib/types';
import { WipeBlocked } from '../lib/db';
import { importData, readAll, wipe, type Data } from '../lib/store';
import { BackupError, backupDue, backupName, isEncryptedBackup, makeBackup, markBackedUp, readBackup, BACKUP_LIMITS } from '../lib/backup';
import { fill } from '../lib/i18n';
import { useT } from '../lib/useLang';

const csvCell = (v: unknown) => {
  const s = v === undefined ? '' : String(v);
  // Stop spreadsheet formula injection: leading =, +, -, @, tab, CR, or any of them after spaces,
  // including the full-width forms some spreadsheet locales accept.
  const safe = /^[\s　]*[=+\-@\t\r＝＋－＠|]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const PREVIEW = import.meta.env.MODE === 'claude'; // the claude.ai preview blocks downloads; use the clipboard there

function download(text: string, name: string, type: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Export, backup, restore and full delete: the user's rights to access, keep and erase their data.
export function DataCard({ subs, accounts, lockOn }: { subs: Subscription[]; accounts: Account[]; lockOn: boolean }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState<string>();
  const [backing, setBacking] = useState(false);
  const [protect, setProtect] = useState(false);
  const [pw, setPw] = useState('');
  const [restoring, setRestoring] = useState<{ text: string; needPw: boolean; pw: string; found?: { data: Data; skipped: number } }>();

  function exportCsv() {
    const head = ['name', 'amount', 'currency', 'amount_tzs', 'cycle', 'next_renewal', 'account', 'status', 'source', 'trial_ends', 'cut_at', 'cancel_confirmed', 'created_at', 'preset'];
    const rows = subs.map((s) => [s.name, s.amount, s.currency, s.amountTzs, s.cycle, s.nextRenewal, accounts.find((a) => a.id === s.accountId)?.label,
      s.status, s.source, s.trialEndsOn, s.cutAt, s.cancelConfirmed ? 'yes' : '', s.createdAt, s.presetId]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    if (PREVIEW) { navigator.clipboard?.writeText(csv).then(() => setNote(t.copied), () => undefined); return; }
    download(csv, 'kata-subscriptions.csv', 'text/csv');
  }

  async function saveBackup() {
    const json = await makeBackup(await readAll(), lockOn || protect ? pw : undefined);
    if (PREVIEW) await navigator.clipboard?.writeText(json);
    else download(json, backupName(), 'application/json');
    markBackedUp();
    setBacking(false); setPw(''); setNote(t.backupSaved);
  }

  async function open(text: string, password?: string) {
    try {
      const found = await readBackup(text, password);
      setRestoring({ text, needPw: !!password, pw: password ?? '', found });
      setNote(undefined);
    } catch (e) {
      if (!(e instanceof BackupError)) throw e;
      if (e.reason === 'needsPassword') { setRestoring({ text, needPw: true, pw: '' }); setNote(t.backupPasswordAsk); return; }
      setNote({ notBackup: t.backupNotBackup, tooBig: t.backupTooBig, wrongPassword: t.backupWrongPassword, newer: t.backupNewer, needsPassword: t.backupPasswordAsk }[e.reason]);
      if (e.reason !== 'wrongPassword') setRestoring(undefined);
    }
  }

  async function erase() {
    try { await wipe(); setAsk(false); setNote(undefined); }
    catch (e) { if (e instanceof WipeBlocked) setNote(t.wipeBlocked); else throw e; }
  }

  const pwNeeded = lockOn || protect;
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <h3>{t.yourData}</h3>
      {backupDue(subs.length) && <p className="small" style={{ margin: 0 }}>{t.backupDue}</p>}
      <div className="row">
        <button onClick={() => { setBacking(!backing); setNote(undefined); }} disabled={!subs.length}>{PREVIEW ? t.copyBackup : t.saveBackup}</button>
        <button onClick={() => fileRef.current?.click()}>{t.restoreBackup}</button>
        <button onClick={exportCsv} disabled={!subs.length}>{PREVIEW ? t.copyCsv : t.exportCsv}</button>
        {!ask && <button className="danger" onClick={() => setAsk(true)}>{t.deleteAll}</button>}
      </div>
      <input ref={fileRef} id="backup-file" type="file" accept=".json,application/json" hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          if (f.size > BACKUP_LIMITS.bytes) { setNote(t.backupTooBig); return; }
          const text = await f.text();
          if (isEncryptedBackup(text)) { setRestoring({ text, needPw: true, pw: '' }); setNote(t.backupPasswordAsk); } else await open(text);
        }} />

      {backing && (
        <form className="found" onSubmit={(e) => { e.preventDefault(); if (!pwNeeded || pw) void saveBackup(); }}>
          {lockOn ? <span className="small">{t.backupNeedsPassword}</span> : (
            <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} style={{ width: 'auto' }} />{t.backupProtect}
            </label>
          )}
          {pwNeeded && <label>{t.backupPassword}<input id="backup-password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
          <div className="row">
            <button className="solid" type="submit" disabled={pwNeeded && !pw}>{PREVIEW ? t.copyBackup : t.saveBackup}</button>
            <button type="button" onClick={() => { setBacking(false); setPw(''); }}>{t.cancel}</button>
          </div>
        </form>
      )}

      {restoring && !restoring.found && restoring.needPw && (
        <form className="found" onSubmit={(e) => { e.preventDefault(); if (restoring.pw) void open(restoring.text, restoring.pw); }}>
          <label>{t.backupPassword}<input id="restore-password" type="password" autoComplete="off" value={restoring.pw} onChange={(e) => setRestoring({ ...restoring, pw: e.target.value })} /></label>
          <div className="row">
            <button className="solid" type="submit" disabled={!restoring.pw}>{t.open}</button>
            <button type="button" onClick={() => { setRestoring(undefined); setNote(undefined); }}>{t.cancel}</button>
          </div>
        </form>
      )}
      {restoring?.found && (
        <div className="found">
          <span>{fill(t.backupAsk, { s: restoring.found.data.subscriptions.length, a: restoring.found.data.accounts.length })}</span>
          {restoring.found.skipped > 0 && <span className="small">{fill(t.backupSkipped, { n: restoring.found.skipped })}</span>}
          <div className="row">
            <button className="solid" onClick={async () => { await importData(restoring.found!.data); setRestoring(undefined); setNote(t.restored); }}>{t.restore}</button>
            <button onClick={() => setRestoring(undefined)}>{t.cancel}</button>
          </div>
        </div>
      )}

      {ask && (
        <div className="found">
          <span>{t.deleteAsk}</span>
          <div className="row">
            <button className="danger" onClick={() => void erase()}>{t.deleteAll}</button>
            <button onClick={() => { setAsk(false); setNote(undefined); }}>{t.cancel}</button>
          </div>
        </div>
      )}
      {note && <p className="small" role="status" style={{ margin: 0 }}>{note}</p>}
    </div>
  );
}
