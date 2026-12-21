// Toasts: short confirmations at the bottom, with an optional action (usually Undo).
import { signal } from '@preact/signals';
import { DEFAULTS } from '../config';

export interface ToastSpec { id: number; text: string; kind: 'info' | 'error'; action?: { label: string; run: () => void } }
export const toasts = signal<ToastSpec[]>([]);
let seq = 0;

export function toast(text: string, opts: { kind?: 'info' | 'error'; action?: ToastSpec['action']; ms?: number } = {}) {
  const t: ToastSpec = { id: ++seq, text, kind: opts.kind ?? 'info', action: opts.action };
  toasts.value = [...toasts.value.slice(-2), t];
  setTimeout(() => dismiss(t.id), opts.ms ?? (opts.action ? DEFAULTS.undoMs : 3500));
}
export function dismiss(id: number) { toasts.value = toasts.value.filter(t => t.id !== id); }

export function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.value.map(t => (
        <div key={t.id} class={`toast ${t.kind === 'error' ? 'error' : ''}`}>
          <span>{t.text}</span>
          {t.action && <button type="button" onClick={() => { dismiss(t.id); t.action!.run(); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
