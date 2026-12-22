// Team building & knowledge sharing (PRD §6.14): events, the knowledge-share rota, buddy pairs, ideas.
import { useState } from 'preact/hooks';
import { addDays, formatDate, relativeDays, todayISO } from '../../core/dates';
import { activePairs, nextShareDue, pairDue, pulseByKind, rota, rotaWeeks, suggestPairs } from '../../core/calc/team';
import { TEAM_EVENT_KINDS, type BuddyPair, type Member, type TeamEvent, type TeamEventKind, type TeamIdea } from '../../core/model/types';
import { memberById, shortName } from '../../app/data';
import { go } from '../../app/router';
import { app, members, run, settings } from '../../app/state';
import { Card, Chip } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, DateField, Errors, Select, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { MemberPicker, Scale } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';

export const allEvents = () => app.repo.list('teamEvent').slice().sort((a, b) => b.date.localeCompare(a.date));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
type SheetState = null | { event?: TeamEvent; draft?: Partial<TeamEvent> } | { pair: true } | { idea?: TeamIdea };

/** What each member is learning now: the in-progress item, else the next planned one (a rota topic). */
function topics(): Map<string, string> {
  const out = new Map<string, string>();
  const items = app.repo.list('learningItem');
  for (const status of ['planned', 'in-progress'] as const) for (const i of items.filter(x => x.status === status)) out.set(i.memberId, i.title);
  return out;
}

export function EventsPage() {
  const today = todayISO();
  const [sheet, setSheet] = useState<SheetState>(location.hash.endsWith('/events/new') ? {} : null);
  const events = allEvents();
  const planned = events.filter(e => e.status === 'planned' && e.date >= today).reverse();
  const past = events.filter(e => e.status === 'held' || (e.status === 'planned' && e.date < today));
  const team = members();
  const close = () => { setSheet(null); if (location.hash.endsWith('/events/new')) go('/events'); };
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Team events</h1><p class="muted small">Team building, knowledge sharing and buddies: small things that build a team.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setSheet({})}><Icon name="plus" />Event</button></div>
      </div>
      <div class="grid2">
        <Card title="Coming up">
          {planned.length === 0 ? <p class="muted small">Nothing planned. A coffee together, a demo, a lunch: it does not need to be big.</p> : (
            <ul class="list">{planned.map(e => <EventRow key={e.id} e={e} onOpen={() => setSheet({ event: e })} />)}</ul>
          )}
        </Card>
        <Rota onPlan={draft => setSheet({ draft })} />
      </div>
      <div class="grid2">
        <Buddies team={team} onNew={() => setSheet({ pair: true })} />
        <Ideas onNew={() => setSheet({ idea: undefined })} onEdit={i => setSheet({ idea: i })} onUse={i => setSheet({ draft: { title: i.title, kind: i.kind, notes: i.notes } })} />
      </div>
      <Card title={`Past events${past.length ? ` (${past.length})` : ''}`}>
        {past.length === 0 ? <p class="muted small">No events yet.</p> : <>
          <PulseSummary events={past} />
          <ul class="list">{past.map(e => <EventRow key={e.id} e={e} onOpen={() => setSheet({ event: e })} />)}</ul>
        </>}
      </Card>
      {sheet && 'pair' in sheet ? <PairForm onClose={close} />
        : sheet && 'idea' in sheet ? <IdeaForm idea={sheet.idea} onClose={close} />
        : sheet ? <EventForm event={(sheet as { event?: TeamEvent }).event} draft={(sheet as { draft?: Partial<TeamEvent> }).draft} onClose={close} /> : null}
    </div>
  );
}

function EventRow({ e, onOpen }: { e: TeamEvent; onOpen: () => void }) {
  const today = todayISO();
  return (
    <li><button class="row" onClick={onOpen}>
      <div class="grow">
        <div class="t">{e.title}</div>
        <div class="s">{formatDate(e.date, { weekday: true })}{e.date >= today ? ` · ${relativeDays(e.date, today)}` : ''}{e.presenterId ? ` · by ${shortName(e.presenterId)}` : ''}{e.topic ? ` · ${e.topic}` : ''}{e.attendeeIds.length ? ` · ${e.attendeeIds.length} people` : ''}</div>
        <div class="chips"><Chip kind={e.kind === 'knowledge share' ? 'info' : 'accent'}>{e.kind}</Chip>
          {e.status === 'planned' && e.date < today && <Chip kind="warn">held? tap to note it</Chip>}
          {e.pulse && <Chip>liked {e.pulse}/5</Chip>}</div>
      </div>
    </button></li>
  );
}

