// Cloud sync, app side: connecting this device, the status signal for the top bar, and when to sync
// (2 s after a change, on open, on focus / becoming visible, when back online, every 60 s while visible).
import { signal } from '@preact/signals';
import { DEFAULTS } from '../config';
import { FIREBASE_CONFIG } from '../firebase-config';
import { connectAccount, unlockWithPassphrase } from '../core/sync/account';
import { toast } from '../ui/toast';
import { cloudHasRecords, META, NewerAppError, SyncEngine, type Conflict, type Usage } from '../core/sync/engine';
import { CloudError, FirestoreClient, type Session } from '../core/sync/firestore';
import { checkKey, unlockKey, type CryptoMeta } from '../core/sync/keys';
import { safetySnapshot } from '../core/io/snapshots';
import type { AnyRecord } from '../core/model/types';
import { app, settings } from './state';
import { checkForUpdate } from './update';

export type SyncPhase =
  | 'unavailable'  // this build has no cloud settings
  | 'off'          // not connected on this device
  | 'locked'       // signed in, but the data key is not on this device: needs the passphrase
  | 'signed-out'   // the cloud login expired or was revoked: sign in again
  | 'synced' | 'syncing' | 'offline' | 'error' | 'paused';

export interface SyncView {
  phase: SyncPhase;
  email: string;
  pending: number;
  conflicts: number;
  lastSyncAt: string | null;
  message: string;
}

export const syncView = signal<SyncView>({ phase: FIREBASE_CONFIG ? 'off' : 'unavailable', email: '', pending: 0, conflicts: 0, lastSyncAt: null, message: '' });
const patch = (p: Partial<SyncView>) => { syncView.value = { ...syncView.value, ...p }; };

/** Stored on the device (IndexedDB meta). */
interface Account { email: string; uid: string; refresh: string; projectId: string }
const K = { account: 'sync.account', key: 'sync.key', crypto: 'sync.cryptoMeta' } as const;

/** Free Spark plan: 50,000 reads/day. Past half of it, only sync on open/focus and after changes. */
const QUOTA_READS = 50_000;

let client: FirestoreClient | null = null;
let engine: SyncEngine | null = null;
let account: Account | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let listening = false;
let lastFocusSync = 0;

export const cloudAvailable = () => !!FIREBASE_CONFIG;

function newClient(): FirestoreClient {
  const c = new FirestoreClient(FIREBASE_CONFIG!);
  c.onSession = s => { void saveSession(s); };
  return c;
}

async function saveSession(s: Session | null) {
  if (!s) {
    if (account) { account = null; await app.backend.setMeta(K.account, null); }
    engine = null;
    patch({ phase: 'signed-out', message: 'Sign in to the cloud again to keep syncing.' });
    return;
  }
  account = { email: s.email, uid: s.uid, refresh: s.refresh, projectId: FIREBASE_CONFIG!.projectId };
  await app.backend.setMeta(K.account, account);
}

/** Called once after the repository has loaded. */
export async function initSync(): Promise<void> {
  app.repo.onLocalWrite = () => { void refreshCounts(); schedule(2000); };
  await refreshCounts();
  if (!FIREBASE_CONFIG) return;
  const acc = await app.backend.getMeta<Account | null>(K.account);
  const key = await app.backend.getMeta<CryptoKey>(K.key);
  patch({ lastSyncAt: (await app.backend.getMeta<string>(META.lastSync)) ?? null });
  if (!acc || acc.projectId !== FIREBASE_CONFIG.projectId) {
    const hadKey = !!key;
    patch({ phase: hadKey ? 'signed-out' : 'off' });
    return;
  }
  account = acc;
  client = newClient();
  client.resume({ email: acc.email, uid: acc.uid, refresh: acc.refresh });
  patch({ email: acc.email });
  if (!key) { patch({ phase: 'locked', message: 'Enter your passphrase to unlock sync on this device.' }); return; }
  engine = new SyncEngine(app.repo, app.backend, client, key, acc.uid);
  listen();
  schedule(0);
}

async function refreshCounts() {
  const [out, conflicts] = await Promise.all([app.backend.outbox(), app.backend.getMeta<Conflict[]>(META.conflicts)]);
  patch({ pending: out.length, conflicts: conflicts?.length ?? 0 });
}

export function schedule(ms: number) {
  if (!engine) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void syncNow(); }, ms);
}

/** Run a sync now (or right after the one that is running). */
export async function syncNow(): Promise<void> {
  if (!engine) return;
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      const e = engine;
      if (!e) break;
      patch({ phase: 'syncing' });
      try {
        const r = await e.syncOnce();
        patch({ phase: 'synced', message: '', lastSyncAt: new Date().toISOString() });
        if (r.merged) toast(r.merged === 1 ? 'Merged a change made on another device' : `Merged ${r.merged} changes made on another device`);
      } catch (err) {
        onError(err);
        break;
      } finally {
        await refreshCounts();
      }
    } while (again);
  })();
  try { await running; } finally { running = null; }
}

function onError(err: unknown) {
  if (err instanceof NewerAppError) { patch({ phase: 'error', message: err.message }); void checkForUpdate(true); return; }
  if (err instanceof CloudError) {
    switch (err.code) {
      case 'offline': patch({ phase: 'offline', message: 'Offline. Changes are saved here and sync when you are back online.' }); return;
      case 'signed-out': engine = null; patch({ phase: 'signed-out', message: 'Sign in to the cloud again to keep syncing.' }); return;
      case 'quota': patch({ phase: 'paused', message: err.message }); return;
      default: patch({ phase: 'error', message: err.message }); return;
    }
  }
  patch({ phase: 'error', message: err instanceof Error ? err.message : String(err) });
}

