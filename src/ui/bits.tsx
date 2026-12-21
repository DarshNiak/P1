// Small display components.
import type { ComponentChildren } from 'preact';
import { initials } from '../core/model/validate';
import { Icon, type IconName } from './icons';

export function Avatar({ name, colour, size }: { name: string; colour: string; size?: 'sm' | 'lg' }) {
  return <span class={`avatar ${size ?? ''}`} style={{ background: colour }} aria-hidden="true">{initials(name)}</span>;
}

export type ChipKind = 'ok' | 'warn' | 'risk' | 'info' | 'bench' | 'accent' | 'muted';
export function Chip({ kind = 'muted', children }: { kind?: ChipKind; children: ComponentChildren }) {
  return <span class={`chip ${kind === 'muted' ? '' : kind}`}>{children}</span>;
}

export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ComponentChildren; action?: ComponentChildren }) {
  return (
    <div class="empty">
      <div class="ico"><Icon name={icon} /></div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Card({ title, action, children, pad = true }: { title?: ComponentChildren; action?: ComponentChildren; children: ComponentChildren; pad?: boolean }) {
  return (
    <section class="card">
      {title && <div class="card-h"><h2>{title}</h2>{action}</div>}
      {pad ? <div class="card-b">{children}</div> : children}
    </section>
  );
}

/** Key/value rows; empty values are skipped in Focus mode and shown as "—" in Full mode. */
export function Details({ rows, showEmpty }: { rows: [string, ComponentChildren][]; showEmpty: boolean }) {
  const shown = rows.filter(([, v]) => showEmpty || (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
  if (!shown.length) return <p class="faint small">Nothing added yet.</p>;
  return (
    <dl class="kv">
      {shown.map(([k, v]) => [<dt key={k + 't'}>{k}</dt>, <dd key={k + 'd'}>{v === undefined || v === '' || v === null ? <span class="faint">—</span> : v}</dd>])}
    </dl>
  );
}
