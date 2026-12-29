// The people side of a profile (M1): next 1:1, open points, wins, parked notes and 1:1 history.
import { useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { doneOneOnOnes, draftFor, isOpen, missedOneOnOnes, oneOnOneTiming, pointsOfMember, sortPoints, winsOf } from '../../core/calc/people';
import { MISSED_BY_LABELS, MISSED_BY_SHORT, type Member, type Note, type OneOnOne, type OpenPoint, type Win } from '../../core/model/types';
import { allNotes, allOneOnOnes, allPoints, allWins } from '../../app/data';
import { isFull } from '../../app/prefs';
import { Card, Chip } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { NoteForm } from '../capture/NoteForm';
import { PointForm } from '../points/PointForm';
import { PointRow } from '../points/Points';
import { WinForm } from '../wins/WinForm';
import { WinRow } from '../wins/Wins';
import { AllocationSummary } from '../allocation/MemberAlloc';
import { MemberLeave } from '../leave/Leave';
import { MemberGoals } from '../goals/Goals';
import { MemberLearning } from '../learning/Learning';
import { MemberSkills } from '../skills/Skills';
import { MemberReadiness } from '../pipeline/Readiness';
import { MissedForm } from '../oneonone/Missed';

type Sheet = null | 'point' | 'win' | 'note' | 'missed' | { missed: OneOnOne } | { point: OpenPoint } | { win: Win } | { note: Note };

export function MemberActivity({ m }: { m: Member }) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const today = todayISO();
  const full = isFull();
  const all = allOneOnOnes();
  const t = oneOnOneTiming(m, all, today);
  const draft = draftFor(all, { memberId: m.id });
  const history = [...doneOneOnOnes(all, m.id), ...missedOneOnOnes(all, m.id)].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const points = pointsOfMember(allPoints(), m.id).filter(isOpen).sort(sortPoints);
  const wins = winsOf(allWins(), m.id);
  const notes = allNotes().filter(n => n.memberIds.includes(m.id));
  const parked = notes.filter(n => n.forOneOnOne && !n.discussedIn);
  const close = () => setSheet(null);
  const showN = full ? 10 : 3;

  return (
    <>
      {!m.isMe && (
        <section class="card card-pad">
          <div class="actions" style={{ alignItems: 'center' }}>
            <div class="grow">
              <div class="t" style={{ fontWeight: 650 }}>
                {draft ? '1:1 in progress' : t.missed && t.overdueBy <= 0 ? `1:1 moved to ${relativeDays(t.dueOn, today)}` : !t.last && !t.missed ? 'No 1:1 yet' : t.overdueBy > 0 ? `1:1 overdue by ${t.overdueBy} days` : `Next 1:1 ${relativeDays(t.dueOn, today)}`}
              </div>
              <div class="muted small">{t.missed ? `Missed ${formatDate(t.missed.date, { year: false })} (${MISSED_BY_SHORT[t.missed.missedBy ?? 'other']})${t.last ? ` · last held ${formatDate(t.last, { year: false })}` : ''}` : t.last ? `Last ${formatDate(t.last, { year: false })}` : 'Start with career goals and how they like to work.'}{parked.length ? ` · ${parked.length} parked for the next one` : ''}</div>
            </div>
            <a class="btn primary" href={`#/one-on-one/start/${m.id}`}><Icon name="chat" />{draft ? 'Resume 1:1' : 'Start 1:1'}</a>
          </div>
          <div class="chipbar" style={{ marginTop: 10 }}>
            <button class="btn sm" onClick={() => setSheet('point')}><Icon name="plus" />Point</button>
            <button class="btn sm" onClick={() => setSheet('win')}><Icon name="plus" />Win</button>
            <button class="btn sm" onClick={() => setSheet('note')}><Icon name="plus" />Note</button>
            <button class="btn sm ghost" onClick={() => setSheet('missed')} title="Someone was unavailable: close it and set a new date">1:1 missed / cancelled</button>
          </div>
        </section>
      )}

      <div class="grid2">
        <MemberGoals m={m} />
        <MemberLearning m={m} />
        {!m.isMe && <AllocationSummary m={m} />}
        <MemberLeave m={m} />
        <MemberSkills m={m} />
        <MemberReadiness m={m} compact />
        <Card title={`Open points${points.length ? ` (${points.length})` : ''}`}>
          {points.length === 0 ? <p class="muted small">Nothing open.</p> : <ul class="list">{points.slice(0, showN * 2).map(p => <PointRow key={p.id} p={p} onOpen={p => setSheet({ point: p })} showAbout={false} />)}</ul>}
        </Card>
        <Card title={`Wins${wins.length ? ` (${wins.length})` : ''}`} action={wins.length > showN ? <a class="btn sm ghost" href="#/wins">All</a> : undefined}>
          {wins.length === 0 ? <p class="muted small">No wins yet. Small counts: look for one this week.</p> : <ul class="list">{wins.slice(0, showN).map(w => <WinRow key={w.id} w={w} showWho={false} onEdit={w => setSheet({ win: w })} />)}</ul>}
        </Card>
        {!m.isMe && (
          <Card title="1:1 history">
            {history.length === 0 ? <p class="muted small">No 1:1s yet.</p> : (
              <ul class="list">{history.slice(0, showN).map(o => o.status === 'missed' ? (
                <li key={o.id}><button type="button" class="row plain-row" onClick={() => setSheet({ missed: o })}>
                  <div class="grow"><div class="t">{formatDate(o.date)}</div><div class="s">{MISSED_BY_LABELS[o.missedBy ?? 'other']}{o.summary ? ` · ${o.summary}` : ''}{o.nextDate ? ` · moved to ${formatDate(o.nextDate, { year: false })}` : ''}</div></div>
                  <Chip kind="warn">missed</Chip>
                  <Icon name="chevron-right" class="chev" />
                </button></li>
              ) : (
                <li key={o.id}><a class="row" href={`#/one-on-one/${o.id}`}>
                  <div class="grow"><div class="t">{formatDate(o.date)}</div><div class="s">{o.summary || 'No summary'}</div></div>
                  {o.pulse.workload && o.pulse.workload >= 4 && <Chip kind="warn">workload {o.pulse.workload}</Chip>}
                  <Icon name="chevron-right" class="chev" />
                </a></li>
              ))}</ul>
            )}
          </Card>
        )}
        {(notes.length > 0 || full) && (
          <Card title="Notes">
            {notes.length === 0 ? <p class="muted small">No notes.</p> : (
              <ul class="list">{notes.slice(0, showN).map(n => (
                <li key={n.id}><button class="row" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => setSheet({ note: n })}>
                  <div class="grow"><div class="t" style={{ fontWeight: 500, whiteSpace: 'pre-wrap' }}>{n.text}</div><div class="s">{formatDate(n.date, { year: false })}{n.forOneOnOne && !n.discussedIn ? ' · for next 1:1' : ''}</div></div>
                </button></li>
              ))}</ul>
            )}
          </Card>
        )}
      </div>

      {sheet === 'point' && <PointForm defaults={{ memberIds: [m.id] }} onClose={close} />}
      {sheet === 'win' && <WinForm memberIds={[m.id]} onClose={close} />}
      {sheet === 'note' && <NoteForm memberIds={[m.id]} onClose={close} />}
      {sheet === 'missed' && <MissedForm m={m} o={draft} onClose={close} />}
      {sheet && typeof sheet === 'object' && 'missed' in sheet && <MissedForm m={m} o={sheet.missed} onClose={close} />}
      {sheet && typeof sheet === 'object' && 'point' in sheet && <PointForm point={sheet.point} onClose={close} />}
      {sheet && typeof sheet === 'object' && 'win' in sheet && <WinForm win={sheet.win} onClose={close} />}
      {sheet && typeof sheet === 'object' && 'note' in sheet && <NoteForm note={sheet.note} onClose={close} />}
    </>
  );
}
