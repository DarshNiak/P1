// Calendar dates are local "YYYY-MM-DD" strings; timestamps are ISO strings (UTC).
// All helpers work on plain dates so time zones and daylight saving never shift a day.

export type ISODate = string;

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function todayISO(now = new Date()): ISODate { return toISODate(now); }

/** A local Date at noon (noon avoids daylight-saving edge cases). */
export function fromISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function isValidISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = fromISODate(s);
  return toISODate(d) === s;
}

export function makeISODate(y: number, m: number, d: number): ISODate | null {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const s = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  return isValidISODate(s) ? s : null;
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = fromISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ua = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const ub = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((ub - ua) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(s: ISODate): number { return fromISODate(s).getDay(); }

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Mon 4 Jan 2027" (or without the weekday / year). */
export function formatDate(s: ISODate | undefined, opts: { weekday?: boolean; year?: boolean } = {}): string {
  if (!s || !isValidISODate(s)) return '';
  const d = fromISODate(s);
  const parts = [] as string[];
  if (opts.weekday) parts.push(WEEKDAYS_SHORT[d.getDay()]);
  parts.push(String(d.getDate()), MONTHS_SHORT[d.getMonth()]);
  if (opts.year !== false) parts.push(String(d.getFullYear()));
  return parts.join(' ');
}

/** "MM-DD" for birthdays (no year is stored). */
export function isValidMMDD(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{2}-\d{2}$/.test(s)) return false;
  return makeISODate(2024, +s.slice(0, 2), +s.slice(3, 5)) !== null; // 2024 is a leap year: 02-29 allowed
}
export function formatMMDD(s: string | undefined): string {
  if (!s || !isValidMMDD(s)) return '';
  return `${+s.slice(3, 5)} ${MONTHS_LONG[+s.slice(0, 2) - 1]}`;
}

/** "1 y 3 m", "5 m", "less than a month" between two dates. */
export function formatSpan(from: ISODate, to: ISODate): string {
  if (!isValidISODate(from) || !isValidISODate(to) || to < from) return '';
  const a = fromISODate(from), b = fromISODate(to);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months--;
  if (months < 1) return 'less than a month';
  const y = Math.floor(months / 12), m = months % 12;
  return [y ? `${y} y` : '', m ? `${m} m` : ''].filter(Boolean).join(' ');
}

/** "2 days ago", "today", "in 3 days" */
export function relativeDays(s: ISODate, today = todayISO()): string {
  const n = daysBetween(today, s);
  if (n === 0) return 'today';
  if (n === -1) return 'yesterday';
  if (n === 1) return 'tomorrow';
  return n < 0 ? `${-n} days ago` : `in ${n} days`;
}

export function partOfDay(now = new Date()): 'morning' | 'afternoon' | 'evening' {
  const h = now.getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
