import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/big-shoulders-display/800';
import '@fontsource/big-shoulders-display/900';
import '@fontsource/ibm-plex-mono/400';
import '@fontsource/ibm-plex-mono/600';
import '@fontsource/archivo/400';
import '@fontsource/archivo/600';
import '@fontsource/archivo/700';
import './styles/tokens.css';
import './styles/app.css';
import Dexie from 'dexie';

// Some sandboxes (private tabs, embedded previews) refuse IndexedDB. Probe it, and fall back to an
// in-memory store so the app still runs; data then lasts only as long as the tab.
async function idbWorks(): Promise<boolean> {
  try {
    return await new Promise<boolean>((done) => {
      const req = indexedDB.open('kata-probe');
      req.addEventListener('success', () => { req.result.close(); done(true); });
      req.addEventListener('error', () => done(false));
      setTimeout(() => done(false), 10000); // cold starts on low-end phones can take seconds
    });
  } catch { return false; }
}

async function boot() {
  if (!(await idbWorks())) {
    // Outside the claude.ai preview, a missing store must not silently become a store that forgets.
    if (import.meta.env.MODE !== 'claude') {
      document.getElementById('root')!.textContent = 'Kata cannot save on this browser (storage is blocked). Open it in a normal browser tab or install it.';
      return;
    }
    const fake = await import('fake-indexeddb');
    Dexie.dependencies.indexedDB = fake.indexedDB;
    Dexie.dependencies.IDBKeyRange = fake.IDBKeyRange;
    (window as { __kataMemoryOnly?: boolean }).__kataMemoryOnly = true;
  }
  // Service worker with a tap-to-update prompt, checked hourly while the app stays open.
  if (import.meta.env.MODE !== 'claude' && 'serviceWorker' in navigator) {
    const [{ registerSW }, { offerUpdate }] = await Promise.all([import('virtual:pwa-register'), import('./lib/update')]);
    const updateSW = registerSW({
      onNeedRefresh: () => offerUpdate(() => updateSW(true)),
      onRegisteredSW: (_url, r) => { if (r) setInterval(() => { r.update().catch(() => undefined); }, 60 * 60 * 1000); },
    });
  }
  const { App } = await import('./App');
  // Fonts are bundled with the app so no request leaves the phone for Google Fonts.
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
boot();
