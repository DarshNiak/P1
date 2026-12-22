// Coverage plan for a peak period, a bridge day or a stretch below the rule (LEV-06, LEV-07): per working day
// the expected coverage, who is out, and who is on duty. The plan can be copied for the team channel.
import { useState } from 'preact/hooks';
import { addDays, formatDate, isValidISODate, todayISO } from '../../core/dates';
import { dutyNames, knownOthers, coverageMin, dutyId, periodPlan, planPeriods, redStretches, coverageRange, type PlanPeriod } from '../../core/calc/leave';
import { coverageCtx, coverageTeam, memberById } from '../../app/data';
import { copyText } from '../../app/clipboard';
import { app, settings } from '../../app/state';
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

export function PlanPage({ params }: { params: Record<string, string> }) {
  if (!isValidISODate(params.start)) return <div class="page"><Card><Empty icon="calendar" title="Unknown date" action={<a class="btn" href="#/leave">Back</a>} /></Card></div>;
  const team = coverageTeam();
  const ctx = coverageCtx();
  const period = findPeriod(params.start);
  const plan = periodPlan(period, team, ctx);
  const today = todayISO();

  const [adding, setAdding] = useState<string | null>(null);
  const [name, setName] = useState('');
  const known = knownOthers(app.repo.list('dutyDay'));
  const save = async (date: string, memberIds: string[], others: string[]) => {
    try { await app.cmd.upsert('dutyDay', dutyId(date), { date, memberIds, others }, `On duty ${formatDate(date, { year: false })}`); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
  };
  const current = (date: string) => { const cur = app.repo.find('dutyDay', dutyId(date)); return { ids: cur?.memberIds ?? [], others: cur?.others ?? [] }; };
  const toggle = (date: string, memberId: string) => {
    const { ids, others } = current(date);
    return save(date, ids.includes(memberId) ? ids.filter(x => x !== memberId) : [...ids, memberId], others);
  };
  const toggleOther = (date: string, who: string) => {
    const { ids, others } = current(date);
    const has = others.some(o => o.toLowerCase() === who.toLowerCase());
    return save(date, ids, has ? others.filter(o => o.toLowerCase() !== who.toLowerCase()) : [...others, who]);
  };
  const addOther = async (e: Event, date: string) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const { ids, others } = current(date);
    if (!others.some(o => o.toLowerCase() === n.toLowerCase())) await save(date, ids, [...others, n]);
    setName(''); setAdding(null);
  };
  const planText = () => [
    `Coverage plan ${rangeText(period.start, period.end)}${period.kind === 'bridge' ? ' (bridge day)' : period.name !== 'Coverage' ? ` (${period.name})` : ''}`,
    ...plan.workDays.map(d => {
      const duty = dutyNames(d.duty, id => memberById(id)?.shortName || memberById(id)?.name);
      return `${formatDate(d.date, { weekday: true, year: false })}: ${duty.length ? `on duty ${duty.join(', ')}` : 'no one on duty yet'}${d.away.length ? ` · out: ${outText(d)}` : ''}`;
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
                <div class="member-pick" role="group" aria-label={`On duty ${formatDate(d.date, { weekday: true, year: false })}`}>
                  {team.filter(m => !d.away.some(a => a.member.id === m.id && !a.half)).map(m => {
                    const on = !!d.duty?.memberIds.includes(m.id);
                    return <button key={m.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => toggle(d.date, m.id)}><Avatar name={m.name} colour={m.colour} size="sm" /><span>{m.shortName || m.name}</span></button>;
                  })}
                  {[...new Set([...known, ...(d.duty?.others ?? [])])].map(o => {
                    const on = !!d.duty?.others?.some(x => x.toLowerCase() === o.toLowerCase());
                    return <button key={'o:' + o} type="button" aria-pressed={on} class={`other${on ? ' on' : ''}`} title="Not in your team" onClick={() => toggleOther(d.date, o)}><Avatar name={o} colour="#6b7280" size="sm" /><span>{o}</span></button>;
                  })}
                  {adding !== d.date && <button type="button" class="add-other" onClick={() => { setAdding(d.date); setName(''); }}><Icon name="plus" /><span>Someone else</span></button>}
                </div>
                {adding === d.date && (
                  <form class="actions other-form" onSubmit={e => addOther(e, d.date)}>
                    <input class="input grow" aria-label={`Name of someone from another team, ${formatDate(d.date, { weekday: true, year: false })}`} placeholder="Name (e.g. from another team)" maxLength={80} value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoFocus />
                    <button type="submit" class="btn sm primary">Add</button>
                    <button type="button" class="btn sm ghost" onClick={() => setAdding(null)}>Cancel</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p class="faint small">Tap the people on duty each day. Someone from another team can be added by name with "Someone else"; they don't need to be in your team list. Days below the rule show red; agree swaps early, then copy the plan for the team channel.</p>
    </div>
  );
}
