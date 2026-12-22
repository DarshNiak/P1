// Shared pieces of the allocation screens: the coloured % cell, labels, the week breakdown sheet.
import { addDays, formatDate } from '../../core/dates';
import { band, basisText, weekBasis, type WeekAlloc } from '../../core/calc/alloc';
import { settings } from '../../app/state';
import { LAYER_LABELS, PROJECT_KIND_LABELS, type Allocation, type Member } from '../../core/model/types';
import { projectName } from '../../app/data';
import { Chip } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';

export const pct = (n: number) => `${Math.round(n)}%`;
export const valueText = (a: { percent?: number; hoursPerWeek?: number }) => (a.percent !== undefined ? pct(a.percent) : `${a.hoursPerWeek} h/wk`);
export const rangeText = (start: string, end: string) => `${formatDate(start, { year: false })} – ${formatDate(end, { year: start.slice(0, 4) !== end.slice(0, 4) })}`;
export const weekLabel = (ws: string) => formatDate(ws, { year: false });

export function Cell({ w, onClick, label }: { w: WeekAlloc; onClick?: () => void; label: string }) {
  const has = w.parts.length > 0;
  const shown = w.confirmed || (w.plan && !w.tentative ? 0 : w.tentative);
  const cls = !has ? 'none' : w.confirmed ? band(w.confirmed) : 'none';
  const plan = w.plan > 0;
  return (
    <button type="button" class={`cell ${cls} ${plan ? 'plan' : ''}`} onClick={onClick} aria-label={`${label}: ${pct(w.confirmed)} allocated${w.tentative ? `, ${pct(w.tentative)} tentative` : ''}${plan ? `, ${pct(w.plan)} in my plan` : ''}`}>
      {has ? (w.confirmed ? pct(w.confirmed) : shown ? `(${pct(shown)})` : plan ? pct(w.plan) : '0%') : '·'}
      {w.tentative > 0 && w.confirmed > 0 && <sup>+</sup>}
    </button>
  );
}

export function Legend() {
  return (
    <div class="legend" aria-label="Legend">
      <span><span class="cell bench">0</span> bench &lt; 20%</span>
      <span><span class="cell partial">50</span> partial</span>
      <span><span class="cell full">100</span> full</span>
      <span><span class="cell over">120</span> over 100%</span>
      <span><span class="cell none plan">40</span> my plan</span>
      <span>(…) tentative only · + tentative on top</span>
    </div>
  );
}

export function layerChip(a: Allocation) {
  return <>
    {a.layer !== 'smartsheet' && <Chip kind={a.layer === 'plan' ? 'accent' : 'info'}>{LAYER_LABELS[a.layer]}</Chip>}
    {a.confidence === 'tentative' && <Chip kind="warn">tentative</Chip>}
  </>;
}

export function WeekSheet({ m, w, onClose, onAdd }: { m: Member; w: WeekAlloc; onClose: () => void; onAdd?: () => void }) {
  return (
    <Sheet title={`${m.shortName || m.name} · week of ${weekLabel(w.ws)}`} onClose={onClose}
      footer={<><a class="btn" href={`#/allocation/member/${m.id}`} onClick={onClose}>All of {m.shortName || m.name}'s allocation</a><span class="spacer" />{onAdd && <button class="btn" onClick={onAdd}>Add</button>}<button class="btn primary" onClick={onClose}>Close</button></>}>
      <p class="muted small" style={{ margin: 0 }}>{formatDate(w.ws, { weekday: true })} – {formatDate(addDays(w.ws, 6), { weekday: true })} · capacity {w.capacity} h</p>
      {w.parts.length === 0 ? <p class="muted">Nothing allocated this week.</p> : (
        <ul class="list">
          {w.parts.map(p => (
            <li key={p.allocation.id} class="item">
              <div class="grow">
                <div class="t">{p.project?.name ?? projectName(p.allocation.projectId)}</div>
                <div class="s">{rangeText(p.allocation.start, p.allocation.end)} · {valueText(p.allocation)}{p.project ? ` · ${PROJECT_KIND_LABELS[p.project.kind]}` : ''}{p.allocation.role ? ` · ${p.allocation.role}` : ''}</div>
                <div class="chips">{layerChip(p.allocation)}</div>
              </div>
              <strong>{pct(p.pct)}</strong>
            </li>
          ))}
        </ul>
      )}
      <p class="faint xs" style={{ margin: 0 }}>100% = a normal week of {basisText(weekBasis(m, settings()))}.</p>
      <p class="small" style={{ margin: 0 }}>Confirmed {pct(w.confirmed)}{w.tentative ? ` · tentative ${pct(w.tentative)}` : ''}{w.plan ? ` · my plan ${pct(w.plan)}` : ''}</p>
    </Sheet>
  );
}
