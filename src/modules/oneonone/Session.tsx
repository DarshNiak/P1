// The 1:1 session (PRD ONE-02 … ONE-12): timer, carried-over points, parked notes, pulse, a question prompt,
// "ask about", +Point/+Win/+Note chips, notes that save themselves, a context panel and the Finish sheet.
import { useEffect, useRef, useState } from 'preact/hooks';
import { addDays, daysBetween, formatDate, todayISO } from '../../core/dates';
import { followUpMessage, oneOnOneSummary } from '../../core/calc/lead';
import { doneOneOnOnes, isOpen, lastPulse, lastWinDate, pointsOfMember, promptTopics, sortPoints, winsOf } from '../../core/calc/people';
import { PULSE_FACES, QUESTIONS, TOPIC_LABELS } from '../../core/content/coach';
import { MISSED_BY_LABELS, type Goal, type Member, type Note, type OneOnOne, type OpenPoint, type PersonalItem, type Pulse, type Scale5 } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { allNotes, allOneOnOnes, allPoints, allWins } from '../../app/data';
import { isFull } from '../../app/prefs';
import { go } from '../../app/router';
import { app, run, stakeholders } from '../../app/state';
import { Avatar, Card, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, DateField, NumberField } from '../../ui/form';
import { MemberReadiness } from '../pipeline/Readiness';
import { Icon } from '../../ui/icons';
import { Scale } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';
import { NoteForm } from '../capture/NoteForm';
import { PointForm } from '../points/PointForm';
import { ownerName, togglePoint } from '../points/Points';
import { WinForm, sayThanks } from '../wins/WinForm';
import { workloadFromPulse } from '../allocation/workload';
import { stripBase as fieldsOf } from '../../core/commands/commands';
import { activeGoals, goalView } from '../../core/calc/goals';
import { growthCtx } from '../../app/data';
import { CheckInSheet, GoalBar, HealthChip } from '../goals/bits';
import { LogForm } from '../learning/forms';
import { ProjectsCard, ProjectsDone } from './Projects';
import { FavLinks } from '../../ui/links';
import { MissedForm } from './Missed';

const quiet = { undoable: false } as const;
async function patch(o: OneOnOne, fields: Partial<OneOnOne>) {
  try { await app.cmd.update('oneOnOne', o.id, fields, 'Saved 1:1', quiet); }
  catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
}

function Timer({ since }: { since?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!since) return null;
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 1000));
  const txt = s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return <span class="timer" role="timer" aria-label="Time in this 1:1"><Icon name="clock" /> {txt}</span>;
}

/** The personal item least recently asked about (hobbies, goals the member shared). */
function askAbout(m: Member): { item: PersonalItem; kind: 'hobbies' | 'goals' } | null {
  const all = [...m.personal.hobbies.map(item => ({ item, kind: 'hobbies' as const })), ...m.personal.goals.map(item => ({ item, kind: 'goals' as const }))];
  return all.sort((a, b) => (a.item.lastAskedOn ?? '').localeCompare(b.item.lastAskedOn ?? ''))[0] ?? null;
}

async function markAsked(m: Member, kind: 'hobbies' | 'goals', id: string, update?: string) {
  const today = todayISO();
  const text = update?.trim();
  // PER-04: a one-line update, never a metric
  const list = m.personal[kind].map(i => (i.id === id ? { ...i, lastAskedOn: today, updates: text ? [...i.updates, { on: today, text }].slice(-20) : i.updates } : i));
  await run(text ? 'Noted the update' : 'Noted: asked', () => app.cmd.update('member', m.id, { personal: { ...m.personal, [kind]: list } }, text ? 'Noted the update' : 'Asked about it'));
}