function listen() {
  if (listening) return;
  listening = true;
  const onFocus = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastFocusSync < 10_000) return;
    lastFocusSync = Date.now();
    schedule(0);
  };
  document.addEventListener('visibilitychange', onFocus);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', () => schedule(0));
  setInterval(async () => {
    if (!engine || document.visibilityState !== 'visible') return;
    const u = await app.backend.getMeta<Usage>(META.usage);
    if (u && u.day === new Date().toISOString().slice(0, 10) && u.reads > QUOTA_READS / 2) return; // quota guard
    void syncNow();
  }, 60_000);
}

// ---------------- connecting
export interface Pending {
  mode: 'create' | 'signin';
  /** Both this device and the cloud hold data: ask which to keep. */
  needsChoice: boolean;
  localCount: number;
  finish(choice?: 'cloud' | 'merge'): Promise<void>;
}

/**
 * Sign in (or create the account) and get the data key. If this device and the cloud both hold data the
 * caller must ask the person, then call finish('cloud' | 'merge'); otherwise finish() needs no choice.
 */
export async function connect(email: string, passphrase: string, mode: 'create' | 'signin'): Promise<Pending> {
  const c = newClient();
  const prev = await app.backend.getMeta<Account | null>(K.account);
  const done = await connectAccount(c, email, passphrase, mode, DEFAULTS.kdfIterations);
  const cloudHas = done.createdAccount ? false : await cloudHasRecords(c, done.session.uid);
  const setUp = settings().setupDone;
  const localCount = app.repo.liveCount();
  const needsChoice = cloudHas && setUp && localCount > 0;
  return {
    mode, needsChoice, localCount,
    async finish(choice) {
      if (prev?.uid !== done.session.uid) {
        await app.backend.clearSyncState();
        await app.backend.setMeta(META.cursor, null);
        await app.backend.setMeta(META.conflicts, []);
      }
      let joinMode: 'normal' | 'merge-newer' = 'normal';
      if (!cloudHas) await app.backend.markAllPending();               // first device: everything goes up
      else if (!setUp || choice === 'cloud') {                          // take the cloud's data
        if (localCount) await safetySnapshot(app.backend, app.repo.all(), 'before-import');
        await app.repo.replaceAll([]);
        await app.backend.setMeta(META.cursor, null);
        app.cmd.clearUndo();
      } else {                                                         // merge: newer change wins
        await app.backend.markAllPending();
        joinMode = 'merge-newer';
      }
      client = c;
      await saveSession(done.session);
      await app.backend.setMeta(K.key, done.key);
      await app.backend.setMeta(K.crypto, done.meta);
      engine = new SyncEngine(app.repo, app.backend, c, done.key, done.session.uid);
      engine.joinMode = joinMode;
      patch({ email: done.session.email, message: '' });
      listen();
      await syncNow();
    },
  };
}

/** Unlock sync on a signed-in device whose key was forgotten. */
export async function unlock(passphrase: string): Promise<boolean> {
  if (!client || !account) return false;
  const local = await app.backend.getMeta<CryptoMeta>(K.crypto);
  const key = local ? await unlockKey(passphrase, local) : (await unlockWithPassphrase(client, account.uid, passphrase))?.key ?? null;
  if (!key) return false;
  await app.backend.setMeta(K.key, key);
  engine = new SyncEngine(app.repo, app.backend, client, key, account.uid);
  listen();
  await syncNow();
  return true;
}

/** Check the master passphrase without the network (used by "forgot PIN"). */
export async function checkPassphrase(passphrase: string): Promise<boolean> {
  const meta = await app.backend.getMeta<CryptoMeta>(K.crypto);
  if (!meta) return false;
  const key = await unlockKey(passphrase, meta);
  return !!key && await checkKey(key, meta);
}

export async function hasPassphraseOnDevice(): Promise<boolean> { return !!(await app.backend.getMeta<CryptoMeta>(K.crypto)); }

/** Stop syncing on this device. Data stays here and in the cloud. */
export async function signOutDevice(): Promise<void> {
  engine = null;
  if (client) { client.onSession = null; client.signOut(); }
  client = null; account = null;
  await app.backend.setMeta(K.account, null);
  await app.backend.setMeta(K.key, null);
  await app.backend.setMeta(K.crypto, null);
  await app.backend.clearSyncState();
  await app.backend.setMeta(META.cursor, null);
  patch({ phase: 'off', email: '', message: '' });
}

/** Remove the data key from this device; the passphrase is needed to sync again. */
export async function forgetKey(): Promise<void> {
  engine = null;
  await app.backend.setMeta(K.key, null);
  patch({ phase: 'locked', message: 'Enter your passphrase to unlock sync on this device.' });
}

// ---------------- conflicts
export async function conflicts(): Promise<Conflict[]> { return (await app.backend.getMeta<Conflict[]>(META.conflicts)) ?? []; }

export async function resolveConflict(c: Conflict, keep: 'mine' | 'theirs'): Promise<void> {
  if (keep === 'mine') {
    const cur = app.repo.get(c.id);
    const mine = c.mine as AnyRecord & Record<string, unknown>;
    const { id: _i, type: _t, createdAt: _c, updatedAt: _u, rev: _r, dev: _d, src: _s, deletedAt, ...content } = mine;
    await app.cmd.apply('Kept my version', [{ id: c.id, type: c.type as AnyRecord['type'], next: deletedAt ? (cur ? 'delete' : 'purge') : content }], { src: 'conflict' });
  }
  const list = (await conflicts()).filter(x => x.id !== c.id);
  await app.backend.setMeta(META.conflicts, list);
  await refreshCounts();
}

export async function usageToday(): Promise<Usage | null> {
  const u = await app.backend.getMeta<Usage>(META.usage);
  return u && u.day === new Date().toISOString().slice(0, 10) ? u : null;
}
