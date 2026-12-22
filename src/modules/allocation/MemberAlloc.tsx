// One member's allocation and workload (ALC-03 phone view, ALC-09 plan layer, WRK-02 allocation vs actual).
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { basisText, benchWeeks, dataFrom, weekBasis, rollOff, weekAlloc, weekLoad, weeksFrom, type WeekAlloc } from '../../core/calc/alloc';
import { weekStartOf } from '../../core/calc/people';
import type { Allocation, Member } from '../../core/model/types';
import { allocCtx, importBatches, projectName } from '../../app/data';
import { isFull } from '../../app/prefs';
import { app, run, settings, stakeholders } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { AllocationForm, WorkloadForm } from './forms';
import { Cell, layerChip, pct, rangeText, valueText, WeekSheet, weekLabel } from './bits';

/** Ask my manager about a plan: creates a manager open point (ALC-09). */
async function askManager(a: Allocation, m: Member) {
  const mgr = stakeholders().find(s => s.relation === 'manager');
  const title = `Propose ${m.shortName || m.name} for ${projectName(a.projectId)} from ${formatDate(a.start, { year: false })} (${valueText(a)})`;
  await run('Added to the points for your manager', () => app.cmd.create('openPoint', {
    title, owner: mgr ? { kind: 'stakeholder', id: mgr.id } : { kind: 'me' }, audience: 'manager', memberIds: [m.id], priority: 'normal', status: 'open', source: 'self',
  }, 'Added manager point'));
}

