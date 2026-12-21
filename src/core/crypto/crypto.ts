// WebCrypto helpers (no library): PBKDF2-SHA-256 key derivation, AES-GCM-256, SHA-256, base64, gzip.
// Used for encrypted backups now and for end-to-end encrypted cloud sync in M2.

export function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(t: string): Uint8Array {
  const s = atob(t), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

const enc = new TextEncoder(), dec = new TextDecoder();
export const utf8 = (s: string) => enc.encode(s);
export const fromUtf8 = (b: Uint8Array) => dec.decode(b);

export function randomBytes(n: number): Uint8Array { return crypto.getRandomValues(new Uint8Array(n)); }

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? utf8(data) : data;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(h, x => x.toString(16).padStart(2, '0')).join('');
}

/** AES-GCM-256 key from a passphrase. Non-extractable: the raw key can never be read back. */
export async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', utf8(passphrase) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

/** AES-GCM with a fresh 96-bit IV. `aad` (optional) is authenticated but not encrypted: decrypting needs the same value. */
export async function encrypt(key: CryptoKey, plain: Uint8Array, aad?: Uint8Array): Promise<{ iv: Uint8Array; data: Uint8Array }> {
  const iv = randomBytes(12);
  const data = new Uint8Array(await crypto.subtle.encrypt(gcm(iv, aad), key, plain as BufferSource));
  return { iv, data };
}

/** Throws if the key is wrong or the data was changed (AES-GCM checks integrity). */
export async function decrypt(key: CryptoKey, iv: Uint8Array, data: Uint8Array, aad?: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt(gcm(iv, aad), key, data as BufferSource));
}
function gcm(iv: Uint8Array, aad?: Uint8Array): AesGcmParams {
  return aad ? { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad as BufferSource } : { name: 'AES-GCM', iv: iv as BufferSource };
}

/** PBKDF2-SHA-256 bits (for secrets that are not keys, such as the cloud sign-in password). */
export async function deriveBits(passphrase: string, salt: Uint8Array, iterations: number, bits = 256): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', utf8(passphrase) as BufferSource, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, base, bits));
}

export const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
export const gzip = (b: Uint8Array) => pipe(b, new CompressionStream('gzip'));
export const gunzip = (b: Uint8Array) => pipe(b, new DecompressionStream('gzip'));
