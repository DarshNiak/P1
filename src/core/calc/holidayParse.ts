// Turn pasted holiday lists and .ics calendar files into holidays (PRD LEV-02).
// Paste accepts one holiday per line in common shapes, e.g.
//   2027-01-26 Republic Day        26/01/2027, Republic Day      26-Jan-2027	Tuesday	Republic Day
//   26 January 2027 - Republic Day  Jan 26, 2027 Republic Day     26.01.2027;Republic Day (optional)
import { addDays, makeISODate, MONTHS_LONG, WEEKDAYS_LONG } from '../dates';
import type { Holiday } from '../model/types';

export type DateOrder = 'DMY' | 'MDY';

const MONTH_WORDS = new Map<string, number>();
MONTHS_LONG.forEach((m, i) => { MONTH_WORDS.set(m.toLowerCase(), i + 1); MONTH_WORDS.set(m.slice(0, 3).toLowerCase(), i + 1); });
MONTH_WORDS.set('sept', 9);
const WEEKDAY_RE = new RegExp(`\\b(${WEEKDAYS_LONG.map(d => `${d}|${d.slice(0, 3)}`).join('|')})\\b\\.?`, 'gi');
const OPTIONAL_RE = /\(?\b(optional|restricted|floating)\b( holiday)?\)?|\(rh\)|\brh\b/i;

interface Found { date: string; rest: string }

function findDate(line: string, order: DateOrder): Found | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})\b(.*)$/.exec(line);
  if (m) { const d = makeISODate(+m[1], +m[2], +m[3]); return d ? { date: d, rest: m[4] } : null; }
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b(.*)$/.exec(line);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const [d, mo] = order === 'DMY' ? [+m[1], +m[2]] : [+m[2], +m[1]];
    const iso = makeISODate(y, mo, d);
    return iso ? { date: iso, rest: m[4] } : null;
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s./-]+([A-Za-z]{3,9})\.?[\s.,/-]+(\d{4})\b(.*)$/.exec(line);
  if (m && MONTH_WORDS.has(m[2].toLowerCase())) {
    const iso = makeISODate(+m[3], MONTH_WORDS.get(m[2].toLowerCase())!, +m[1]);
    return iso ? { date: iso, rest: m[4] } : null;
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b(.*)$/.exec(line);
  if (m && MONTH_WORDS.has(m[1].toLowerCase())) {
    const iso = makeISODate(+m[3], MONTH_WORDS.get(m[1].toLowerCase())!, +m[2]);
    return iso ? { date: iso, rest: m[4] } : null;
  }
  return null;
}

function cleanName(rest: string): { name: string; optional: boolean } {
  const optional = OPTIONAL_RE.test(rest);
  const name = rest
    .replace(OPTIONAL_RE, ' ')
    .replace(WEEKDAY_RE, ' ')
    .replace(/[\t;|,]+/g, ' ')
    .replace(/^[\s\-–—:.]+|[\s\-–—:.]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { name: name || 'Holiday', optional };
}

export interface ParseResult { holidays: Holiday[]; skipped: string[] }

export function parseHolidayList(text: string, order: DateOrder = 'DMY'): ParseResult {
  const holidays: Holiday[] = [], skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    // a leading weekday column ("Tuesday<TAB>26/01/2027<TAB>Republic Day") is common in pasted tables
    const line = raw.trim().replace(new RegExp(`^(${WEEKDAYS_LONG.join('|')}|${WEEKDAYS_LONG.map(d => d.slice(0, 3)).join('|')})\\b[\\s,;\\t]*`, 'i'), '');
    if (!line) continue;
    // skip header rows like "Date  Day  Holiday"
    if (/^date\b/i.test(line)) continue;
    const f = findDate(line, order);
    if (!f) { skipped.push(raw.trim()); continue; }
    const { name, optional } = cleanName(f.rest);
    holidays.push({ date: f.date, name, ...(optional ? { optional: true } : {}) });
  }
  return { holidays: dedupe(holidays), skipped };
}

function dedupe(list: Holiday[]): Holiday[] {
  const m = new Map<string, Holiday>();
  for (const h of list) m.set(h.date, h);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function icsDate(v: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(v.trim());
  return m ? makeISODate(+m[1], +m[2], +m[3]) : null;
}
const unescapeIcs = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

/** Read all-day (and timed) events from an .ics file. Multi-day events become one holiday per day (max 14). */
export function parseIcs(text: string): ParseResult {
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const holidays: Holiday[] = [], skipped: string[] = [];
  let ev: { start?: string; end?: string; summary?: string } | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT') {
      if (ev?.start) {
        const name = ev.summary ? unescapeIcs(ev.summary) : 'Holiday';
        const optional = OPTIONAL_RE.test(name);
        const days = ev.end && ev.end > ev.start ? Math.min(14, Math.max(1, Math.round((Date.parse(ev.end) - Date.parse(ev.start)) / 86_400_000))) : 1;
        for (let i = 0; i < days; i++) holidays.push({ date: addDays(ev.start, i), name: cleanName(name).name, ...(optional ? { optional: true } : {}) });
      } else if (ev) skipped.push(ev.summary ?? '(event without a date)');
      ev = null; continue;
    }
    if (!ev) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).split(';')[0].toUpperCase(), val = line.slice(i + 1);
    if (key === 'DTSTART') ev.start = icsDate(val) ?? undefined;
    else if (key === 'DTEND') ev.end = icsDate(val) ?? undefined;
    else if (key === 'SUMMARY') ev.summary = val;
  }
  return { holidays: dedupe(holidays), skipped };
}
