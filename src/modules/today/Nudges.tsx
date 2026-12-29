// Today's nudges (PRD §6.15) and agenda: what needs you, most urgent first. Snooze and dismiss are records
// with a fixed id per nudge, so every device agrees.
import { useState } from 'preact/hooks';
import { addDays, formatDate, relativeDays } from '../../core/dates';
import { activeNudges, nudgeStateId, snoozeDate, type Nudge } from '../../core/calc/nudges';
import { byOneOnOneUrgency, draftFor, isOpen, sortPoints } from '../../core/calc/people';
import { PLAYBOOK } from '../../core/content/coach';
import { isFull } from '../../app/prefs';
import { teamData } from '../../app/data';
import { app, members, run } from '../../app/state';
import { Avatar, Card, Chip } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { HabitsCard } from '../lead/Lead';

const PRIO = { now: { kind: 'risk', label: 'now' }, week: { kind: 'warn', label: 'this week' }, fyi: { kind: 'muted', label: 'fyi' } } as const;

function setState(n: Nudge, patch: { snoozedUntil?: string; dismissedOn?: string }, label: string) {
  return run(label, () => app.cmd.upsert('nudgeState', nudgeStateId(n.key), { key: n.key, ...patch }, label));
}

export function NudgesCard() {
  const d = teamData();
  const [all, setAll] = useState(false);
  const list = activeNudges(d);
  if (!d.members.length) return null;
  const limit = all || isFull() ? list.length : 3;
  return (
    <Card title="Needs you" action={list.length ? <span class="muted small">{list.length}</span> : undefined}>
      {list.length === 0 ? <p class="muted small">Nothing urgent. A good moment to look for a small win or plan a 1:1.</p> : (
        <div>
          {list.slice(0, limit).map(n => {
            const pb = n.playbook ? PLAYBOOK.find(p => p.id === n.playbook) : undefined;
            return (
              <div key={n.key} class="nudge">
                <div class="actions" style={{ alignItems: 'baseline' }}>
                  <span class="t grow">{n.title}</span>
                  <Chip kind={PRIO[n.priority].kind}>{PRIO[n.priority].label}</Chip>
                </div>
                <div class="why">{n.why}{pb && isFull() && <> · <a href={`#/lead/playbook/${pb.id}`}>{pb.title}</a></>}</div>
                <div class="actions">
                  {n.actions.map(a => <a key={a.href} class="btn sm primary" href={a.href}>{a.label}</a>)}
                  <button class="btn sm ghost" onClick={() => setState(n, { snoozedUntil: snoozeDate(d.today, 1) }, 'Snoozed until tomorrow')}>Tomorrow</button>
                  <button class="btn sm ghost" onClick={() => setState(n, { snoozedUntil: snoozeDate(d.today, 7) }, 'Snoozed for a week')}>Next week</button>
                  <button class="btn sm ghost" aria-label={`Dismiss: ${n.title}`} onClick={() => setState(n, { dismissedOn: d.today }, 'Dismissed')}><Icon name="x" /></button>
                </div>
              </div>
            );
          })}
          {list.length > limit && <button class="btn sm ghost" onClick={() => setAll(true)}>Show {list.length - limit} more</button>}
        </div>
      )}
    </Card>
  );
}

export function AgendaCard() {
  const d = teamData();
  const team = members();
  if (!team.length) return null;
  const soon = addDays(d.today, 6);
  const due = byOneOnOneUrgency(team, d.oneOnOnes, d.today).filter(x => draftFor(d.oneOnOnes, { memberId: x.member.id }) || (!x.timing.last && !x.timing.missed) || x.timing.dueOn <= soon).slice(0, isFull() ? 10 : 4);
  const points = d.points.filter(p => isOpen(p) && p.due && p.due <= addDays(d.today, 3)).sort(sortPoints).slice(0, 5);
  if (!due.length && !points.length) return null;
  return (
    <Card title="Coming up" action={<a class="btn sm ghost" href="#/one-on-one">1:1s</a>}>
      <ul class="list">
        {due.map(({ member: m, timing: t }) => (
          <li key={m.id}><a class="row" href={`#/one-on-one/start/${m.id}`}>
            <Avatar name={m.name} colour={m.colour} size="sm" />
            <div class="grow"><div class="t">1:1 {m.shortName || m.name}</div>
              <div class="s">{draftFor(d.oneOnOnes, { memberId: m.id }) ? 'in progress' : t.missed && t.overdueBy <= 0 ? `missed, moved to ${relativeDays(t.dueOn, d.today)}` : !t.last && !t.missed ? 'first 1:1' : t.overdueBy > 0 ? `${t.overdueBy} d overdue` : `due ${relativeDays(t.dueOn, d.today)}`}</div></div>
            <Icon name="chevron-right" class="chev" />
          </a></li>
        ))}
        {points.map(p => (
          <li key={p.id}><a class="row" href={`#/points/${p.id}`}>
            <Icon name="target" />
            <div class="grow"><div class="t">{p.title}</div><div class="s"><span class={p.due! < d.today ? 'flag-overdue' : ''}>due {formatDate(p.due, { year: false })}</span></div></div>
          </a></li>
        ))}
      </ul>
    </Card>
  );
}

export function HabitsToday() {
  if (!members().length) return null;
  return <HabitsCard d={teamData()} compact />;
}
