// Confirm and prompt dialogs, opened from code: `if (await confirmDialog({...})) …`.
// typeToConfirm makes destructive actions need a typed word (PRD MEM-02, EXP-03).
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

interface Spec {
  title: string;
  body?: ComponentChildren;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  typeToConfirm?: string;
  input?: { label: string; type?: 'text' | 'password'; minLength?: number; hint?: string };
  resolve: (v: string | boolean | null) => void;
}
const current = signal<Spec | null>(null);

export function confirmDialog(o: Omit<Spec, 'resolve' | 'input'>): Promise<boolean> {
  return new Promise(res => { current.value = { ...o, resolve: v => res(v === true) }; });
}
export function promptDialog(o: Omit<Spec, 'resolve' | 'typeToConfirm'> & { input: NonNullable<Spec['input']> }): Promise<string | null> {
  return new Promise(res => { current.value = { ...o, resolve: v => res(typeof v === 'string' ? v : null) }; });
}

export function DialogHost() {
  const spec = current.value;
  if (!spec) return null;
  return <Dialog key={spec.title} spec={spec} />;
}

function Dialog({ spec }: { spec: Spec }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const close = (v: string | boolean | null) => { current.value = null; spec.resolve(v); };
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const ok = spec.typeToConfirm ? text.trim().toUpperCase() === spec.typeToConfirm.toUpperCase()
    : spec.input ? text.length >= (spec.input.minLength ?? 1) : true;
  const submit = (e: Event) => { e.preventDefault(); if (ok) close(spec.input ? text : true); };
  return (
    <div class="backdrop center" role="alertdialog" aria-modal="true" aria-label={spec.title} onClick={e => { if (e.target === e.currentTarget) close(null); }}>
      <form class="dialog" aria-label={spec.title} onSubmit={submit}>
        <h2>{spec.title}</h2>
        {spec.body && <div class="muted small stack tight">{spec.body}</div>}
        {(spec.typeToConfirm || spec.input) && (
          <div class="field">
            <label for="dlg-input">{spec.input?.label ?? <>Type <b>{spec.typeToConfirm}</b> to confirm</>}</label>
            <input id="dlg-input" ref={ref} class="input" type={(spec.input?.type ?? 'text') as 'text'} value={text}
              autocomplete="off" autocapitalize="off" spellcheck={false}
              onInput={e => setText((e.target as HTMLInputElement).value)} />
            {spec.input?.hint && <span class="hint">{spec.input.hint}</span>}
          </div>
        )}
        <div class="actions end">
          <button type="button" class="btn" onClick={() => close(null)}>{spec.cancel ?? 'Cancel'}</button>
          <button type="submit" class={`btn ${spec.danger ? 'danger solid' : 'primary'}`} disabled={!ok}>{spec.confirm}</button>
        </div>
      </form>
    </div>
  );
}
