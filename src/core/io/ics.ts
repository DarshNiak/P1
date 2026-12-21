// iCalendar (.ics, RFC 5545) writer for reminders (PRD TSC-06, QCK-05). Times are "floating" (the
// calendar's own time zone), so 15:00 stays 15:00 wherever the phone or PC is.
import type { ISODate } from '../dates';

export interface IcsEvent {
  /** Stable id: importing the file again updates the same events instead of adding copies */
  uid: string;
  date: ISODate;
  /** "HH:MM" */
  time: string;
  minutes: number;
  title: string;
  description?: string;
  /** e.g. "FREQ=WEEKLY;BYDAY=FR" */
  rrule?: string;
  /** Minutes before the start for the alert (0 = at the start) */
  alarm?: number;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const dt = (date: ISODate, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
function addMinutes(date: ISODate, time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const t = h * 60 + m + minutes;
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + Math.floor(t / 1440)));
  const mm = t % 1440;
  return dt(d.toISOString().slice(0, 10), `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`);
}

/** Lines longer than 75 octets are folded (a CRLF and one space), without splitting a UTF-8 character. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function buildIcs(events: IcsEvent[], opts: { name: string; stamp: string }): string {
  const stamp = opts.stamp.replace(/[-:]/g, '').replace(/\.\d+/, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Team Compass//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(opts.name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp}`, `DTSTART:${dt(e.date, e.time)}`, `DTEND:${addMinutes(e.date, e.time, e.minutes)}`, `SUMMARY:${esc(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    lines.push('TRANSP:TRANSPARENT');
    if (e.alarm !== undefined) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${e.alarm}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