function AskAbout({ m, ask, today }: { m: Member; ask: { item: PersonalItem; kind: 'hobbies' | 'goals' }; today: string }) {
  const [upd, setUpd] = useState('');
  const last = ask.item.updates.at(-1);
  return (
    <div class="ask">
      Ask about: <strong>{ask.item.text}</strong>{ask.item.lastAskedOn ? <span class="faint"> · last asked {formatDate(ask.item.lastAskedOn, { year: false })}</span> : null}
      {last && <div class="faint xs">Last time: {last.text}</div>}
      {ask.item.lastAskedOn !== today && (
        <form class="ask-form" onSubmit={e => { e.preventDefault(); void markAsked(m, ask.kind, ask.item.id, upd); setUpd(''); }}>
          {ask.kind === 'goals' && <input class="input" aria-label={`Update on ${ask.item.text} (optional)`} placeholder="One-line update (optional)" value={upd} maxLength={500} onInput={e => setUpd((e.target as HTMLInputElement).value)} />}
          <button class="btn sm ghost">Asked</button>
        </form>
      )}
    </div>
  );
}

export function OneOnOneSession({ params }: { params: Record<string, string> }) {
  const o = app.repo.find('oneOnOne', params.id);
  if (!o) return <div class="page"><Card><Empty icon="chat" title="This 1:1 no longer exists" action={<a class="btn" href="#/one-on-one">All 1:1s</a>} /></Card></div>;
  const m = o.withMemberId ? app.repo.find('member', o.withMemberId) : undefined;
  if (!m) return <div class="page"><Card><Empty icon="chat" title="This person was removed" /></Card></div>;
  return o.status === 'done' ? <DoneView o={o} m={m} /> : o.status === 'missed' ? <MissedView o={o} m={m} /> : <Live o={o} m={m} />;
}

function MissedView({ o, m }: { o: OneOnOne; m: Member }) {
  const [edit, setEdit] = useState(false);
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>1:1 with {m.shortName || m.name}: missed</h1>
        <p class="muted small">Planned for {formatDate(o.date)} · {MISSED_BY_LABELS[o.missedBy ?? 'other'].toLowerCase()}{o.nextDate ? ` · moved to ${formatDate(o.nextDate)}` : ''}</p></div></div>
      {o.summary && <Card><p style={{ margin: 0 }}>{o.summary}</p></Card>}
      <div class="actions"><button class="btn" onClick={() => setEdit(true)}><Icon name="edit" />Edit</button><a class="btn primary" href={`#/one-on-one/start/${m.id}`}><Icon name="chat" />Start the 1:1 now</a><a class="btn ghost" href={`#/member/${m.id}`}>To {m.shortName || m.name}'s profile</a></div>
      {edit && <MissedForm m={m} o={o} onClose={() => setEdit(false)} />}
    </div>
  );
}

