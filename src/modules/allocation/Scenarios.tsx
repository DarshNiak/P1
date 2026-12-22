// What-if scenarios (PRD ALC-10): "If B starts on Project X in March". A scenario takes the current plan, adds and
// removes assignments, and is compared with the plan as it is. Nothing real changes until you apply it.
import { useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { weekStartOf } from '../../core/calc/people';
import { compare, HORIZON, OVER_PCT, planApply, planDelete, scenarioChanges, scenarioCtx, type WeekStats } from '../../core/calc/scenario';
import { allocationPct, BENCH_PCT } from '../../core/calc/alloc';
import type { Allocation, Scenario } from '../../core/model/types';
import { allocCtx, memberById, projectName, realAllocations } from '../../app/data';
import { isFull } from '../../app/prefs';
import { go } from '../../app/router';
import { app, members, run, settings } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, Errors, Select, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { AllocationForm } from './forms';

const allScenarios = () => app.repo.list('scenario').slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.updatedAt.localeCompare(a.updatedAt));
const who = (id: string) => { const m = memberById(id); return m ? m.shortName || m.name : 'someone'; };
const amount = (a: Allocation) => a.percent !== undefined ? `${a.percent}%` : `${a.hoursPerWeek} h/week`;
const range = (a: Allocation) => `${formatDate(a.start, { year: false })} – ${formatDate(a.end, { year: false })}`;
const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function ScenariosPage() {
  const [form, setForm] = useState<Scenario | 'new' | null>(location.hash.endsWith('/new') ? 'new' : null);
  const list = allScenarios();
  const all = app.repo.list('allocation');
  return (
    <div class="page narrow">
      <div class="page-head">
        <div class="grow"><h1>Scenarios</h1><p class="muted small">Try a change to the plan ("If B starts on the new project in March") and see utilization and bench before and after. Nothing real changes until you apply it.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setForm('new')}><Icon name="plus" />Scenario</button></div>
      </div>
      {list.length === 0 ? <Card><Empty icon="layers" title="No scenario yet" action={<button class="btn primary" onClick={() => setForm('new')}>Start a scenario</button>}>
        A scenario starts from today's plan. Add assignments, take some away or change them, and compare.</Empty></Card> : (
        <Card>
          <ul class="list">{list.map(s => {
            const c = scenarioChanges(s, all);
            return (
              <li key={s.id}><a class="row" href={`#/allocation/scenarios/${s.id}`}>
                <Icon name="layers" />
                <div class="grow"><div class="t">{s.name}</div>
                  <div class="s">{s.status === 'applied' ? `applied ${s.appliedOn ? formatDate(s.appliedOn, { year: false }) : ''}` : `${c.added.length} added · ${c.hidden.length} taken away`}{s.note ? ` · ${s.note.split('\n')[0]}` : ''}</div></div>
                {s.status === 'applied' && <Chip kind="ok">applied</Chip>}
                <Icon name="chevron-right" class="chev" />
              </a></li>
            );
          })}</ul>
        </Card>
      )}
      {form && <ScenarioForm scenario={form === 'new' ? undefined : form} onClose={(id?: string) => { setForm(null); if (id) go(`/allocation/scenarios/${id}`); }} />}
    </div>
  );
}

function ScenarioForm({ scenario, onClose }: { scenario?: Scenario; onClose: (id?: string) => void }) {
  const [name, setName] = useState(scenario?.name ?? '');
  const [note, setNote] = useState(scenario?.note ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = scenario
      ? await run('Saved scenario', () => app.cmd.update('scenario', scenario.id, { name, note }, 'Saved scenario'))
      : await run('Scenario started', () => app.cmd.create('scenario', { name, note, hiddenIds: [], status: 'open' }, 'Scenario started'));
    if (res.ok) onClose(scenario ? undefined : res.value.id); else setProblems(res.problems);
  };
  return (
    <Sheet title={scenario ? 'Scenario' : 'New scenario'} onClose={() => onClose()} footer={<><span class="spacer" /><button type="button" class="btn" onClick={() => onClose()}>Cancel</button><button type="submit" form="scen-form" class="btn primary">Save</button></>}>
      <form id="scen-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Name" value={name} set={setName} autoFocus placeholder="e.g. If B starts on Contoso in March" />
        <Area label="Note (optional)" rows={2} value={note} set={setNote} />
      </form>
    </Sheet>
  );
}

type Edit = { mode: 'add' } | { mode: 'edit'; a: Allocation } | { mode: 'change'; a: Allocation } | { mode: 'rename' } | null;

