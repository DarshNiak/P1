// Timesheet compliance (PRD §6.11): due dates from the rules (Fridays + month end), a checklist per due date,
// reminder messages to copy, compliance % and on-time streaks, and calendar reminders (.ics).
import { useState } from 'preact/hooks';
import { addDays, formatDate, isValidISODate, relativeDays, todayISO } from '../../core/dates';
import { checkId, compliance, dueDates, dueLabel, dueSummary, lastDue, nextDue, reminderText, streak, type DueDate } from '../../core/calc/timesheets';
import { REMINDER_LABELS, reminderEvents, type ReminderChoice } from '../../core/calc/reminders';
import { buildIcs } from '../../core/io/ics';
import { TIMESHEET_STATUS_LABELS, type Member, type TimesheetStatus } from '../../core/model/types';
import { allOneOnOnes, coverageCtx, coverageTeam } from '../../app/data';
import { copyText } from '../../app/clipboard';
import { canShareFile, downloadFile, shareFile } from '../../app/files';
import { app, members, run, settings } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Check } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';

const STATUS_KIND = { submitted: 'ok', late: 'warn', missing: 'risk', excused: 'muted' } as const;
const pct = (n: number | undefined) => (n === undefined ? '–' : `${n}%`);

function DueRow({ d, today }: { d: DueDate; today: string }) {
  const s = dueSummary(d, coverageTeam(), app.repo.list('timesheetCheck'), coverageCtx());
  const past = d.date < today;
  return (
    <li><a class="row" href={`#/timesheets/${d.date}`}>
      <div class="grow"><div class="t">{formatDate(d.date, { weekday: true, year: false })} · {dueLabel(d)}</div>
        <div class="s">{d.date === today ? 'today' : relativeDays(d.date, today)} · {s.done} of {s.expected.length} confirmed{s.missing ? ` · ${s.missing} missing` : ''}</div></div>
      {past && s.unchecked > 0 && <Chip kind="warn">{s.unchecked} not ticked</Chip>}
      {s.expected.length > 0 && s.done === s.expected.length && <Chip kind="ok">done</Chip>}
      <Icon name="chevron-right" class="chev" />
    </a></li>
  );
}

export function TimesheetsPage() {
  const [reminders, setReminders] = useState(false);
  const today = todayISO();
  const team = coverageTeam();
  const ctx = coverageCtx();
  const checks = app.repo.list('timesheetCheck');
  if (!team.length) return <div class="page"><Card><Empty icon="users" title="Add your team first" action={<a class="btn" href="#/team">Team</a>} /></Card></div>;
  const nxt = nextDue(today, ctx);
  const recent = dueDates(addDays(today, -35), addDays(today, -1), ctx).reverse();
  const upcoming = dueDates(today, addDays(today, 35), ctx);
  const m0 = `${today.slice(0, 7)}-01`, y0 = `${today.slice(0, 4)}-01-01`;
  const ids = team.map(m => m.id);
  const month = compliance(checks, ids, m0, today), year = compliance(checks, ids, y0, today);
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Timesheets</h1>
          <p class="muted small">Due every Friday and on the {(settings().monthEndRule ?? 'last-working') === 'last-working' ? 'last working day' : 'last day'} of the month · <a href="#/settings">rules</a></p></div>
        <div class="actions"><button class="btn" onClick={() => setReminders(true)}><Icon name="calendar" />Calendar reminders</button></div>
      </div>
      {nxt && (() => {
        const s = dueSummary(nxt, team, checks, ctx);
        return (
          <Card title={`Next: ${formatDate(nxt.date, { weekday: true, year: false })}`} action={<Chip kind={nxt.date === today ? 'risk' : 'info'}>{nxt.date === today ? 'today' : relativeDays(nxt.date, today)}</Chip>}>
            <p style={{ margin: 0 }}>{dueLabel(nxt)} · {s.done} of {s.expected.length} confirmed{s.expected.length < team.length ? ` · ${team.length - s.expected.length} on leave` : ''}</p>
            <div class="actions"><a class="btn primary" href={`#/timesheets/${nxt.date}`}><Icon name="checklist" />Open checklist</a>
              <button class="btn" onClick={() => copyText(reminderText(nxt, settings(), today).team, 'Reminder copied')}><Icon name="copy" />Copy team reminder</button></div>
          </Card>
        );
      })()}
      <div class="grid2">
        <Card title="Compliance">
          <div class="stats">
            <div><div class="n">{pct(month.pct)}</div><div class="l">this month</div></div>
            <div><div class="n">{pct(year.pct)}</div><div class="l">{today.slice(0, 4)}</div></div>
            <div><div class="n">{year.late + year.missing}</div><div class="l">late or missing</div></div>
          </div>
          <div class="table-wrap"><table class="table plain">
            <thead><tr><th>Member</th><th>Month</th><th>Year</th><th>On time in a row</th></tr></thead>
            <tbody>{team.map(m => {
              const mm = compliance(checks, [m.id], m0, today), yy = compliance(checks, [m.id], y0, today), st = streak(m.id, checks, today);
              return <tr key={m.id}><td>{m.shortName || m.name}</td><td>{pct(mm.pct)}</td><td>{pct(yy.pct)}</td><td>{st ? <>{st}{st >= 4 && <span title="Great streak"> ★</span>}</> : '–'}</td></tr>;
            })}</tbody>
          </table></div>
          <p class="faint xs" style={{ margin: 0 }}>Submitted on time ÷ checked (excused not counted). Only ticked entries count.</p>
        </Card>
        <div class="stack">
          <Card title="Coming up" pad={false}><ul class="list">{upcoming.map(d => <DueRow key={d.date} d={d} today={today} />)}</ul></Card>
          <Card title="Recent" pad={false}>{recent.length ? <ul class="list">{recent.map(d => <DueRow key={d.date} d={d} today={today} />)}</ul> : <p class="card-pad muted small">No due dates in the last 5 weeks.</p>}</Card>
        </div>
      </div>
      {reminders && <RemindersSheet onClose={() => setReminders(false)} />}
    </div>
  );
}

