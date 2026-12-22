// Allocation grid (PRD ALC-03, WRK-05): members × weeks, allocation % or actual load, this week's numbers.
import { useState } from 'preact/hooks';
import { addDays, daysBetween, formatDate, todayISO } from '../../core/dates';
import { BENCH_PCT, benchWeeks, dataFrom, rollOff, utilization, weekAlloc, weekLoad, weeksFrom, type WeekAlloc } from '../../core/calc/alloc';
import { weekStartOf } from '../../core/calc/people';
import type { Member } from '../../core/model/types';
import { allocCtx, importBatches } from '../../app/data';
import { isFull } from '../../app/prefs';
import { members, settings } from '../../app/state';
import { Card, Empty } from '../../ui/bits';
import { Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Cell, Legend, WeekSheet, weekLabel } from './bits';
import { AllocationForm } from './forms';

export function AllocationPage() {
  const [view, setView] = useState<'alloc' | 'load'>('alloc');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<{ m: Member; w: WeekAlloc } | null>(null);
  const [adding, setAdding] = useState<{ memberId?: string; start?: string } | null>(null);
  const ctx = allocCtx();
  const today = todayISO();
  const ws0 = weekStartOf(today, settings().weekStart);
  const full = isFull();
  const before = full ? 4 : 1, count = full ? 16 : 6;
  const weeks = weeksFrom(addDays(ws0, 7 * (offset - before)), count);
  const team = members();
  // Short names in the narrow column, unless two people share one.
  const short = (m: typeof team[number]) => m.shortName || m.name.split(/\s+/)[0];
  const label = (m: typeof team[number]) => team.filter(o => short(o) === short(m)).length > 1 ? m.name : short(m);
  const batches = importBatches().filter(b => !b.undoneAt);
  const last = batches[0];
  const from = dataFrom(ctx, batches.map(b => b.window.from));
  const u = utilization(team, ws0, ctx);
  const rolling = team.map(m => ({ m, r: rollOff(m, today, ctx) })).filter(x => x.r);
  const noData = !ctx.allocations.length;

  return (
    <div class="page" style={full ? { maxWidth: 1400 } : undefined}>
      <div class="page-head">
        <div class="grow"><h1>Allocation</h1>
          <p class="muted small">{last ? `Smartsheet imported ${daysBetween(last.at.slice(0, 10), today) === 0 ? 'today' : `${daysBetween(last.at.slice(0, 10), today)} days ago`} · ` : ''}<a href="#/projects">Projects</a> · <a href="#/allocation/scenarios">Scenarios</a>{last ? <> · <a href="#/allocation/import">Import history</a></> : null}</p></div>
        <div class="actions">
          <a class="btn primary" href="#/allocation/manual"><Icon name="edit" />Enter by hand</a>
          <a class="btn" href="#/allocation/import/new"><Icon name="upload" />Import</a>
        </div>
      </div>

      {team.length === 0 ? <Card><Empty icon="users" title="Add your team first" action={<a class="btn" href="#/team">Team</a>} /></Card> : noData ? (
        <Card><Empty icon="grid" title="No allocation yet" action={<div class="actions" style={{ justifyContent: 'center' }}><a class="btn primary" href="#/allocation/manual">Enter by hand</a><a class="btn" href="#/allocation/import/new">Import a file or pasted cells</a></div>}>
          Type in who works on which project, from when to when, at what %. If you can get an Excel or CSV file, or copy the cells from Smartsheet, you can import it instead.
        </Empty></Card>
      ) : (
        <>
          <Card title="This week">
            <div class="stats">
              <div><div class="n">{u.billable}%</div><div class="l">billable utilization</div></div>
              <div><div class="n">{u.allocated}%</div><div class="l">allocated</div></div>
              <div><div class="n">{u.bench.length}</div><div class="l">on bench (&lt; {BENCH_PCT}%)</div></div>
              <div><div class="n">{rolling.length}</div><div class="l">rolling off in 4 weeks</div></div>
            </div>
            {(u.bench.length > 0 || rolling.length > 0) && (
              <ul class="list">
                {u.bench.map(m => { const b = benchWeeks(m, today, ctx, from); return (
                  <li key={m.id}><a class="row" href={`#/allocation/member/${m.id}`}><div class="grow"><div class="t">{m.name}</div><div class="s">on bench{b && b.weeks > 1 ? ` for ${b.weeks} weeks` : ''}</div></div><Icon name="chevron-right" class="chev" /></a></li>
                ); })}
                {rolling.map(({ m, r }) => (
                  <li key={m.id + 'r'}><a class="row" href={`#/allocation/member/${m.id}`}><div class="grow"><div class="t">{m.name}</div><div class="s">{r!.project?.name ?? 'Project'} ends {formatDate(r!.allocation.end, { year: false })}, nothing confirmed after</div></div><Icon name="chevron-right" class="chev" /></a></li>
                ))}
              </ul>
            )}
          </Card>

          <section class="card">
            <div class="card-pad actions" style={{ paddingBottom: 0 }}>
              <Seg label="Show" value={view} set={setView} options={[{ value: 'alloc', label: 'Allocation' }, { value: 'load', label: 'Actual load' }]} />
              <span class="spacer" />
              <button class="icon-btn" aria-label="Earlier weeks" onClick={() => setOffset(offset - 4)}><Icon name="chevron-left" /></button>
              {offset !== 0 && <button class="btn sm ghost" onClick={() => setOffset(0)}>Now</button>}
              <button class="icon-btn" aria-label="Later weeks" onClick={() => setOffset(offset + 4)}><Icon name="chevron-right" /></button>
            </div>
            <div class="grid-wrap card-pad">
              <table class="agrid" aria-label={view === 'alloc' ? 'Allocation by week' : 'Actual load by week'}>
                <thead><tr><th class="who">Week of</th>{weeks.map(w => <th key={w} class={w === ws0 ? 'now' : ''} scope="col">{weekLabel(w)}</th>)}</tr></thead>
                <tbody>
                  {team.map(m => (
                    <tr key={m.id}>
                      <th class="who" scope="row"><a href={`#/allocation/member/${m.id}`} title={m.name}>{label(m)}</a></th>
                      {weeks.map(ws => {
                        if (view === 'load') {
                          const l = weekLoad(m, ws, ctx);
                          const cls = l.load === undefined ? 'none' : l.load >= 110 ? 'over' : l.load >= 80 ? 'full' : l.load >= 50 ? 'partial' : 'bench';
                          return <td key={ws} class={ws === ws0 ? 'now' : ''}><span class={`cell ${cls}`} style={{ cursor: 'default' }} title={l.actualHours !== undefined ? `${l.actualHours} h of ${l.capacity} h` : undefined}>{l.load !== undefined ? `${l.load}%` : '·'}</span></td>;
                        }
                        const w = weekAlloc(m, ws, ctx);
                        // an empty week opens "add allocation" for that person and week
                        return <td key={ws} class={ws === ws0 ? 'now' : ''}><Cell w={w} label={`${m.name}, week of ${weekLabel(ws)}`} onClick={() => w.parts.length ? setOpen({ m, w }) : setAdding({ memberId: m.id, start: ws })} /></td>;
                      })}
                    </tr>
                  ))}
                </tbody>
                {view === 'alloc' && (
                  <tfoot><tr><td class="who">Bench</td>{weeks.map(ws => <td key={ws} class={ws === ws0 ? 'now' : ''}>{utilization(team, ws, ctx).bench.length}</td>)}</tr></tfoot>
                )}
              </table>
            </div>
            <div class="card-pad" style={{ paddingTop: 0 }}>{view === 'alloc' ? <Legend /> : <p class="faint xs" style={{ margin: 0 }}>Load = hours worked ÷ capacity, or from "how full was the plate" (1–5) in 1:1s. Add hours on each person's page.</p>}</div>
          </section>
        </>
      )}
      {open && <WeekSheet m={open.m} w={open.w} onClose={() => setOpen(null)} onAdd={() => { setAdding({ memberId: open.m.id, start: open.w.ws }); setOpen(null); }} />}
      {adding && <AllocationForm memberId={adding.memberId} start={adding.start} onClose={() => setAdding(null)} />}
    </div>
  );
}

/** Today card (TOD-01): this week's allocation numbers. */
export function AllocationToday() {
  const ctx = allocCtx();
  const team = members();
  if (!team.length || !ctx.allocations.length) return null;
  const today = todayISO();
  const ws0 = weekStartOf(today, settings().weekStart);
  const u = utilization(team, ws0, ctx);
  const from = dataFrom(ctx, importBatches().filter(b => !b.undoneAt).map(b => b.window.from));
  const rolling = team.map(m => ({ m, r: rollOff(m, today, ctx) })).filter(x => x.r);
  return (
    <Card title="Allocation this week" action={<a class="btn sm ghost" href="#/allocation">Grid</a>}>
      <div class="stats">
        <div><div class="n">{u.billable}%</div><div class="l">billable</div></div>
        <div><div class="n">{u.bench.length}</div><div class="l">on bench</div></div>
        <div><div class="n">{rolling.length}</div><div class="l">rolling off</div></div>
      </div>
      {u.bench.length > 0 && <p class="small" style={{ margin: 0 }}>Bench: {u.bench.map(m => { const b = benchWeeks(m, today, ctx, from); return `${m.shortName || m.name}${b && b.weeks > 1 ? ` (${b.weeks} wk)` : ''}`; }).join(', ')}</p>}
      {rolling.map(({ m, r }) => <p key={m.id} class="small" style={{ margin: 0 }}>{m.shortName || m.name}: {r!.project?.name} ends {formatDate(r!.allocation.end, { year: false })}</p>)}
    </Card>
  );
}

