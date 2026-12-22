// The app's single data context: storage backend, repository and command layer, plus small selectors.
import { signal } from '@preact/signals';
import { DB_NAME, DEFAULTS } from '../config';
import { Commands, ValidationError } from '../core/commands/commands';
import type { Backend } from '../core/db/backend';
import { IdbBackend } from '../core/db/idb';
import { Repo } from '../core/db/repo';
import { deviceId } from '../core/ids';
import { dailySnapshot } from '../core/io/snapshots';
import { SETTINGS_ID, type Member, type Settings, type Stakeholder } from '../core/model/types';
import { toast } from '../ui/toast';

export const app = {
  backend: null as unknown as Backend,
  repo: null as unknown as Repo,
  cmd: null as unknown as Commands,
};

/** When the last full export was made on this device (ISO time), for the backup reminder. */
export const lastExportAt = signal<string | null>(null);

export async function boot(backend?: Backend): Promise<void> {
  app.backend = backend ?? await IdbBackend.open(DB_NAME);
  app.repo = new Repo(app.backend);
  await app.repo.load();
  app.cmd = new Commands(app.repo, deviceId);
  lastExportAt.value = (await app.backend.getMeta<string>('lastExportAt')) ?? null;
  // ask the browser not to evict our storage (Safari may otherwise clear it after 7 days without a visit)
  void navigator.storage?.persist?.().catch(() => {});
  // the day's safety copy holds the data as it was at start, but is written once the app is idle (it copies everything)
  const atStart = app.repo.all();
  const snap = () => void dailySnapshot(app.backend, atStart).catch(() => {});
  const idle = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(snap, { timeout: 10_000 }) : snap()), 5_000);
}

export async function markExported(at = new Date().toISOString()) {
  lastExportAt.value = at;
  await app.backend.setMeta('lastExportAt', at);
}

const DEFAULT_SETTINGS: Omit<Settings, 'id' | 'type' | 'createdAt' | 'updatedAt' | 'rev' | 'dev'> = {
  teamName: '', workingDays: DEFAULTS.workingDays, hoursPerDay: DEFAULTS.hoursPerDay, weekStart: DEFAULTS.weekStart,
  setupDone: false, countMeInMetrics: false,
};
export function settings(): Settings {
  return app.repo.find('settings', SETTINGS_ID) ?? ({ id: SETTINGS_ID, type: 'settings', createdAt: '', updatedAt: '', rev: 0, dev: '', ...DEFAULT_SETTINGS } as Settings);
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

export function me(): Member | undefined { return app.repo.list('member').find(m => m.isMe); }

/** Team members (without Me unless asked), sorted by name. */
export function members(opts: { archived?: boolean; withMe?: boolean } = {}): Member[] {
  return app.repo.list('member')
    .filter(m => (opts.withMe || !m.isMe) && (opts.archived ? m.status === 'archived' : m.status === 'active'))
    .sort(byName);
}

export function stakeholders(opts: { archived?: boolean } = {}): Stakeholder[] {
  return app.repo.list('stakeholder').filter(s => (opts.archived ? s.status === 'archived' : s.status === 'active')).sort(byName);
}

export function calendars() { return app.repo.list('holidayCalendar').sort(byName); }

/**
 * Run a change from the UI: on success show a toast with Undo; on a validation problem return the
 * problems so the form can show them; anything else becomes an error toast.
 */
export async function run<T>(label: string, fn: () => Promise<T>, opts: { undo?: boolean } = {}): Promise<{ ok: true; value: T } | { ok: false; problems: string[] }> {
  try {
    const value = await fn();
    toast(label, opts.undo === false ? {} : { action: { label: 'Undo', run: undoLast } });
    return { ok: true, value };
  } catch (e) {
    if (e instanceof ValidationError) return { ok: false, problems: e.problems };
    const msg = e instanceof Error ? e.message : String(e);
    toast(msg, { kind: 'error' });
    return { ok: false, problems: [msg] };
  }
}

export async function undoLast() {
  try {
    const label = await app.cmd.undo();
    toast(label ? `Undone: ${label}` : 'Nothing to undo');
  } catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
}
