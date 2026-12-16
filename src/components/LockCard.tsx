import { useState } from 'react';
import { changePasscode, disableLock, enableLock, lockNow } from '../lib/store';
import { passcodeProblem, WrongPasscode } from '../lib/vault';
import { useT } from '../lib/useLang';

type Mode = 'on' | 'change' | 'off';

// Turn the app lock on or off, lock now, or change the passcode.
export function LockCard({ lockOn }: { lockOn: boolean }) {
  const t = useT();
  const [mode, setMode] = useState<Mode>();
  const [old, setOld] = useState('');
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const reset = () => { setMode(undefined); setOld(''); setPass(''); setAgain(''); setError(undefined); };
  const problem = passcodeProblem(pass);
  const needsNew = mode === 'on' || mode === 'change';
  const ready = needsNew ? problem !== 'short' && pass === again : !!old;

  async function submit() {
    setBusy(true); setError(undefined);
    try {
      if (mode === 'on') await enableLock(pass);
      if (mode === 'change') await changePasscode(old, pass);
      if (mode === 'off') await disableLock(old);
      reset();
    } catch (e) {
      setError(e instanceof WrongPasscode ? t.wrongPasscode : String((e as Error).message));
    } finally { setBusy(false); }
  }

  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <h3>{t.lockTitle}</h3>
      <p className="soft small" style={{ margin: 0 }}>{lockOn ? t.lockOnNote : t.lockOffNote}</p>
      {!mode && (
        <div className="row">
          {!lockOn && <button className="solid" onClick={() => setMode('on')}>{t.lockTurnOn}</button>}
          {lockOn && <button className="solid" onClick={lockNow}>{t.lockNow}</button>}
          {lockOn && <button onClick={() => setMode('change')}>{t.lockChange}</button>}
          {lockOn && <button className="quiet" onClick={() => setMode('off')}>{t.lockTurnOff}</button>}
        </div>
      )}
      {mode && (
        <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit(); }}>
          {mode !== 'on' && <label>{t.passcode}<input id="lock-old" type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>}
          {needsNew && (
            <>
              <label>{mode === 'change' ? t.passcodeNew : t.passcode}<input id="lock-new" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
              <label>{t.passcodeAgain}<input id="lock-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
              {pass && problem === 'short' && <p className="small" style={{ margin: 0 }}>{t.passcodeShort}</p>}
              {problem === 'weak' && <p className="small" style={{ margin: 0 }}>{t.passcodeWeak}</p>}
              {again && pass !== again && <p className="small" style={{ margin: 0, color: 'var(--cut)' }}>{t.passcodeMismatch}</p>}
              <p className="soft small" style={{ margin: 0 }}>{t.passcodeForget}</p>
            </>
          )}
          {error && <p className="small" role="alert" style={{ margin: 0, color: 'var(--cut)' }}>{error}</p>}
          <div className="row">
            <button className={mode === 'off' ? 'danger' : 'solid'} type="submit" disabled={!ready || busy}>
              {busy ? t.encrypting : mode === 'on' ? t.lockTurnOn : mode === 'change' ? t.lockChange : t.lockTurnOff}
            </button>
            <button type="button" onClick={reset} disabled={busy}>{t.cancel}</button>
          </div>
        </form>
      )}
    </div>
  );
}
