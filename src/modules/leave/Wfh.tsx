// Work from home on the Leave page: who is at home today, the week (usual days, swaps, temporary, office days) and
// the changes coming up. Also small pieces for the profile, the Today card and the coverage plan.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO, WEEKDAYS_SHORT, weekday } from '../../core/dates';
import { weekStartOf } from '../../core/calc/people';
import { homeOn, upcomingChanges, wfhOn, wfhWeek, type WfhWhy } from '../../core/calc/wfh';
import type { Member, WfhChange } from '../../core/model/types';
import { coverageCtx, memberById, wfhChanges } from '../../app/data';
import { settings } from '../../app/state';
import { Icon } from '../../ui/icons';
import { WfhForm } from './WfhForm';
import { leaveFraction } from '../../core/calc/alloc';

const nm = (m: Member) => m.shortName || m.name;
const WHY: Record<WfhWhy, string> = { usual: 'usual day', swap: 'swapped', temporary: 'temporary', office: 'in the office' };
const d = (s: string) => formatDate(s, { weekday: true, year: false });

/** People away all day (leave or public holiday) on a date. */
export function awayOn(team: Member[], date: string): Set<string> {
  const ctx = coverageCtx();
  return new Set(team.filter(m => leaveFraction(m.id, date, ctx.leaves) >= 1).map(m => m.id));
}
export function homeText(team: Member[], date: string): string {
  return homeOn(team, date, wfhChanges(), awayOn(team, date)).map(x => nm(x.member) + (x.why !== 'usual' ? ` (${WHY[x.why]})` : '')).join(', ');
}

export function changeText(c: WfhChange, all: WfhChange[]): string {
  if (c.kind === 'swap') {
    const other = all.find(x => x.swapId === c.swapId && x.id !== c.id);
    const off = c.mode === 'office' ? c : other, home = c.mode === 'home' ? c : other;
    return `swap: ${off ? d(off.start) : '?'} → ${home ? d(home.start) : '?'}`;
  }
  if (c.kind === 'temporary') return `from home ${c.start === c.end ? d(c.start) : `${d(c.start)} – ${d(c.end)}`}`;
  return `in the office ${d(c.start)}`;
}

/** One entry per change (a swap's two halves are one entry). */
function entries(list: WfhChange[]): WfhChange[] {
  const seen = new Set<string>();
  return list.filter(c => { if (!c.swapId) return true; if (seen.has(c.swapId)) return false; seen.add(c.swapId); return true; });
}

