import { useEffect, useState } from 'react';
import { unlock, wipe } from '../lib/store';
import { WrongPasscode } from '../lib/vault';
import { fill } from '../lib/i18n';
import { useT } from '../lib/useLang';

// Wrong tries are counted for the life of the page. The real brake is the slow key derivation
// (600,000 PBKDF2 rounds per guess); the pause after five misses only stops casual guessing here.
let misses = 0;
const pauseFor = () => (misses < 5 ? 0 : Math.min(300, 15 * 2 ** (misses - 5)));

export function LockScreen() {
  const t = useT();
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [wait, setWait] = useState(0);
  const [forgot, setForgot] = useState(false);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit() {
    setBusy(true);
    try { await unlock(pass); misses = 0; }
    catch (e) {
      if (!(e instanceof WrongPasscode)) throw e;
      misses++; setWrong(true); setPass(''); setWait(pauseFor());
    } finally { setBusy(false); }
  }

  return (
    <main className="stage" style={{ gridTemplateColumns: 'minmax(0, 420px)', justifyContent: 'center' }}>
      <form className="card" style={{ display: 'grid', gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (pass && !wait) void submit(); }}>
        <h2>{t.lockedTitle}</h2>
        <label>{t.passcode}
          <input id="unlock-passcode" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </label>
        {wrong && <p className="small" role="alert" style={{ color: 'var(--cut)', margin: 0 }}>{t.wrongPasscode}{wait ? ` ${fill(t.tryAgainIn, { n: wait })}` : ''}</p>}
        <button className="solid" type="submit" disabled={!pass || busy || wait > 0}>{busy ? '…' : t.unlock}</button>
        {!forgot ? <button type="button" className="quiet" onClick={() => setForgot(true)}>{t.forgot}</button> : (
          <div className="found">
            <span className="small">{t.forgotText}</span>
            <div className="row">
              <button type="button" className="danger" onClick={() => void wipe()}>{t.eraseStart}</button>
              <button type="button" onClick={() => setForgot(false)}>{t.cancel}</button>
            </div>
          </div>
        )}
      </form>
    </main>
  );
}
