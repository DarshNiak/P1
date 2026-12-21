// Goals (PRD §6.6): the list by person, a goal's page with key results, expected progress, check-ins and status,
// and the goals card on a profile.
import { useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { HEALTH_LABELS, activeGoals, goalView, goalsOf, healthRank } from '../../core/calc/goals';
import { GOAL_CATEGORY_LABELS, type Goal, type Member } from '../../core/model/types';
import { growthCtx, memberById } from '../../app/data';
import { isFull } from '../../app/prefs';
import { go } from '../../app/router';
import { app, members, run } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { CheckInSheet, GoalBar, GoalRow, HealthChip, krText } from './bits';

type Show = 'active' | 'draft' | 'closed';

export function GoalsPage() {
  const [show, setShow] = useState<Show>('active');
  const [checkIn, setCheckIn] = useState<Goal | null>(null);
  const today = todayISO();
  const ctx = growthCtx();
  const people = members({ withMe: true });
  const inShow = (g: Goal) => show === 'active' ? g.status === 'active' : show === 'draft' ? g.status === 'draft' : ['achieved', 'missed', 'dropped'].includes(g.status);
  const count = (s: Show) => ctx.goals.filter(g => (s === 'active' ? g.status === 'active' : s === 'draft' ? g.status === 'draft' : ['achieved', 'missed', 'dropped'].includes(g.status))).length;
  const active = activeGoals(ctx.goals).map(g => goalView(g, ctx, today));
  const without = members().filter(m => !activeGoals(ctx.goals, m.id).length);

  if (!people.length) return <div class="page"><Card><Empty icon="flag" title="Add your team first" action={<a class="btn primary" href="#/team">Team</a>}>Goals belong to people.</Empty></Card></div>;

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Goals</h1><p class="muted small">One measurable goal per person, checked in at every 1:1.</p></div>
        <div class="actions"><a class="btn primary" href="#/goals/new"><Icon name="plus" />New goal</a></div>
      </div>
      {active.length > 0 && (
        <div class="stats card card-pad">
          {(['on-track', 'at-risk', 'off-track'] as const).map(h => <div key={h}><div class="n">{active.filter(v => v.health === h).length}</div><div class="l">{HEALTH_LABELS[h]}</div></div>)}
          <div><div class="n">{without.length}</div><div class="l">Without a goal</div></div>
        </div>
      )}
      <Seg label="Show" value={show} set={setShow} options={[
        { value: 'active', label: `Active (${count('active')})` }, { value: 'draft', label: `Drafts (${count('draft')})` }, { value: 'closed', label: `Closed (${count('closed')})` },
      ]} />
      {people.map(m => {
        const list = goalsOf(ctx.goals, m.id).filter(inShow).map(g => ({ g, v: goalView(g, ctx, today) }))
          .sort((a, b) => healthRank(a.v.health) - healthRank(b.v.health) || a.g.due.localeCompare(b.g.due));
        if (!list.length && (show !== 'active' || m.isMe)) return null;
        return (
          <Card key={m.id} title={<span class="name" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar name={m.name} colour={m.colour} size="sm" />{m.isMe ? 'Me' : m.name}</span>}
            action={<a class="btn sm" href={`#/goals/new/${m.id}`} aria-label={`New goal for ${m.isMe ? 'me' : m.name}`}><Icon name="plus" />Goal</a>}>
            {list.length
              ? <ul class="list">{list.map(({ g, v }) => <GoalRow key={g.id} g={g} v={v} onCheckIn={setCheckIn} />)}</ul>
              : <p class="muted small" style={{ margin: 0 }}>No active goal. <a href={`#/goals/new/${m.id}`}>Agree one</a> for the next 3 months.</p>}
          </Card>
        );
      })}
      {show !== 'active' && !ctx.goals.some(inShow) && <Card><p class="muted small" style={{ margin: 0 }}>Nothing here.</p></Card>}
      {checkIn && <CheckInSheet goal={checkIn} onClose={() => setCheckIn(null)} />}
    </div>
  );
}

