// Coverage plan for a peak period, a bridge day or a stretch below the rule (LEV-06, LEV-07): per working day
// the expected coverage, who is out, and who is on duty. The plan can be copied for the team channel.
import { useState } from 'preact/hooks';
import { addDays, formatDate, isValidISODate, todayISO } from '../../core/dates';
import { dutyNames, knownOthers, coverageMin, dutyId, periodPlan, planPeriods, redStretches, coverageRange, type CoverageDay, type PlanPeriod, type ProjectOut } from '../../core/calc/leave';
import type { Member, ProjectBackup } from '../../core/model/types';
import { coverageCtx, coverageTeam, memberById } from '../../app/data';
import { copyText } from '../../app/clipboard';
import { app, run, settings } from '../../app/state';
import { Avatar, Card, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { toast } from '../../ui/toast';
import { CoverageChip, outText, rangeText } from './Leave';

/** The period that starts on this date: a peak, a bridge day, else the red stretch (or two weeks) from it. */
function findPeriod(start: string): PlanPeriod {
  const team = coverageTeam(), ctx = coverageCtx();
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
  const period = findPeriod(params.start);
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
  const write = async (label: string, changes: ReturnType<typeof nextFor>[]) => {
    try { await app.cmd.apply(label, changes); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
  };
  const backupChange = (date: string, projectId: string, memberIds: string[], others: string[]) =>
    nextFor(date, d => { d.byProject = [...d.byProject.filter(b => b.projectId !== projectId), { projectId, memberIds, others }]; });
  const setDuty = (date: string, memberIds: string[], others: string[]) =>
    write(`On duty ${formatDate(date, { year: false })}`, [nextFor(date, d => { d.memberIds = memberIds; d.others = others; })]);
  const setBackup = (date: string, projectId: string, memberIds: string[], others: string[]) =>
    write(`Backup ${formatDate(date, { year: false })}`, [backupChange(date, projectId, memberIds, others)]);
  /** Same backups for that project on every working day of the plan on which it loses someone (one undo). */
  const sameAllDays = (from: CoverageDay, po: ProjectOut) => {
    const b = po.backup ?? { memberIds: [], others: [] };
    const days = plan.workDays.filter(x => x.date !== from.date && x.projectsOut.some(p => p.project.id === po.project.id));
    return run(`Backup for ${po.project.name} on ${days.length + 1} days`, () => app.cmd.apply(`Backup for ${po.project.name}`, days.map(x => backupChange(x.date, po.project.id, b.memberIds, b.others))));
  };
  const short = (id: string) => memberById(id)?.shortName || memberById(id)?.name;
  const planText = () => [
    `Coverage plan ${rangeText(period.start, period.end)}${period.kind === 'bridge' ? ' (bridge day)' : period.name !== 'Coverage' ? ` (${period.name})` : ''}`,
    ...plan.workDays.map(d => {
      const duty = dutyNames(d.duty, id => memberById(id)?.shortName || memberById(id)?.name);
      const head = `${formatDate(d.date, { weekday: true, year: false })}: ${duty.length ? `on duty ${duty.join(', ')}` : 'no one on duty yet'}${d.away.length ? ` · out: ${outText(d)}` : ''}`;
      const projects = d.projectsOut.map(po => {
        const b = po.backup ? [...po.backup.memberIds.map(short).filter(Boolean), ...po.backup.others] : [];
        return `  - ${po.project.name}: ${b.length ? `backup ${b.join(', ')}` : po.stillIn.some(m => !po.out.includes(m)) ? `${po.stillIn.filter(m => !po.out.includes(m)).map(m => short(m.id)).join(', ')} still in` : 'no backup yet'}`;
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
                <div class="small muted">{d.away.length ? `Out: ${outText(d)}` : 'Everyone expected in'}{d.projectGaps.length ? <> · <span class="flag-overdue">nobody for {d.projectGaps.map(p => p.name).join(', ')}</span></> : null}</div>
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
                        const more = plan.workDays.filter(x => x.date !== d.date && x.projectsOut.some(p => p.project.id === po.project.id)).length;
                        return (
                          <li key={po.project.id}>
                            <div class="actions" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
                              <span class="grow"><b>{po.project.name}</b> <span class="faint small">· out: {po.out.map(m => short(m.id)).join(', ')}</span></span>
                              <span class={`small ${gap ? 'flag-overdue' : names.length ? '' : 'muted'}`}>{names.length ? `Backup: ${names.join(', ')}` : gap ? 'Nobody left on it' : stays.length ? `${stays.map(m => short(m.id)).join(', ')} still in` : 'No backup'}</span>
                              <button type="button" class="btn sm" aria-expanded={openPid === key} onClick={() => setOpenPid(openPid === key ? null : key)} aria-label={`Backup for ${po.project.name}, ${formatDate(d.date, { weekday: true, year: false })}`}>{openPid === key ? 'Done' : names.length ? 'Change' : 'Choose'}</button>
                            </div>
                            {openPid === key && <>
                              <People label={`Backup for ${po.project.name} ${formatDate(d.date, { weekday: true, year: false })}`} candidates={present(d).filter(m => !po.out.includes(m) || d.away.some(a => a.member.id === m.id && a.half))} known={known}
                                memberIds={po.backup?.memberIds ?? []} others={po.backup?.others ?? []} onChange={(ids, o) => setBackup(d.date, po.project.id, ids, o)} />
                              {more > 0 && <button type="button" class="btn sm ghost" disabled={!names.length} onClick={() => sameAllDays(d, po)}>Same backup on the other {more} day{more === 1 ? '' : 's'}</button>}
                            </>}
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
      <p class="faint small">Tap the people on duty each day. Projects that lose someone that day are listed under it: choose a backup for each (a project with a backup no longer counts as a gap). Someone from another team can be added by name with "Someone else"; they don't need to be in your team list. Days below the rule show red; agree swaps early, then copy the plan for the team channel.</p>
    </div>
  );
}
