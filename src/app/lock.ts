// App lock (PRD §12.2): a 4–6 digit PIN asked on start and after idle time. A privacy screen against casual
// access (someone picking up your phone), not encryption; Settings says so.
import { signal } from '@preact/signals';
import { deriveBits, randomBytes, toBase64, fromBase64 } from '../core/crypto/crypto';
import { app } from './state';
import { wide } from './prefs';
import { bioCheck, enrolBio, isIOS, type BioConfig } from './bio';

/** len: digits in the PIN, so the lock screen opens as soon as that many are typed (older locks learn it on the next unlock). */
export interface LockConfig { salt: string; hash: string; iter: number; idleMin: number; len?: number; /** Face ID (iPhone/iPad only) */ bio?: BioConfig }
const KEY = 'lock';
const ITER = 100_000;

export const lockConfig = signal<LockConfig | null>(null);
export const locked = signal(false);
/** Wrong attempts in a row; after 5 the screen waits before the next try. */
export const failures = signal(0);

export const defaultIdleMin = () => (wide.value ? 30 : 5);

async function hashPin(pin: string, salt: Uint8Array, iter: number) { return toBase64(await deriveBits(pin, salt, iter)); }

export const validPin = (pin: string) => /^\d{4,6}$/.test(pin);

export async function initLock(): Promise<void> {
  const cfg = (await app.backend.getMeta<LockConfig | null>(KEY)) ?? null;
  lockConfig.value = cfg;
  locked.value = !!cfg;
  watchIdle();
}

export async function setPin(pin: string, idleMin = lockConfig.value?.idleMin ?? defaultIdleMin()): Promise<void> {
  if (!validPin(pin)) throw new Error('Use 4 to 6 digits.');
  const salt = randomBytes(16);
  const cfg: LockConfig = { salt: toBase64(salt), hash: await hashPin(pin, salt, ITER), iter: ITER, idleMin, len: pin.length, bio: lockConfig.value?.bio };
  await app.backend.setMeta(KEY, cfg);
  lockConfig.value = cfg;
}

export async function setIdle(idleMin: number): Promise<void> {
  const cfg = lockConfig.value;
  if (!cfg) return;
  const next = { ...cfg, idleMin };
  await app.backend.setMeta(KEY, next);
  lockConfig.value = next;
}

export async function removePin(): Promise<void> {
  await app.backend.setMeta(KEY, null);
  lockConfig.value = null;
  locked.value = false;
}

export async function tryUnlock(pin: string): Promise<boolean> {
  const cfg = lockConfig.value;
  if (!cfg) { locked.value = false; return true; }
  const ok = (await hashPin(pin, fromBase64(cfg.salt), cfg.iter)) === cfg.hash;
  if (ok) {
    locked.value = false; failures.value = 0; lastActive = Date.now();
    if (cfg.len !== pin.length) { const next = { ...cfg, len: pin.length }; await app.backend.setMeta(KEY, next); lockConfig.value = next; }
  }
  else failures.value++;
  return ok;
}

async function saveCfg(next: LockConfig) { await app.backend.setMeta(KEY, next); lockConfig.value = next; }

/** Face ID is on for this device (and this is an iPhone or iPad). */
export const bioOn = () => !!lockConfig.value?.bio && isIOS();

export async function turnOnBio(): Promise<void> {
  const cfg = lockConfig.value;
  if (!cfg) throw new Error('Set a PIN first.');
  const bio = await enrolBio();
  await saveCfg({ ...lockConfig.value!, bio });
}
export async function turnOffBio(): Promise<void> {
  const cfg = lockConfig.value;
  if (cfg?.bio) { const { bio, ...rest } = cfg; await saveCfg(rest); }
}

/** Unlock with Face ID. False when cancelled or not verified (the PIN still works). */
export async function unlockWithBio(): Promise<boolean> {
  const cfg = lockConfig.value;
  if (!cfg?.bio || !isIOS()) return false;
  let ok = false;
  try { ok = await bioCheck(cfg.bio); } catch { ok = false; }
  if (ok) { locked.value = false; failures.value = 0; lastActive = Date.now(); }
  return ok;
}

export function lockNow() { if (lockConfig.value) locked.value = true; }

let lastActive = Date.now();
let hiddenAt = 0;
let watching = false;
function watchIdle() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  const touch = () => { lastActive = Date.now(); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(ev, touch, { passive: true });
  const expired = (since: number) => !!lockConfig.value && Date.now() - since > lockConfig.value.idleMin * 60_000;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && expired(hiddenAt)) lockNow();
  });
  setInterval(() => { if (!locked.value && expired(lastActive)) lockNow(); }, 15_000);
}