function PulseSummary({ events }: { events: TeamEvent[] }) {
  const p = pulseByKind(events);
  if (!p.length) return null;
  return <p class="small">What the team enjoys: {p.map(x => `${x.kind} ${x.avg}/5 (${x.n})`).join(' · ')}</p>;
}

// ---------------- rota (TBD-02)
function Rota({ onPlan }: { onPlan: (d: Partial<TeamEvent>) => void }) {
  const s = settings();
  const today = todayISO();
  const rows = rota(members(), app.repo.list('teamEvent'), topics());
  const due = nextShareDue(app.repo.list('teamEvent'), s, today);
  const next = rows.find(r => !r.next);
  return (
    <Card title="Knowledge-share rota">
      {rows.length === 0 ? <p class="muted small">Add your team first.</p> : <>
        <p class="small">Every {rotaWeeks(s)} weeks someone presents what they are learning. Next session {due <= today ? 'is due now' : `due ${formatDate(due, { year: false })}`}.</p>
        {next && (
          <div class="notice">
            Next presenter: <strong>{next.member.shortName || next.member.name}</strong>{next.last ? ` (last ${formatDate(next.last, { year: false })})` : ' (not presented yet)'}{next.topic ? <> · topic idea: <em>{next.topic}</em></> : null}
            <div class="actions" style={{ marginTop: 6 }}><button class="btn sm primary" onClick={() => onPlan({ kind: 'knowledge share', title: `Knowledge share: ${next.topic ?? 'topic'}`, presenterId: next.member.id, topic: next.topic, date: due, attendeeIds: members().map(m => m.id) })}>Plan this session</button></div>
          </div>
        )}
        <ul class="list compact">{rows.map(r => (
          <li key={r.member.id} class="item"><div class="grow"><div class="t">{r.member.shortName || r.member.name}</div>
            <div class="s">{r.next ? `presents ${formatDate(r.next, { year: false })}` : r.last ? `last ${formatDate(r.last, { year: false })}` : 'not presented yet'}{r.topic ? ` · learning: ${r.topic}` : ''}</div></div></li>
        ))}</ul>
      </>}
    </Card>
  );
}

// ---------------- buddies (TBD-03)
function Buddies({ team, onNew }: { team: Member[]; onNew: () => void }) {
  const today = todayISO();
  const pairs = app.repo.list('buddyPair');
  const active = activePairs(pairs, today);
  const suggest = suggestPairs(team, pairs, today);
  const addSuggested = async () => {
    const changes = suggest.map(p => ({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 26), type: 'buddyPair' as const, next: { ...p, start: today } }));
    await run(`Paired ${changes.length} buddies`, () => app.cmd.apply(`Paired ${changes.length} buddies`, changes));
  };
  const end = (p: BuddyPair) => run('Pair ended', () => app.cmd.update('buddyPair', p.id, { end: today }, 'Pair ended'));
  const logSession = async (p: BuddyPair) => {
    await run(`Logged 1 h buddy session for ${shortName(p.menteeId)}`, () => app.cmd.create('learningLog', { memberId: p.menteeId, on: today, hours: 1, note: `Buddy session with ${shortName(p.mentorId)}` }, 'Logged a buddy session'));
  };
  return (
    <Card title="Buddy pairs" action={<button class="btn sm" onClick={onNew}><Icon name="plus" />Pair</button>}>
      <p class="muted small">An SAP-experienced buddy for each new-to-SAP member, changed every quarter. Sessions count as learning.</p>
      {active.length > 0 && <ul class="list">{active.map(p => (
        <li key={p.id} class="item"><div class="grow"><div class="t">{shortName(p.mentorId)} → {shortName(p.menteeId)}</div>
          <div class="s">since {formatDate(p.start, { year: false })}{p.focus ? ` · ${p.focus}` : ''}</div>
          {pairDue(p, today) && <div class="chips"><Chip kind="warn">a quarter together: time to change pairs?</Chip></div>}</div>
          <div class="actions"><button class="btn sm" onClick={() => logSession(p)} aria-label={`Log buddy session ${shortName(p.mentorId)} and ${shortName(p.menteeId)}`}>Log session</button>
            <button class="btn sm ghost" onClick={() => end(p)} aria-label={`End pair ${shortName(p.mentorId)} and ${shortName(p.menteeId)}`}>End</button></div></li>
      ))}</ul>}
      {suggest.length > 0 ? (
        <div class="notice">Suggested: {suggest.map(p => `${shortName(p.mentorId)} → ${shortName(p.menteeId)}`).join(', ')}
          <div class="actions" style={{ marginTop: 6 }}><button class="btn sm primary" onClick={addSuggested}>Use these pairs</button></div></div>
      ) : !active.length && <p class="faint small">Set each member's track (SAP experienced / new to SAP) on their profile to get suggestions.</p>}
    </Card>
  );
}

