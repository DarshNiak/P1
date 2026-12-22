// Lead self-assessment (LEAD-05), first 90 days (LEAD-09). The radar shows this month against the first of the year.
import { useState } from 'preact/hooks';
import { todayISO } from '../../core/dates';
import { MONTHS } from '../../core/calc/report';
import { assessmentChange, assessmentId, average, first90, weakest } from '../../core/calc/team';
import { COMPETENCIES, type CompetencyId, type LeadAssessment } from '../../core/model/types';
import { teamData } from '../../app/data';
import { app, run, settings } from '../../app/state';
import { SETTINGS_ID } from '../../core/model/types';
import { Card } from '../../ui/bits';
import { Area, Errors } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Scale } from '../../ui/pickers';

const monthName = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

const TIPS: Record<CompetencyId, string> = {
  coaching: 'Ask one more open question per 1:1 before giving advice.',
  recognition: 'Log one specific win each day this week, and say it out loud.',
  feedback: 'Give one piece of SBI feedback (situation, behaviour, impact) this week.',
  delegation: 'Hand one of your open points to someone as a growth opportunity.',
  planning: 'Look at next month\'s allocation and leave on Monday morning.',
  upward: 'Send the weekly report on Friday, with one concrete ask.',
  protecting: 'Check who is above 110 % and take one thing off their plate.',
  growth: 'Block one hour for your own learning, and tell the team what you learned.',
};

/** Radar chart, 8 axes, 1–5. Up to two series: now (solid) and the first of the year (dashed). */
export function Radar({ now, first, size = 260 }: { now: LeadAssessment['scores']; first?: LeadAssessment['scores']; size?: number }) {
  const c = size / 2, r = c - 64;
  const pt = (i: number, v: number) => { const a = (Math.PI * 2 * i) / COMPETENCIES.length - Math.PI / 2; return [c + Math.cos(a) * r * (v / 5), c + Math.sin(a) * r * (v / 5)]; };
  const poly = (s: LeadAssessment['scores']) => COMPETENCIES.map((k, i) => pt(i, s[k.id] ?? 0).join(',')).join(' ');
  const label = COMPETENCIES.map(k => `${k.label} ${now[k.id] ?? '—'}${first ? ` (first ${first[k.id] ?? '—'})` : ''}`).join(', ');
  return (
    <svg class="radar" viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: `${size + 60}px` }} role="img" aria-label={`Self-assessment: ${label}`}>
      {[1, 2, 3, 4, 5].map(l => <polygon key={l} class="radar-grid" points={COMPETENCIES.map((_, i) => pt(i, l).join(',')).join(' ')} />)}
      {COMPETENCIES.map((k, i) => { const [x, y] = pt(i, 5); const [lx, ly] = pt(i, 6.3); return (
        <g key={k.id}><line class="radar-grid" x1={c} y1={c} x2={x} y2={y} />
          <text x={lx} y={ly} class="radar-l" text-anchor={Math.abs(lx - c) < 8 ? 'middle' : lx > c ? 'start' : 'end'} dominant-baseline="middle">{k.label.split(' ')[0].replace('&', '')}</text></g>); })}
      {first && <polygon class="radar-first" points={poly(first)} />}
      <polygon class="radar-now" points={poly(now)} />
    </svg>
  );
}

