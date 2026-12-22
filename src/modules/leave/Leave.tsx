// Leave & coverage (PRD §6.10): who is out, the team calendar with coverage per day (LEV-03), peak periods
// and bridge days ahead (LEV-06), the coverage roster (LEV-07), and a member's leave (LEV-08).
import { useState } from 'preact/hooks';
import { MONTHS_LONG, WEEKDAYS_SHORT, addDays, daysBetween, formatDate, todayISO, weekday } from '../../core/dates';
import { dutyNames, coverageDay, coverageMin, coverageRange, leaveDays, leaveStats, periodPlan, planPeriods, type CoverageDay, type PlanPeriod } from '../../core/calc/leave';
import { LEAVE_KIND_LABELS, LEAVE_STATUS_LABELS, type Leave, type Member } from '../../core/model/types';
import { coverageCtx, coverageTeam, memberById } from '../../app/data';
import { route } from '../../app/router';
import { app, settings } from '../../app/state';
import { Card, Chip, Empty, type ChipKind } from '../../ui/bits';
import { Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { LeaveForm } from './LeaveForm';
import { MemberWfh, WfhCard, homeText } from './Wfh';
import { wfhOn } from '../../core/calc/wfh';
import { wfhChanges } from '../../app/data';

const LEVEL: Record<CoverageDay['level'], ChipKind> = { ok: 'ok', amber: 'warn', red: 'risk', off: 'muted' };
const who = (m: Member) => m.shortName || m.name;
export const outText = (d: CoverageDay) => d.away.map(a => `${who(a.member)}${a.half ? ' (½)' : ''}${a.why === 'holiday' ? ' (holiday)' : ''}`).join(', ');
export function CoverageChip({ d }: { d: CoverageDay }) {
  if (d.level === 'off') return <Chip>day off</Chip>;
  return <Chip kind={LEVEL[d.level]}>{d.pct}%{d.projectGaps.length ? ' · project gap' : ''}</Chip>;
}
export const rangeText = (a: string, b: string) => a === b ? formatDate(a, { weekday: true, year: false }) : `${formatDate(a, { year: false })} – ${formatDate(b, { year: a.slice(0, 4) !== b.slice(0, 4) })}`;
export function leaveText(l: Leave) {
  const half = l.start === l.end ? (l.halfStart ? ' (½ day)' : '') : `${l.halfStart ? ' (from noon)' : ''}${l.halfEnd ? ' (until noon)' : ''}`;
  return `${rangeText(l.start, l.end)}${half}`;
}
const isWide = () => typeof matchMedia === 'function' && matchMedia('(min-width: 900px)').matches;

export function LeavePage() {
  const today = todayISO();
  const team = coverageTeam();
  const ctx = coverageCtx();
  const [view, setView] = useState<'month' | 'list'>(isWide() ? 'month' : 'list');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [form, setForm] = useState<{ leave?: Leave; memberId?: string; start?: string } | null>(
    route.value.path.startsWith('/leave/new') ? { memberId: route.value.path.split('/')[3] || undefined } : null);
  if (!team.length) return <div class="page"><Card><Empty icon="users" title="Add your team first" action={<a class="btn" href="#/team">Team</a>} /></Card></div>;

  const now = coverageDay(today, team, ctx);
  const leaves = app.repo.list('leave');
  const upcoming = leaves.filter(l => l.end >= today && l.start <= addDays(today, 60) && l.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start));
  const periods = planPeriods(today, addDays(today, 120), team, ctx).slice(0, 6);
  const next14 = coverageRange(today, addDays(today, 13), team, ctx);
  const risky = next14.filter(d => d.level === 'red');

  return (
    <div class="page" style={view === 'month' ? { maxWidth: 1400 } : undefined}>
      <div class="page-head">
        <div class="grow"><h1>Leave & coverage</h1>
          <p class="muted small">Rule: at least {coverageMin(settings())}% of the team at work each working day · <a href="#/settings">change</a> · <a href="#/holidays">Holidays & peak periods</a></p></div>
        <div class="actions">
          <a class="btn" href={`#/leave/plan/${risky[0]?.date ?? today}/${addDays(risky[0]?.date ?? today, 13)}`}><Icon name="calendar" />Plan coverage</a>
          <button class="btn primary" onClick={() => setForm({})}><Icon name="plus" />Add leave</button>
        </div>
      </div>

      <div class="grid2">
        <Card title="Today" action={<CoverageChip d={now} />}>
          {now.level === 'off' ? <p class="muted small">Not a working day.</p>
            : now.away.length ? <p style={{ margin: 0 }}>Out: {outText(now)}</p> : <p class="muted small" style={{ margin: 0 }}>Everyone is in.</p>}
          {now.level !== 'off' && homeText(team, today) && <p class="small" style={{ margin: 0 }}>From home: {homeText(team, today)}</p>}
          {risky.length > 0 && <p class="small" style={{ margin: 0 }}><span class="flag-overdue">Below the rule</span> in the next 2 weeks: {risky.map(d => formatDate(d.date, { weekday: true, year: false })).join(', ')}. <a href={`#/leave/plan/${risky[0].date}`}>Plan coverage</a></p>}
        </Card>

        <Card title="Peak periods & bridge days" action={<a class="btn sm ghost" href="#/holidays">Edit</a>}>
          {periods.length === 0 ? <p class="muted small">None in the next 4 months. Mark peak periods (year end, festival weeks) on your <a href="#/holidays">holiday calendar</a>; bridge days are found from its holidays.</p> : (
            <ul class="list">
              {periods.map(p => <PeriodRow key={p.start} p={p} team={team} />)}
            </ul>
          )}
        </Card>
      </div>

      <WfhCard team={team} />

      <section class="card">
        <div class="card-h"><h2>Team calendar</h2>
          <Seg label="View" value={view} set={setView} options={[{ value: 'month', label: 'Month' }, { value: 'list', label: 'Next 2 weeks' }]} />
        </div>
        {view === 'month' ? <MonthGrid month={month} setMonth={setMonth} team={team} onLeave={l => setForm({ leave: l })} onAdd={(memberId, start) => setForm({ memberId, start })} />
          : <DayList days={next14} />}
      </section>

      <Card title="Coming up" action={<span class="muted small">next 60 days</span>}>
        {upcoming.length === 0 ? <p class="muted small">No leave planned. Encourage breaks: rested people do better work.</p> : (
          <ul class="list">
            {upcoming.map(l => {
              const m = memberById(l.memberId);
              return (
                <li key={l.id} class="row-with-action"><button type="button" class="row" onClick={() => setForm({ leave: l })}>
                  <div class="grow"><div class="t">{m ? m.name : 'Someone'}</div>
                    <div class="s">{leaveText(l)} · {LEAVE_KIND_LABELS[l.kind]}{m ? ` · ${leaveDays(l, m, ctx)} d` : ''}</div></div>
                  {l.status === 'planned' && <Chip kind="warn">not approved</Chip>}
                  {l.start <= today && <Chip kind="info">now</Chip>}
                </button><a class="btn sm" href={`#/leave/plan/${l.start < today ? today : l.start}/${l.end}/${l.id}`} aria-label={`Plan cover for ${m ? m.name : 'this'} leave`}>Plan cover</a></li>
              );
            })}
          </ul>
        )}
      </Card>
      {form && <LeaveForm leave={form.leave} memberId={form.memberId} start={form.start} onClose={() => { setForm(null); if (route.value.path !== '/leave') history.replaceState(null, '', '#/leave'); }} />}
    </div>
  );
}

