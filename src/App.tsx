import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './lib/db';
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

  const subs = useLiveQuery(() => db.subscriptions.toArray(), []) ?? [];
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];
  // Cut items sink to the bottom; the rest run in renewal order like lines on a slip.
  const sorted = [...subs].sort((a, b) =>
    Number(a.status === 'cut') - Number(b.status === 'cut') ||
    nextOnOrAfter(a.nextRenewal, a.cycle).localeCompare(nextOnOrAfter(b.nextRenewal, b.cycle)));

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
    await db.subscriptions.update(id, { status: 'cut', cutAt: new Date().toISOString() });
    try { navigator.vibrate?.(30); } catch { /* not supported */ }
    setOpenId(id);
  }
  const undo = (id: string) => db.subscriptions.update(id, { status: 'active', cutAt: undefined, cancelConfirmed: false });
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
          <div className="seg" role="group" aria-label="View">
            {(['receipt', 'upcoming', 'import'] as View[]).map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{t[v]}</button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Language">
            {(['en', 'sw'] as Lang[]).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
        </div>
      </header>
      {import.meta.env.MODE === 'claude' && <p className="preview-note">{t.previewNote}</p>}

      <main className="stage">
        <div>
          {view === 'receipt' && <Receipt subs={sorted} accounts={accounts} selected={openId} onOpen={setOpenId} onCut={cut} onUndo={undo} onAdd={() => setEditing('new')} onImport={() => setView('import')} />}
          {view === 'upcoming' && <Upcoming subs={sorted} accounts={accounts} onOpen={setOpenId} />}
          {view === 'import' && <ImportView subs={subs} incoming={incoming} onDraft={(d) => { setDraft(d); setEditing('new'); }} />}
        </div>
        <div className="panel">
          <Totals subs={subs} />
          <DataCard subs={subs} accounts={accounts} />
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
    </LangContext.Provider>
  );
}
