import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

// Hard limits for statement files. A real monthly or yearly statement sits far below these.
export const LIMITS = { bytes: 10 * 1024 * 1024, pages: 60, itemsPerPage: 5000, lines: 20000 };
export class TooBig extends Error {}

export class NeedsPassword extends Error {
  constructor(public wrong: boolean) { super(wrong ? 'wrong password' : 'password needed'); }
}

// Opens a PDF in memory on this device and returns its text as lines of tab-separated cells.
// The file is never stored or sent anywhere; the buffer is dropped when this returns.
export async function pdfToLines(data: ArrayBuffer, password?: string): Promise<string[]> {
  if (data.byteLength > LIMITS.bytes) throw new TooBig('file too large');
  // Text extraction only: no fonts loaded into the page, no system fonts, no XFA forms.
  const task = getDocument({ data: new Uint8Array(data), password, disableFontFace: true, useSystemFonts: false, enableXfa: false });
  task.onPassword = (_update: unknown, reason: number) => {
    task.destroy();
    throw new NeedsPassword(reason === PasswordResponses.INCORRECT_PASSWORD);
  };
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    if (e instanceof NeedsPassword) throw e; // onPassword already released the task
    await task.destroy();
    if ((e as { name?: string }).name === 'PasswordException') throw new NeedsPassword(Boolean(password));
    throw e;
  }
  // The task is released on every way out, including an error thrown part way through.
  try {
    if (doc.numPages > LIMITS.pages) throw new TooBig('too many pages');
    const lines: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      if (content.items.length > LIMITS.itemsPerPage) throw new TooBig('page too dense');
      // Group text runs into rows by their baseline, then into cells by the gaps between them.
      const rows = new Map<number, { x: number; w: number; s: string }[]>();
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 2) * 2;
        const row = rows.get(y);
        const run = { x: item.transform[4], w: item.width, s: item.str.trim() };
        if (row) row.push(run); else rows.set(y, [run]); // push, not spread: copying the row each time was quadratic
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a)) {
        const runs = rows.get(y)!.sort((a, b) => a.x - b.x);
        const cells: string[] = [];
        let end = -Infinity;
        for (const r of runs) {
          if (cells.length && r.x - end < 4) cells[cells.length - 1] += ' ' + r.s;
          else cells.push(r.s);
          end = r.x + r.w;
        }
        lines.push(cells.join('\t'));
      }
      page.cleanup();
      if (lines.length > LIMITS.lines) throw new TooBig('too many lines');
    }
    return lines;
  } finally {
    await task.destroy();
  }
}

// pdf.js 6 needs Promise.try and Uint8Array.prototype.toHex (Chrome and Edge 140, Firefox 133,
// Safari 18.2). Older browsers fail inside pdf.js with no useful message, so check first.
export function pdfSupported(): boolean {
  return typeof (Promise as { try?: unknown }).try === 'function'
    && typeof (Uint8Array.prototype as { toHex?: unknown }).toHex === 'function';
}
