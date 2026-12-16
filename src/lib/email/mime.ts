import { htmlToText } from './html';

// Reads a saved email (.eml, or "show original" text, as a binary string: see bytesToBinary) into its headers and plain text, on the device.
// Attachments are ignored. Limits keep a crafted message from stalling the phone.
export const MIME_LIMITS = { bytes: 5 * 1024 * 1024, parts: 100, depth: 5, headerBytes: 64 * 1024, textChars: 200_000 };

// alt: the other body part, when an email carries both plain text and HTML, so the reader can
// compare them (a sender can put one amount in the part people see and another in the other).
export interface Email { subject: string; from: string; fromName: string; fromAddress: string; date?: string; text: string; alt?: string }

type Headers = Map<string, string>;

function splitHead(raw: string): [string, string] {
  const m = /\r?\n\r?\n/.exec(raw);
  return m ? [raw.slice(0, m.index), raw.slice(m.index + m[0].length)] : [raw, ''];
}

function parseHeaders(head: string): Headers {
  const h: Headers = new Map();
  const lines = head.slice(0, MIME_LIMITS.headerBytes).split(/\r?\n/);
  let cur = '';
  const flush = () => {
    const c = cur.indexOf(':');
    if (c > 0) {
      const k = cur.slice(0, c).trim().toLowerCase();
      if (!h.has(k)) h.set(k, cur.slice(c + 1).trim()); // keep the first, as mail clients show it
    }
  };
  for (const l of lines) {
    if (/^[ \t]/.test(l)) cur += ' ' + l.trim();
    else { flush(); cur = l; }
  }
  flush();
  return h;
}

// "text/html; charset=utf-8; boundary=x" -> type plus lower-cased params
function contentType(v = 'text/plain'): { type: string; params: Record<string, string> } {
  const [type, ...rest] = v.split(';');
  const params: Record<string, string> = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  return { type: type.trim().toLowerCase(), params };
}

function decoder(charset = 'utf-8'): TextDecoder {
  try { return new TextDecoder(charset.trim().toLowerCase()); } catch { return new TextDecoder('utf-8'); }
}

const latin1Bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

// Raw mail is bytes in mixed charsets, so it is handled as a "binary string" (one char per byte)
// and each part is decoded with its own charset. Pasted text is UTF-8 encoded into the same form.
export function bytesToBinary(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}
export const textToBinary = (text: string) => bytesToBinary(new TextEncoder().encode(text));
// Headers may carry raw UTF-8 (RFC 6532); decode them when they hold non-ASCII bytes.
const headerText = (v: string) => (/[\x80-\xff]/.test(v) ? new TextDecoder().decode(latin1Bytes(v)) : v);

function qpBytes(s: string): Uint8Array {
  const t = s.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(t.charCodeAt(i) & 0xff);
  }
  return Uint8Array.from(out);
}

function b64Bytes(s: string): Uint8Array {
  try { return latin1Bytes(atob(s.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return new Uint8Array(); }
}

function decodeBody(body: string, enc = '', charset?: string): string {
  const e = enc.trim().toLowerCase();
  const bytes = e === 'base64' ? b64Bytes(body) : e === 'quoted-printable' ? qpBytes(body) : latin1Bytes(body);
  return decoder(charset).decode(bytes);
}

// =?utf-8?B?...?= and =?utf-8?Q?...?= in Subject and From.
export function decodeWords(v: string): string {
  return v
    .replace(/\?=\s+=\?/g, '?==?') // adjacent encoded words join without the space between them
    .replace(/=\?([^?]{1,40})\?([bBqQ])\?([^?]{0,2000})\?=/g, (_m, cs: string, kind: string, data: string) => {
      const bytes = kind.toLowerCase() === 'b' ? b64Bytes(data) : qpBytes(data.replace(/_/g, ' '));
      return decoder(cs).decode(bytes);
    });
}

// Walks the MIME tree and collects text/plain and text/html bodies.
function walk(head: Headers, body: string, depth: number, found: { plain: string[]; html: string[]; parts: number }) {
  if (depth > MIME_LIMITS.depth || found.parts >= MIME_LIMITS.parts) return;
  found.parts++;
  const ct = contentType(head.get('content-type'));
  const disposition = (head.get('content-disposition') ?? '').toLowerCase();
  if (ct.type.startsWith('multipart/') && ct.params.boundary) {
    const delim = '--' + ct.params.boundary;
    let at = body.indexOf(delim);
    while (at !== -1 && found.parts < MIME_LIMITS.parts) {
      const start = body.indexOf('\n', at);
      if (start === -1 || body.startsWith(delim + '--', at)) break;
      const next = body.indexOf(delim, start);
      const chunk = body.slice(start + 1, next === -1 ? body.length : next);
      const [h, b] = splitHead(chunk);
      walk(parseHeaders(h), b, depth + 1, found);
      at = next;
    }
    return;
  }
  if (disposition.startsWith('attachment')) return;
  if (ct.type === 'message/rfc822') {
    const [h, b] = splitHead(body);
    walk(parseHeaders(h), b, depth + 1, found);
    return;
  }
  if (ct.type !== 'text/plain' && ct.type !== 'text/html') return;
  const text = decodeBody(body, head.get('content-transfer-encoding'), ct.params.charset);
  (ct.type === 'text/html' ? found.html : found.plain).push(text);
}

// "Netflix <info@account.netflix.com>" -> name and address
function splitFrom(v: string): { name: string; address: string } {
  const m = /^(.*?)<([^<>\s]{1,254})>\s*$/.exec(v);
  if (m) return { name: m[1].trim().replace(/^"(.*)"$/, '$1').trim(), address: m[2].toLowerCase() };
  const addr = /[^\s<>"]{1,64}@[^\s<>"]{1,190}/.exec(v)?.[0] ?? '';
  return { name: addr ? v.replace(addr, '').replace(/[()"]/g, '').trim() : v.trim(), address: addr.toLowerCase() };
}

// True when the text starts like a raw email: header lines, then a blank line.
export function looksLikeEml(raw: string): boolean {
  const head = splitHead(raw.slice(0, MIME_LIMITS.headerBytes))[0];
  const names = head.split(/\r?\n/).filter((l) => /^[A-Za-z][A-Za-z0-9-]{1,40}:/.test(l)).map((l) => l.slice(0, l.indexOf(':')).toLowerCase());
  const known = names.filter((n) => ['from', 'subject', 'date', 'to', 'content-type', 'mime-version', 'received', 'message-id', 'return-path'].includes(n));
  return new Set(known).size >= 2;
}

export function parseEml(raw: string): Email {
  const src = raw.length > MIME_LIMITS.bytes ? raw.slice(0, MIME_LIMITS.bytes) : raw;
  const [h, b] = splitHead(src);
  const head = parseHeaders(h);
  const found = { plain: [] as string[], html: [] as string[], parts: 0 };
  walk(head, b, 0, found);
  // Receipts often send a thin plain part next to a full HTML one; take the richer of the two.
  const plain = found.plain.join('\n');
  const html = found.html.map(htmlToText).join('\n');
  const useHtml = html.length > plain.length * 1.5;
  const text = (useHtml ? html : plain || html).slice(0, MIME_LIMITS.textChars);
  const alt = plain.trim() && html.trim() ? (useHtml ? plain : html).slice(0, MIME_LIMITS.textChars) : undefined;
  const from = decodeWords(headerText(head.get('from') ?? ''));
  const { name, address } = splitFrom(from);
  return { subject: decodeWords(headerText(head.get('subject') ?? '')), from, fromName: name, fromAddress: address, date: head.get('date'), text, alt };
}
