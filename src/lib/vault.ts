// App lock. A random 64-byte secret holds two keys: AES-GCM for the saved rows and HMAC for the
// few lookup keys that must stay stable. The passcode never encrypts data itself; it only wraps
// that secret, through PBKDF2, so changing the passcode re-wraps 64 bytes instead of every row.
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const KDF_ITERATIONS = 600_000; // OWASP's 2023 figure for PBKDF2-HMAC-SHA256

export interface VaultRow { id: 'main'; v: 1; iterations: number; salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; wrapped: Uint8Array<ArrayBuffer> }
export interface Keys { data: CryptoKey; mac: CryptoKey }
export interface Sealed { iv: Uint8Array<ArrayBuffer>; ct: Uint8Array<ArrayBuffer> }
export class WrongPasscode extends Error { constructor() { super('wrong passcode'); } }

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const VAULT_AAD = enc.encode('kata-vault-v1');

// ---- passcode to key-encryption key ----
async function kek(passcode: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(passcode.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// The keys are imported as non-extractable, and the raw secret is zeroed straight after.
async function importSecret(secret: Uint8Array<ArrayBuffer>): Promise<Keys> {
  try {
    const data = await subtle().importKey('raw', secret.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const mac = await subtle().importKey('raw', secret.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return { data, mac };
  } finally { secret.fill(0); }
}

async function wrap(secret: Uint8Array<ArrayBuffer>, passcode: string, iterations: number): Promise<VaultRow> {
  const salt = random(16); const iv = random(12);
  const wrapped = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: VAULT_AAD }, await kek(passcode, salt, iterations), secret));
  return { id: 'main', v: 1, iterations, salt, iv, wrapped };
}

async function unwrap(row: VaultRow, passcode: string): Promise<Uint8Array<ArrayBuffer>> {
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: row.iv, additionalData: VAULT_AAD }, await kek(passcode, row.salt, row.iterations), row.wrapped));
  } catch { throw new WrongPasscode(); } // AES-GCM tag check: a wrong passcode cannot decrypt
}

// ---- vault life cycle ----
export async function createVault(passcode: string, iterations = KDF_ITERATIONS): Promise<{ row: VaultRow; keys: Keys }> {
  const secret = random(64);
  const row = await wrap(secret, passcode, iterations);
  return { row, keys: await importSecret(secret) };
}

export async function openVault(row: VaultRow, passcode: string): Promise<Keys> {
  return importSecret(await unwrap(row, passcode));
}

export async function rewrapVault(row: VaultRow, oldPasscode: string, newPasscode: string, iterations = row.iterations): Promise<VaultRow> {
  const secret = await unwrap(row, oldPasscode);
  try { return await wrap(secret, newPasscode, iterations); } finally { secret.fill(0); }
}

// ---- rows ----
// The table and row key go in as associated data, so a row cannot be swapped into another slot.
export async function seal(keys: Keys, slot: string, value: unknown): Promise<Sealed> {
  const iv = random(12);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(slot) }, keys.data, enc.encode(JSON.stringify(value))));
  return { iv, ct };
}

export async function unseal<T>(keys: Keys, slot: string, s: Sealed): Promise<T> {
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: s.iv, additionalData: enc.encode(slot) }, keys.data, s.ct);
  return JSON.parse(dec.decode(pt)) as T;
}

// A stable, secret-keyed stand-in for a lookup key (a dismissed merchant name), so a repeat
// dismissal overwrites the same row without the name itself being stored.
export async function blindKey(keys: Keys, text: string): Promise<string> {
  const sig = new Uint8Array(await subtle().sign('HMAC', keys.mac, enc.encode(text)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Passcode advice shown before the lock is turned on. Returns undefined when it is fine.
export function passcodeProblem(p: string): 'short' | 'weak' | undefined {
  if (p.length < 6) return 'short';
  if (/^\d+$/.test(p) && p.length < 8) return 'weak'; // six digits: a million guesses
  return undefined;
}
