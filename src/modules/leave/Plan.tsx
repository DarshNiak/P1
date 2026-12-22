// Coverage plan for a peak period, a bridge day or a stretch below the rule (LEV-06, LEV-07): per working day
// the expected coverage, who is out, and who is on duty. The plan can be copied for the team channel.
import { useState } from 'preact/hooks';
import { addDays, formatDate, isValidISODate, todayISO } from '../../core/dates';
import { dutyNames, knownOthers, coverageMin, dutyId, periodPlan, planPeriods, redStretches, coverageRange, type CoverageDay, type PlanPeriod, type ProjectOut } from '../../core/calc/leave';
import type { Member, ProjectBackup } from '../../core/model/types';
import { coverageCtx, coverageTeam, memberById } from '../../app/data';
import { copyText } from '../../app/clipboard';
import { app, run, settings } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { CoverageChip, outText, rangeText } from './Leave';
import { homeText } from './Wfh';

/** The period that starts on this date: a peak, a bridge day, else the red stretch (or two weeks) from it. */
function findPeriod(start: string, end?: string, leaveId?: string): PlanPeriod {
  const team = coverageTeam(), ctx = coverageCtx();
  if (end && isValidISODate(end) && end >= start) {
    const l = leaveId ? app.repo.find('leave', leaveId) : undefined;
    const who = l ? memberById(l.memberId) : undefined;
    return { kind: 'peak', name: who ? `Cover for ${who.shortName || who.name}'s leave` : 'Coverage', start, end: end > addDays(start, 92) ? addDays(start, 92) : end };
  }
  const p = planPeriods(start, addDays(start, 60), team, ctx).find(x => x.start === start);
  if (p) return p;
  const st = redStretches(coverageRange(start, addDays(start, 27), team, ctx)).find(s => s[0].date === start);
  return { kind: 'peak', name: st ? 'Below the coverage rule' : 'Coverage', start, end: st ? st[st.length - 1].date : addDays(start, 13) };
}

/** Members at work that day (half days included). */
const present = (d: CoverageDay) => coverageTeam().filter(m => !d.away.some(a => a.member.id === m.id && !a.half));

