// Kata share target. Android's share menu (and Chromium on desktop) POSTs a shared email text or
// receipt file to /share-target. This service worker passes it to the page in memory: it is never
// written to storage and never sent anywhere. Loaded into the generated service worker by Workbox.
const SHARE_PATH = '/share-target';
const MAX_TEXT = 200000;
const MAX_FILE = 10 * 1024 * 1024;
const waiting = new Set();
let latest = 0; // only the newest share is handed over; an older one waiting in the queue is dropped

self.addEventListener('message', (event) => {
  if (event.data !== 'kata-share-ready' || !event.source) return;
  for (const resolve of waiting) resolve(event.source);
  waiting.clear();
});

const nextReadyClient = (ms) => new Promise((resolve) => {
  waiting.add(resolve);
  setTimeout(() => { waiting.delete(resolve); resolve(null); }, ms);
});

const str = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== SHARE_PATH) return;
  const data = event.request.formData().catch(() => null);
  // Redirect with 303 so a reload of the page does not post the share again.
  event.respondWith(Response.redirect(new URL('/?share=1', self.location.origin).href, 303));
  const seq = ++latest;
  event.waitUntil((async () => {
    const client = await nextReadyClient(20000);
    const form = await data;
    if (!client || !form || seq !== latest) return;
    const files = form.getAll('receipt').filter((f) => typeof f === 'object' && f);
    const file = files.find((f) => f.size <= MAX_FILE);
    // Client.postMessage (worker to page) takes no target origin; the client is our own page.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    client.postMessage({ type: 'kata-share', title: str(form.get('title')), text: str(form.get('text')), url: str(form.get('url')), file: file || null, tooBig: !file && files.length > 0 });
  })());
});