export function ScenarioPage({ params }: { params: Record<string, string> }) {
  const s = app.repo.find('scenario', params.id);
  const [edit, setEdit] = useState<Edit>(null);
  const [pick, setPick] = useState('');
  if (!s) return <div class="page"><Card><Empty icon="layers" title="This scenario no longer exists" action={<a class="btn" href="#/allocation/scenarios">All scenarios</a>} /></Card></div>;
  const today = todayISO();
  const st = settings();
  const ws0 = weekStartOf(today, st.weekStart);
  const team = members();
  const base = allocCtx();
  const all = app.repo.list('allocation');
  const what = scenarioCtx(base, s, all);
  const cmp = compare(team, ws0, base, what, HORIZON);
  const { added, hidden } = scenarioChanges(s, all);
  const open = s.status === 'open';
  const full = isFull();
  const real = realAllocations().filter(a => a.end >= ws0 && !s.hiddenIds.includes(a.id) && a.layer !== 'plan' && (!pick || a.memberId === pick))
    .sort((a, b) => who(a.memberId).localeCompare(who(b.memberId)) || a.start.localeCompare(b.start));

  const setHidden = (ids: string[], label: string) => run(label, () => app.cmd.update('scenario', s.id, { hiddenIds: ids }, label));
  const apply = async () => {
    if (!await confirmDialog({ title: `Apply "${s.name}" to the plan?`, confirm: 'Apply', body: <><p>{hidden.length} assignment{hidden.length === 1 ? '' : 's'} will be removed and {added.length} added to your real plan, as allocations you entered by hand.</p><p>A later Smartsheet import can change them again. You can undo right after.</p></> })) return;
    const res = await run('Scenario applied', () => app.cmd.apply('Scenario applied', planApply(s, all, today)));
    if (res.ok) go('/allocation');
  };
  const del = async () => {
    if (!await confirmDialog({ title: 'Delete this scenario?', confirm: 'Delete', danger: true, body: <p>Its assignments go with it. Your real plan is not touched. You can undo right after.</p> })) return;
    const res = await run('Scenario deleted', () => app.cmd.apply('Scenario deleted', planDelete(s, all)));
    if (res.ok) go('/allocation/scenarios');
  };

  return (
    <div class="page" style={full ? { maxWidth: 1200 } : undefined}>
      <div class="page-head">
        <div class="grow"><h1>{s.name}</h1><p class="muted small">{open ? `What if… compared with today's plan over the next ${HORIZON} weeks.` : `Applied ${s.appliedOn ? formatDate(s.appliedOn) : ''}: its changes are now in the real plan.`}{s.note ? ` ${s.note}` : ''}</p></div>
        <div class="actions">
          <button class="btn" onClick={() => setEdit({ mode: 'rename' })}><Icon name="edit" />Rename</button>
          {open && <button class="btn primary" disabled={!added.length && !hidden.length} onClick={apply}><Icon name="check" />Apply to plan</button>}
          <button class="btn ghost danger" onClick={del}><Icon name="trash" />Delete</button>
        </div>
      </div>

      {open && <>
        <Card title="Effect">
          <div class="stats scen-stats">
            <Tile label="billable utilization" unit="%" now={cmp.now.billable} what={cmp.what.billable} good="up" />
            <Tile label="allocated" unit="%" now={cmp.now.allocated} what={cmp.what.allocated} good="up" />
            <Tile label={`on bench (< ${BENCH_PCT}%), per week`} now={cmp.now.bench} what={cmp.what.bench} good="down" />
            <Tile label={`over ${OVER_PCT}%, per week`} now={cmp.now.over} what={cmp.what.over} good="down" />
          </div>
          <p class="faint xs">Averages over {HORIZON} weeks from {formatDate(ws0, { year: false })}. Tentative work counts for overload, not for bench.</p>
        </Card>

        <div class="grid2">
          <Card title="Changes in this scenario" action={<button class="btn sm primary" onClick={() => setEdit({ mode: 'add' })}><Icon name="plus" />Add</button>}>
            {!added.length && !hidden.length ? <p class="muted small">No change yet. Add an assignment, or change or take away one from the list below.</p> : (
              <ul class="list">
                {added.map(a => (
                  <li key={a.id} class="item"><Chip kind="ok">added</Chip><div class="grow"><button class="link" onClick={() => setEdit({ mode: 'edit', a })}>{who(a.memberId)} on {projectName(a.projectId)}</button>
                    <div class="s">{range(a)} · {amount(a)}{a.confidence === 'tentative' ? ' · tentative' : ''}</div></div></li>
                ))}
                {hidden.map(a => (
                  <li key={a.id} class="item"><Chip kind="risk">taken away</Chip><div class="grow"><div class="t">{who(a.memberId)} on {projectName(a.projectId)}</div><div class="s">{range(a)} · {amount(a)}</div></div>
                    <button class="btn sm ghost" onClick={() => setHidden(s.hiddenIds.filter(x => x !== a.id), 'Brought back')} aria-label={`Bring back ${who(a.memberId)} on ${projectName(a.projectId)}`}>Bring back</button></li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Per person" >
            <table class="scen-people"><thead><tr><th scope="col">Person</th><th scope="col">Avg now</th><th scope="col">Scenario</th><th scope="col">Bench weeks</th></tr></thead>
              <tbody>{cmp.people.map(p => (
                <tr key={p.member.id} class={p.now !== p.what || p.benchNow !== p.benchWhat ? 'changed' : ''}>
                  <th scope="row">{p.member.shortName || p.member.name}</th><td>{p.now}%</td>
                  <td>{p.what}%{p.what !== p.now ? <span class={p.what > OVER_PCT ? 'neg' : 'faint'}> ({sign(p.what - p.now)})</span> : null}</td>
                  <td>{p.benchNow}{p.benchWhat !== p.benchNow ? ` → ${p.benchWhat}` : ''}</td>
                </tr>
              ))}</tbody></table>
          </Card>
        </div>

        <Card title="Week by week">
          <div class="scroll-x">
            <table class="scen-weeks">
              <thead><tr><th scope="col">Week of</th>{cmp.weeks.map(w => <th scope="col" key={w.ws}>{formatDate(w.ws, { year: false })}</th>)}</tr></thead>
              <tbody>
                <WeekRow label="Billable % now" rows={cmp.weeks.map(w => w.now)} k="billable" />
                <WeekRow label="Billable % scenario" rows={cmp.weeks.map(w => w.what)} k="billable" base={cmp.weeks.map(w => w.now)} good="up" />
                <WeekRow label="On bench now" rows={cmp.weeks.map(w => w.now)} k="bench" />
                <WeekRow label="On bench scenario" rows={cmp.weeks.map(w => w.what)} k="bench" base={cmp.weeks.map(w => w.now)} good="down" />
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Today's plan: change or take away">
          <Select label="Person" value={pick} set={setPick} options={[{ value: '', label: 'Everyone' }, ...team.map(m => ({ value: m.id, label: m.name }))]} />
          {real.length === 0 ? <p class="muted small">No current or future assignment{pick ? ' for this person' : ''}.</p> : (
            <ul class="list">{real.map(a => {
              const m = memberById(a.memberId);
              return (
                <li key={a.id} class="item"><div class="grow"><div class="t">{who(a.memberId)} on {projectName(a.projectId)}</div>
                  <div class="s">{range(a)} · {amount(a)}{m && a.hoursPerWeek !== undefined ? ` (${allocationPct(a, m, st)}%)` : ''}{a.confidence === 'tentative' ? ' · tentative' : ''}</div></div>
                  <div class="actions">
                    <button class="btn sm" onClick={() => setEdit({ mode: 'change', a })} aria-label={`Change ${who(a.memberId)} on ${projectName(a.projectId)}`}>Change</button>
                    <button class="btn sm ghost" onClick={() => setHidden([...s.hiddenIds, a.id], 'Taken away in the scenario')} aria-label={`Take away ${who(a.memberId)} on ${projectName(a.projectId)}`}>Take away</button>
                  </div></li>
              );
            })}</ul>
          )}
        </Card>
      </>}

      {edit?.mode === 'rename' && <ScenarioForm scenario={s} onClose={() => setEdit(null)} />}
      {edit?.mode === 'add' && <AllocationForm scenarioId={s.id} onClose={() => setEdit(null)} />}
      {edit?.mode === 'edit' && <AllocationForm allocation={edit.a} onClose={() => setEdit(null)} />}
      {edit?.mode === 'change' && <AllocationForm scenarioId={s.id} replaces={edit.a} memberId={edit.a.memberId} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Tile({ label, now, what, unit = '', good }: { label: string; now: number; what: number; unit?: string; good: 'up' | 'down' }) {
  const d = Math.round((what - now) * 10) / 10;
  const better = good === 'up' ? d > 0 : d < 0;
  return (
    <div>
      <div class="n">{what}{unit}{d !== 0 && <span class={`delta ${better ? 'pos' : 'neg'}`}> {sign(d)}{unit}</span>}</div>
      <div class="l">{label} · now {now}{unit}</div>
    </div>
  );
}

function WeekRow({ label, rows, k, base, good }: { label: string; rows: WeekStats[]; k: keyof WeekStats; base?: WeekStats[]; good?: 'up' | 'down' }) {
  return (
    <tr class={base ? 'scen' : ''}><th scope="row">{label}</th>{rows.map((r, i) => {
      const d = base ? r[k] - base[i][k] : 0;
      const cls = !d ? '' : (good === 'up' ? d > 0 : d < 0) ? 'pos' : 'neg';
      return <td key={i} class={cls}>{r[k]}</td>;
    })}</tr>
  );
}
