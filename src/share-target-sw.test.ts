import { describe, expect, it, vi } from 'vitest';
import swSource from '../public/share-target-sw.js?raw';

// The worker script is plain JS loaded by Workbox; evaluating it with a fake `self` is how it is tested.
// oxlint-disable-next-line no-new-func
const load = (self: unknown) => new Function('self', 'URL', 'Response', 'setTimeout', swSource)(self, URL, Response, setTimeout);

// Runs public/share-target-sw.js against Node's own Request, FormData and File.
describe('share target service worker', () => {
  it('service worker hands a shared file to the page in memory and redirects with 303', async () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const posted: unknown[] = [];
    const self = { location: { origin: 'https://kata.example' }, addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; } };
    load(self);

    const form = new FormData();
    form.set('title', 'Fwd: receipt');
    form.set('text', 'Total TZS 5,000');
    form.set('receipt', new File(['x'], 'r.eml', { type: 'message/rfc822' }));
    let response: Response | undefined; let work: Promise<void> | undefined;
    listeners.fetch({
      request: new Request('https://kata.example/share-target', { method: 'POST', body: form }),
      respondWith: (r: Response) => { response = r; }, waitUntil: (p: Promise<void>) => { work = p; },
    });
    expect(response!.status).toBe(303);
    expect(response!.headers.get('location')).toContain('/?share=1');
    listeners.message({ data: 'kata-share-ready', source: { postMessage: (m: unknown) => posted.push(m) } });
    await work;
    expect(posted[0]).toMatchObject({ type: 'kata-share', title: 'Fwd: receipt', text: 'Total TZS 5,000' });
    expect((posted[0] as { file: File }).file.name).toBe('r.eml');
  });

  it('ignores GET requests and other paths', () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    load({ location: { origin: 'https://kata.example' }, addEventListener: (t: string, f: (e: unknown) => void) => { listeners[t] = f; } });
    const respondWith = vi.fn<(r: unknown) => void>();
    listeners.fetch({ request: new Request('https://kata.example/share-target'), respondWith });
    listeners.fetch({ request: new Request('https://evil.example/share-target', { method: 'POST', body: 'x' }), respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });

});