export function GoalDetail({ params }: { params: Record<string, string> }) {
  const [checkIn, setCheckIn] = useState(false);
  const g = app.repo.find('goal', params.id);
  if (!g) return <div class="page"><Card><Empty icon="flag" title="Goal not found" action={<a class="btn" href="#/goals">All goals</a>}>It may have been deleted.</Empty></Card></div>;
  const today = todayISO();
  const ctx = growthCtx();
  const v = goalView(g, ctx, today);
  const m = memberById(g.memberId);
  const skills = g.skillIds.map(id => app.repo.find('skill', id)).filter(Boolean);
  const setStatus = (status: Goal['status'], label: string) =>
    run(label, () => app.cmd.update('goal', g.id, { status, closedOn: ['achieved', 'missed', 'dropped'].includes(status) ? today : undefined }, label));
  const remove = async () => {
    if (!await confirmDialog({ title: 'Delete this goal?', body: <p>{g.title}: its key results and check-ins go too. You can undo right after.</p>, confirm: 'Delete', danger: true })) return;
    await run(`Deleted goal: ${g.title}`, () => app.cmd.remove('goal', g.id, `Deleted goal: ${g.title}`));
    go('/goals');
  };
  const items = ctx.items.filter(i => i.goalId === g.id);

  return (
    <div class="page narrow">
      <section class="card card-pad">
        <div class="actions" style={{ alignItems: 'flex-start' }}>
          <div class="grow">
            <h1 style={{ margin: 0 }}>{g.title}</h1>
            <p class="muted small" style={{ margin: '4px 0 0' }}>
              {m && <a href={`#/member/${m.id}`}>{m.isMe ? 'Me' : m.name}</a>} · {GOAL_CATEGORY_LABELS[g.category]} · {formatDate(g.start, { year: false })} – {formatDate(g.due)}
            </p>
          </div>
          <HealthChip h={v.health} />
        </div>
        {g.status === 'active' && <>
          <div style={{ margin: '14px 0 6px' }}><GoalBar v={v} h={v.health} /></div>
          <p class="small muted" style={{ margin: 0 }}>{v.progress}% done · {v.expected}% of the time gone{v.daysLeft >= 0 ? ` · ${v.daysLeft} days left` : ` · ${-v.daysLeft} days past due`}{v.confidence ? ` · confidence ${v.confidence} of 5` : ''}</p>
        </>}
        {v.health === 'complete' && <div class="notice ok" style={{ marginTop: 10 }}>Every target is reached. Mark it achieved and celebrate it.</div>}
        {g.why && <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}><b>Why: </b>{g.why}</p>}
        <div class="chipbar" style={{ marginTop: 14 }}>
          {g.status === 'active' && <button class="btn primary sm" onClick={() => setCheckIn(true)}><Icon name="check" />Check in</button>}
          {g.status === 'draft' && <button class="btn primary sm" onClick={() => setStatus('active', `Goal set: ${g.title}`)}><Icon name="flag" />Start goal</button>}
          {g.status === 'active' && <button class="btn sm" onClick={() => setStatus('achieved', `Achieved: ${g.title}`)}>Achieved</button>}
          {g.status === 'active' && <button class="btn sm" onClick={() => setStatus('missed', `Missed: ${g.title}`)}>Missed</button>}
          {(g.status === 'active' || g.status === 'draft') && <button class="btn sm" onClick={() => setStatus('dropped', `Dropped: ${g.title}`)}>Drop</button>}
          {['achieved', 'missed', 'dropped'].includes(g.status) && <button class="btn sm" onClick={() => setStatus('active', `Reopened: ${g.title}`)}>Reopen</button>}
          <a class="btn sm" href={`#/goals/${g.id}/edit`}><Icon name="edit" />Edit</a>
          <button class="btn sm ghost danger" onClick={remove}><Icon name="trash" />Delete</button>
        </div>
      </section>

      <Card title="Key results">
        {g.keyResults.length === 0 ? <p class="muted small">None yet. <a href={`#/goals/${g.id}/edit`}>Add one</a> to make it measurable.</p> : (
          <ul class="list">
            {g.keyResults.map(k => (
              <li key={k.id} class="goal-row">
                <div class="top">
                  <div class="grow"><div class="t">{k.metric}</div><div class="s">{krText(k, v.values[k.id])}{k.auto ? ' · from the data' : ''}{k.direction === 'down' ? ' · lower is better' : ''}</div></div>
                  <Chip kind={v.krPct[k.id] >= 100 ? 'ok' : 'muted'}>{v.krPct[k.id]}%</Chip>
                </div>
                <GoalBar v={{ progress: v.krPct[k.id] }} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {(skills.length > 0 || items.length > 0) && (
        <Card title="Linked">
          {skills.length > 0 && <div class="chips">{skills.map(s => <Chip key={s!.id} kind="info">{s!.name}</Chip>)}</div>}
          {items.length > 0 && <ul class="list">{items.map(i => <li key={i.id} class="item"><div class="grow"><div class="t">{i.title}</div><div class="s">{i.status}</div></div></li>)}</ul>}
        </Card>
      )}

      <Card title={`Check-ins${g.checkIns.length ? ` (${g.checkIns.length})` : ''}`}>
        {g.checkIns.length === 0 ? <p class="muted small" style={{ margin: 0 }}>No check-in yet. Do one in the next 1:1.</p> : (
          <ul class="list">
            {[...g.checkIns].reverse().slice(0, isFull() ? 50 : 8).map(c => (
              <li key={c.on} class="item">
                <div class="grow">
                  <div class="t">{formatDate(c.on)} <span class="faint small">({relativeDays(c.on, today)})</span></div>
                  <div class="s">{g.keyResults.filter(k => c.values[k.id] !== undefined).map(k => `${k.metric}: ${krText(k, c.values[k.id])}`).join(' · ')}{c.confidence ? ` · confidence ${c.confidence}/5` : ''}</div>
                  {c.note && <div class="s" style={{ whiteSpace: 'pre-wrap' }}>{c.note}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {checkIn && <CheckInSheet goal={g} onClose={() => setCheckIn(false)} />}
    </div>
  );
}

export function goalTitle(params: Record<string, string>) { return app.repo.find('goal', params.id)?.title ?? 'Goal'; }

/** Goals card on a profile. */
export function MemberGoals({ m }: { m: Member }) {
  const [checkIn, setCheckIn] = useState<Goal | null>(null);
  const today = todayISO();
  const ctx = growthCtx();
  const list = goalsOf(ctx.goals, m.id).filter(g => g.status === 'active' || g.status === 'draft').map(g => ({ g, v: goalView(g, ctx, today) }))
    .sort((a, b) => healthRank(a.v.health) - healthRank(b.v.health));
  const closed = goalsOf(ctx.goals, m.id).filter(g => g.status === 'achieved').length;
  return (
    <Card title="Goals" action={<a class="btn sm" href={`#/goals/new/${m.id}`} aria-label={`New goal for ${m.shortName || m.name}`}><Icon name="plus" />Goal</a>}>
      {list.length === 0 ? <p class="muted small" style={{ margin: 0 }}>No active goal.{closed ? ` ${closed} achieved before.` : ''}</p>
        : <ul class="list">{list.map(({ g, v }) => <GoalRow key={g.id} g={g} v={v} onCheckIn={setCheckIn} />)}</ul>}
      {checkIn && <CheckInSheet goal={checkIn} onClose={() => setCheckIn(null)} />}
    </Card>
  );
}
