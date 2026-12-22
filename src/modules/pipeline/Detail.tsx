// One opportunity (PIP-01, PIP-05): status, what you learned, roles with ranked matches, candidates, skill gaps.
import { useState } from 'preact/hooks';
import { addDays, formatDate, relativeDays, todayISO } from '../../core/dates';
import { stripBase } from '../../core/commands/commands';
import { ulid } from '../../core/ids';
import { matches, readiness, startWeeks } from '../../core/calc/pipeline';
import { OPPORTUNITY_STATUS_LABELS, SKILL_LEVEL_LABELS, STATUS_PROBABILITY, type Opportunity, type OpportunityStatus } from '../../core/model/types';
import { allocCtx, memberById, staffingCtx } from '../../app/data';
import { go } from '../../app/router';
import { app, members, run, stakeholders } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { AskManagerSheet, ManagerLogSheet, OpportunityForm } from './forms';
import { ScoreChip } from './Readiness';
import { statusKind } from './Pipeline';

const NEXT: Partial<Record<OpportunityStatus, OpportunityStatus[]>> = {
  heard: ['likely', 'lost'], likely: ['confirmed', 'lost'], confirmed: ['staffing', 'started', 'lost'], staffing: ['started', 'lost'], lost: ['heard'], started: [],
};

function patch(o: Opportunity, next: Partial<Opportunity>, label: string) {
  return run(label, () => app.cmd.apply(label, [{ id: o.id, type: 'opportunity', next: { ...stripBase(o), ...next } }]));
}