export function ChecklistPage({ params }: { params: Record<string, string> }) {
  const today = todayISO();
  const ctx = coverageCtx();
  const team = coverageTeam();
  const date = params.due;
  const due = isValidISODate(date) ? dueDates(date, date, ctx)[0] ?? { date, kinds: ['weekly' as const] } : undefined;
  if (!due) return <div class="page"><Card><Empty icon="checklist" title="Unknown date" action={<a class="btn" href="#/timesheets">Back</a>} /></Card></div>;
  const checks = app.repo.list('timesheetCheck');
  const s = dueSummary(due, team, checks, ctx);
  const notExpected = team.filter(m => !s.expected.includes(m));
  const open = s.expected.filter(m => { const x = s.status.get(m.id); return !x || x === 'missing'; });
  const msgs = reminderText(due, settings(), today, open);

  const setStatus = (m: Member, status: TimesheetStatus) =>
    app.cmd.upsert('timesheetCheck', checkId(due.date, m.id), { memberId: m.id, due: due.date, kinds: due.kinds, status, checkedAt: new Date().toISOString() }, `Timesheet ${m.shortName || m.name}: ${TIMESHEET_STATUS_LABELS[status].toLowerCase()}`)
      .catch(e => toast(e instanceof Error ? e.message : String(e), { kind: 'error' }));
  const allSubmitted = () => run('Marked as submitted', () => app.cmd.apply('Timesheets submitted', s.expected.filter(m => !s.status.get(m.id)).map(m => ({
    id: checkId(due.date, m.id), type: 'timesheetCheck' as const, next: { memberId: m.id, due: due.date, kinds: due.kinds, status: 'submitted', checkedAt: new Date().toISOString() },
  }))));
  const prev = lastDue(due.date, ctx), next = nextDue(addDays(due.date, 1), ctx);

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Timesheets {formatDate(due.date, { weekday: true, year: false })}</h1>
          <p class="muted small">{dueLabel(due)} · {s.done} of {s.expected.length} confirmed{due.date === today ? ' · due today' : ''}</p></div>
        <div class="actions">
          {prev && <a class="icon-btn" aria-label="Previous due date" href={`#/timesheets/${prev.date}`}><Icon name="chevron-left" /></a>}
          {next && <a class="icon-btn" aria-label="Next due date" href={`#/timesheets/${next.date}`}><Icon name="chevron-right" /></a>}
        </div>
      </div>
      <section class="card">
        <ul class="list">
          {s.expected.map(m => {
            const cur = s.status.get(m.id);
            return (
              <li key={m.id} class="item ts-row">
                <Avatar name={m.name} colour={m.colour} size="sm" />
                <div class="grow"><div class="t">{m.name}</div>{cur && <div class="s"><Chip kind={STATUS_KIND[cur]}>{TIMESHEET_STATUS_LABELS[cur]}</Chip></div>}</div>
                <div class="seg" role="radiogroup" aria-label={`Timesheet of ${m.name}`}>
                  {(['submitted', 'late', 'missing', 'excused'] as TimesheetStatus[]).map(x => (
                    <button key={x} type="button" role="radio" aria-checked={cur === x} class={cur === x ? 'on' : ''} onClick={() => setStatus(m, x)}>{TIMESHEET_STATUS_LABELS[x]}</button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        {notExpected.length > 0 && <p class="card-pad faint small" style={{ margin: 0 }}>Not expected (leave, holiday or not in the team yet): {notExpected.map(m => m.shortName || m.name).join(', ')}</p>}
      </section>
      <div class="actions">
        {s.unchecked > 0 && <button class="btn" onClick={allSubmitted}><Icon name="check" />Mark the {s.unchecked} unticked as submitted</button>}
        <span class="spacer" />
      </div>
      <Card title="Reminder messages">
        <p class="small" style={{ margin: 0 }}>{msgs.team}</p>
        <div class="actions"><button class="btn sm" onClick={() => copyText(msgs.team, 'Team reminder copied')}><Icon name="copy" />Copy for the team channel</button></div>
        {open.length > 0 && <>
          <p class="small" style={{ margin: 0 }}>{msgs.direct}</p>
          <div class="actions"><button class="btn sm" onClick={() => copyText(msgs.direct, 'Message copied')}><Icon name="copy" />Copy for {open.map(m => m.shortName || m.name).join(', ')}</button></div>
        </>}
      </Card>
    </div>
  );
}

export function RemindersSheet({ onClose }: { onClose: () => void }) {
  const [c, setC] = useState<ReminderChoice>({ timesheets: true, weeklyReport: false, monthlyReport: false, reflection: true, oneOnOnes: false });
  const make = () => {
    const ev = reminderEvents(c, todayISO(), coverageCtx(), members(), allOneOnOnes());
    return { ev, text: buildIcs(ev, { name: `${settings().teamName || 'Team'} reminders`, stamp: new Date().toISOString() }) };
  };
  const name = 'team-compass-reminders.ics';
  const save = async () => {
    const { ev, text } = make();
    if (!ev.length) { toast('Pick at least one reminder', { kind: 'error' }); return; }
    if (canShareFile(name, text, 'text/calendar') && !matchMedia('(min-width: 900px)').matches) { if (await shareFile(name, text, 'text/calendar')) onClose(); return; }
    downloadFile(name, text, 'text/calendar');
    toast(`Saved ${ev.length} reminder${ev.length === 1 ? '' : 's'}. Open the file to add them to your calendar.`);
    onClose();
  };
  return (
    <Sheet title="Calendar reminders" onClose={onClose}
      footer={<><span class="spacer" /><button class="btn" onClick={onClose}>Cancel</button><button class="btn primary" onClick={save}><Icon name="download" />Save .ics file</button></>}>
      <p class="muted small" style={{ margin: 0 }}>A calendar file for Outlook or your phone: native alerts without any server. Importing it again updates the same events.</p>
      <div class="stack">
        {(Object.keys(REMINDER_LABELS) as (keyof ReminderChoice)[]).map(k => <Check key={k} checked={c[k]} set={v => setC({ ...c, [k]: v })}>{REMINDER_LABELS[k]}</Check>)}
      </div>
      {c.oneOnOnes && <p class="faint xs" style={{ margin: 0 }}>1:1 reminders put first names in your calendar.</p>}
    </Sheet>
  );
}

/** Today card: the next due date within two days (TOD-01). */
export function TimesheetToday() {
  const team = coverageTeam();
  if (!team.length) return null;
  const today = todayISO();
  const ctx = coverageCtx();
  const nxt = nextDue(today, ctx);
  if (!nxt || nxt.date > addDays(today, 2)) return null;
  const s = dueSummary(nxt, team, app.repo.list('timesheetCheck'), ctx);
  return (
    <Card title={nxt.date === today ? 'Timesheets due today' : `Timesheets due ${formatDate(nxt.date, { weekday: true, year: false })}`} action={<a class="btn sm ghost" href={`#/timesheets/${nxt.date}`}>Check</a>}>
      <p style={{ margin: 0 }}>{dueLabel(nxt)} · {s.done} of {s.expected.length} confirmed</p>
    </Card>
  );
}
