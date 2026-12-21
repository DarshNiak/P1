// Pickers used by the quick sheets: members (single or several), a 1–5 scale, chips.
import type { Member } from '../core/model/types';
import { Avatar } from './bits';

export function MemberPicker({ label, value, set, list, multi = false }: {
  label: string; value: string[]; set: (v: string[]) => void; list: Member[]; multi?: boolean;
}) {
  return (
    <div class="field">
      <span class="label">{label}</span>
      <div class="member-pick" role={multi ? 'group' : 'radiogroup'} aria-label={label}>
        {list.map(m => {
          const on = value.includes(m.id);
          return (
            <button key={m.id} type="button" role={multi ? undefined : 'radio'} aria-pressed={multi ? on : undefined} aria-checked={multi ? undefined : on}
              class={on ? 'on' : ''} onClick={() => set(multi ? (on ? value.filter(x => x !== m.id) : [...value, m.id]) : [m.id])}>
              <Avatar name={m.name} colour={m.colour} size="sm" /><span>{m.isMe ? 'Me' : m.shortName || m.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Scale({ label, value, set, labels, hint }: {
  label: string; value: number | undefined; set: (v: number | undefined) => void; labels?: string[]; hint?: [string, string];
}) {
  return (
    <div class="scale">
      <span class="label">{label}</span>
      <div class="scale-b" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${label}: ${n}`} class={value === n ? 'on' : ''}
            onClick={() => set(value === n ? undefined : n)}>{labels?.[n - 1] ?? n}</button>
        ))}
      </div>
      {hint && <div class="scale-h faint xs"><span>{hint[0]}</span><span>{hint[1]}</span></div>}
    </div>
  );
}
