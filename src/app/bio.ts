// Face ID for the app lock, on iPhone and iPad only (other devices keep the PIN as it is).
// Uses a passkey (WebAuthn, platform authenticator, user verification required): the phone checks the face and
// signs a fresh random challenge; the app checks that signature with the public key saved when Face ID was turned on.
// Like the PIN, this is a privacy screen, not encryption. The PIN always works as the fallback.
import { fromBase64, randomBytes, toBase64 } from '../core/crypto/crypto';

export interface BioConfig { id: string; pub: string; alg: -7 }

/** iPhone, iPod or iPad (iPadOS reports a Mac with touch). */
export function isIOS(nav: { userAgent: string; maxTouchPoints?: number } | undefined = typeof navigator !== 'undefined' ? navigator : undefined): boolean {
  if (!nav) return false;
  return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** Face ID can be offered: an Apple phone or tablet with a platform authenticator (Face ID or Touch ID set up). */
export async function bioAvailable(): Promise<boolean> {
  if (!isIOS() || typeof PublicKeyCredential === 'undefined' || !window.isSecureContext) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

const b64url = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const bytes = (b: ArrayBuffer | ArrayBufferView) => (b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
/** A copy as a plain ArrayBuffer (what the WebCrypto and WebAuthn types want). */
const ab = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;
const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', ab(b)));
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Turn Face ID on: makes a passkey for this app on this device and returns what to keep in the lock settings. */
export async function enrolBio(): Promise<BioConfig> {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: ab(randomBytes(32)),
      rp: { name: 'Team Compass' },
      user: { id: ab(randomBytes(16)), name: 'Team Compass app lock', displayName: 'Team Compass app lock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }], // ES256: what Face ID passkeys use
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  }) as PublicKeyCredential | null;
  if (!cred) throw new Error('Face ID was not set up.');
  const res = cred.response as AuthenticatorAttestationResponse;
  if (res.getPublicKeyAlgorithm?.() !== -7) throw new Error('This device offered a key type the app does not use.');
  const spki = res.getPublicKey?.();
  if (!spki) throw new Error('This browser is too old for Face ID here.');
  return { id: b64url(bytes(cred.rawId)), pub: toBase64(bytes(spki)), alg: -7 };
}

/** DER ECDSA signature (from WebAuthn) → the raw r‖s form WebCrypto verifies. */
export function derToRaw(der: Uint8Array, size = 32): Uint8Array {
  let i = 0;
  if (der[i++] !== 0x30) throw new Error('Bad signature');
  if (der[i] & 0x80) i += (der[i] & 0x7f) + 1; else i++;
  const part = () => {
    if (der[i++] !== 0x02) throw new Error('Bad signature');
    const len = der[i++];
    let v = der.slice(i, i + len);
    i += len;
    while (v.length > size && v[0] === 0) v = v.slice(1);
    if (v.length > size) throw new Error('Bad signature');
    const out = new Uint8Array(size);
    out.set(v, size - v.length);
    return out;
  };
  const r = part(), s = part();
  const raw = new Uint8Array(size * 2);
  raw.set(r); raw.set(s, size);
  return raw;
}

/** Checks a WebAuthn assertion: challenge, origin, this site, the face (user verified) and the signature. */
export async function verifyAssertion(a: { authenticatorData: Uint8Array; clientDataJSON: Uint8Array; signature: Uint8Array },
  cfg: BioConfig, expect: { challenge: Uint8Array; origin: string; rpId: string }): Promise<boolean> {
  try {
    const client = JSON.parse(new TextDecoder().decode(a.clientDataJSON));
    if (client.type !== 'webauthn.get' || client.origin !== expect.origin || client.challenge !== b64url(expect.challenge)) return false;
    const ad = a.authenticatorData;
    if (ad.length < 37 || !equal(ad.slice(0, 32), await sha256(new TextEncoder().encode(expect.rpId)))) return false;
    const flags = ad[32];
    if (!(flags & 0x01) || !(flags & 0x04)) return false; // user present and verified (Face ID, not just a tap)
    const key = await crypto.subtle.importKey('spki', ab(fromBase64(cfg.pub)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const signed = new Uint8Array(ad.length + 32);
    signed.set(ad); signed.set(await sha256(a.clientDataJSON), ad.length);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, ab(derToRaw(a.signature)), ab(signed));
  } catch { return false; }
}

/** Ask for Face ID. Resolves true only for a verified face on the passkey saved for this app. */
export async function bioCheck(cfg: BioConfig): Promise<boolean> {
  const challenge = randomBytes(32);
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: ab(challenge), allowCredentials: [{ type: 'public-key', id: ab(fromB64url(cfg.id)), transports: ['internal'] }],
      userVerification: 'required', timeout: 60_000,
    },
  }) as PublicKeyCredential | null;
  if (!cred || b64url(bytes(cred.rawId)) !== cfg.id) return false;
  const r = cred.response as AuthenticatorAssertionResponse;
  return verifyAssertion({ authenticatorData: bytes(r.authenticatorData), clientDataJSON: bytes(r.clientDataJSON), signature: bytes(r.signature) },
    cfg, { challenge, origin: location.origin, rpId: location.hostname });
}