export function OpportunityDetail({ params }: { params: Record<string, string> }) {
  const [sheet, setSheet] = useState<'edit' | 'log' | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const o = app.repo.find('opportunity', params.id);
  if (!o) return <div class="page"><Card><Empty icon="briefcase" title="Opportunity not found" action={<a class="btn" href="#/pipeline">Pipeline</a>}>It may have been deleted.</Empty></Card></div>;
  const today = todayISO();
  const alloc = allocCtx();
  const sc = staffingCtx();
  const team = members();
  const skillName = (id: string) => app.repo.find('skill', id)?.name ?? 'skill';
  const src = o.sourceStakeholderId ? stakeholders().find(s => s.id === o.sourceStakeholderId) : undefined;
  const weeks = startWeeks(o, alloc.settings.weekStart);

  const setStatus = (s: OpportunityStatus) => patch(o, { status: s, probability: STATUS_PROBABILITY[s] }, `${o.name}: ${OPPORTUNITY_STATUS_LABELS[s]}`);
  const toggleCandidate = (id: string) => {
    const on = o.candidateIds.includes(id);
    const n = memberById(id)?.shortName || memberById(id)?.name || 'them';
    return patch(o, { candidateIds: on ? o.candidateIds.filter(x => x !== id) : [...o.candidateIds, id] }, on ? `${n} is no longer a candidate` : `${n} is a candidate for ${o.name}`);
  };
  const addNote = async () => {
    if (!note.trim()) return;
    const r = await patch(o, { log: [...o.log, { on: today, text: note.trim() }] }, 'Added to the log');
    if (r.ok) setNote('');
  };
  const followUpDone = () => patch(o, { followUpOn: addDays(today, 14) }, 'Next follow-up in 2 weeks');
  /** A learning item for each skill gap of the candidate, due before the start (PIP-05). */
  const planLearning = async (memberId: string, gaps: { skillId: string; need: number }[]) => {
    const n = memberById(memberId)?.shortName || 'them';
    const due = o.expectedStart ? addDays(o.expectedStart, -7) : addDays(today, 56);
    const label = `Planned ${gaps.length} learning item${gaps.length === 1 ? '' : 's'} for ${n}`;
    await run(label, () => app.cmd.apply(label, gaps.map(g => ({ id: ulid(), type: 'learningItem' as const, next: {
      memberId, title: `${skillName(g.skillId)} to ${SKILL_LEVEL_LABELS[g.need]} for ${o.name}`, kind: 'hands-on', skillIds: [g.skillId], status: 'planned', start: today, due: due > today ? due : undefined,
      note: `For the ${o.name} opportunity.`,
    } }))));
  };
  const remove = async () => {
    if (!await confirmDialog({ title: 'Delete this opportunity?', body: <p>{o.name} and its log. You can undo right after.</p>, confirm: 'Delete', danger: true })) return;
    await run(`Deleted ${o.name}`, () => app.cmd.remove('opportunity', o.id, `Deleted ${o.name}`));
    go('/pipeline');
  };

  return (
    <div class="page">
      <section class="card card-pad">
        <div class="actions" style={{ alignItems: 'flex-start' }}>
          <div class="grow">
            <h1 style={{ margin: 0 }}>{o.name}</h1>
            <p class="muted small" style={{ margin: '4px 0 0' }}>
              {[o.client, o.expectedStart ? `starts ${formatDate(o.expectedStart)}` : 'start unknown', o.weeks ? `${o.weeks} weeks` : '', src ? `heard from ${src.name}` : ''].filter(Boolean).join(' · ')}
            </p>
            <div class="chips" style={{ marginTop: 8 }}>
              <Chip kind={statusKind(o)}>{OPPORTUNITY_STATUS_LABELS[o.status]}</Chip>
              <Chip>{o.probability}% likely</Chip>
              {o.followUpOn && <Chip kind={o.followUpOn <= today ? 'warn' : 'muted'}>follow up {relativeDays(o.followUpOn, today)}</Chip>}
            </div>
          </div>
          <button class="btn" onClick={() => setSheet('edit')}><Icon name="edit" />Edit</button>
        </div>
        <div class="chipbar" style={{ marginTop: 12 }}>
          {(NEXT[o.status] ?? []).map(s => <button key={s} class={`btn sm ${s === 'lost' ? 'ghost' : ''}`} onClick={() => setStatus(s)}>Mark {OPPORTUNITY_STATUS_LABELS[s].toLowerCase()}</button>)}
          {o.followUpOn && o.followUpOn <= today && <button class="btn sm" onClick={followUpDone}><Icon name="check" />Followed up</button>}
          <button class="btn sm" onClick={() => setSheet('log')}><Icon name="note" />Manager log</button>
        </div>
      </section>

      <Card title={`Roles and matches${weeks.length ? ` · availability in the weeks of ${formatDate(weeks[0], { year: false })}–${formatDate(weeks[weeks.length - 1], { year: false })}` : ''}`}>
        {!o.roles.length && <p class="muted small" style={{ margin: 0 }}>Add the roles it needs (skills and level) to rank your people. <button class="plain link" onClick={() => setSheet('edit')}>Add roles</button></p>}
        {o.roles.map((role, i) => {
          const list = matches(o, role, team, alloc, sc.growth.assessments);
          return (
            <div key={role.id} style={{ marginBottom: 14 }}>
              <h3 class="small" style={{ margin: '0 0 6px' }}>{role.title || `Role ${i + 1}`}: {role.count} × {role.skillIds.map(skillName).join(' + ') || 'no skills set'} at {SKILL_LEVEL_LABELS[role.level]}</h3>
              <div class="grid-wrap">
                <table class="match-table" aria-label={`Matches for ${role.title || `role ${i + 1}`}`}>
                  <thead><tr><th>Person</th><th>Fit</th><th>Allocated</th><th>Readiness</th><th>Gaps</th><th /></tr></thead>
                  <tbody>
                    {list.map(x => {
                      const r = readiness(x.member, today, sc);
                      return (
                        <tr key={x.member.id}>
                          <td><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar name={x.member.name} colour={x.member.colour} size="sm" />{x.member.name}</span></td>
                          <td><Chip kind={x.fit >= 80 ? 'ok' : x.fit >= 50 ? 'warn' : 'muted'}>{x.fit}%</Chip></td>
                          <td>{weeks.length ? <Chip kind={x.available ? 'ok' : 'muted'}>{Math.round(x.maxPct)}%{x.available ? ' · free' : ''}</Chip> : <span class="faint xs">set a start</span>}</td>
                          <td><ScoreChip r={r} /></td>
                          <td class="small">{x.gaps.length ? <>{x.gaps.map(g => `${skillName(g.skillId)} ${g.level}→${g.need}`).join(', ')} <button class="plain link xs" onClick={() => planLearning(x.member.id, x.gaps)}>Plan learning</button></> : <span class="faint">none</span>}</td>
                          <td><div class="actions end" style={{ flexWrap: 'nowrap' }}>
                            <button class={`btn sm ${x.candidate ? 'primary' : ''}`} aria-pressed={x.candidate} onClick={() => toggleCandidate(x.member.id)}>{x.candidate ? 'Candidate' : 'Propose'}</button>
                            {x.candidate && <button class="btn sm" onClick={() => setAsk(x.member.id)} aria-label={`Ask my manager about ${x.member.name}`}><Icon name="send" /></button>}
                          </div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
        {o.candidateIds.length > 0 && <p class="small" style={{ margin: 0 }}><strong>Candidates:</strong> {o.candidateIds.map(id => memberById(id)?.name ?? 'someone').join(', ')}</p>}
      </Card>

      <Card title="What I learned">
        {o.log.length ? <ul class="opp-log">{o.log.slice().reverse().map((l, i) => <li key={i}><span class="faint xs">{formatDate(l.on, { year: false })}</span> {l.text}</li>)}</ul> : <p class="muted small" style={{ margin: 0 }}>Nothing logged yet.</p>}
        <div class="form" style={{ marginTop: 10 }}>
          <Area label="Add a note" rows={2} value={note} set={setNote} maxLength={2000} placeholder="News, who decides, skills, dates" />
          <div class="actions end"><button class="btn sm" onClick={addNote} disabled={!note.trim()}>Add</button></div>
        </div>
      </Card>
      <div class="actions"><button class="btn ghost danger" onClick={remove}><Icon name="trash" />Delete opportunity</button></div>

      {sheet === 'edit' && <OpportunityForm opp={o} onClose={() => setSheet(null)} />}
      {sheet === 'log' && <ManagerLogSheet oppId={o.id} onClose={() => setSheet(null)} />}
      {ask && memberById(ask) && <AskManagerSheet member={memberById(ask)!} opp={o} onClose={() => setAsk(null)} />}
    </div>
  );
}
