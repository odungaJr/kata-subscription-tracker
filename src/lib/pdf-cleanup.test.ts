import { describe, expect, it, vi } from 'vitest';

// pdf.js is replaced here so the test can fail a page part way through and watch the clean-up.
const destroy = vi.fn<() => Promise<void>>(async () => undefined);
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  PasswordResponses: { NEED_PASSWORD: 1, INCORRECT_PASSWORD: 2 },
  getDocument: () => ({
    destroy,
    promise: Promise.resolve({
      numPages: 3,
      getPage: async (n: number) => {
        if (n === 2) throw new Error('broken page');
        return { getTextContent: async () => ({ items: [] }), cleanup() {} };
      },
    }),
  }),
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: '' }));

describe('pdfToLines clean-up (code review, Low)', () => {
  it('releases the PDF task when a page throws mid-loop', async () => {
    const { pdfToLines } = await import('./pdf');
    await expect(pdfToLines(new ArrayBuffer(10))).rejects.toThrow('broken page');
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('says an old browser cannot open PDFs when pdf.js built-ins are missing', async () => {
    const { pdfSupported } = await import('./pdf');
    const P = Promise as unknown as { try?: unknown };
    const saved = P.try;
    P.try = undefined;
    try { expect(pdfSupported()).toBe(false); } finally { P.try = saved; }
  });
});
