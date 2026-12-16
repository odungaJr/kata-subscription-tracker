import '../test/node-polyfills';
import { describe, expect, it } from 'vitest';
import fixtureData from '../test/fixtures/mpesa-sample.pdf?inline';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import { LIMITS, pdfSupported, pdfToLines, TooBig } from './pdf';
import { parseMpesaLines } from './parsers/mpesa-tz';
import { findRecurring } from './recurrence';

// Node has no bundler, so point pdf.js at its worker file directly.
GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;
// The fixture is a made-up statement (see fixtures/make-fixture.py); Vite inlines it as a data URL.
const fixture = () => Uint8Array.from(atob(fixtureData.split(',')[1]), (c) => c.charCodeAt(0)).buffer;

describe('pdfToLines on a real PDF', () => {
  it('reads a (fictional) statement into rows and cells that the parser understands', async () => {
    const lines = await pdfToLines(fixture());
    expect(lines.some((l) => l.startsWith('SMP0000028\t2026-12-25 09:28:00\tAirtime Purchase'))).toBe(true);
    const keys = findRecurring(parseMpesaLines(lines)).map((c) => c.key);
    expect(keys).toEqual(expect.arrayContaining([expect.stringContaining('dstv'), expect.stringContaining('zuku'), expect.stringContaining('azam')]));
  });

  it('refuses a file over the size limit before pdf.js sees it', async () => {
    await expect(pdfToLines(new ArrayBuffer(LIMITS.bytes + 1))).rejects.toBeInstanceOf(TooBig);
  });

  it('reports browser support when the built-ins exist', () => {
    expect(pdfSupported()).toBe(true);
  });
});