export function AssessmentPage() {
  const today = todayISO();
  const list = app.repo.list('leadAssessment').slice().sort((a, b) => a.on.localeCompare(b.on));
  const id = assessmentId(today);
  const cur = list.find(a => a.id === id);
  const [scores, setScores] = useState<LeadAssessment['scores']>(cur?.scores ?? list.at(-1)?.scores ?? {});
  const [notes, setNotes] = useState(cur?.notes ?? '');
  const [others, setOthers] = useState(cur?.fromOthers ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const year = Number(today.slice(0, 4));
  const firstOfYear = list.find(a => a.on.startsWith(String(year)) && a.id !== id);
  const change = assessmentChange(list, year, today);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = await run('Saved self-assessment', () => app.cmd.upsert('leadAssessment', id, { on: today, scores, notes, fromOthers: others }, 'Saved self-assessment'));
    if (!res.ok) setProblems(res.problems);
  };
  const low = weakest({ scores } as LeadAssessment);
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Self-assessment</h1><p class="muted small">Once a month, score yourself 1–5 on the eight lead competencies. Be honest: only you see it.</p></div></div>
      <div class="grid2">
        <Card title={`${monthName(today)}`}>
          <form class="form" onSubmit={save}>
            <Errors list={problems} />
            {COMPETENCIES.map(k => <Scale key={k.id} label={k.label} value={scores[k.id]} set={v => setScores({ ...scores, [k.id]: v })} hint={k.id === 'coaching' ? ['just starting', 'role model'] : undefined} />)}
            <Area label="Notes (optional)" rows={2} value={notes} set={setNotes} />
            <Area label="What others told me (optional)" rows={2} value={others} set={setOthers} placeholder="Feedback you asked for from a teammate or your manager" />
            <div class="actions"><button class="btn primary">{cur ? 'Save changes' : 'Save this month'}</button></div>
          </form>
        </Card>
        <div class="stack">
          <Card title="Your shape">
            <Radar now={scores} first={firstOfYear?.scores} />
            <p class="small">{firstOfYear ? <>Solid: now · dashed: {monthName(firstOfYear.on)}. </> : null}
              Average {average({ scores } as LeadAssessment) || '—'}{change !== undefined && list.length > 1 ? ` · change this year ${change >= 0 ? '+' : ''}${change}` : ''}</p>
            {low && <p class="notice small"><strong>Try this month ({COMPETENCIES.find(k => k.id === low)!.label}):</strong> {TIPS[low]}</p>}
          </Card>
          {list.length > 0 && (
            <Card title="History">
              <ul class="list compact">{list.slice().reverse().map(a => (
                <li key={a.id} class="item"><div class="grow"><div class="t">{monthName(a.on)}</div><div class="s">average {average(a)}{a.notes ? ` · ${a.notes.split('\n')[0]}` : ''}</div></div></li>
              ))}</ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** Lead page: the latest assessment, or a prompt when this month's is missing. */
export function AssessmentCard() {
  const today = todayISO();
  const list = app.repo.list('leadAssessment').slice().sort((a, b) => a.on.localeCompare(b.on));
  const last = list.at(-1);
  const due = !list.some(a => a.id === assessmentId(today));
  return (
    <Card title="Self-assessment" action={<a class={`btn sm ${due ? 'primary' : ''}`} href="#/lead/assessment">{due ? 'Do this month' : 'Open'}</a>}>
      {last ? <>
        <Radar now={last.scores} first={list.find(a => a.on.startsWith(today.slice(0, 4)) && a.id !== last.id)?.scores} size={220} />
        <p class="small faint">Last: {monthName(last.on)} · average {average(last)}</p>
      </> : <p class="muted small">Score yourself on coaching, recognition, feedback, delegation, planning, upward communication, protecting the team and your own growth. Ten minutes a month.</p>}
    </Card>
  );
}

/** First 90 days (Appendix B.3): ticked from the data where it can be, by hand otherwise; hidden when all done or on request. */
export function First90Card() {
  const s = settings();
  if (s.first90Hidden) return null;
  const items = first90(teamData(), s.first90 ?? {});
  const done = items.filter(i => i.done).length;
  if (done === items.length) return null;
  const tick = (id: string, on: boolean) => run(on ? 'Ticked' : 'Unticked', () => app.cmd.upsert('settings', SETTINGS_ID, { first90: { ...(s.first90 ?? {}), [id]: on } }, 'First 90 days'));
  const hide = () => run('Checklist hidden', () => app.cmd.upsert('settings', SETTINGS_ID, { first90Hidden: true }, 'Hide first 90 days'));
  return (
    <Card title={`Your first 90 days (${done}/${items.length})`} action={<button class="btn sm ghost" onClick={hide}>Hide</button>}>
      <div class="bar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length} aria-label="First 90 days"><span style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <ul class="check-list">{items.map(i => (
        <li key={i.id} class={i.done ? 'done' : ''}>
          {i.auto ? <span class="ck" aria-hidden="true">{i.done ? <Icon name="check" /> : null}</span>
            : <input type="checkbox" checked={i.done} aria-label={i.label} onChange={e => tick(i.id, (e.target as HTMLInputElement).checked)} />}
          <span class="grow">{i.href && !i.done ? <a href={i.href}>{i.label}</a> : i.label}{i.auto && !i.done ? <span class="faint xs"> · ticks itself</span> : null}</span>
        </li>
      ))}</ul>
    </Card>
  );
}
