// Learning (PRD §6.7 LRN-01…06): the team's pace against the weekly target, stalled learning, certifications;
// a member's paths in order with ETA, and the log of hours.
import { useState } from 'preact/hooks';
import { addDays, formatDate, relativeDays, todayISO } from '../../core/dates';
import { BENCH_PCT, weekAlloc } from '../../core/calc/alloc';
import { certifications, itemEta, itemHours, learningSummary, paths, weeklyTarget, type Eta, type PathView } from '../../core/calc/learning';
import { weekStartOf } from '../../core/calc/people';
import { LEARNING_KIND_LABELS, type LearningItem, type LearningLog, type Member } from '../../core/model/types';
import { allocCtx, memberById, shortName } from '../../app/data';
import { isFull } from '../../app/prefs';
import { app, members, run, settings } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { ItemForm, LogForm, TemplateSheet } from './forms';
import { LibraryCard } from './Library';

const h = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} h`;

/** A date, with the year only when it is not this year. */
export const dateY = (d: string, today = todayISO()) => formatDate(d, { year: d.slice(0, 4) !== today.slice(0, 4) });

export function etaText(e: Eta): string {
  if (e.kind === 'done') return e.on ? `done ${dateY(e.on)}` : 'done';
  if (e.kind === 'none') return e.why === 'no-hours' ? 'no planned hours' : 'no ETA (no hours logged lately)';
  return `ETA ${dateY(e.on)}${e.late ? ' (after the due date)' : ''}`;
}

/** Weekly target for a member: higher when they are on bench this week (only when allocation is known). */
function targetFor(m: Member, ws: string): number {
  const ctx = allocCtx();
  const known = ctx.allocations.some(a => a.memberId === m.id && a.layer !== 'plan');
  return weeklyTarget(settings(), known && weekAlloc(m, ws, ctx).confirmed < BENCH_PCT);
}

type SheetState = null | { log: string | true } | { item: LearningItem } | { add: string | true } | { editLog: LearningLog } | { template: string };

export function LearningPage() {
  const [sheet, setSheet] = useState<SheetState>(null);
  const today = todayISO();
  const ws = weekStartOf(today, settings().weekStart);
  const people = members({ withMe: true });
  const items = app.repo.list('learningItem');
  const logs = app.repo.list('learningLog');
  const certs = certifications(items).filter(i => i.cert?.result !== 'pass' || (i.cert.resultOn ?? '') >= addDays(today, -365));
  if (!people.length) return <div class="page"><Card><Empty icon="cap" title="Add your team first" action={<><a class="btn primary" href="#/team">Team</a><a class="btn" href="#/learning/library">Learning library</a></>}>Learning belongs to people. The library of topics works without them.</Empty></Card></div>;
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Learning</h1><p class="muted small">Pace is the average of the last 4 weeks. Target {h(settings().learningHoursTarget ?? 4)} a week, {h(settings().benchLearningHours ?? 10)} on bench.</p></div>
        <div class="actions">
          <a class="btn" href="#/learning/library"><Icon name="cap" />Library</a>
          <button class="btn" onClick={() => setSheet({ add: true })}><Icon name="plus" />Learning item</button>
          <button class="btn primary" onClick={() => setSheet({ log: true })}><Icon name="clock" />Log hours</button>
        </div>
      </div>
      <Card pad={false}>
        <ul class="list">
          {people.map(m => {
            const s = learningSummary(m, items, logs, today, ws);
            const target = targetFor(m, ws);
            const p = paths(items, logs, m.id, today).find(x => x.name !== 'Other learning');
            return (
              <li key={m.id}>
                <a class="row" href={`#/learning/member/${m.id}`}>
                  <Avatar name={m.name} colour={m.colour} />
                  <div class="grow">
                    <div class="t">{m.isMe ? `${m.name} (me)` : m.name}</div>
                    <div class="s">{h(s.week)} of {h(target)} this week · pace {h(s.pace)}/week{p ? ` · ${p.name} ${p.pct}%` : s.inProgress + s.planned ? ` · ${s.inProgress} in progress` : ' · nothing planned'}</div>
                  </div>
                  {s.stalled ? <Chip kind="warn">Stalled</Chip> : s.week >= target && target > 0 ? <Chip kind="ok">On target</Chip> : null}
                  <Icon name="chevron-right" class="chev" />
                </a>
              </li>
            );
          })}
        </ul>
      </Card>
      <LibraryCard />
      <Card title="Certifications">
        {!certs.length ? <p class="muted small" style={{ margin: 0 }}>None planned. Add a learning item of kind "Certification" with its exam date.</p> : (
          <ul class="list">{certs.map(i => (
            <li key={i.id} class="item">
              <div class="grow"><button class="plain t" onClick={() => setSheet({ item: i })}>{i.title}</button>
                <div class="s">{shortName(i.memberId)} · {i.cert?.result === 'pass' ? `passed ${formatDate(i.cert.resultOn ?? i.doneOn, { year: false })}` : i.cert?.result === 'fail' ? 'not passed yet' : i.cert?.examDate ? `exam ${formatDate(i.cert.examDate, { year: false })} (${relativeDays(i.cert.examDate, today)})` : 'no exam date yet'}</div></div>
              {i.cert?.result === 'pass' ? <Chip kind="ok">Passed</Chip> : i.cert?.examDate ? <Chip kind="info">Booked</Chip> : <Chip>Planned</Chip>}
            </li>
          ))}</ul>
        )}
      </Card>
      <Sheets sheet={sheet} close={() => setSheet(null)} />
    </div>
  );
}

