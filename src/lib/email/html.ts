// Turns an HTML email into plain text without a DOM. Email HTML is hostile input: nothing here
// renders it, runs it or loads anything it points to. The scanner moves forward only, so its time
// grows linearly with the input even for broken or deliberately crafted markup.

const DROP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'math', 'iframe', 'object', 'xml']);
const BREAK = new Set(['br', 'p', 'div', 'tr', 'li', 'ul', 'ol', 'table', 'tbody', 'thead', 'section', 'article', 'header', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'blockquote', 'center']);
const CELL = new Set(['td', 'th']);

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£',
  yen: '¥', cent: '¢', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•',
  middot: '·', times: '×', zwnj: '', zwj: '', shy: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});/g, (m, body: string) => {
    if (body[0] !== '#') return NAMED[body.toLowerCase()] ?? m;
    const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    const ok = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
    return ok ? String.fromCodePoint(code) : '�';
  });
}

// End of the tag that starts at lt, skipping '>' inside quoted attribute values. -1 if unclosed.
function tagEnd(html: string, lt: number): number {
  let q = '';
  for (let j = lt + 1; j < html.length; j++) {
    const c = html[j];
    if (q) { if (c === q) q = ''; }
    else if (c === '"' || c === "'") { if (/[=\s]/.test(html[j - 1] ?? '') || /=\s*$/.test(html.slice(Math.max(lt, j - 4), j))) q = c; }
    else if (c === '>') return j;
  }
  return -1;
}

// Text the reader never sees in the mail app should not decide the amount.
const HIDDEN = /\shidden(\s|=|\/?>)|style\s*=\s*["'][^"']*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d]*[1-9])|max-height\s*:\s*0(?![.\d]*[1-9]))/i;

// Index just past the close tag that matches the element opened before i, counting nested ones of the same name.
function skipElement(html: string, name: string, i: number): number {
  const re = new RegExp(`<(/?)${name}\\b`, 'gi');
  re.lastIndex = i;
  let depth = 1;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const end = html.indexOf('>', m.index);
    if (end === -1) return -1;
    if (m[1]) { if (--depth === 0) return end + 1; }
    else if (html[end - 1] !== '/') depth++;
    re.lastIndex = end + 1;
  }
  return -1;
}

const VOID = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'col', 'area', 'base', 'wbr', 'source', 'track', 'embed', 'param']);

export function htmlToText(html: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) { out.push(html.slice(i)); break; }
    out.push(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) break; // an unclosed comment hides the rest, as a browser would
      i = end + 3;
      continue;
    }
    const gt = tagEnd(html, lt);
    if (gt === -1) break; // an unclosed tag: drop the rest rather than show markup
    const name = /^<\/?\s*([a-zA-Z][a-zA-Z0-9]*)/.exec(html.slice(lt, Math.min(gt + 1, lt + 40)))?.[1]?.toLowerCase();
    i = gt + 1;
    if (!name) continue;
    const closing = html[lt + 1] === '/';
    if (!closing && DROP.has(name)) {
      // Skip everything up to the matching close tag; a regex search for a literal stays linear.
      const re = new RegExp(`</${name}\\b`, 'gi');
      re.lastIndex = i;
      const m = re.exec(html);
      if (!m) break;
      const close = html.indexOf('>', m.index);
      if (close === -1) break;
      i = close + 1;
      continue;
    }
    if (!closing && !VOID.has(name) && html[gt - 1] !== '/' && HIDDEN.test(html.slice(lt, gt + 1))) {
      const after = skipElement(html, name, i);
      if (after === -1) break;
      i = after;
      continue;
    }
    if (BREAK.has(name)) out.push('\n');
    else if (CELL.has(name) && !closing) out.push('\t');
  }
  return decodeEntities(out.join(''))
    .replace(/[  ]+/g, ' ')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}
