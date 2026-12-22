import { describe, expect, it } from 'vitest';
import { derToRaw, isIOS, verifyAssertion, type BioConfig } from '../../src/app/bio';
import { toBase64 } from '../../src/core/crypto/crypto';

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', b.slice().buffer as ArrayBuffer));

function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (v: Uint8Array) => { let i = 0; while (i < v.length - 1 && v[i] === 0) i++; v = v.slice(i); if (v[0] & 0x80) v = new Uint8Array([0, ...v]); return [0x02, v.length, ...v]; };
  const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
  return new Uint8Array([0x30, body.length, ...body]);
}

async function signed(opts: { flags?: number; rpId?: string; origin?: string; challenge?: Uint8Array } = {}) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const cfg: BioConfig = { id: 'abc', pub: toBase64(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))), alg: -7 };
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const ad = new Uint8Array(37);
  ad.set(await sha(enc.encode(opts.rpId ?? 'darshniak.github.io'))); ad[32] = opts.flags ?? 0x05;
  const clientDataJSON = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge: b64url(opts.challenge ?? challenge), origin: opts.origin ?? 'https://darshniak.github.io' }));
  const msg = new Uint8Array([...ad, ...await sha(clientDataJSON)]);
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, msg.buffer as ArrayBuffer));
  return { cfg, a: { authenticatorData: ad, clientDataJSON, signature: rawToDer(raw) }, expect: { challenge, origin: 'https://darshniak.github.io', rpId: 'darshniak.github.io' } };
}

describe('Face ID check', () => {
  it('accepts a verified signature from the saved key', async () => {
    const s = await signed();
    expect(await verifyAssertion(s.a, s.cfg, s.expect)).toBe(true);
  });
  it('refuses without user verification, wrong site, origin or challenge, or a changed signature', async () => {
    for (const o of [{ flags: 0x01 }, { rpId: 'evil.example' }, { origin: 'https://evil.example' }, { challenge: new Uint8Array(32) }]) {
      const s = await signed(o);
      expect(await verifyAssertion(s.a, s.cfg, s.expect)).toBe(false);
    }
    const s = await signed();
    s.a.signature[s.a.signature.length - 1] ^= 1;
    expect(await verifyAssertion(s.a, s.cfg, s.expect)).toBe(false);
  });
  it('turns DER signatures into raw r‖s, keeping leading zeros', () => {
    const raw = new Uint8Array(64); raw[0] = 0x80; raw[31] = 1; raw[33] = 7; raw[63] = 9;
    expect(derToRaw(rawToDer(raw))).toEqual(raw);
  });
  it('is offered on iPhone and iPad only', () => {
    expect(isIOS({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', maxTouchPoints: 5 })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', maxTouchPoints: 0 })).toBe(false);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130' })).toBe(false);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile' })).toBe(false);
  });
});
