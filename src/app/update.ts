// "A new version is ready" (as in Rooftop Acres): each build publishes version.json beside the page.
// The app looks at it on start, every 30 minutes and when it comes back to the front.
import { signal } from '@preact/signals';
import { VERSION } from '../config';

export const newVersion = signal<string | null>(null);

/** a > b for "1.2.3"-style versions */
export function newer(a: string, b: string): boolean {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** The published version, or null when it cannot be read (offline, dev server). */
export async function checkForUpdate(force = false): Promise<string | null> {
  if (!import.meta.env.PROD && !force) return null;
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const v = (await r.json())?.version;
    if (typeof v !== 'string') return null;
    if (newer(v, VERSION)) newVersion.value = v;
    return v;
  } catch { return null; }
}

export function watchForUpdates() {
  if (!import.meta.env.PROD) return;
  setTimeout(() => void checkForUpdate(), 5000);
  setInterval(() => void checkForUpdate(), 30 * 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkForUpdate(); });
}