function Live({ o, m }: { o: OneOnOne; m: Member }) {
  const today = todayISO();
  const [notes, setNotes] = useState(o.notes);
  const saved = useRef(o.notes);
  const [sheet, setSheet] = useState<null | 'point' | 'win' | 'note' | 'finish' | 'learning' | 'missed' | { point: OpenPoint } | { goal: Goal }>(null);
  const [qi, setQi] = useState(0);
  const latest = useRef(o);
  latest.current = o;

  // notes save themselves 2 s after typing stops, and when leaving the page
  useEffect(() => {
    if (notes === saved.current) return;
    const t = setTimeout(() => { saved.current = notes; void patch(latest.current, { notes }); }, 2000);
    return () => clearTimeout(t);
  }, [notes]);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  useEffect(() => () => {
    const cur = app.repo.find('oneOnOne', latest.current.id);
    if (cur && cur.status === 'draft' && notesRef.current !== saved.current) void patch(cur, { notes: notesRef.current });
  }, []);
  const projectFlush = useRef(new Map<string, () => Promise<void>>()).current;
  const flush = async () => {
    for (const f of [...projectFlush.values()]) await f();
    if (notes !== saved.current) { saved.current = notes; await patch(app.repo.find('oneOnOne', o.id) ?? latest.current, { notes }); }
  };

  const points = allPoints();
  const carried = pointsOfMember(points, m.id).filter(p => isOpen(p) || o.closedIds.includes(p.id)).filter(p => !o.createdIds.includes(p.id)).sort(sortPoints);
  const parked = allNotes().filter(n => n.memberIds.includes(m.id) && n.forOneOnOne && (!n.discussedIn || n.discussedIn === o.id) && !o.createdIds.includes(n.id));
  const created = o.createdIds.map(id => app.repo.get(id)).filter((r): r is NonNullable<typeof r> => !!r && !r.deletedAt);
  const wins = allWins();
  const lw = lastWinDate(wins, m.id);
  const topics = promptTopics({ daysSinceWin: lw ? daysBetween(lw, today) : undefined, lastPulse: lastPulse(allOneOnOnes(), m.id), newToSap: m.track === 'new-to-sap' });
  const questions = topics.flatMap(t => QUESTIONS[t].map(q => ({ t, q })));
  const prompt = questions[qi % questions.length];
  const ask = askAbout(m);
  const goals = activeGoals(app.repo.list('goal'), m.id);

  const setPulse = (k: keyof Pulse, v: number | undefined) => patch(o, { pulse: { ...o.pulse, [k]: v as Scale5 | undefined } });
  const addCreated = (id: string) => { const cur = app.repo.find('oneOnOne', o.id); if (cur) void patch(cur, { createdIds: [...cur.createdIds, id] }); };
  const tickPoint = async (p: OpenPoint) => {
    const closing = isOpen(p);
    const res = await togglePoint(p);
    if (!res.ok) return;
    const cur = app.repo.find('oneOnOne', o.id)!;
    await patch(cur, { closedIds: closing ? [...new Set([...cur.closedIds, p.id])] : cur.closedIds.filter(x => x !== p.id) });
  };
  const tickNote = (n: Note) => run(n.discussedIn ? 'Back on the agenda' : 'Discussed', () => app.cmd.update('note', n.id, { discussedIn: n.discussedIn ? undefined : o.id }));
  const discard = async () => {
    if (!await confirmDialog({ title: 'Discard this 1:1?', confirm: 'Discard', danger: true, body: <p>The notes and pulse of this session are deleted. Points, wins and notes you added stay.</p> })) return;
    await run('Discarded 1:1', () => app.cmd.remove('oneOnOne', o.id, 'Discarded 1:1'));
    go('/one-on-one');
  };

  return (
    <div class="page">
      <div class="session-head">
        <Avatar name={m.name} colour={m.colour} size="lg" />
        <div class="grow"><h1 style={{ margin: 0 }}>1:1 with {m.shortName || m.name}</h1><p class="muted small" style={{ margin: 0 }}>{formatDate(o.date, { weekday: true })}</p></div>
        <Timer since={o.startedAt} />
      </div>
      <FavLinks links={m.links} />

      <div class={`session ${isFull() ? 'with-context' : ''}`}>
        <div class="stack">
          {prompt && (
            <div class="prompt">
              <Icon name="bulb" />
              <div class="grow"><div class="faint xs">{TOPIC_LABELS[prompt.t]}</div><div>{prompt.q}</div></div>
              <button class="icon-btn" aria-label="Another question" title="Another question" onClick={() => setQi(qi + 1)}><Icon name="refresh" /></button>
            </div>
          )}
          {ask && <AskAbout key={ask.item.id} m={m} ask={ask} today={today} />}

          <Card title="Agenda">
            {carried.length === 0 && parked.length === 0 ? <p class="muted small">Nothing carried over. Start with them: what is on their mind?</p> : (
              <ul class="list">
                {carried.map(p => {
                  const done = !isOpen(p);
                  return (
                    <li key={p.id} class={`item ${done ? 'done' : ''}`}>
                      <button class={`tickbox ${done ? 'on' : ''}`} role="checkbox" aria-checked={done} aria-label={`Done: ${p.title}`} onClick={() => tickPoint(p)}>{done && <Icon name="check" />}</button>
                      <button class="grow" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }} onClick={() => setSheet({ point: p })}>
                        <div class="t">{p.title}</div>
                        <div class="s">{ownerName(p)}{p.due ? ` · due ${formatDate(p.due, { year: false })}` : ''}</div>
                      </button>
                    </li>
                  );
                })}
                {parked.map(n => (
                  <li key={n.id} class={`item ${n.discussedIn ? 'done' : ''}`}>
                    <button class={`tickbox ${n.discussedIn ? 'on' : ''}`} role="checkbox" aria-checked={!!n.discussedIn} aria-label={`Discussed: ${n.text}`} onClick={() => tickNote(n)}>{n.discussedIn && <Icon name="check" />}</button>
                    <div class="grow"><div class="t">{n.text}</div><div class="s">parked note · {formatDate(n.date, { year: false })}</div></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <ProjectsCard o={o} m={m} flushers={projectFlush} />

          <Card title="Pulse">
            <div class="stack">
              <Scale label="Mood" value={o.pulse.mood} set={v => setPulse('mood', v)} labels={PULSE_FACES} />
              <Scale label="Workload" value={o.pulse.workload} set={v => setPulse('workload', v)} hint={['light', 'too much']} />
              <Scale label="Stress" value={o.pulse.stress} set={v => setPulse('stress', v)} hint={['calm', 'very high']} />
              <NumberField label="Hours worked last week (optional)" value={o.pulse.actualHours} set={v => patch(o, { pulse: { ...o.pulse, actualHours: v } })} min={0} max={120} />
            </div>
          </Card>

          <Card title="Notes" action={<span class="faint xs">{notes === saved.current ? 'saved' : 'saving…'}</span>}>
            <Area label="Notes" rows={8} value={notes} set={setNotes} maxLength={20000} placeholder="What they said, what you noticed…" />
            <div class="chipbar">
              <button class="btn sm" onClick={() => setSheet('point')}><Icon name="plus" />Point</button>
              <button class="btn sm" onClick={() => setSheet('win')}><Icon name="plus" />Win</button>
              <button class="btn sm" onClick={() => setSheet('note')}><Icon name="plus" />Note</button>
              {goals.length > 0
                ? goals.map(g => <button key={g.id} class="btn sm" onClick={() => setSheet({ goal: g })} aria-label={`Goal update: ${g.title}`}><Icon name="flag" />{goals.length === 1 ? 'Goal update' : g.title.slice(0, 24)}</button>)
                : <a class="btn sm" href={`#/goals/new/${m.id}`}><Icon name="flag" />Set a goal</a>}
              <button class="btn sm" onClick={() => setSheet('learning')}><Icon name="plus" />Learning hours</button>
            </div>
            {created.length > 0 && (
              <ul class="list">
                {created.map(r => (
                  <li key={r.id} class="item">
                    <Icon name={r.type === 'win' ? 'star' : r.type === 'openPoint' ? 'target' : r.type === 'learningLog' ? 'cap' : 'note'} />
                    <div class="grow"><div class="t">{r.type === 'note' ? r.text : r.type === 'learningLog' ? `${r.hours} h learning` : 'title' in r ? r.title : ''}</div>
                      <div class="s">{r.type === 'win' ? 'win' : r.type === 'openPoint' ? `point · ${ownerName(r)}${r.due ? ` · due ${formatDate(r.due, { year: false })}` : ''}` : r.type === 'learningLog' ? formatDate(r.on, { year: false }) : 'note'}</div></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {isFull() && <Context m={m} o={o} />}
      </div>

      <div class="finish-bar actions">
        <button class="btn ghost danger" onClick={discard}>Discard</button>
        <button class="btn ghost" onClick={async () => { await flush(); setSheet('missed'); }} title="Someone was unavailable: close it and set a new date">Didn't happen</button>
        <span class="spacer" />
        <button class="btn primary" onClick={async () => { await flush(); setSheet('finish'); }}><Icon name="check" />Finish 1:1</button>
      </div>

      {sheet === 'point' && <PointForm defaults={{ memberIds: [m.id], source: 'oneOnOne', sourceId: o.id }} onClose={() => setSheet(null)} onSaved={p => addCreated(p.id)} />}
      {sheet === 'win' && <WinForm memberIds={[m.id]} onClose={() => setSheet(null)} onSaved={w => addCreated(w.id)} />}
      {sheet === 'note' && <NoteForm memberIds={[m.id]} forOneOnOne={false} onClose={() => setSheet(null)} onSaved={n => addCreated(n.id)} />}
      {sheet && typeof sheet === 'object' && 'point' in sheet && <PointForm point={sheet.point} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && 'goal' in sheet && <CheckInSheet goal={sheet.goal} onClose={() => setSheet(null)} />}
      {sheet === 'learning' && <LogForm memberId={m.id} onClose={() => setSheet(null)} onSaved={l => addCreated(l.id)} />}
      {sheet === 'missed' && <MissedForm m={m} o={app.repo.find('oneOnOne', o.id) ?? o} onClose={() => setSheet(null)} onSaved={() => go(`/member/${m.id}`)} />}
      {sheet === 'finish' && <Finish o={app.repo.find('oneOnOne', o.id) ?? o} m={m} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Context({ m, o }: { m: Member; o: OneOnOne }) {
  const past = doneOneOnOnes(allOneOnOnes(), m.id).filter(x => x.id !== o.id).slice(0, 3);
  const wins = winsOf(allWins(), m.id).slice(0, 5);
  const ctx = growthCtx();
  const goals = activeGoals(ctx.goals, m.id).map(g => ({ g, v: goalView(g, ctx, todayISO()) }));
  return (
    <div class="stack">
      {goals.length > 0 && (
        <Card title="Goals">
          <ul class="list">{goals.map(({ g, v }) => (
            <li key={g.id} class="goal-row"><div class="top"><div class="grow"><a class="t" href={`#/goals/${g.id}`}>{g.title}</a><div class="s">{v.progress}% · expected {v.expected}%</div></div><HealthChip h={v.health} /></div><GoalBar v={v} h={v.health} /></li>
          ))}</ul>
        </Card>
      )}
      <MemberReadiness m={m} compact />
      <Card title="Last 1:1s">
        {past.length === 0 ? <p class="muted small">This is the first one.</p> : (
          <ul class="list">{past.map(p => (
            <li key={p.id}><a class="row" href={`#/one-on-one/${p.id}`}><div class="grow"><div class="t">{formatDate(p.date)}</div><div class="s">{p.summary || 'No summary'}</div></div></a></li>
          ))}</ul>
        )}
      </Card>
      <Card title="Recent wins">
        {wins.length === 0 ? <p class="muted small">No wins logged yet. Look for one today.</p> : (
          <ul class="list">{wins.map(w => <li key={w.id} class="item"><Icon name="star" /><div class="grow"><div class="t">{w.title}</div><div class="s">{formatDate(w.date, { year: false })}</div></div></li>)}</ul>
        )}
      </Card>
    </div>
  );
}

function Finish({ o, m, onClose }: { o: OneOnOne; m: Member; onClose: () => void }) {
  const [next, setNext] = useState<string | undefined>(o.nextDate ?? addDays(o.date, m.oneOnOneCadenceDays));
  const [busy, setBusy] = useState(false);
  const created = o.createdIds.map(id => app.repo.get(id)).filter(r => r && !r.deletedAt);
  const pts = created.filter((r): r is OpenPoint => r!.type === 'openPoint');
  const wins = allWins().filter(w => o.createdIds.includes(w.id));
  const counts = { points: pts.length, wins: wins.length, notes: created.filter(r => r!.type === 'note').length };
  const summary = oneOnOneSummary(o, counts, o.closedIds.length);
  const msg = followUpMessage({ member: m, points: pts.filter(isOpen), wins, nextDate: next, stakeholders: stakeholders() });
  const minutes = o.startedAt ? Math.max(1, Math.round((Date.now() - Date.parse(o.startedAt)) / 60000)) : undefined;

  const done = async () => {
    setBusy(true);
    const res = await run('1:1 done', () => app.cmd.apply('1:1 done', [
      { id: o.id, type: 'oneOnOne', next: { ...fieldsOf(o), status: 'done', nextDate: next, summary, minutes } },
      ...workloadFromPulse(o),
    ]));
    setBusy(false);
    if (res.ok) { onClose(); go(`/member/${m.id}`); }
  };
  return (
    <Sheet title="Finish 1:1" onClose={onClose}
      footer={<><button class="btn" onClick={onClose}>Back</button><span class="spacer" /><button class="btn primary" disabled={busy} onClick={done}>Done</button></>}>
      <div class="form">
        <DateField label="Next 1:1" value={next} set={setNext} />
        <div class="chips">
          {[7, 14, 21, 28].map(d => <button key={d} type="button" class="btn sm ghost" onClick={() => setNext(addDays(o.date, d))}>{d / 7} wk</button>)}
        </div>
        <div class="field"><span class="label">Summary</span><p class="small" style={{ margin: 0 }}>{summary || <span class="muted">Nothing recorded.</span>}</p></div>
        <div class="field">
          <span class="label">Follow-up message</span>
          <pre class="msg">{msg}</pre>
          <div class="actions"><button type="button" class="btn" onClick={() => copyText(msg, 'Follow-up copied')}><Icon name="copy" />Copy message</button></div>
          <span class="hint">Paste it into Teams or mail. Sending the recap the same day builds trust.</span>
        </div>
        {wins.filter(w => !w.sharedWithMember).map(w => (
          <div key={w.id} class="actions"><span class="grow small">Win: {w.title}</span><button class="btn sm" onClick={() => sayThanks(w, 'member')}>Thank them</button></div>
        ))}
      </div>
    </Sheet>
  );
}

function DoneView({ o, m }: { o: OneOnOne; m: Member }) {
  const reopen = () => run('Reopened 1:1', () => app.cmd.update('oneOnOne', o.id, { status: 'draft' }, 'Reopened 1:1'));
  const pts = o.createdIds.map(id => app.repo.find('openPoint', id)).filter((p): p is OpenPoint => !!p);
  const wins = allWins().filter(w => o.createdIds.includes(w.id));
  const msg = followUpMessage({ member: m, points: pts.filter(isOpen), wins, nextDate: o.nextDate, stakeholders: stakeholders() });
  const P = o.pulse;
  return (
    <div class="page narrow">
      <div class="session-head">
        <Avatar name={m.name} colour={m.colour} size="lg" />
        <div class="grow"><h1 style={{ margin: 0 }}>1:1 with {m.shortName || m.name}</h1><p class="muted small" style={{ margin: 0 }}>{formatDate(o.date, { weekday: true })}{o.minutes ? ` · ${o.minutes} min` : ''}{o.nextDate ? ` · next ${formatDate(o.nextDate, { year: false })}` : ''}</p></div>
      </div>
      {(P.mood || P.workload || P.stress) && (
        <Card title="Pulse"><p style={{ margin: 0 }}>{P.mood ? `Mood ${PULSE_FACES[P.mood - 1]} ` : ''}{P.workload ? ` · Workload ${P.workload}/5` : ''}{P.stress ? ` · Stress ${P.stress}/5` : ''}{P.actualHours !== undefined ? ` · ${P.actualHours} h last week` : ''}</p></Card>
      )}
      <ProjectsDone o={o} />
      <Card title="Notes">{o.notes ? <pre class="msg">{o.notes}</pre> : <p class="muted small">No notes.</p>}</Card>
      {o.summary && <Card title="Summary"><p style={{ margin: 0 }}>{o.summary}</p></Card>}
      <Card title="Follow-up message"><pre class="msg">{msg}</pre><div class="actions"><button class="btn" onClick={() => copyText(msg, 'Follow-up copied')}><Icon name="copy" />Copy</button></div></Card>
      <div class="actions"><button class="btn ghost" onClick={reopen}>Reopen to edit</button><a class="btn" href={`#/member/${m.id}`}>To {m.shortName || m.name}'s profile</a></div>
    </div>
  );
}