/** Toggle buttons for team members and outside names, plus "Someone else" to type a new name. */
function People({ label, candidates, known, memberIds, others, onChange }: { label: string; candidates: Member[]; known: string[]; memberIds: string[]; others: string[]; onChange: (memberIds: string[], others: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const has = (o: string) => others.some(x => x.toLowerCase() === o.toLowerCase());
  const add = (e: Event) => {
    e.preventDefault();
    const n = name.trim();
    if (n && !has(n)) onChange(memberIds, [...others, n]);
    setName(''); setAdding(false);
  };
  const names = [...known.filter(k => !has(k)), ...others].sort((a, b) => a.localeCompare(b));
  return <>
    <div class="member-pick" role="group" aria-label={label}>
      {candidates.map(m => {
        const on = memberIds.includes(m.id);
        return <button key={m.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => onChange(on ? memberIds.filter(x => x !== m.id) : [...memberIds, m.id], others)}><Avatar name={m.name} colour={m.colour} size="sm" /><span>{m.shortName || m.name}</span></button>;
      })}
      {names.map(o => {
        const on = has(o);
        return <button key={'o:' + o} type="button" aria-pressed={on} class={`other${on ? ' on' : ''}`} title="Not in your team" onClick={() => onChange(memberIds, on ? others.filter(x => x.toLowerCase() !== o.toLowerCase()) : [...others, o])}><Avatar name={o} colour="#6b7280" size="sm" /><span>{o}</span></button>;
      })}
      {!adding && <button type="button" class="add-other" onClick={() => { setAdding(true); setName(''); }}><Icon name="plus" /><span>Someone else</span></button>}
    </div>
    {adding && (
      <form class="actions other-form" onSubmit={add}>
        <input class="input grow" aria-label={`Name of someone from another team, ${label}`} placeholder="Name (e.g. from another team)" maxLength={80} value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoFocus />
        <button type="submit" class="btn sm primary">Add</button>
        <button type="button" class="btn sm ghost" onClick={() => setAdding(false)}>Cancel</button>
      </form>
    )}
  </>;
}

export function PlanPage({ params }: { params: Record<string, string> }) {
  if (!isValidISODate(params.start)) return <div class="page"><Card><Empty icon="calendar" title="Unknown date" action={<a class="btn" href="#/leave">Back</a>} /></Card></div>;
  const team = coverageTeam();
  const ctx = coverageCtx();
  const period = findPeriod(params.start, params.end, params.leave);
  const plan = periodPlan(period, team, ctx);
  const today = todayISO();

  const known = knownOthers(app.repo.list('dutyDay'));
  const [openPid, setOpenPid] = useState<string | null>(null); // `${date}|${projectId}` whose backup picker is open
  const nextFor = (date: string, change: (d: { memberIds: string[]; others: string[]; byProject: ProjectBackup[] }) => void) => {
    const cur = app.repo.find('dutyDay', dutyId(date));
    const next = { memberIds: [...(cur?.memberIds ?? [])], others: [...(cur?.others ?? [])], byProject: (cur?.byProject ?? []).map(b => ({ ...b })) };
    change(next);
    return { id: dutyId(date), type: 'dutyDay' as const, next: { date, note: cur?.note, ...next } };
  };
  const write = (label: string, changes: ReturnType<typeof nextFor>[]) => run(label, () => app.cmd.apply(label, changes));
  const backupChange = (date: string, projectId: string, memberIds: string[], others: string[], tentative?: boolean) =>
    nextFor(date, d => { d.byProject = [...d.byProject.filter(b => b.projectId !== projectId), { projectId, memberIds, others, tentative: tentative || undefined }]; });
  const setDuty = (date: string, memberIds: string[], others: string[]) =>
    write(`On duty ${formatDate(date, { year: false })}`, [nextFor(date, d => { d.memberIds = memberIds; d.others = others; })]);
  /** Days of the plan (other than `date`) on which the project loses someone, and who of `memberIds` is at work then. */
  const otherDays = (date: string, projectId: string) => plan.workDays.filter(x => x.date !== date && x.projectsOut.some(p => p.project.id === projectId));
  const atWork = (x: CoverageDay, memberIds: string[]) => memberIds.filter(id => !x.away.some(a => a.member.id === id && !a.half));
  /** Choosing a backup on a day confirms it there and suggests the same people (tentatively) on the other days that
   *  have no confirmed backup yet; you confirm those in one go or pick someone else on a day. */
  const setBackup = (date: string, po: ProjectOut, memberIds: string[], others: string[]) => {
    const changes = [backupChange(date, po.project.id, memberIds, others)];
    let suggested = 0;
    // replacing a suggestion on one day is a choice for that day only
    const prev = po.backup;
    const from = prev?.tentative ? [] : otherDays(date, po.project.id);
    const same = (a?: ProjectBackup, b?: ProjectBackup) => !!a && !!b && [...a.memberIds].sort().join() === [...b.memberIds].sort().join() && [...a.others].sort().join() === [...b.others].sort().join();
    for (const x of from) {
      const cur = x.projectsOut.find(p => p.project.id === po.project.id)?.backup;
      // a confirmed choice stays; so does a suggestion that came from another day
      if (cur && (!cur.tentative || !same(cur, { projectId: '', memberIds: atWork(x, prev?.memberIds ?? []), others: prev?.others ?? [] }))) continue;
      const ids = atWork(x, memberIds);
      if (!ids.length && !others.length) { if (cur) changes.push(backupChange(x.date, po.project.id, [], [])); continue; }
      changes.push(backupChange(x.date, po.project.id, ids, others, true));
      suggested++;
    }
    const label = `Backup for ${po.project.name}${suggested ? ` · suggested for ${suggested} more day${suggested === 1 ? '' : 's'}` : ''}`;
    return write(label, changes);
  };
  /** Confirm the suggested backups of a project on every day of the plan (one undo). */
  const confirmAll = (po: ProjectOut) => {
    const days = plan.workDays.map(x => ({ x, b: x.projectsOut.find(p => p.project.id === po.project.id)?.backup })).filter(v => v.b?.tentative);
    return run(`Confirmed the backup for ${po.project.name} on ${days.length} day${days.length === 1 ? '' : 's'}`,
      () => app.cmd.apply(`Confirmed backup for ${po.project.name}`, days.map(v => backupChange(v.x.date, po.project.id, v.b!.memberIds, v.b!.others))));
  };
  const confirmOne = (x: CoverageDay, po: ProjectOut) => po.backup && write(`Confirmed backup ${formatDate(x.date, { year: false })}`, [backupChange(x.date, po.project.id, po.backup.memberIds, po.backup.others)]);
  const short = (id: string) => memberById(id)?.shortName || memberById(id)?.name;
  const planText = () => [
    `Coverage plan ${rangeText(period.start, period.end)}${period.kind === 'bridge' ? ' (bridge day)' : period.name !== 'Coverage' ? ` (${period.name})` : ''}`,
    ...plan.workDays.map(d => {
      const duty = dutyNames(d.duty, id => memberById(id)?.shortName || memberById(id)?.name);
      const head = `${formatDate(d.date, { weekday: true, year: false })}: ${duty.length ? `on duty ${duty.join(', ')}` : 'no one on duty yet'}${d.away.length ? ` · out: ${outText(d)}` : ''}`;
      const projects = d.projectsOut.map(po => {
        const b = po.backup ? [...po.backup.memberIds.map(short).filter(Boolean), ...po.backup.others] : [];
        return `  - ${po.project.name}: ${b.length ? `backup ${b.join(', ')}${po.backup?.tentative ? ' (to confirm)' : ''}` : po.stillIn.some(m => !po.out.includes(m)) ? `${po.stillIn.filter(m => !po.out.includes(m)).map(m => short(m.id)).join(', ')} still in` : 'no backup yet'}`;
      });
      return [head, ...projects].join('\n');
    }),
  ].join('\n');

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>{period.kind === 'bridge' ? 'Bridge day' : period.name}</h1>
          <p class="muted small">{rangeText(period.start, period.end)} · rule {coverageMin(settings())}% · {plan.workDays.length - plan.noDuty.length} of {plan.workDays.length} working days with someone on duty</p></div>
        <div class="actions"><button class="btn" onClick={() => copyText(planText(), 'Plan copied')}><Icon name="copy" />Copy plan</button></div>
      </div>
      {plan.workDays.length === 0 ? <Card><Empty icon="calendar" title="No working days in this period" /></Card> : (
        <section class="card">
          <ul class="list">
            {plan.workDays.map(d => (
              <li key={d.date} class="card-pad stack" style={{ gap: '8px' }}>
                <div class="actions" style={{ alignItems: 'baseline' }}>
                  <b class="grow">{formatDate(d.date, { weekday: true, year: false })}{d.date === today ? ' · today' : ''}</b>
                  <CoverageChip d={d} />
                </div>
                <div class="small muted">{homeText(coverageTeam(), d.date) ? `From home: ${homeText(coverageTeam(), d.date)} · ` : ''}{d.away.length ? `Out: ${outText(d)}` : 'Everyone expected in'}{d.projectGaps.length ? <> · <span class="flag-overdue">nobody for {d.projectGaps.map(p => p.name).join(', ')}</span></> : null}</div>
                <People label={`On duty ${formatDate(d.date, { weekday: true, year: false })}`} candidates={present(d)} known={known}
                  memberIds={d.duty?.memberIds ?? []} others={d.duty?.others ?? []} onChange={(ids, o) => setDuty(d.date, ids, o)} />
                {d.projectsOut.length > 0 && (
                  <div class="proj-backups">
                    <div class="faint xs">Backup per project</div>
                    <ul class="plain">
                      {d.projectsOut.map(po => {
                        const key = `${d.date}|${po.project.id}`;
                        const names = po.backup ? [...po.backup.memberIds.map(short).filter(Boolean), ...po.backup.others] : [];
                        const gap = d.projectGaps.some(g => g.id === po.project.id);
                        const stays = po.stillIn.filter(m => !po.out.includes(m));
                        const tentative = !!po.backup?.tentative;
                        const pending = plan.workDays.filter(x => x.projectsOut.some(p => p.project.id === po.project.id && p.backup?.tentative)).length;
                        return (
                          <li key={po.project.id} class={tentative ? 'tentative' : ''}>
                            <div class="actions" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
                              <span class="grow"><b>{po.project.name}</b> <span class="faint small">· out: {po.out.map(m => short(m.id)).join(', ')}</span></span>
                              <span class={`small ${gap && !names.length ? 'flag-overdue' : names.length ? '' : 'muted'}`}>{names.length ? <>{tentative ? 'Suggested' : 'Backup'}: {names.join(', ')}{tentative && <Chip kind="warn">to confirm</Chip>}</> : gap ? 'Nobody left on it' : stays.length ? `${stays.map(m => short(m.id)).join(', ')} still in` : 'No backup'}</span>
                              {tentative && <button type="button" class="btn sm primary" onClick={() => confirmOne(d, po)} aria-label={`Confirm backup for ${po.project.name}, ${formatDate(d.date, { weekday: true, year: false })}`}>Confirm</button>}
                              <button type="button" class="btn sm" aria-expanded={openPid === key} onClick={() => setOpenPid(openPid === key ? null : key)} aria-label={`Backup for ${po.project.name}, ${formatDate(d.date, { weekday: true, year: false })}`}>{openPid === key ? 'Done' : names.length ? (tentative ? 'Someone else' : 'Change') : 'Choose'}</button>
                            </div>
                            {!tentative && names.length > 0 && pending > 0 && (
                              <div class="notice small confirm-all"><span class="grow">The same backup is suggested for {pending} other day{pending === 1 ? '' : 's'} of this plan. Keep it?</span>
                                <button type="button" class="btn sm primary" onClick={() => confirmAll(po)}>Confirm all {pending}</button></div>
                            )}
                            {openPid === key && (
                              <People label={`Backup for ${po.project.name} ${formatDate(d.date, { weekday: true, year: false })}`} candidates={present(d).filter(m => !po.out.includes(m) || d.away.some(a => a.member.id === m.id && a.half))} known={known}
                                memberIds={tentative ? [] : po.backup?.memberIds ?? []} others={tentative ? [] : po.backup?.others ?? []} onChange={(ids, o) => setBackup(d.date, po, ids, o)} />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p class="faint small">Tap the people on duty each day. Projects that lose someone that day are listed under it: choose a backup for each (a project with a confirmed backup no longer counts as a gap). The person you choose on one day is suggested for the other days of the plan: confirm them all at once, or pick someone else on a day. Someone from another team can be added by name with "Someone else"; they don't need to be in your team list. Days below the rule show red; agree swaps early, then copy the plan for the team channel.</p>
    </div>
  );
}