function PeriodRow({ p, team }: { p: PlanPeriod; team: Member[] }) {
  const plan = periodPlan(p, team, coverageCtx());
  return (
    <li><a class="row" href={`#/leave/plan/${p.start}`}>
      <div class="grow"><div class="t">{p.kind === 'bridge' ? 'Bridge day' : p.name} · {rangeText(p.start, p.end)}</div>
        <div class="s">{plan.lowest ? `lowest ${plan.lowest.pct}% on ${formatDate(plan.lowest.date, { weekday: true, year: false })}` : 'no working days'}{plan.workDays.length ? ` · ${plan.workDays.length - plan.noDuty.length} of ${plan.workDays.length} days with someone on duty` : ''}</div></div>
      {plan.lowest && <Chip kind={LEVEL[plan.lowest.level]}>{plan.lowest.pct}%</Chip>}
      <Icon name="chevron-right" class="chev" />
    </a></li>
  );
}

function DayList({ days }: { days: CoverageDay[] }) {
  return (
    <div class="card-pad"><ul class="list">
      {days.filter(d => d.level !== 'off' || d.away.some(a => a.why === 'holiday')).map(d => (
        <li key={d.date} class="hol-row">
          <span class="d">{formatDate(d.date, { weekday: true, year: false })}</span>
          <span class="n small">{d.level === 'off' ? 'Public holiday' : d.away.length ? `Out: ${outText(d)}` : <span class="faint">everyone in</span>}{d.projectGaps.length ? <> · <span class="flag-overdue">nobody for {d.projectGaps.map(p => p.name).join(', ')}</span></> : null}{dutyNames(d.duty, id => memberById(id)?.shortName || memberById(id)?.name).length ? ` · on duty: ${dutyNames(d.duty, id => memberById(id)?.shortName || memberById(id)?.name).join(', ')}` : ''}</span>
          <CoverageChip d={d} />
        </li>
      ))}
    </ul></div>
  );
}

