// Lead Coach (PRD §6.17): the weekly habits scorecard, the mindset card of the week, the weekly reflection,
// the playbook and the manager 1:1 prep pack. Its purpose: help you grow as a lead, one week at a time.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { DELEGATION_LEVELS, delegated } from '../../core/calc/team';
import { habitsForWeek, managerPrep, prepText } from '../../core/calc/lead';
import { isOpen, weekStartOf, type TeamData } from '../../core/calc/people';
import { FIRST_90, PLAYBOOK, mindsetOfWeek } from '../../core/content/coach';
import type { LeadReflection } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { allPoints, shortName, teamData } from '../../app/data';
import { isFull } from '../../app/prefs';
import { latestImport } from '../../core/ai/insights';
import { LeadTips } from '../ai/Ai';
import { AssessmentCard, First90Card } from './Assessment';
import { go } from '../../app/router';
import { app, run } from '../../app/state';
import { Card, Empty } from '../../ui/bits';
import { Area, Errors } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Scale } from '../../ui/pickers';

export const reflectionId = (ws: string) => `reflection-${ws}`;
const thisWeek = (d: TeamData) => weekStartOf(d.today, d.settings.weekStart);
const blank = (ws: string): Partial<LeadReflection> =>
  ({ weekStart: ws, wentWell: '', avoided: '', nextWeek: '', habits: {}, mindsetTried: false, done: false });

function saveReflection(ws: string, patch: Partial<LeadReflection>, label = 'Saved') {
  const cur = app.repo.find('leadReflection', reflectionId(ws));
  return run(label, () => app.cmd.upsert('leadReflection', reflectionId(ws), { ...(cur ? {} : blank(ws)), ...patch }, label));
}

