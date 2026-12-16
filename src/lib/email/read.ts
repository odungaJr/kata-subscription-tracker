import { bytesToBinary, looksLikeEml, MIME_LIMITS, parseEml, textToBinary, type Email } from './mime';
import { htmlToText } from './html';
import { parseReceipt, type ReceiptDraft } from './receipt';

// One entry point for every way a receipt reaches Kata: pasted text, a shared text, or a file
// (.eml, .txt, .html, PDF). Everything is read in this tab; nothing is stored until the user saves.
export type ReadResult = { ok: true; draft: ReceiptDraft } | { ok: false; reason: 'empty' | 'tooBig' | 'noAmount' | 'unreadable' | 'statement' };

const TEXT_TYPES = /\.(eml|txt|text|html?|mht)$/i;
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

// When an email has both a plain and an HTML part, each is read on its own. If they disagree on
// the amount or currency, both are offered and the user picks; neither is chosen for them.
function fromEmail(e: Partial<Email> & { text: string }): ReadResult {
  const draft = parseReceipt(e);
  const other = e.alt ? parseReceipt({ ...e, text: e.alt }) : undefined;
  if (!draft && !other) return { ok: false, reason: 'noAmount' };
  if (!draft || !other) return { ok: true, draft: (draft ?? other)! };
  if (draft.amount !== other.amount || draft.currency !== other.currency) {
    draft.choices = [draft, other].map(({ amount, currency, evidence }) => ({ amount, currency, evidence }));
  }
  return { ok: true, draft };
}

export function readReceiptText(text: string, subject = ''): ReadResult {
  const t = text.trim();
  if (!t) return { ok: false, reason: 'empty' };
  if (t.length > MIME_LIMITS.textChars) return { ok: false, reason: 'tooBig' };
  const bin = textToBinary(t);
  if (looksLikeEml(bin)) return fromEmail(parseEml(bin)); // pasted "show original" source
  const plain = /<(html|body|table|div|p)\b/i.test(t) ? htmlToText(t) : t;
  return fromEmail({ subject, text: plain });
}

export async function readReceiptFile(file: File): Promise<ReadResult> {
  if (isPdf(file)) {
    const { pdfToLines, TooBig, NeedsPassword } = await import('../pdf');
    try {
      const lines = await pdfToLines(await file.arrayBuffer());
      const text = lines.join('\n');
      // A statement belongs in the statement reader, which finds the repeats across months.
      if (/m-?pesa/i.test(text) && lines.length > 60) return { ok: false, reason: 'statement' };
      return fromEmail({ subject: file.name.replace(/\.pdf$/i, ''), text });
    } catch (e) {
      if (e instanceof TooBig) return { ok: false, reason: 'tooBig' };
      if (e instanceof NeedsPassword) return { ok: false, reason: 'unreadable' };
      return { ok: false, reason: 'unreadable' };
    }
  }
  if (!TEXT_TYPES.test(file.name) && !/^(text\/|message\/rfc822)/.test(file.type)) return { ok: false, reason: 'unreadable' };
  if (file.size > MIME_LIMITS.bytes) return { ok: false, reason: 'tooBig' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const bin = bytesToBinary(bytes);
  if (/\.eml$/i.test(file.name) || file.type === 'message/rfc822' || looksLikeEml(bin)) return fromEmail(parseEml(bin));
  const text = new TextDecoder().decode(bytes);
  return fromEmail({ subject: '', text: /\.html?$/i.test(file.name) || file.type === 'text/html' ? htmlToText(text) : text });
}