function PairForm({ onClose }: { onClose: () => void }) {
  const team = members();
  const [mentor, setMentor] = useState<string[]>([]);
  const [mentee, setMentee] = useState<string[]>([]);
  const [focus, setFocus] = useState('');
  const [start, setStart] = useState<string | undefined>(todayISO());
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = await run('Paired buddies', () => app.cmd.create('buddyPair', { mentorId: mentor[0] ?? '', menteeId: mentee[0] ?? '', start: start ?? '', focus }, 'Paired buddies'));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title="New buddy pair" onClose={onClose} footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="pair-form" class="btn primary">Save</button></>}>
      <form id="pair-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <MemberPicker label="Buddy (experienced)" value={mentor} set={setMentor} list={team} />
        <MemberPicker label="Learns with them" value={mentee} set={setMentee} list={team} />
        <Text label="Focus (optional)" value={focus} set={setFocus} placeholder="e.g. RAP basics, code reviews" />
        <DateField label="From" value={start} set={setStart} />
      </form>
    </Sheet>
  );
}

// ---------------- ideas (TBD-04)
function Ideas({ onNew, onEdit, onUse }: { onNew: () => void; onEdit: (i: TeamIdea) => void; onUse: (i: TeamIdea) => void }) {
  const list = app.repo.list('teamIdea').slice().sort((a, b) => (a.usedOn ? 1 : 0) - (b.usedOn ? 1 : 0) || a.title.localeCompare(b.title));
  return (
    <Card title="Ideas" action={<button class="btn sm" onClick={onNew}><Icon name="plus" />Idea</button>}>
      {list.length === 0 ? <p class="muted small">Keep a list of things the team could do (a bookshop hackathon, a lunch, a demo day), with a rough cost and effort.</p> : (
        <ul class="list">{list.map(i => (
          <li key={i.id} class="item"><div class="grow"><button class="link" onClick={() => onEdit(i)}>{i.title}</button>
            <div class="s">{i.kind} · cost {i.cost} · effort {i.effort}{i.usedOn ? ` · done ${formatDate(i.usedOn, { year: false })}` : ''}</div></div>
            <button class="btn sm" onClick={() => onUse(i)} aria-label={`Plan: ${i.title}`}>Plan it</button></li>
        ))}</ul>
      )}
    </Card>
  );
}