function Sheets({ sheet, close }: { sheet: SheetState; close: () => void }) {
  if (!sheet) return null;
  if ('log' in sheet) return <LogForm memberId={sheet.log === true ? undefined : sheet.log} onClose={close} />;
  if ('editLog' in sheet) return <LogForm log={sheet.editLog} onClose={close} />;
  if ('item' in sheet) return <ItemForm item={sheet.item} onClose={close} />;
  if ('add' in sheet) return <ItemForm memberId={sheet.add === true ? undefined : sheet.add} onClose={close} />;
  return <TemplateSheet memberId={sheet.template} onClose={close} />;
}

export function MemberLearningPage({ params }: { params: Record<string, string> }) {
  const [sheet, setSheet] = useState<SheetState>(null);
  const m = memberById(params.member);
  if (!m) return <div class="page"><Card><Empty icon="users" title="Member not found" action={<a class="btn" href="#/learning">Learning</a>} /></Card></div>;
  const today = todayISO();
  const ws = weekStartOf(today, settings().weekStart);
  const items = app.repo.list('learningItem');
  const logs = app.repo.list('learningLog');
  const s = learningSummary(m, items, logs, today, ws);
  const target = targetFor(m, ws);
  const list = paths(items, logs, m.id, today);
  const recent = logs.filter(l => l.memberId === m.id).sort((a, b) => b.on.localeCompare(a.on) || b.createdAt.localeCompare(a.createdAt)).slice(0, isFull() ? 20 : 8);
  const who = m.isMe ? 'me' : m.shortName || m.name;
  return (
    <div class="page narrow">
      <div class="page-head">
        <div class="grow"><h1>{m.isMe ? 'My learning' : `${m.shortName || m.name}'s learning`}</h1>
          <p class="muted small">{s.last ? `Last logged ${relativeDays(s.last, today)}` : 'No hours logged yet'}</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setSheet({ log: m.id })} aria-label={`Log hours for ${who}`}><Icon name="clock" />Log hours</button></div>
      </div>
      <div class="stats card card-pad">
        <div><div class="n">{h(s.week)}</div><div class="l">this week of {h(target)}</div></div>
        <div><div class="n">{h(s.pace)}</div><div class="l">a week (last 4)</div></div>
        <div><div class="n">{s.inProgress}</div><div class="l">in progress</div></div>
        <div><div class="n">{s.done}</div><div class="l">done</div></div>
      </div>
      {s.stalled && <div class="notice warn"><Icon name="alert" /> Stalled: nothing logged for {s.stalled.days} days with something in progress. Ask what blocks it and protect learning time.</div>}
      <div class="chipbar">
        <button class="btn sm" onClick={() => setSheet({ add: m.id })}><Icon name="plus" />Learning item</button>
        <button class="btn sm" onClick={() => setSheet({ template: m.id })}><Icon name="layers" />Add a path from a template</button>
        <a class="btn sm" href={`#/skills/member/${m.id}`}><Icon name="chart" />Skills</a>
      </div>
      {!list.length && <Card><Empty icon="cap" title="No learning planned" action={<button class="btn primary" onClick={() => setSheet({ template: m.id })}>Add a path from a template</button>}>
        Start from a path ({m.track === 'sap-experienced' ? 'ABAP → ABAP Cloud & CAP' : m.isMe ? 'technical + leadership' : 'New to SAP → BTP CAP developer'}) and change it to fit, or add items one by one.</Empty></Card>}
      {list.map(p => <PathCard key={p.name} p={p} logs={logs} today={today} onOpen={i => setSheet({ item: i })} />)}
      {recent.length > 0 && (
        <Card title="Hours logged">
          <ul class="list">{recent.map(l => (
            <li key={l.id} class="item">
              <div class="grow"><button class="plain t" onClick={() => setSheet({ editLog: l })}>{h(l.hours)} · {formatDate(l.on, { weekday: true, year: false })}</button>
                <div class="s">{l.itemId ? app.repo.find('learningItem', l.itemId)?.title ?? 'Deleted item' : 'General learning'}{l.note ? ` · ${l.note}` : ''}</div></div>
            </li>
          ))}</ul>
        </Card>
      )}
      <Sheets sheet={sheet} close={() => setSheet(null)} />
    </div>
  );
}