export function HabitsCard({ d, compact = false }: { d: TeamData; compact?: boolean }) {
  // compact = the Today card: open habits only, with a link to the coach
  const ws = thisWeek(d);
  const { habits, score } = habitsForWeek(d, ws);
  const refl = d.reflections.find(r => r.weekStart === ws);
  const toggle = (id: string, on: boolean) => saveReflection(ws, { habits: { ...(refl?.habits ?? {}), [id]: on } }, on ? 'Habit ticked' : 'Habit unticked');
  const shown = compact ? habits.filter(h => !h.done).slice(0, 3) : habits;
  return (
    <Card title="Lead habits this week" action={compact ? <a class="btn sm ghost" href="#/lead">Coach</a> : undefined}>
      <div class="actions" style={{ alignItems: 'baseline' }}>
        <span class="score">{score}%</span>
        <span class="muted small">{habits.filter(h => h.done).length} of {habits.length} · week of {formatDate(ws, { year: false })}</span>
      </div>
      <div class="progress" aria-hidden="true"><span style={{ width: `${score}%` }} /></div>
      {shown.length === 0 ? <p class="muted small">All habits done this week. Well led.</p> : (
        <div>
          {shown.map(h => (
            <div key={h.id} class="habit">
              <button class={`tickbox ${h.done ? 'on' : ''}`} role="checkbox" aria-checked={h.done} aria-label={h.label} disabled={h.auto}
                title={h.auto ? 'Checked from your data' : undefined} onClick={() => !h.auto && toggle(h.id, !h.done)}>{h.done && <Icon name="check" />}</button>
              <div class="grow"><div>{h.label}</div>{h.detail && <div class="s">{h.detail}</div>}</div>
              {h.auto && <span class="auto">auto</span>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function MindsetCard({ d }: { d: TeamData }) {
  const ws = thisWeek(d);
  const { card } = mindsetOfWeek(ws);
  const refl = d.reflections.find(r => r.weekStart === ws);
  const tried = !!refl?.mindsetTried;
  return (
    <Card title="Mindset of the week">
      <div class="mindset">
        <h3>{card.title}</h3>
        <p class="muted" style={{ margin: '4px 0 8px' }}>{card.idea}</p>
        <p style={{ margin: 0 }}><strong>Try this:</strong> {card.tryThis}</p>
      </div>
      <div class="actions">
        <button class={`btn sm ${tried ? '' : 'primary'}`} onClick={() => saveReflection(ws, { mindsetTried: !tried }, tried ? 'Unmarked' : 'Nice: tried it')}>
          <Icon name="check" />{tried ? 'Tried it' : 'I tried it'}
        </button>
      </div>
    </Card>
  );
}

/** Coaching tips from the latest AI answer and lead tips you kept (FWD-04, AIX-06 lead.tip) */
function AiTipsCard() {
  const x = latestImport(app.repo.list('aiExchange'));
  const kept = app.repo.list('aiSuggestion').filter(s => s.kind === 'lead.tip' && (s.status === 'accepted' || s.status === 'edited') && s.exchangeId === x?.id)
    .map(s => ({ title: s.title, why: s.rationale || undefined, tryThisWeek: (s.payload as { tryThisWeek?: string }).tryThisWeek }));
  const list = [...kept, ...(x?.leadCoaching ?? [])];
  if (!x || !list.length) return null;
  return <Card title="AI coaching tips" action={<span class="faint xs">AI suggestion, {formatDate(x.createdAt.slice(0, 10), { year: false })}</span>}><LeadTips list={list} /></Card>;
}

/** LEAD-06: what you handed to the team, and at which level. */
function DelegationCard() {
  const list = delegated(allPoints());
  const open = list.filter(isOpen);
  const done = list.filter(p => p.status === 'done' && p.closedOn && p.closedOn >= addDays(todayISO(), -90));
  return (
    <Card title="Delegation">
      {list.length === 0 ? <p class="muted small">When you give one of your points to someone in the team, mark it as delegated (1 = do as I say … 5 = fully own it). Growing the level is growing the person.</p> : <>
        <p class="small">{open.length} open · {done.length} done in the last 90 days</p>
        <ul class="list compact">{open.slice(0, 6).map(p => (
          <li key={p.id} class="item"><div class="grow"><div class="t">{p.title}</div>
            <div class="s">{shortName(p.delegation!.to)} · {DELEGATION_LEVELS[p.delegation!.level]}{p.due ? ` · due ${formatDate(p.due, { year: false })}` : ''}</div></div></li>
        ))}</ul>
      </>}
    </Card>
  );
}

export function LeadHome() {
  const d = teamData();
  const ws = thisWeek(d);
  const refl = d.reflections.find(r => r.weekStart === ws);
  const past = d.reflections.filter(r => r.done && r.weekStart < ws).sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, isFull() ? 8 : 3);
  const scores = [3, 2, 1, 0].map(n => { const w = addDays(ws, -7 * n); return { w, score: habitsForWeek(d, w).score }; });
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Lead</h1><p class="muted small">Grow as a lead, one week at a time.</p></div>
        <div class="actions">
          <a class="btn" href="#/lead/prep"><Icon name="clipboard" />Manager 1:1 prep</a>
          <a class={`btn ${refl?.done ? '' : 'primary'}`} href="#/lead/reflection"><Icon name="edit" />{refl?.done ? 'Edit reflection' : 'Weekly reflection'}</a>
        </div>
      </div>
      <First90Card />
      <div class="grid2">
        <HabitsCard d={d} />
        <div class="stack">
          <MindsetCard d={d} />
          <Card title="Last 4 weeks">
            <div class="actions" style={{ gap: 16 }}>
              {scores.map(s => <div key={s.w}><div class="score" style={{ fontSize: 22 }}>{s.score}%</div><div class="faint xs">{formatDate(s.w, { year: false })}</div></div>)}
            </div>
          </Card>
        </div>
      </div>
      <div class="grid2">
        <AssessmentCard />
        <DelegationCard />
      </div>
      <AiTipsCard />
      <Card title="Playbook">
        <ul class="list">
          {PLAYBOOK.map(p => <li key={p.id}><a class="row" href={`#/lead/playbook/${p.id}`}><Icon name="book" /><div class="grow"><div class="t">{p.title}</div>{isFull() && <div class="s">{p.why}</div>}</div><Icon name="chevron-right" class="chev" /></a></li>)}
        </ul>
      </Card>
      {past.length > 0 && (
        <Card title="Past reflections">
          <ul class="list">{past.map(r => (
            <li key={r.id} class="item"><div class="grow"><div class="t">Week of {formatDate(r.weekStart, { year: false })}</div>
              <div class="s">{r.wentWell.split('\n')[0] || '—'}{r.nextWeek ? ` · next: ${r.nextWeek.split('\n')[0]}` : ''}</div></div></li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}

export function ReflectionPage() {
  const d = teamData();
  const ws = thisWeek(d);
  const refl = d.reflections.find(r => r.weekStart === ws);
  const prev = d.reflections.filter(r => r.weekStart < ws && r.nextWeek).sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0];
  const [f, setF] = useState({ wentWell: refl?.wentWell ?? '', avoided: refl?.avoided ?? '', nextWeek: refl?.nextWeek ?? '', energy: refl?.energy as number | undefined });
  const [problems, setProblems] = useState<string[]>([]);
  const { score } = habitsForWeek(d, ws);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = await saveReflection(ws, { wentWell: f.wentWell, avoided: f.avoided, nextWeek: f.nextWeek, energy: f.energy as LeadReflection['energy'], done: true }, 'Reflection saved');
    if (res.ok) go('/lead'); else setProblems(res.problems);
  };
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Weekly reflection</h1><p class="muted small">Five minutes, week of {formatDate(ws, { year: false })}. Habits so far: {score}%.</p></div></div>
      {prev && <div class="notice"><Icon name="info" /><span>Last week you planned: <strong>{prev.nextWeek}</strong></span></div>}
      <form class="form card card-pad" onSubmit={save}>
        <Errors list={problems} />
        <Area label="What went well?" rows={3} value={f.wentWell} set={v => setF({ ...f, wentWell: v })} placeholder="A conversation, a decision, a win you noticed" />
        <Area label="What did I avoid or put off?" rows={3} value={f.avoided} set={v => setF({ ...f, avoided: v })} placeholder="A hard conversation, a follow-up, a no" />
        <Area label="One thing I will do differently next week" rows={2} value={f.nextWeek} set={v => setF({ ...f, nextWeek: v })} />
        <Scale label="My energy" value={f.energy} set={v => setF({ ...f, energy: v })} hint={['drained', 'full']} />
        <div class="actions"><span class="spacer" /><a class="btn" href="#/lead">Cancel</a><button class="btn primary" type="submit">Save reflection</button></div>
      </form>
    </div>
  );
}

export function PlaybookPage({ params }: { params: Record<string, string> }) {
  const p = PLAYBOOK.find(x => x.id === params.id);
  if (!p) return <div class="page"><Card><Empty icon="book" title="Card not found" action={<a class="btn" href="#/lead">Back</a>} /></Card></div>;
  return (
    <div class="page narrow">
      <article class="card card-pad pb-card">
        <h1 style={{ marginTop: 0 }}>{p.title}</h1>
        <p class="muted">{p.why}</p>
        <h2>Steps</h2><ol>{p.steps.map(s => <li key={s}>{s}</li>)}</ol>
        <h2>Phrases that work</h2><ul>{p.phrases.map(s => <li key={s}>{s}</li>)}</ul>
        <h2>Traps</h2><ul>{p.traps.map(s => <li key={s}>{s}</li>)}</ul>
        {p.id === 'first-90' && <><h2>Checklist</h2><ul>{FIRST_90.map(s => <li key={s}>{s}</li>)}</ul></>}
      </article>
    </div>
  );
}

export function PrepPage() {
  const d = teamData();
  const sections = managerPrep(d);
  return (
    <div class="page narrow">
      <div class="page-head">
        <div class="grow"><h1>Manager 1:1 prep</h1><p class="muted small">Bring concrete asks. Edit the text after copying.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => copyText(prepText(sections), 'Prep copied')}><Icon name="copy" />Copy</button></div>
      </div>
      {sections.map(s => (
        <Card key={s.title} title={s.title}>
          {s.lines.length === 0 ? <p class="muted small">Nothing here.</p> : <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        </Card>
      ))}
      <p class="faint small">Tip: open points for your manager live under <a href="#/points">Points → Manager</a>. Playbook: <a href="#/lead/playbook/manager-visibility">asking for project visibility</a>.</p>
    </div>
  );
}

