// Per-device preferences (not synced): Focus/Full density, theme, text size.
import { effect, signal } from '@preact/signals';

export type Density = 'focus' | 'full';
export type Theme = 'system' | 'light' | 'dark';
export type TextSize = 'normal' | 'large';

const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const wideQuery = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : null;
/** PC-width layout (sidebar) vs phone layout (bottom bar). */
export const wide = signal(wideQuery?.matches ?? true);
wideQuery?.addEventListener('change', e => { wide.value = e.matches; });

// Until you choose, phones start in Focus and PCs in Full (PRD §7.3).
const savedDensity = get('tc.density') as Density | null;
export const density = signal<Density>(savedDensity ?? (wide.value ? 'full' : 'focus'));
export const theme = signal<Theme>((get('tc.theme') as Theme) ?? 'system');
export const textSize = signal<TextSize>((get('tc.text') as TextSize) ?? 'normal');

export function setDensity(d: Density) { density.value = d; put('tc.density', d); }
export function toggleDensity() { setDensity(density.value === 'focus' ? 'full' : 'focus'); }
export function setTheme(t: Theme) { theme.value = t; put('tc.theme', t); }
export function setTextSize(t: TextSize) { textSize.value = t; put('tc.text', t); }

export const isFull = () => density.value === 'full';

/** Today's "Get set up" card folded away (this device). */
export const setupFolded = signal(get('tc.setupFolded') === '1');
export function setSetupFolded(v: boolean) { setupFolded.value = v; put('tc.setupFolded', v ? '1' : '0'); }

if (typeof document !== 'undefined') {
  effect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme.value;
    root.dataset.text = textSize.value;
    document.body.classList.toggle('focus', density.value === 'focus');
    document.body.classList.toggle('full', density.value === 'full');
  });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
}
