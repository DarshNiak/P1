// Which reminders go into the calendar file (PRD QCK-05): timesheets, reports, reflection, 1:1 series.
import { addDays, weekday, type ISODate } from '../dates';
import type { Member, OneOnOne } from '../model/types';
import type { AllocCtx } from './alloc';
import { oneOnOneTiming } from './people';
import { deadlineText, dueDates, dueLabel, timesheetHour } from './timesheets';
import type { IcsEvent } from '../io/ics';

export interface ReminderChoice {
  timesheets: boolean;
  weeklyReport: boolean;
  monthlyReport: boolean;
  reflection: boolean;
  oneOnOnes: boolean;
}
export const REMINDER_LABELS: Record<keyof ReminderChoice, string> = {
  timesheets: 'Timesheets (each due date, next 12 months)',
  weeklyReport: 'Weekly report (Friday 16:00)',
  monthlyReport: 'Monthly report (last working day, 16:00)',
  reflection: 'Weekly reflection (Friday 17:00)',
  oneOnOnes: '1:1 with each member (by their cadence)',
};

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const nextWeekday = (from: ISODate, wd: number) => addDays(from, (wd - weekday(from) + 7) % 7);

export function reminderEvents(choice: ReminderChoice, today: ISODate, ctx: Pick<AllocCtx, 'settings' | 'calendars'>, team: Member[], oneOnOnes: OneOnOne[]): IcsEvent[] {
  const out: IcsEvent[] = [];
  const s = ctx.settings;
  const until = addDays(today, 365);
  const dues = dueDates(today, until, ctx);
  if (choice.timesheets) for (const d of dues) out.push({
    uid: `ts-${d.date}@team-compass`, date: d.date, time: hh(timesheetHour(s)), minutes: 15, alarm: 0,
    title: `Timesheets due (${dueLabel(d).toLowerCase()})`,
    description: `Check who has submitted and send a friendly reminder. Deadline ${deadlineText(s)}.`,
  });
  if (choice.weeklyReport) out.push({ uid: 'weekly-report@team-compass', date: nextWeekday(today, 5), time: '16:00', minutes: 15, alarm: 0, rrule: 'FREQ=WEEKLY;BYDAY=FR', title: 'Weekly team report', description: 'Generate and send the weekly one-pager.' });
  if (choice.monthlyReport) for (const d of dues.filter(x => x.kinds.includes('month-end'))) out.push({
    uid: `monthly-report-${d.date.slice(0, 7)}@team-compass`, date: d.date, time: '16:00', minutes: 15, alarm: 0, title: 'Monthly team report', description: 'Generate and send the monthly one-pager.',
  });
  if (choice.reflection) out.push({ uid: 'reflection@team-compass', date: nextWeekday(today, 5), time: '17:00', minutes: 5, alarm: 0, rrule: 'FREQ=WEEKLY;BYDAY=FR', title: '5-minute lead reflection', description: 'What went well, what you avoided, what you will do differently.' });
  if (choice.oneOnOnes) for (const m of team) {
    const t = oneOnOneTiming(m, oneOnOnes, today);
    const start = t.dueOn < today ? today : t.dueOn;
    out.push({ uid: `one-on-one-${m.id}@team-compass`, date: start, time: '10:00', minutes: 30, alarm: 15, rrule: `FREQ=DAILY;INTERVAL=${m.oneOnOneCadenceDays}`,
      title: `1:1 ${m.shortName || m.name}`, description: 'Open Team Compass and start the 1:1 from their profile.' });
  }
  return out;
}
