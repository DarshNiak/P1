// Path ahead (PRD §6.16): the year plan (team objectives), the roadmap and forecasts, with AI forecasts next to them (FWD-04).
import { useEffect, useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { latestImport } from '../../core/ai/insights';
import { activeGoals, type GrowthCtx } from '../../core/calc/goals';
import { paths } from '../../core/calc/learning';
import { weekStartOf } from '../../core/calc/people';
import { benchForecast, goalProjection, objectivePack, objectiveView, roadmap, staffingForecast, type ObjectiveView, type RoadKind } from '../../core/calc/plan';
import { TEAM_METRIC_LABELS, type Member, type Objective, type TeamKeyResult, type TeamMetric } from '../../core/model/types';
import { allSkills, growthCtx, memberById, shortName, teamData } from '../../app/data';
import { go, replace } from '../../app/router';
import { app, me, members, run } from '../../app/state';
import { isFull } from '../../app/prefs';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, Errors, NumberField, Seg, Select, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { Spark } from '../reports/ReportPage';

type Tab = 'year' | 'roadmap' | 'forecasts';
const TAB_PATH: Record<Tab, string> = { year: '/plan', roadmap: '/plan/roadmap', forecasts: '/plan/forecasts' };

export function PlanPage() {
  const path = location.hash.replace(/^#/, '');
  const tab: Tab = path.startsWith('/plan/roadmap') ? 'roadmap' : path.startsWith('/plan/forecasts') ? 'forecasts' : 'year';
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Path ahead</h1><p class="muted small">Where the team is going this year, and what the data says will happen next.</p></div>
        <div class="actions"><a class="btn" href="#/ai"><Icon name="bulb" />AI Exchange</a></div>
      </div>
      <Seg label="View" value={tab} set={t => go(TAB_PATH[t])} options={[{ value: 'year', label: 'Year plan' }, { value: 'roadmap', label: 'Roadmap' }, { value: 'forecasts', label: 'Forecasts' }]} />
      {tab === 'year' ? <YearPlan /> : tab === 'roadmap' ? <Roadmap /> : <Forecasts />}
    </div>
  );
}

// ---------------- year plan
export const allObjectives = () => app.repo.list('objective').slice().sort((a, b) => b.year - a.year || (a.code ?? 'Z').localeCompare(b.code ?? 'Z') || a.createdAt.localeCompare(b.createdAt));
const fmt = (v: number | undefined, kr: TeamKeyResult) => v === undefined ? '—' : `${v}${/%|util|compliance|share/.test(kr.metric) ? '%' : ''}`;

function YearPlan() {
  const year = Number(todayISO().slice(0, 4));
  const [sheet, setSheet] = useState<null | 'new' | Objective>(null);
  const d = teamData();
  const list = allObjectives().filter(o => o.status !== 'dropped');
  const loadPack = async () => {
    const cap = allSkills().find(s => s.name === 'CAP (Node.js)');
    const pack = objectivePack(year, cap?.id, members().length || 5);
    await run(`Added ${pack.length} team objectives`, () => app.cmd.apply(`Added ${pack.length} team objectives`, pack.map((o, i) => ({ id: `obj-${year}-${o.code ?? i}`, type: 'objective' as const, next: o as unknown as Record<string, unknown> }))));
  };
  return (
    <>
      <div class="actions" style={{ margin: '12px 0' }}>
        <button class="btn primary" onClick={() => setSheet('new')}><Icon name="plus" />Objective</button>
        {!list.length && <button class="btn" onClick={loadPack}>Load the {year} team objectives</button>}
      </div>
      {!list.length ? (
        <Card><Empty icon="target" title="No team objectives yet">Team objectives are your year plan: each has key results the app reads from your data (bench, CAP skills, wins, certifications, timesheets, load, reports sent). Load the suggested {year} set and edit it, or add your own.</Empty></Card>
      ) : list.map(o => <ObjectiveCard key={o.id} v={objectiveView(o, d)} onEdit={() => setSheet(o)} />)}
      {sheet && <ObjectiveForm o={sheet === 'new' ? undefined : sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

function ObjectiveCard({ v, onEdit }: { v: ObjectiveView; onEdit: () => void }) {
  const o = v.o;
  return (
    <Card title={<>{o.code ? <span class="faint">{o.code} · </span> : null}{o.title}</>} action={<button class="btn sm ghost" onClick={onEdit} aria-label={`Edit ${o.title}`}><Icon name="edit" /></button>}>
      {o.why && <p class="muted small">{o.why}</p>}
      <ul class="kr-list">
        {v.krs.map(k => (
          <li key={k.kr.id}>
            <div class="kr-top">
              <span class="grow">{k.kr.label || TEAM_METRIC_LABELS[k.kr.metric]}</span>
              <strong>{fmt(k.value, k.kr)}</strong><span class="faint"> / target {k.kr.direction === 'down' ? '≤' : '≥'} {fmt(k.kr.target, k.kr)}</span>
              {k.met ? <Chip kind="ok">met</Chip> : k.value === undefined ? <Chip>no data yet</Chip> : null}
            </div>
            <div class="bar" role="progressbar" aria-valuenow={k.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${k.kr.label}: ${k.pct}%`}><span style={{ width: `${k.pct}%` }} /></div>
            {k.trend.filter(t => t.value !== undefined).length >= 2 && (
              <div class="faint xs kr-trend">By month: <Spark values={k.trend.map(t => t.value ?? 0)} labels={k.trend.map(t => t.month.slice(0, 7))} label={k.kr.label} /> {k.trend.map(t => fmt(t.value, k.kr)).join(' · ')}</div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const METRICS = Object.keys(TEAM_METRIC_LABELS) as TeamMetric[];
function ObjectiveForm({ o, onClose }: { o?: Objective; onClose: () => void }) {
  const [title, setTitle] = useState(o?.title ?? '');
  const [why, setWhy] = useState(o?.why ?? '');
  const [krs, setKrs] = useState<TeamKeyResult[]>(o?.keyResults ?? [{ id: 'k1', metric: 'bench-headcount', label: '', target: 0, direction: 'down' }]);
  const [problems, setProblems] = useState<string[]>([]);
  const skills = allSkills();
  const upd = (i: number, patch: Partial<TeamKeyResult>) => setKrs(krs.map((k, j) => (j === i ? { ...k, ...patch } : k)));
  const save = async (e: Event) => {
    e.preventDefault();
    const fields = { code: o?.code, title, why, year: o?.year ?? Number(todayISO().slice(0, 4)), status: o?.status ?? 'active', keyResults: krs.map(k => ({ ...k, label: k.label || TEAM_METRIC_LABELS[k.metric] })) };
    const label = o ? 'Saved objective' : 'Added objective';
    const res = o ? await run(label, () => app.cmd.update('objective', o.id, fields as Partial<Objective>, label)) : await run(label, () => app.cmd.create('objective', fields as Partial<Objective>, label));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const drop = async () => {
    if (!o || !await confirmDialog({ title: 'Delete this objective?', confirm: 'Delete', danger: true, body: <p>You can undo right after.</p> })) return;
    await run('Deleted objective', () => app.cmd.remove('objective', o.id, 'Deleted objective'));
    onClose();
  };
  return (
    <Sheet title={o ? 'Team objective' : 'New team objective'} onClose={onClose}
      footer={<>{o && <button type="button" class="btn ghost danger" onClick={drop}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="obj-form" class="btn primary">Save</button></>}>
      <form id="obj-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Objective" value={title} set={setTitle} autoFocus placeholder="e.g. Every member on a project" />
        <Area label="Why (optional)" rows={2} value={why} set={setWhy} />
        {krs.map((k, i) => (
          <fieldset class="kr-edit" key={k.id}>
            <legend>Key result {i + 1}</legend>
            <Select label="Measured by" value={k.metric} set={v => upd(i, { metric: v as TeamMetric, direction: v === 'bench-headcount' || v === 'overload-share' ? 'down' : 'up' })} options={METRICS.map(m => ({ value: m, label: TEAM_METRIC_LABELS[m] }))} />
            {k.metric === 'skill-strength' && <Select label="Skill" value={k.skillId ?? ''} set={v => upd(i, { skillId: v || undefined })} options={[{ value: '', label: skills.length ? 'Pick a skill' : 'Add skills first (Skills page)' }, ...skills.map(s => ({ value: s.id, label: s.name }))]} />}
            <Text label="Label (optional)" value={k.label} set={v => upd(i, { label: v })} placeholder={TEAM_METRIC_LABELS[k.metric]} />
            <div class="row2">
              <Select label="Direction" value={k.direction} set={v => upd(i, { direction: v as 'up' | 'down' })} options={[{ value: 'up', label: 'At least' }, { value: 'down', label: 'At most' }]} />
              <NumberField label="Target" value={k.target} set={v => upd(i, { target: v ?? 0 })} step={0.1} />
            </div>
            {k.metric === 'manual' && <NumberField label="Value now" value={k.current} set={v => upd(i, { current: v })} step={0.1} />}
            {krs.length > 1 && <button type="button" class="btn sm ghost danger" onClick={() => setKrs(krs.filter((_, j) => j !== i))}>Remove key result</button>}
          </fieldset>
        ))}
        {krs.length < 6 && <button type="button" class="btn sm ghost" onClick={() => setKrs([...krs, { id: `k${Date.now().toString(36)}`, metric: 'manual', label: '', target: 1, direction: 'up', current: 0 }])}><Icon name="plus" />Key result</button>}
      </form>
    </Sheet>
  );
}

// ---------------- roadmap
const KIND_CHIP: Record<RoadKind, 'info' | 'accent' | 'ok' | 'warn' | 'muted'> = { learning: 'info', cert: 'accent', goal: 'ok', project: 'ok', 'roll-off': 'warn' };
const KIND_LABEL: Record<RoadKind, string> = { learning: 'learning', cert: 'certification', goal: 'goal', project: 'project', 'roll-off': 'roll-off' };

function Roadmap() {
  const year = Number(todayISO().slice(0, 4));
  const d = teamData();
  const people: Member[] = [...members(), ...(me() ? [me()!] : [])];
  const [who, setWho] = useState(people[0]?.id ?? '');
  if (!people.length) return <Card><Empty icon="users" title="Add your team first" /></Card>;
  const Q = ({ items }: { items: ReturnType<typeof roadmap>[1] }) => items.length ? (
    <ul class="road-list">{items.map((it, i) => (
      <li key={i}><a href={it.href}><span class="faint xs">{formatDate(it.date, { year: false })}</span> <Chip kind={KIND_CHIP[it.kind]}>{KIND_LABEL[it.kind]}</Chip> <span class={it.tentative ? 'tentative' : ''}>{it.title}</span></a></li>
    ))}</ul>
  ) : <span class="faint xs">—</span>;
  if (isFull() && window.innerWidth >= 900) return (
    <Card title={`Roadmap ${year}`} pad={false}>
      <div class="table-wrap">
        <table class="road-table">
          <thead><tr><th>Person</th>{[1, 2, 3, 4].map(q => <th key={q}>Q{q}</th>)}</tr></thead>
          <tbody>{people.map(m => { const r = roadmap(m, year, d); return (
            <tr key={m.id}><th scope="row">{m.isMe ? 'Me' : m.shortName || m.name}</th>{([1, 2, 3, 4] as const).map(q => <td key={q}><Q items={r[q]} /></td>)}</tr>
          ); })}</tbody>
        </table>
      </div>
      <p class="faint xs card-pad">Dashed: expected (a learning ETA at the current pace, an opportunity by its probability).</p>
    </Card>
  );
  const m = people.find(p => p.id === who) ?? people[0];
  const r = roadmap(m, year, d);
  return (
    <>
      <div class="field" style={{ marginTop: 12 }}><label class="label" for="road-who">Person</label>
        <select id="road-who" class="select" value={m.id} onChange={e => setWho((e.target as HTMLSelectElement).value)}>{people.map(p => <option key={p.id} value={p.id}>{p.isMe ? 'Me' : p.name}</option>)}</select>
      </div>
      {([1, 2, 3, 4] as const).map(q => <Card key={q} title={`Q${q} ${year}`}><Q items={r[q]} /></Card>)}
    </>
  );
}

// ---------------- forecasts
function Forecasts() {
  const d = teamData();
  const today = d.today;
  const ws = weekStartOf(today, d.settings.weekStart);
  const team = members();
  const hasAlloc = !!d.alloc && d.alloc.allocations.length > 0;
  const bench = hasAlloc ? benchForecast(team, ws, d.alloc!) : [];
  const g: GrowthCtx = growthCtx();
  const onBench = bench[0]?.bench ?? [];
  const staffing = staffingForecast(team.map(m => m.id).filter(id => !hasAlloc || bench.slice(0, 12).some(w => w.bench.includes(id))), d);
  const goals = activeGoals(g.goals).filter(x => memberById(x.memberId)).map(x => ({ x, p: goalProjection(x, g, today) }));
  const learning = team.flatMap(m => paths(g.items, g.logs, m.id, today).filter(p => p.name !== 'Other learning' && p.eta.kind !== 'done').map(p => ({ m, p })));
  const ai = latestImport(app.repo.list('aiExchange'));
  const aiDate = ai ? formatDate(ai.createdAt.slice(0, 10), { year: false }) : '';
  const aiFor = (kind: string) => (ai?.forecasts ?? []).filter(f => f.kind.toLowerCase().includes(kind));
  const max = Math.max(1, team.length);
  return (
    <>
      <Card title="Bench and free capacity, next 12 weeks">
        {!hasAlloc ? <p class="muted small">Enter or import allocations to see the bench ahead.</p> : (
          <>
            <div class="bench-bars" role="img" aria-label={`People on the bench per week: ${bench.map(w => w.bench.length).join(', ')}`}>
              {bench.map(w => (
                <div class="bb" key={w.ws} title={`${formatDate(w.ws, { year: false })}: ${w.bench.length} on bench for sure, ${w.likelyBench.length} counting tentative work; ${w.free} h free of ${w.capacity} h`}>
                  <span class="bb-col"><span class="bb-sure" style={{ height: `${(w.bench.length / max) * 100}%` }} /><span class="bb-likely" style={{ height: `${((w.bench.length - w.likelyBench.length) / max) * 100}%` }} /></span>
                  <span class="bb-n">{w.bench.length}</span>
                  <span class="faint xs">{formatDate(w.ws, { year: false }).replace(/ \w+$/, m => m)}</span>
                </div>
              ))}
            </div>
            <p class="faint xs">Bar: people under 20 % confirmed allocation. Lighter part: they have tentative work that week. Free hours this week: {bench[0].free} of {bench[0].capacity} h.</p>
            {onBench.length > 0 && <p class="small">On the bench now: {onBench.map(shortName).join(', ')}</p>}
          </>
        )}
      </Card>
      <Card title="Expected staffing (from the pipeline)">
        {staffing.length === 0 ? <p class="muted small">Nobody is on the bench in the next 12 weeks.</p> : (
          <ul class="list">{staffing.map(s => (
            <li key={s.memberId} class="item"><div class="grow">
              <div class="t">{shortName(s.memberId)}</div>
              <div class="s">{s.opportunity ? <>{s.opportunity.name}{s.opportunity.start ? ` from ${formatDate(s.opportunity.start, { year: false })}` : ''} · {s.opportunity.probability}%</> : 'Not a candidate for any opportunity yet'}</div>
            </div><Chip kind={s.confidence === 'high' ? 'ok' : s.confidence === 'medium' ? 'info' : s.confidence === 'low' ? 'warn' : 'risk'}>{s.confidence === 'none' ? 'nothing in sight' : `${s.confidence} confidence`}</Chip></li>
          ))}</ul>
        )}
        <AiItems list={aiFor('staff')} date={aiDate} />
      </Card>
      <Card title="Learning paths: expected finish">
        {learning.length === 0 ? <p class="muted small">No open learning paths.</p> : (
          <ul class="list">{learning.map(({ m, p }) => (
            <li key={m.id + p.name} class="item"><div class="grow"><div class="t">{m.shortName || m.name}: {p.name}</div>
              <div class="s">{p.pct}% · {p.hoursLeft} h left · {p.eta.kind === 'date' ? `ETA ${formatDate(p.eta.on, { year: false })}${p.eta.late ? ' (after the due date)' : ''}` : p.eta.kind === 'none' ? (p.eta.why === 'no-pace' ? 'no ETA: no hours logged in 4 weeks' : 'no ETA: steps have no planned hours') : ''}</div></div>
              {p.eta.kind === 'date' && p.eta.late && <Chip kind="warn">late</Chip>}</li>
          ))}</ul>
        )}
        <AiItems list={aiFor('learn')} date={aiDate} />
      </Card>
      <Card title="Goals: projected finish at the current pace">
        {goals.length === 0 ? <p class="muted small">No active goals.</p> : (
          <ul class="list">{goals.map(({ x, p }) => (
            <li key={x.id} class="item"><div class="grow"><div class="t">{shortName(x.memberId)}: {x.title}</div>
              <div class="s">{p.progress}% · due {formatDate(x.due, { year: false })} · {p.on ? `finishes about ${formatDate(p.on, { year: false })}` : 'no progress yet, so no projection'}</div></div>
              {p.on && <Chip kind={p.late ? 'warn' : 'ok'}>{p.late ? 'late' : 'in time'}</Chip>}</li>
          ))}</ul>
        )}
      </Card>
      {ai && (ai.forecasts ?? []).filter(f => !/staff|learn/i.test(f.kind)).length > 0 && (
        <Card title="Other AI forecasts"><AiItems list={(ai.forecasts ?? []).filter(f => !/staff|learn/i.test(f.kind))} date={aiDate} /></Card>
      )}
    </>
  );
}

function AiItems({ list, date }: { list: NonNullable<ReturnType<typeof latestImport>>['forecasts']; date: string }) {
  if (!list?.length) return null;
  return (
    <div class="ai-forecast">
      <div class="faint xs"><Icon name="bulb" /> AI suggestion, {date}</div>
      <ul>{list.flatMap((f, i) => f.items.map((it, j) => (
        <li key={`${i}-${j}`}>{[f.memberId ?? it.memberId ? shortName((f.memberId ?? it.memberId)!) : '', it.title, it.expected ?? it.eta, it.confidence ? `(${it.confidence})` : ''].filter(Boolean).join(' · ')}{it.why ? <span class="faint"> — {it.why}</span> : null}</li>
      )))}</ul>
    </div>
  );
}

/** "Done" on a reminder nudge */
export function ReminderDone({ params }: { params: Record<string, string> }) {
  useEffect(() => {
    const r = app.repo.find('reminder', params.id);
    if (r && !r.doneOn) void run('Reminder done', () => app.cmd.update('reminder', r.id, { doneOn: todayISO() }, 'Reminder done'));
    replace('/today');
  }, [params.id]);
  return null;
}
