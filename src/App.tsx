import { useEffect, useMemo, useState } from 'react';
import { patchSub, useStore } from './lib/store';
import { useAutoLock } from './lib/useAutoLock';
import { useToday } from './lib/useToday';
import { DICTS, type Lang } from './lib/i18n';
import { LangContext } from './lib/useLang';
import { nextOnOrAfter } from './lib/dates';
import { Receipt } from './components/Receipt';
import { Upcoming } from './components/Upcoming';
import { Totals } from './components/Totals';
import { Sheet } from './components/Sheet';
import { EditSheet } from './components/EditSheet';
import { SubSheet } from './components/SubSheet';
import { ImportView } from './components/ImportView';
import { DataCard } from './components/DataCard';
import { LockCard } from './components/LockCard';
import { LockScreen } from './components/LockScreen';
import { UpdateBanner } from './components/UpdateBanner';
import type { Subscription } from './lib/types';
import type { ReceiptDraft } from './lib/email/receipt';
import { onLaunchFile, receiveShare, type SharedItem } from './lib/share';

type View = 'receipt' | 'upcoming' | 'import';
const loadLang = (): Lang => { try { return localStorage.getItem('kata.lang') === 'sw' ? 'sw' : 'en'; } catch { return 'en'; } };

export function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [view, setView] = useState<View>('receipt');
  const [openId, setOpenId] = useState<string>();
  const [editing, setEditing] = useState<'new' | string>();
  const [draft, setDraft] = useState<ReceiptDraft>();
  const [incoming, setIncoming] = useState<SharedItem>();
  const t = DICTS[lang];

  const { phase, lockOn, subs, accounts } = useStore();
  const day = useToday();
  useAutoLock(lockOn && phase === 'ready');
  // Each next renewal is worked out once per change, then cut items sink to the bottom and the
  // rest run in renewal order like lines on a slip.
  const next = useMemo(() => new Map(subs.map((s) => [s.id, nextOnOrAfter(s.nextRenewal, s.cycle, day)])), [subs, day]);
  const nextOf = (s: Subscription) => next.get(s.id) ?? s.nextRenewal;
  const sorted = useMemo(() => [...subs].sort((a, b) =>
    Number(a.status === 'cut') - Number(b.status === 'cut') || (next.get(a.id) ?? '').localeCompare(next.get(b.id) ?? '')), [subs, next]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('kata.lang', lang); } catch { /* private mode */ }
  }, [lang]);

  // A receipt shared from another app (Android share menu) or opened with Kata (desktop .eml).
  useEffect(() => {
    const take = (item: SharedItem) => { setView('import'); setIncoming(item); };
    receiveShare().then((item) => item && take(item));
    onLaunchFile((file) => take({ title: '', text: '', file }));
  }, []);

  async function cut(id: string) {
    await patchSub(id, { status: 'cut', cutAt: new Date().toISOString() });
    try { navigator.vibrate?.(30); } catch { /* not supported */ }
    setOpenId(id);
  }
  const undo = (id: string) => patchSub(id, { status: 'active', cutAt: undefined, cancelConfirmed: false });
  const open = subs.find((s) => s.id === openId);
  const editSub = editing && editing !== 'new' ? subs.find((s) => s.id === editing) : undefined;

  return (
    <LangContext.Provider value={lang}>
      <header className="top">
        <div>
          <h1 className="brand">Kata</h1>
          <p style={{ margin: '4px 0 0', fontSize: 17 }}>{t.tagline}</p>
        </div>
        <div className="row">
          {phase !== 'locked' && (
            <div className="seg" role="group" aria-label="View">
              {(['receipt', 'upcoming', 'import'] as View[]).map((v) => (
                <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{t[v]}</button>
              ))}
            </div>
          )}
          <div className="seg" role="group" aria-label="Language">
            {(['en', 'sw'] as Lang[]).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
        </div>
      </header>
      {import.meta.env.MODE === 'claude' && <p className="preview-note">{t.previewNote}</p>}
      <UpdateBanner />

      {phase === 'locked' && <LockScreen />}
      {phase === 'ready' && <>
      <main className="stage">
        <div>
          {view === 'receipt' && <Receipt subs={sorted} accounts={accounts} day={day} nextOf={nextOf} selected={openId} onOpen={setOpenId} onCut={cut} onUndo={undo} onAdd={() => setEditing('new')} onImport={() => setView('import')} />}
          {view === 'upcoming' && <Upcoming subs={sorted} accounts={accounts} day={day} onOpen={setOpenId} />}
          {view === 'import' && <ImportView subs={subs} incoming={incoming} onDraft={(d) => { setDraft(d); setEditing('new'); }} />}
        </div>
        <div className="panel">
          <Totals subs={subs} />
          <LockCard lockOn={lockOn} />
          <DataCard subs={subs} accounts={accounts} lockOn={lockOn} />
        </div>
      </main>

      <button className="fab" onClick={() => setEditing('new')}>+ {t.add}</button>

      <Sheet open={!!open && !editing} onClose={() => setOpenId(undefined)} label={t.howToCancel}>
        {open && <SubSheet sub={open} accounts={accounts} onClose={() => setOpenId(undefined)} onCut={cut} onEdit={() => setEditing(open.id)} />}
      </Sheet>
      <Sheet open={!!editing} onClose={() => { setEditing(undefined); setDraft(undefined); }} label={t.addTitle}>
        {editing && <EditSheet key={editing + (draft ? ':draft' : '')} sub={editSub} draft={editing === 'new' ? draft : undefined} accounts={accounts}
          onDone={(id) => { setEditing(undefined); setDraft(undefined); if (id) setOpenId(undefined); }} />}
      </Sheet>
      </>}
    </LangContext.Provider>
  );
}