export function AllocationBars({ m, weeks }: { m: Member; weeks: string[] }) {
  const ctx = allocCtx();
  const loads = weeks.map(ws => weekLoad(m, ws, ctx));
  const max = Math.max(40, ...loads.map(l => Math.max(l.allocatedHours, l.actualHours ?? 0, l.capacity)));
  return (
    <div>
      <div class="bars" role="img" aria-label="Allocated and actual hours per week">
        {loads.map(l => (
          <div key={l.ws} class="wk" title={`Week of ${weekLabel(l.ws)}: allocated ${l.allocatedHours} h${l.actualHours !== undefined ? `, worked ${l.actualHours} h` : ''}`}>
            <div class="b a" style={{ height: `${(l.allocatedHours / max) * 100}%` }} />
            <div class={`b x ${l.load !== undefined && l.load >= 110 ? 'hot' : ''}`} style={{ height: `${((l.actualHours ?? 0) / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div class="bars-l">{loads.map(l => <span key={l.ws}>{weekLabel(l.ws)}</span>)}</div>
      <p class="faint xs" style={{ margin: '4px 0 0' }}>Light bar: allocated hours · dark bar: hours worked (red from 110% of capacity)</p>
    </div>
  );
}

export function MemberAllocation({ params }: { params: Record<string, string> }) {
  const m = app.repo.find('member', params.id);
  const [sheet, setSheet] = useState<null | 'add' | 'plan' | 'workload' | { edit: Allocation } | { week: WeekAlloc } | { wl: string }>(null);
  const [past, setPast] = useState(false);
  if (!m) return <div class="page"><Card><Empty icon="users" title="Member not found" /></Card></div>;
  const ctx = allocCtx();
  const today = todayISO();
  const ws0 = weekStartOf(today, settings().weekStart);
  const full = isFull();
  const weeks = weeksFrom(addDays(ws0, -7), full ? 13 : 7);
  const mine = ctx.allocations.filter(a => a.memberId === m.id).sort((a, b) => a.start.localeCompare(b.start));
  const current = mine.filter(a => a.end >= today), old = mine.filter(a => a.end < today).reverse();
  const bench = benchWeeks(m, today, ctx, dataFrom(ctx, importBatches().filter(b => !b.undoneAt).map(b => b.window.from)));
  const roll = rollOff(m, today, ctx);
  const now = weekAlloc(m, ws0, ctx);
  const recent = weeksFrom(addDays(ws0, -7 * 7), 8);
  const loads = recent.map(ws => weekLoad(m, ws, ctx)).reverse();

  const row = (a: Allocation) => (
    <li key={a.id} class="item">
      <button class="grow" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => setSheet({ edit: a })}>
        <div class="t">{projectName(a.projectId)}</div><div class="s">{rangeText(a.start, a.end)} · {valueText(a)}{a.role ? ` · ${a.role}` : ''}</div><div class="chips">{layerChip(a)}</div>
      </button>
      {a.layer === 'plan' && <button class="btn sm" onClick={() => askManager(a, m)}>Ask my manager</button>}
    </li>
  );

  return (
    <div class="page">
      <section class="card card-pad">
        <div class="actions">
          <Avatar name={m.name} colour={m.colour} size="lg" />
          <div class="grow"><h1 style={{ margin: 0 }}>{m.name}</h1>
            <div class="chips">
              <Chip kind={now.confirmed < 20 ? 'bench' : now.confirmed > 100 ? 'risk' : 'ok'}>{pct(now.confirmed)} this week</Chip>
              {bench && bench.weeks > 0 && <Chip kind="bench">bench {bench.weeks} wk{bench.since ? ` since ${formatDate(bench.since, { year: false })}` : ''}</Chip>}
              {roll && <Chip kind="warn">rolls off {formatDate(roll.allocation.end, { year: false })}</Chip>}
            </div>
          </div>
          <a class="btn" href={`#/member/${m.id}`}>Profile</a>
        </div>
      </section>

      <Card title="Weeks">
        <div class="grid-wrap">
          <table class="agrid"><thead><tr>{weeks.map(w => <th key={w} class={w === ws0 ? 'now' : ''}>{weekLabel(w)}</th>)}</tr></thead>
            <tbody><tr>{weeks.map(ws => { const w = weekAlloc(m, ws, ctx); return <td key={ws} class={ws === ws0 ? 'now' : ''}><Cell w={w} label={`Week of ${weekLabel(ws)}`} onClick={() => setSheet({ week: w })} /></td>; })}</tr></tbody>
          </table>
        </div>
        {(() => { const b = weekBasis(m, ctx.settings); return (
          <p class="faint xs basis-line" style={{ margin: '8px 0 0' }}>100% = {basisText(b)}. {b.own
            ? <>Change it on <a href={`#/member/${m.id}`}>{m.shortName || m.name}'s profile</a> (Edit → Hours per day; leave it empty to use the team's {ctx.settings.hoursPerDay} h).</>
            : <>Change it in <a href="#/settings">Settings → Team</a>.</>}</p>
        ); })()}
      </Card>

      <Card title="Allocations" action={<div class="actions"><button class="btn sm" onClick={() => setSheet('plan')}><Icon name="plus" />My plan</button><button class="btn sm" onClick={() => setSheet('add')}><Icon name="plus" />Allocation</button></div>}>
        {current.length === 0 ? <p class="muted small">Nothing current or coming. Add a proposal with "My plan" and ask your manager.</p> : <ul class="list">{current.map(row)}</ul>}
        {old.length > 0 && <button class="btn ghost sm" onClick={() => setPast(!past)}>{past ? 'Hide' : 'Show'} past ({old.length})</button>}
        {past && <ul class="list">{old.map(row)}</ul>}
      </Card>

      <Card title="Allocated vs actual" action={<button class="btn sm" onClick={() => setSheet('workload')}><Icon name="plus" />Hours</button>}>
        <AllocationBars m={m} weeks={recent} />
        {full && (
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Week</th><th>Capacity</th><th>Allocated</th><th>Worked</th><th>Gap</th><th>Load</th><th>Stress</th></tr></thead>
            <tbody>{loads.map(l => (
              <tr key={l.ws} onClick={() => setSheet({ wl: l.ws })}>
                <td>{weekLabel(l.ws)}</td><td>{l.capacity} h</td><td>{l.allocatedHours} h</td><td>{l.actualHours !== undefined ? `${l.actualHours} h` : '—'}</td>
                <td>{l.gap !== undefined ? `${l.gap > 0 ? '+' : ''}${l.gap} h` : '—'}</td><td>{l.load !== undefined ? `${l.load}%` : '—'}</td><td>{l.stress ?? '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>

      {sheet === 'add' && <AllocationForm memberId={m.id} onClose={() => setSheet(null)} />}
      {sheet === 'plan' && <AllocationForm memberId={m.id} layer="plan" onClose={() => setSheet(null)} />}
      {sheet === 'workload' && <WorkloadForm memberId={m.id} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'edit' in sheet && <AllocationForm allocation={sheet.edit} memberId={m.id} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'week' in sheet && <WeekSheet m={m} w={sheet.week} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'wl' in sheet && <WorkloadForm memberId={m.id} weekStart={sheet.wl} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Profile card: this week, bench weeks, roll-off, bars. */
export function AllocationSummary({ m }: { m: Member }) {
  const ctx = allocCtx();
  if (!ctx.allocations.some(a => a.memberId === m.id) && !ctx.workloads.some(w => w.memberId === m.id)) {
    return <Card title="Allocation"><p class="muted small">No allocation yet. <a href={`#/allocation/member/${m.id}`}>Add or plan one</a>, or <a href="#/allocation/import/new">import Smartsheet</a>.</p></Card>;
  }
  const today = todayISO();
  const ws0 = weekStartOf(today, settings().weekStart);
  const now = weekAlloc(m, ws0, ctx);
  const bench = benchWeeks(m, today, ctx, dataFrom(ctx, importBatches().filter(b => !b.undoneAt).map(b => b.window.from)));
  const roll = rollOff(m, today, ctx);
  return (
    <Card title="Allocation" action={<a class="btn sm ghost" href={`#/allocation/member/${m.id}`}>Details</a>}>
      <p style={{ margin: 0 }}><strong>{pct(now.confirmed)}</strong> this week{now.parts.length ? `: ${now.parts.filter(p => p.allocation.layer !== 'plan').map(p => p.project?.name ?? '').filter(Boolean).join(', ')}` : ''}
        {bench && bench.weeks > 0 ? ` · bench ${bench.weeks} week${bench.weeks === 1 ? '' : 's'}` : ''}{roll ? ` · rolls off ${formatDate(roll.allocation.end, { year: false })}` : ''}</p>
      <AllocationBars m={m} weeks={weeksFrom(addDays(ws0, -7 * 7), 8)} />
    </Card>
  );
}
