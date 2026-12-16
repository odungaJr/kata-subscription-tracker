// Receives a receipt shared to Kata: from Android's share menu (via public/share-target-sw.js) or,
// on desktop Chrome and Edge, an .eml file opened with the installed app (File Handling API).
export interface SharedItem { title: string; text: string; file?: File; tooBig?: boolean }

const MAX = 200_000;
const asText = (v: unknown) => (typeof v === 'string' ? v.slice(0, MAX) : '');

export function receiveShare(timeoutMs = 15000): Promise<SharedItem | undefined> {
  if (typeof location === 'undefined' || !new URLSearchParams(location.search).has('share') || !('serviceWorker' in navigator)) {
    return Promise.resolve(undefined);
  }
  history.replaceState(null, '', location.pathname); // a reload must not ask for the share again
  const sw = navigator.serviceWorker;
  return new Promise((resolve) => {
    const done = (v?: SharedItem) => { sw.removeEventListener('message', onMsg); clearTimeout(timer); resolve(v); };
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; title?: unknown; text?: unknown; url?: unknown; file?: unknown; tooBig?: unknown } | null;
      if (!d || d.type !== 'kata-share') return;
      const file = typeof File !== 'undefined' && d.file instanceof File ? d.file : undefined;
      // Android often puts a link or the text in a different field; keep whatever came.
      done({ title: asText(d.title), text: [asText(d.text), asText(d.url)].filter(Boolean).join('\n'), file, ...(d.tooBig === true ? { tooBig: true } : {}) });
    };
    const timer = setTimeout(() => done(undefined), timeoutMs);
    sw.addEventListener('message', onMsg);
    sw.startMessages();
    sw.ready.then((reg) => (sw.controller ?? reg.active)?.postMessage('kata-share-ready')).catch(() => done(undefined));
  });
}

type LaunchQueue = { setConsumer(cb: (p: { files?: { getFile(): Promise<File> }[] }) => void): void };

export function onLaunchFile(cb: (f: File) => void) {
  const lq = (globalThis as { launchQueue?: LaunchQueue }).launchQueue;
  lq?.setConsumer(async (p) => {
    const h = p.files?.[0];
    if (h) { try { cb(await h.getFile()); } catch { /* permission refused */ } }
  });
}
