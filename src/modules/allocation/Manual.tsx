// Allocation by hand (when there is no Smartsheet export): everyone's current and upcoming allocations on one
// page, with add (one or several people), edit, extend by 4 weeks and end. Imports and hand entries live side by side.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { weekAlloc } from '../../core/calc/alloc';
import { weekStartOf } from '../../core/calc/people';
import type { Allocation, Member } from '../../core/model/types';
import { allocCtx, projectName } from '../../app/data';
import { app, members, run, settings } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { AllocationForm } from './forms';
import { layerChip, pct, rangeText, valueText } from './bits';

const EXTEND_DAYS = 28;

function extend(a: Allocation) {
  const end = addDays(a.end < todayISO() ? todayISO() : a.end, EXTEND_DAYS);
  return run(`Extended to ${formatDate(end, { year: false })}`, () => app.cmd.update('allocation', a.id, { end }, `Extended ${projectName(a.projectId)} to ${formatDate(end)}`));
}
/** End today (or delete it when it has not started yet). */
function endNow(a: Allocation) {
  const today = todayISO();
  if (a.start > today) return run('Removed allocation', () => app.cmd.remove('allocation', a.id, `Removed ${projectName(a.projectId)}`));
  return run(`Ends today`, () => app.cmd.update('allocation', a.id, { end: today }, `Ended ${projectName(a.projectId)} today`));
}

export function ManualPage() {
  const [form, setForm] = useState<{ allocation?: Allocation; memberId?: string } | null>(null);
  const [past, setPast] = useState(false);
  const team = members();
  const today = todayISO();
  const ctx = allocCtx();
  const ws0 = weekStartOf(today, settings().weekStart);
  if (!team.length) return <div class="page"><Card><Empty icon="users" title="Add your team first" action={<a class="btn" href="#/team">Team</a>} /></Card></div>;
  const recentEnd = addDays(today, -30);

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Enter allocation</h1>
          <p class="muted small">Type in who works on what, from when to when. Extend or end it as things change. <a href="#/allocation/import/new">Import</a> stays available if you get an export.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setForm({})}><Icon name="plus" />Add allocation</button></div>
      </div>
      {team.map(m => <MemberBlock key={m.id} m={m} list={ctx.allocations.filter(a => a.memberId === m.id && a.layer !== 'plan' && (past ? a.end >= recentEnd : a.end >= today))}
        now={weekAlloc(m, ws0, ctx).confirmed} onAdd={() => setForm({ memberId: m.id })} onEdit={a => setForm({ allocation: a })} />)}
      <div class="actions">
        <button class="btn sm ghost" onClick={() => setPast(!past)}>{past ? 'Hide ended' : 'Show ended in the last 30 days'}</button>
        <span class="spacer" /><a class="btn sm ghost" href="#/projects">Projects</a><a class="btn sm ghost" href="#/allocation">Grid</a>
      </div>
      {form && <AllocationForm allocation={form.allocation} memberId={form.memberId} onClose={() => setForm(null)} />}
    </div>
  );
}

function MemberBlock({ m, list, now, onAdd, onEdit }: { m: Member; list: Allocation[]; now: number; onAdd: () => void; onEdit: (a: Allocation) => void }) {
  const today = todayISO();
  const sorted = list.slice().sort((a, b) => a.start.localeCompare(b.start));
  return (
    <section class="card">
      <div class="card-h">
        <Avatar name={m.name} colour={m.colour} size="sm" />
        <h2><a href={`#/allocation/member/${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{m.name}</a></h2>
        <Chip kind={now < 20 ? 'bench' : now > 100 ? 'risk' : 'ok'}>{pct(now)} this week</Chip>
        <button class="btn sm" aria-label={`Add allocation for ${m.name}`} onClick={onAdd}><Icon name="plus" />Add</button>
      </div>
      <div class="card-b" style={{ paddingTop: '4px' }}>
        {sorted.length === 0 ? <p class="muted small" style={{ margin: 0 }}>Nothing allocated from today.</p> : (
          <ul class="list">
            {sorted.map(a => (
              <li key={a.id} class="item manual-row">
                <button class="grow plain" aria-label={`Edit ${projectName(a.projectId)} for ${m.name}`} onClick={() => onEdit(a)}>
                  <div class="t">{projectName(a.projectId)} · {valueText(a)}</div>
                  <div class="s">{rangeText(a.start, a.end)}{a.end < today ? ' · ended' : a.start > today ? ' · upcoming' : ''}{a.role ? ` · ${a.role}` : ''}</div>
                  <div class="chips">{layerChip(a)}</div>
                </button>
                <div class="actions">
                  <button class="btn sm ghost" aria-label={`Extend ${projectName(a.projectId)} for ${m.name} by 4 weeks`} onClick={() => extend(a)}>+4 wk</button>
                  {a.end >= today && <button class="btn sm ghost" aria-label={`End ${projectName(a.projectId)} for ${m.name}`} onClick={() => endNow(a)}>End</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
