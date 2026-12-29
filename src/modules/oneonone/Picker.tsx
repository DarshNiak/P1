// 1:1 picker (PRD ONE-01): everyone, most urgent first, with drafts to resume.
import { useEffect, useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { byOneOnOneUrgency, draftFor } from '../../core/calc/people';
import { allOneOnOnes } from '../../app/data';
import { replace } from '../../app/router';
import { app, members } from '../../app/state';
import { toast } from '../../ui/toast';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { MISSED_BY_SHORT, type Member } from '../../core/model/types';
import { MissedForm } from './Missed';

export function OneOnOnePicker() {
  const today = todayISO();
  const all = allOneOnOnes();
  const list = byOneOnOneUrgency(members(), all, today);
  const [missed, setMissed] = useState<Member | null>(null);
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>1:1s</h1><p class="muted small">Their meeting first. Pick someone to start or resume.</p></div></div>
      <Card>
        {list.length === 0 ? <Empty icon="chat" title="No team members yet" action={<a class="btn primary" href="#/team">Add members</a>} /> : (
          <ul class="list">
            {list.map(({ member: m, timing: t }) => {
              const draft = draftFor(all, { memberId: m.id });
              const due = !t.last && !t.missed ? <Chip kind="info">first 1:1</Chip>
                : t.overdueBy > 0 ? <Chip kind={t.overdueBy > 14 ? 'risk' : 'warn'}>{t.overdueBy} d overdue</Chip>
                : <span class="faint small">due {relativeDays(t.dueOn, today)}</span>;
              return (
                <li key={m.id} class="pick-row">
                  <a class="row" href={`#/one-on-one/start/${m.id}`}>
                    <Avatar name={m.name} colour={m.colour} />
                    <div class="grow">
                      <div class="t">{m.name}</div>
                      <div class="s">{t.missed ? `Missed ${formatDate(t.missed.date, { year: false })} (${MISSED_BY_SHORT[t.missed.missedBy ?? 'other']}) · moved to ${formatDate(t.dueOn, { year: false })}`
                        : t.last ? `Last ${formatDate(t.last, { year: false })} · every ${m.oneOnOneCadenceDays} d` : 'Never met 1:1 yet'}</div>
                    </div>
                    {draft ? <Chip kind="accent">resume</Chip> : due}
                    <Icon name="chevron-right" class="chev" />
                  </a>
                  <button type="button" class="btn sm ghost missed-btn" aria-label={`1:1 with ${m.name} missed or cancelled`} title="Missed or cancelled: close it and set a new date"
                    onClick={() => setMissed(m)}><Icon name="x" /><span class="lbl">Missed</span></button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p class="faint small">"Missed" (✕ on a phone) closes a 1:1 that did not happen because someone was unavailable, and moves it to a new date.</p>
      {missed && <MissedForm m={missed} o={draftFor(all, { memberId: missed.id })} onClose={() => setMissed(null)} />}
    </div>
  );
}

const starting = new Set<string>();

/** /one-on-one/start/:memberId → resume the draft or create one, then open it. */
export function StartOneOnOne({ params }: { params: Record<string, string> }) {
  useEffect(() => {
    const memberId = params.memberId;
    const existing = draftFor(allOneOnOnes(), { memberId });
    if (existing) { replace(`/one-on-one/${existing.id}`); return; }
    if (!app.repo.find('member', memberId)) { replace('/one-on-one'); return; }
    if (starting.has(memberId)) return;
    starting.add(memberId);
    app.cmd.create('oneOnOne', {
      withMemberId: memberId, date: todayISO(), startedAt: new Date().toISOString(), status: 'draft',
      pulse: {}, notes: '', createdIds: [], closedIds: [],
    }, 'Started 1:1', { undoable: false }).then(o => replace(`/one-on-one/${o.id}`), e => {
      toast(e instanceof Error ? e.message : String(e), { kind: 'error' });
      replace('/one-on-one');
    }).finally(() => starting.delete(memberId));
  }, [params.memberId]);
  return <div class="page"><p class="muted">Opening the 1:1…</p></div>;
}
