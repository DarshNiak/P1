// Secrets for cloud sync (PRD §12.2). One master passphrase gives two unrelated secrets:
//   · the cloud sign-in password: PBKDF2 over a fixed salt made from the email (needed before anything can be read);
//   · the data key: PBKDF2 over a random per-account salt kept in the cloud (users/{uid}/meta/crypto).
// The passphrase itself never leaves the device; the cloud stores only ciphertext.
import { decrypt, deriveBits, deriveKey, encrypt, fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from '../crypto/crypto';
import type { AnyRecord } from '../model/types';

export const MIN_PASSPHRASE = 12;
const CHECK_TEXT = 'team-compass key check v1';

export const normEmail = (e: string) => e.trim().toLowerCase();

/** Problems with a new master passphrase (empty = fine). */
export function passphraseProblems(p: string, confirm?: string): string[] {
  const out: string[] = [];
  if (p.length < MIN_PASSPHRASE) out.push(`Use at least ${MIN_PASSPHRASE} characters (a short sentence works well).`);
  else if (new Set(p).size < 5) out.push('Use more different characters.');
  if (confirm !== undefined && confirm !== p) out.push('The two passphrases are different.');
  return out;
}

const b64url = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The cloud account password derived from the passphrase. */
export async function authPassword(email: string, passphrase: string, iterations: number): Promise<string> {
  return b64url(await deriveBits(passphrase, utf8(`team-compass/auth/v1/${normEmail(email)}`), iterations));
}

/** What the cloud keeps next to the data so another device can derive the same key and check the passphrase. */
export interface CryptoMeta { v: 1; salt: string; iter: number; check: string; checkIv: string }

export async function newCryptoMeta(passphrase: string, iterations: number): Promise<{ meta: CryptoMeta; key: CryptoKey }> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, iterations);
  const { iv, data } = await encrypt(key, utf8(CHECK_TEXT));
  return { meta: { v: 1, salt: toBase64(salt), iter: iterations, check: toBase64(data), checkIv: toBase64(iv) }, key };
}

/** The data key for this account, or null if the passphrase is wrong. */
export async function unlockKey(passphrase: string, meta: CryptoMeta): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, fromBase64(meta.salt), meta.iter);
  return (await checkKey(key, meta)) ? key : null;
}

export async function checkKey(key: CryptoKey, meta: CryptoMeta): Promise<boolean> {
  try { return fromUtf8(await decrypt(key, fromBase64(meta.checkIv), fromBase64(meta.check))) === CHECK_TEXT; } catch { return false; }
}

// ---- records: the whole record (type, content, base fields) is encrypted; its id is bound in as AAD so the
// cloud cannot swap two records' ciphertexts without decryption failing.
export async function sealRecord(key: CryptoKey, r: AnyRecord): Promise<{ c: string; iv: string }> {
  const { iv, data } = await encrypt(key, utf8(JSON.stringify(r)), utf8(r.id));
  return { c: toBase64(data), iv: toBase64(iv) };
}

export async function openRecord(key: CryptoKey, id: string, c: string, iv: string): Promise<AnyRecord> {
  const r = JSON.parse(fromUtf8(await decrypt(key, fromBase64(iv), fromBase64(c), utf8(id)))) as AnyRecord;
  if (!r || r.id !== id) throw new Error('Record id mismatch');
  return r;
}