export function WfhCard({ team }: { team: Member[] }) {
  const today = todayISO();
  const st = settings();
  const [offset, setOffset] = useState(0);
  const [form, setForm] = useState<{ change?: WfhChange; memberId?: string } | null>(null);
  const all = wfhChanges();
  const ws = addDays(weekStartOf(today, st.weekStart), 7 * offset);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(x => st.workingDays.includes(weekday(x)));
  const nowHome = homeText(team, today);
  const coming = entries(upcomingChanges(all, today)).slice(0, 12);
  const anyUsual = team.some(m => m.wfhDays?.length);
  return (
    <section class="card" aria-label="Work from home">
      <div class="card-h"><h2>Work from home</h2><button class="btn sm" onClick={() => setForm({})}><Icon name="edit" />Change WFH</button></div>
      <div class="card-pad stack" style={{ gap: '10px' }}>
        <p style={{ margin: 0 }} class="small">{st.workingDays.includes(weekday(today)) ? (nowHome ? <>From home today: <b>{nowHome}</b></> : 'Everyone at work is in the office today.') : 'Not a working day.'}</p>
        {!anyUsual && !all.length ? <p class="muted small" style={{ margin: 0 }}>No WFH days yet. Set each person's usual days in their profile (Edit → Usual work-from-home days); swaps and temporary WFH go here.</p> : <>
          <div class="actions">
            <button class="icon-btn" aria-label="Previous week" onClick={() => setOffset(offset - 1)}><Icon name="chevron-left" /></button>
            <b class="small">Week of {formatDate(ws, { year: false })}</b>
            <button class="icon-btn" aria-label="Next week" onClick={() => setOffset(offset + 1)}><Icon name="chevron-right" /></button>
            {offset !== 0 && <button class="btn sm ghost" onClick={() => setOffset(0)}>This week</button>}
          </div>
          <div class="scroll-x">
            <table class="wfh-week" aria-label={`Work from home, week of ${formatDate(ws)}`}>
              <thead><tr><th scope="col">Who</th>{days.map(x => <th key={x} scope="col" class={x === today ? 'now' : ''}>{WEEKDAYS_SHORT[weekday(x)]} {+x.slice(8)}</th>)}<th scope="col">Usual</th></tr></thead>
              <tbody>{team.map(m => {
                const wk = wfhWeek(m, ws, st.workingDays, all);
                const away = new Set(days.filter(x => leaveFraction(m.id, x, coverageCtx().leaves) >= 1));
                return (
                  <tr key={m.id}><th scope="row">{nm(m)}</th>
                    {wk.map(({ date, d: w }) => (
                      <td key={date} class={date === today ? 'now' : ''}>
                        {away.has(date) ? <span class="faint xs">away</span>
                          : w.home ? <button type="button" class={`wfh-chip ${w.why}`} title={WHY[w.why!]} aria-label={`${m.name} from home ${formatDate(date)} (${WHY[w.why!]})`} onClick={() => setForm(w.change ? { change: w.change } : { memberId: m.id })}>WFH</button>
                            : w.why === 'office' ? <button type="button" class="wfh-chip office" title="In the office instead" aria-label={`${m.name} in the office ${formatDate(date)} instead`} onClick={() => setForm({ change: w.change })}>office</button> : null}
                      </td>
                    ))}
                    <td class="faint xs">{m.wfhDays?.length ? m.wfhDays.map(x => WEEKDAYS_SHORT[x]).join(', ') : '–'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <div class="legend small"><span><span class="wfh-chip usual">WFH</span> usual</span><span><span class="wfh-chip swap">WFH</span> swapped</span><span><span class="wfh-chip temporary">WFH</span> temporary</span><span><span class="wfh-chip office">office</span> in instead</span></div>
        </>}
        {coming.length > 0 && <ul class="list">{coming.map(c => {
          const m = memberById(c.memberId);
          return <li key={c.id}><button type="button" class="row" onClick={() => setForm({ change: c })}>
            <div class="grow"><div class="t">{m ? m.name : 'Someone'}</div><div class="s">{changeText(c, all)}{c.note ? ` · ${c.note}` : ''}</div></div>
            <Icon name="chevron-right" class="chev" /></button></li>;
        })}</ul>}
      </div>
      {form && <WfhForm change={form.change} memberId={form.memberId ?? form.change?.memberId} onClose={() => setForm(null)} />}
    </section>
  );
}

/** Profile line: usual days, this week, and a button to change. */
export function MemberWfh({ m }: { m: Member }) {
  const today = todayISO();
  const st = settings();
  const [form, setForm] = useState(false);
  const all = wfhChanges();
  const ws = weekStartOf(today, st.weekStart);
  const week = wfhWeek(m, ws, st.workingDays, all).filter(x => x.d.home).map(x => WEEKDAYS_SHORT[weekday(x.date)] + (x.d.why !== 'usual' ? ` (${WHY[x.d.why!]})` : ''));
  const next = entries(upcomingChanges(all, today, m.id)).slice(0, 3);
  return (
    <div class="stack" style={{ gap: '4px' }}>
      <div class="actions" style={{ alignItems: 'baseline' }}>
        <span class="grow small"><b>Work from home:</b> {m.wfhDays?.length ? m.wfhDays.map(x => WEEKDAYS_SHORT[x]).join(', ') : 'no usual days'}{week.length ? ` · this week ${week.join(', ')}` : ''}{wfhOn(m, today, all).home ? ' · at home today' : ''}</span>
        <button class="btn sm ghost" onClick={() => setForm(true)}>Change WFH</button>
      </div>
      {next.map(c => <div key={c.id} class="faint small">{changeText(c, all)}</div>)}
      {form && <WfhForm memberId={m.id} onClose={() => setForm(false)} />}
    </div>
  );
}