function IdeaForm({ idea, onClose }: { idea?: TeamIdea; onClose: () => void }) {
  const [f, setF] = useState({ title: idea?.title ?? '', kind: idea?.kind ?? 'team building' as TeamEventKind, cost: idea?.cost ?? 'low', effort: idea?.effort ?? 'low', notes: idea?.notes ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = idea ? await run('Saved idea', () => app.cmd.update('teamIdea', idea.id, f as Partial<TeamIdea>, 'Saved idea')) : await run('Added idea', () => app.cmd.create('teamIdea', f as Partial<TeamIdea>, 'Added idea'));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const del = async () => { if (idea) { await run('Deleted idea', () => app.cmd.remove('teamIdea', idea.id, 'Deleted idea')); onClose(); } };
  return (
    <Sheet title={idea ? 'Idea' : 'New idea'} onClose={onClose} footer={<>{idea && <button type="button" class="btn ghost danger" onClick={del}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="idea-form" class="btn primary">Save</button></>}>
      <form id="idea-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Idea" value={f.title} set={v => setF({ ...f, title: v })} autoFocus />
        <Select label="Kind" value={f.kind} set={v => setF({ ...f, kind: v as TeamEventKind })} options={TEAM_EVENT_KINDS.map(k => ({ value: k, label: cap(k) }))} />
        <div class="row2">
          <Select label="Cost" value={f.cost} set={v => setF({ ...f, cost: v as TeamIdea['cost'] })} options={['free', 'low', 'medium', 'high'].map(v => ({ value: v, label: cap(v) }))} />
          <Select label="Effort" value={f.effort} set={v => setF({ ...f, effort: v as TeamIdea['effort'] })} options={['low', 'medium', 'high'].map(v => ({ value: v, label: cap(v) }))} />
        </div>
        <Area label="Notes (optional)" rows={2} value={f.notes} set={v => setF({ ...f, notes: v })} />
      </form>
    </Sheet>
  );
}

// ---------------- event form (TBD-01, TBD-05)
function EventForm({ event, draft, onClose }: { event?: TeamEvent; draft?: Partial<TeamEvent>; onClose: () => void }) {
  const today = todayISO();
  const src = event ?? draft ?? {};
  const [f, setF] = useState({
    title: src.title ?? '', kind: (src.kind ?? 'team building') as TeamEventKind, date: src.date ?? addDays(today, 7), attendeeIds: src.attendeeIds ?? members().map(m => m.id),
    presenterId: src.presenterId, topic: src.topic ?? '', notes: src.notes ?? '', worked: src.worked ?? '', pulse: src.pulse,
  });
  const [problems, setProblems] = useState<string[]>([]);
  const isPast = f.date <= today;
  const team = members();
  const save = async (e: Event) => {
    e.preventDefault();
    // held: in the past, or today with how it went filled in; planned otherwise
    const status: TeamEvent['status'] = event?.status === 'cancelled' ? 'cancelled' : f.date < today || (isPast && (f.pulse || f.worked.trim())) ? 'held' : 'planned';
    const fields = { ...f, status } as Partial<TeamEvent>;
    const label = event ? 'Saved event' : status === 'held' ? 'Logged event' : 'Planned event';
    const res = event ? await run(label, () => app.cmd.update('teamEvent', event.id, fields, label)) : await run(label, () => app.cmd.create('teamEvent', fields, label));
    if (res.ok) {
      // an idea used for this event is marked as done
      const idea = app.repo.list('teamIdea').find(i => !i.usedOn && i.title === f.title);
      if (idea && status === 'held') await app.cmd.update('teamIdea', idea.id, { usedOn: f.date }, 'Idea used', { undoable: false });
      onClose();
    } else setProblems(res.problems);
  };
  const del = async () => {
    if (!event || !await confirmDialog({ title: 'Delete this event?', confirm: 'Delete', danger: true, body: <p>You can undo right after.</p> })) return;
    await run('Deleted event', () => app.cmd.remove('teamEvent', event.id, 'Deleted event'));
    onClose();
  };
  return (
    <Sheet title={event ? 'Team event' : 'New team event'} onClose={onClose}
      footer={<>{event && <button type="button" class="btn ghost danger" onClick={del}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="event-form" class="btn primary">Save</button></>}>
      <form id="event-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="What" value={f.title} set={v => setF({ ...f, title: v })} autoFocus placeholder="e.g. CAP bookshop demo, team lunch" />
        <div class="row2">
          <Select label="Kind" value={f.kind} set={v => setF({ ...f, kind: v as TeamEventKind })} options={TEAM_EVENT_KINDS.map(k => ({ value: k, label: cap(k) }))} />
          <DateField label="Date" value={f.date} set={v => setF({ ...f, date: v ?? today })} />
        </div>
        {f.kind === 'knowledge share' && <>
          <Select label="Presenter" value={f.presenterId ?? ''} set={v => setF({ ...f, presenterId: v || undefined })} options={[{ value: '', label: 'Pick a presenter' }, ...team.map(m => ({ value: m.id, label: m.name }))]} />
          <Text label="Topic" value={f.topic} set={v => setF({ ...f, topic: v })} />
        </>}
        <MemberPicker label="Who joins" multi value={f.attendeeIds} set={v => setF({ ...f, attendeeIds: v })} list={team} />
        <Area label="Notes (optional)" rows={2} value={f.notes} set={v => setF({ ...f, notes: v })} />
        {isPast && <>
          <Area label="What worked (optional)" rows={2} value={f.worked} set={v => setF({ ...f, worked: v })} />
          <Scale label="How did the team like it?" value={f.pulse} set={v => setF({ ...f, pulse: v })} hint={['not much', 'loved it']} />
        </>}
      </form>
    </Sheet>
  );
}

/** Profile: the member's buddy (TBD-03) */
export function BuddyLine({ m }: { m: Member }) {
  const today = todayISO();
  const pairs = activePairs(app.repo.list('buddyPair'), today).filter(p => p.mentorId === m.id || p.menteeId === m.id);
  if (!pairs.length) return null;
  return <p class="small buddy-line"><Icon name="users" /> {pairs.map(p => p.mentorId === m.id ? `Buddy for ${memberById(p.menteeId)?.shortName ?? 'someone'}` : `Learns with ${memberById(p.mentorId)?.shortName ?? 'someone'}`).join(' · ')}</p>;
}
