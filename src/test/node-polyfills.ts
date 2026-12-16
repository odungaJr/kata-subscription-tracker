// Test only: Node 22 lacks a few very new built-ins that pdf.js 6 calls (browsers have them from
// Chrome 140 / Safari 18.2; Kata checks for them before a PDF import, see pdfSupported in lib/pdf.ts).
const P = Promise as unknown as { try?: unknown };
P.try ??= (fn: (...a: unknown[]) => unknown, ...a: unknown[]) => new Promise((r) => r(fn(...a)));
const U = Uint8Array.prototype as unknown as Record<string, unknown>;
U.toHex ??= function (this: Uint8Array) { return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join(''); };
U.toBase64 ??= function (this: Uint8Array) { let s = ''; for (const b of this) s += String.fromCharCode(b); return btoa(s); };
const UC = Uint8Array as unknown as Record<string, unknown>;
UC.fromHex ??= (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
UC.fromBase64 ??= (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const M = Map.prototype as unknown as Record<string, unknown>;
M.getOrInsertComputed ??= function (this: Map<unknown, unknown>, k: unknown, f: (k: unknown) => unknown) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
M.getOrInsert ??= function (this: Map<unknown, unknown>, k: unknown, v: unknown) { if (!this.has(k)) this.set(k, v); return this.get(k); };