function PathCard({ p, logs, today, onOpen }: { p: PathView; logs: LearningLog[]; today: string; onOpen: (i: LearningItem) => void }) {
  const full = isFull();
  const next = (i: LearningItem) => {
    const status = i.status === 'planned' ? 'in-progress' : i.status === 'in-progress' ? 'done' : 'planned';
    const label = status === 'done' ? `Done: ${i.title}` : status === 'in-progress' ? `Started: ${i.title}` : `Back to planned: ${i.title}`;
    void run(label, () => app.cmd.update('learningItem', i.id, { status, start: i.start ?? (status === 'in-progress' ? today : undefined), doneOn: status === 'done' ? today : undefined }, label));
  };
  return (
    <Card title={p.name} action={<span class="muted small">{p.done} of {p.total} · {p.pct}%</span>}>
      <div class="progress" aria-hidden="true"><span style={{ width: `${p.pct}%` }} /></div>
      <p class="small muted" style={{ margin: '6px 0 0' }}>{p.hoursLeft > 0 ? `${h(p.hoursLeft)} left · ` : ''}{etaText(p.eta)}{p.due ? ` · due ${dateY(p.due)}` : ''}</p>
      <ul class="list">
        {p.items.filter(i => full || i.status !== 'done' || p.items.length <= 6).map(i => {
          const logged = itemHours(logs, i.id);
          const e = itemEta(i, logs, today);
          return (
            <li key={i.id} class={`path-step ${i.status === 'done' ? 'done' : ''}`}>
              <button type="button" class={`step-tick ${i.status === 'done' ? 'done' : i.status === 'in-progress' ? 'going' : ''}`}
                aria-label={`${i.title}: ${i.status === 'planned' ? 'start' : i.status === 'in-progress' ? 'mark done' : 'back to planned'}`} onClick={() => next(i)}>
                {i.status === 'done' && <Icon name="check" />}
              </button>
              <div class="grow">
                <button class="plain t" onClick={() => onOpen(i)}>{i.title}</button>
                <div class="s">
                  {LEARNING_KIND_LABELS[i.kind]}{i.plannedHours ? ` · ${h(logged)} of ${h(i.plannedHours)}` : logged ? ` · ${h(logged)}` : ''}
                  {i.status === 'in-progress' && ` · ${etaText(e)}`}{i.status === 'planned' && i.due && ` · due ${dateY(i.due)}`}
                </div>
              </div>
              {i.status === 'in-progress' && <Chip kind="info">In progress</Chip>}
              {i.kind === 'certification' && i.cert?.result === 'pass' && <Chip kind="ok">Passed</Chip>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Learning card on a profile. */
export function MemberLearning({ m }: { m: Member }) {
  const [log, setLog] = useState(false);
  const today = todayISO();
  const ws = weekStartOf(today, settings().weekStart);
  const items = app.repo.list('learningItem');
  const logs = app.repo.list('learningLog');
  const s = learningSummary(m, items, logs, today, ws);
  const target = targetFor(m, ws);
  const p = paths(items, logs, m.id, today)[0];
  const going = items.filter(i => i.memberId === m.id && i.status === 'in-progress').slice(0, 2);
  return (
    <Card title="Learning" action={<a class="btn sm ghost" href={`#/learning/member/${m.id}`}>Open</a>}>
      <p class="small" style={{ margin: 0 }}>{h(s.week)} of {h(target)} this week · pace {h(s.pace)}/week</p>
      {s.stalled && <p class="small" style={{ margin: '4px 0 0', color: 'var(--warn)' }}>Stalled for {s.stalled.days} days.</p>}
      {p && <p class="small muted" style={{ margin: '4px 0 0' }}>{p.name}: {p.pct}% · {etaText(p.eta)}</p>}
      {going.length > 0 && <ul class="list">{going.map(i => <li key={i.id} class="item"><div class="grow"><div class="t">{i.title}</div><div class="s">{h(itemHours(logs, i.id))}{i.plannedHours ? ` of ${h(i.plannedHours)}` : ''}</div></div></li>)}</ul>}
      {!p && <p class="muted small" style={{ margin: '4px 0 0' }}>No learning planned.</p>}
      <div class="chipbar" style={{ marginTop: 10 }}><button class="btn sm" onClick={() => setLog(true)} aria-label={`Log learning hours for ${m.shortName || m.name}`}><Icon name="plus" />Hours</button></div>
      {log && <LogForm memberId={m.id} onClose={() => setLog(false)} />}
    </Card>
  );
}