/** Members × days of a month (PC): L leave, ½ half day, H public holiday; coverage % per day below. */
function MonthGrid({ month, setMonth, team, onLeave, onAdd }: { month: string; setMonth: (m: string) => void; team: Member[]; onLeave: (l: Leave) => void; onAdd: (memberId: string, date: string) => void }) {
  const ctx = coverageCtx();
  const today = todayISO();
  const first = `${month}-01`;
  const y = +month.slice(0, 4), mo = +month.slice(5, 7);
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const days = Array.from({ length: n }, (_, i) => addDays(first, i));
  const cov = coverageRange(days[0], days[n - 1], team, ctx);
  const shift = (k: number) => { const d = new Date(Date.UTC(y, mo - 1 + k, 1)); setMonth(d.toISOString().slice(0, 7)); };
  const wd = new Set(settings().workingDays);
  const wfh = wfhChanges();
  return (
    <>
      <div class="card-pad actions" style={{ paddingBottom: 0 }}>
        <button class="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><Icon name="chevron-left" /></button>
        <b>{MONTHS_LONG[mo - 1]} {y}</b>
        <button class="icon-btn" aria-label="Next month" onClick={() => shift(1)}><Icon name="chevron-right" /></button>
        {month !== today.slice(0, 7) && <button class="btn sm ghost" onClick={() => setMonth(today.slice(0, 7))}>This month</button>}
      </div>
      <div class="grid-wrap card-pad">
        <table class="agrid cal" aria-label={`Team calendar ${MONTHS_LONG[mo - 1]} ${y}`}>
          <thead><tr><th class="who">{' '}</th>{days.map(d => <th key={d} class={`${d === today ? 'now' : ''} ${wd.has(weekday(d)) ? '' : 'we'}`} scope="col">{WEEKDAYS_SHORT[weekday(d)][0]}<br />{+d.slice(8)}</th>)}</tr></thead>
          <tbody>
            {team.map(m => (
              <tr key={m.id}>
                <th class="who" scope="row"><a href={`#/member/${m.id}`}>{who(m)}</a></th>
                {cov.map(c => {
                  const a = c.away.find(x => x.member.id === m.id);
                  const cls = `${c.date === today ? 'now' : ''} ${wd.has(weekday(c.date)) ? '' : 'we'}`;
                  if (a?.why === 'holiday') return <td key={c.date} class={cls}><span class="lv hol" title="Public holiday">H</span></td>;
                  if (a?.leave) return <td key={c.date} class={cls}><button type="button" class={`lv ${a.leave.status === 'planned' ? 'tent' : ''} ${a.leave.kind === 'sick' ? 'sick' : ''}`} aria-label={`${m.name}: ${LEAVE_KIND_LABELS[a.leave.kind]} ${formatDate(c.date)}${a.half ? ', half day' : ''}`} onClick={() => onLeave(a.leave!)}>{a.half ? '½' : 'L'}</button></td>;
                  if (c.level === 'off') return <td key={c.date} class={cls} />;
                  const home = !a && wfhOn(m, c.date, wfh).home;
                  return <td key={c.date} class={cls}><button type="button" class={`lv add${home ? ' wfh' : ''}`} aria-label={`${home ? `${m.name} works from home on ${formatDate(c.date)}. ` : ''}Add leave for ${m.name} on ${formatDate(c.date)}`} onClick={() => onAdd(m.id, c.date)}>{home ? 'W' : null}</button></td>;
                })}
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td class="who">At work</td>{cov.map(c => <td key={c.date} class={c.date === today ? 'now' : ''}>{c.level === 'off' ? '' : <span class={`covpct ${c.level}`} title={c.projectGaps.length ? `Nobody for ${c.projectGaps.map(p => p.name).join(', ')}` : undefined}>{c.pct}</span>}</td>)}</tr></tfoot>
        </table>
      </div>
      <div class="card-pad legend" style={{ paddingTop: 0 }}>
        <span><span class="lv">L</span> leave</span><span><span class="lv">½</span> half day</span><span><span class="lv tent">L</span> not approved</span><span><span class="lv hol">H</span> public holiday</span><span><span class="lv add wfh">W</span> from home</span>
        <span><span class="covpct ok">100</span> % at work</span><span><span class="covpct amber">60</span> at the rule</span><span><span class="covpct red">40</span> below</span>
      </div>
    </>
  );
}

/** Profile card (LEV-08): leave this year, last and next break, upcoming leave. */
export function MemberLeave({ m }: { m: Member }) {
  const [form, setForm] = useState<{ leave?: Leave } | null>(null);
  const today = todayISO();
  const ctx = coverageCtx();
  const all = app.repo.list('leave').filter(l => l.memberId === m.id);
  const s = leaveStats(m, all, today, ctx);
  const next = all.filter(l => l.end >= today && l.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  return (
    <Card title="Leave" action={<button class="btn sm ghost" onClick={() => setForm({})}><Icon name="plus" />Leave</button>}>
      <div class="stats">
        <div><div class="n">{s.taken}</div><div class="l">days taken {today.slice(0, 4)}</div></div>
        <div><div class="n">{s.ahead}</div><div class="l">days planned</div></div>
        <div><div class="n">{s.lastBreak ? daysBetween(s.lastBreak, today) : '–'}</div><div class="l">days since a break</div></div>
      </div>
      <MemberWfh m={m} />
      {next.length > 0 && <ul class="list">{next.map(l => (
        <li key={l.id}><button type="button" class="row" onClick={() => setForm({ leave: l })}><div class="grow"><div class="t">{leaveText(l)}</div><div class="s">{LEAVE_KIND_LABELS[l.kind]} · {LEAVE_STATUS_LABELS[l.status]} · {leaveDays(l, m, ctx)} d</div></div></button></li>
      ))}</ul>}
      {form && <LeaveForm leave={form.leave} memberId={m.id} onClose={() => setForm(null)} />}
    </Card>
  );
}

/** Today card: who is out today and coverage problems in the next two weeks. */
export function LeaveToday() {
  const team = coverageTeam();
  const today = todayISO();
  const ctx = coverageCtx();
  const home = homeText(team, today);
  if (!team.length || (!ctx.leaves.length && !home && !planPeriods(today, addDays(today, 28), team, ctx).length)) return null;
  const now = coverageDay(today, team, ctx);
  const red = coverageRange(addDays(today, 1), addDays(today, 13), team, ctx).filter(d => d.level === 'red');
  const back = ctx.leaves.filter(l => l.status !== 'cancelled' && l.end >= today && l.start <= addDays(today, 7) && l.start > today);
  return (
    <Card title="Leave & coverage" action={<a class="btn sm ghost" href="#/leave">Calendar</a>}>
      <div class="actions" style={{ alignItems: 'baseline' }}>
        <span class="grow">{now.level === 'off' ? 'Not a working day.' : now.away.length ? `Out today: ${outText(now)}` : 'Everyone is in today.'}</span>
        <CoverageChip d={now} />
      </div>
      {now.level !== 'off' && home && <p class="small" style={{ margin: 0 }}>From home today: {home}</p>}
      {back.length > 0 && <p class="small muted" style={{ margin: 0 }}>This week: {back.map(l => `${memberById(l.memberId)?.shortName ?? '?'} from ${formatDate(l.start, { weekday: true, year: false })}`).join(', ')}</p>}
      {red.length > 0 && <p class="small" style={{ margin: 0 }}><span class="flag-overdue">Below the rule:</span> {red.map(d => formatDate(d.date, { weekday: true, year: false })).join(', ')}</p>}
    </Card>
  );
}

export const leaveTitle = () => 'Leave & coverage';
