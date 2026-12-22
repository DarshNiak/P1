// Form fields with labels, hints and errors wired up for screen readers.
import type { ComponentChildren } from 'preact';
import { useId, useState } from 'preact/hooks';
import { MEMBER_COLOURS } from '../config';
import { MONTHS_LONG, WEEKDAYS_SHORT } from '../core/dates';

export function useForm<T extends object>(initial: T) {
  const [v, setV] = useState<T>(initial);
  const set = <K extends keyof T>(k: K, val: T[K]) => setV(prev => ({ ...prev, [k]: val }));
  return [v, set, setV] as const;
}

const val = (e: Event) => (e.target as HTMLInputElement).value;

interface Base { label: ComponentChildren; hint?: ComponentChildren; error?: string; id?: string }

export function Field({ label, hint, error, id, children }: Base & { children: (id: string) => ComponentChildren }) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div class="field">
      <label for={fid}>{label}</label>
      {children(fid)}
      {hint && <span class="hint">{hint}</span>}
      {error && <span class="err">{error}</span>}
    </div>
  );
}

export function Text({ value, set, type = 'text', placeholder, autoFocus, list, maxLength = 200, inputMode, autoComplete = 'off', ...b }:
  Base & { value: string | undefined; set: (v: string) => void; type?: string; placeholder?: string; autoFocus?: boolean; list?: string; maxLength?: number; inputMode?: 'text' | 'decimal' | 'numeric' | 'email' | 'tel' | 'url' | 'search' | 'none'; autoComplete?: string }) {
  return (
    <Field {...b}>{id => (
      <input id={id} class="input" type={type as 'text'} value={value ?? ''} placeholder={placeholder} data-autofocus={autoFocus ? '' : undefined}
        list={list} maxLength={maxLength} inputMode={inputMode} autocomplete={autoComplete} onInput={e => set(val(e))} />
    )}</Field>
  );
}

export function NumberField({ value, set, min, max, step = 1, placeholder, ...b }:
  Base & { value: number | undefined; set: (v: number | undefined) => void; min?: number; max?: number; step?: number; placeholder?: string }) {
  return (
    <Field {...b}>{id => (
      <input id={id} class="input" type="number" inputMode="decimal" value={value ?? ''} min={min} max={max} step={step} placeholder={placeholder}
        onInput={e => { const s = val(e); set(s === '' ? undefined : Number(s)); }} />
    )}</Field>
  );
}

export function DateField({ value, set, ...b }: Base & { value: string | undefined; set: (v: string | undefined) => void }) {
  return (
    <Field {...b}>{id => (
      <input id={id} class="input" type="date" value={value ?? ''} onInput={e => set(val(e) || undefined)} />
    )}</Field>
  );
}

export function Area({ value, set, rows = 4, placeholder, maxLength = 4000, ...b }:
  Base & { value: string | undefined; set: (v: string) => void; rows?: number; placeholder?: string; maxLength?: number }) {
  return (
    <Field {...b}>{id => (
      <textarea id={id} class="textarea" rows={rows} value={value ?? ''} placeholder={placeholder} maxLength={maxLength} onInput={e => set(val(e))} />
    )}</Field>
  );
}

export function Select<T extends string>({ value, set, options, ...b }:
  Base & { value: T; set: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <Field {...b}>{id => (
      <select id={id} class="select" value={value} onChange={e => set(val(e) as T)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )}</Field>
  );
}

export function Seg<T extends string | number>({ value, set, options, label, block }: { value: T; set: (v: T) => void; options: { value: T; label: string }[]; label: string; block?: boolean }) {
  return (
    <div class={`seg ${block ? 'block' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} class={o.value === value ? 'on' : ''} onClick={() => set(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function WeekdayPicker({ value, set, label, hint, days }: { value: number[]; set: (v: number[]) => void; label: string; hint?: string; days?: number[] }) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter(d => !days || days.includes(d));
  const id = 'wd-' + label.toLowerCase().replace(/[^a-z]+/g, '-');
  return (
    <div class="field">
      <span class="label" id={id}>{label}</span>
      <div class="toggle-chips" role="group" aria-labelledby={id}>
        {order.map(d => {
          const on = value.includes(d);
          return <button key={d} type="button" aria-pressed={on} class={on ? 'on' : ''}
            onClick={() => set(on ? value.filter(x => x !== d) : [...value, d].sort())}>{WEEKDAYS_SHORT[d]}</button>;
        })}
      </div>
      {hint && <span class="hint">{hint}</span>}
    </div>
  );
}

export function Check({ checked, set, children }: { checked: boolean; set: (v: boolean) => void; children: ComponentChildren }) {
  return (
    <label class="check"><input type="checkbox" checked={checked} onChange={e => set((e.target as HTMLInputElement).checked)} /><span>{children}</span></label>
  );
}

export function ColourPicker({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <div class="field">
      <span class="label">Colour</span>
      <div class="swatches" role="radiogroup" aria-label="Colour">
        {MEMBER_COLOURS.map(c => (
          <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} class={c === value ? 'on' : ''} style={{ background: c }} onClick={() => set(c)} />
        ))}
      </div>
    </div>
  );
}

/** Birthday as day + month only (no year is ever stored). */
export function MonthDay({ value, set, label, hint }: { value: string | undefined; set: (v: string | undefined) => void; label: string; hint?: string }) {
  // day and month are kept here until both are picked (the value is only set when it is a whole date)
  const [part, setPart] = useState<[string, string]>(value ? [value.slice(0, 2), value.slice(3, 5)] : ['', '']);
  const [m, d] = value ? [value.slice(0, 2), value.slice(3, 5)] : part;
  const upd = (mm: string, dd: string) => { setPart([mm, dd]); set(mm && dd ? `${mm}-${dd}` : undefined); };
  const days = (mm: string) => (mm === '02' ? 29 : ['04', '06', '09', '11'].includes(mm) ? 30 : 31);
  return (
    <div class="field">
      <span class="label">{label}</span>
      <div class="row2">
        <select class="select" aria-label={`${label}: day`} value={d} onChange={e => upd(m, val(e))}>
          <option value="">Day</option>
          {Array.from({ length: days(m) }, (_, i) => String(i + 1).padStart(2, '0')).map(x => <option key={x} value={x}>{+x}</option>)}
        </select>
        <select class="select" aria-label={`${label}: month`} value={m} onChange={e => upd(val(e), d && +d > days(val(e)) ? '' : d)}>
          <option value="">Month</option>
          {MONTHS_LONG.map((name, i) => { const x = String(i + 1).padStart(2, '0'); return <option key={x} value={x}>{name}</option>; })}
        </select>
      </div>
      {hint && <span class="hint">{hint}</span>}
    </div>
  );
}

export function Errors({ list }: { list: string[] }) {
  if (!list.length) return null;
  return <div class="errors" role="alert">{list.map(e => <div key={e}>{e}</div>)}</div>;
}

/** "a, b, c" ⇄ ['a','b','c'] */
export const splitList = (s: string) => s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
export const joinList = (a: string[] | undefined) => (a ?? []).join(', ');
