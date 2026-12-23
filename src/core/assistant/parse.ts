// The assistant's understanding of a typed sentence: no AI and nothing leaves the device. It finds the people
// ("@Ravi", "ravi", an alias, "me"), dates ("tomorrow", "next Monday", "next week", "5 Jan", "from Mon to Wed",
// "for 3 days"), hours, whether it is a question, and what the sentence is about (an intent), from word lists.
// Whatever is left after taking those out is the text (a win's title, a to-do, a note).
import { addDays, makeISODate, todayISO, weekday, type ISODate } from '../dates';

export type Intent =
  | 'win' | 'point' | 'note' | 'leave' | 'wfh' | 'oneOnOne' | 'goal' | 'learning' | 'allocation' | 'bench'
  | 'profile' | 'links' | 'report' | 'coverage' | 'scenario' | 'event' | 'points' | 'birthday' | 'risk' | 'summary' | 'help';

export interface PersonRef { id: string; name: string; shortName?: string; aliases?: string[]; isMe?: boolean }
export interface Parsed {
  text: string;
  people: string[];
  start?: ISODate;
  end?: ISODate;
  /** "for 3 days" without a start */
  days?: number;
  hours?: number;
  half?: boolean;
  question: boolean;
  intent?: Intent;
  /** Other intents that also matched (for "did you mean") */
  also: Intent[];
  /** leave: sick; wfh: office (in instead of home) or swap */
  flags: { sick?: boolean; office?: boolean; swap?: boolean; overdue?: boolean; upcoming?: boolean; past?: boolean };
  /** A swap's two days: in the office on the first, from home on the second */
  swap?: { from: ISODate; to: ISODate };
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words → intent. Order matters only for ties: earlier wins. Each entry is a regex source on the normalised text. */
const INTENTS: [Intent, string[]][] = [
  ['help', ['^help$', '^\\?$', 'what can you do', 'how do i', '^examples?$']],
  ['wfh', ['\\bwfh\\b', 'work(ing)? from home', '\\bremote(ly)?\\b', '\\bfrom home\\b', '\\bin (the )?office\\b', '\\bswap\\b', '\\bat home\\b']],
  ['leave', ['\\bleave\\b', '\\bday off\\b', '\\bdays off\\b', '\\boff\\b', '\\bvacation\\b', '\\bholidays?\\b(?! calendar)', '\\bpto\\b', '\\bsick\\b', '\\bill\\b', '\\bout of office\\b', '\\booo\\b', '\\baway\\b', '\\babsent\\b', '\\bunwell\\b']],
  ['oneOnOne', ['\\b1[:\\- ]?on[:\\- ]?1\\b', '\\b1:1s?\\b', '\\bone[ -]on[ -]one\\b', '\\bcatch ?up\\b', '\\bcheck[ -]?in\\b', '\\bmeet(ing)? with\\b']],
  ['win', ['\\bwins?\\b', '\\bgreat (job|work)\\b', '\\bwell done\\b', '\\bkudos\\b', '\\bappreciat', '\\bpraise', '\\bnailed\\b', '\\bshipped\\b', '\\bdelivered\\b', '\\bcertified\\b', '\\bcleared\\b', '\\bproud\\b', '\\bthanks? (to|for)\\b', '\\bgood job\\b', '\\bgreat\\b', '\\bbrilliant\\b', '\\bimpressive\\b', '\\bamazing\\b', '\\bfantastic\\b', '\\bwell\\b(?= (handled|done|presented))', '\\bexcellent\\b', '\\bawesome\\b', '\\bhelped\\b', '\\bwent (really )?well\\b', '\\bcompliment']],
  ['point', ['\\bto ?-?do\\b', '\\bremind( me)?\\b', '\\bfollow[ -]?up\\b', '\\baction( item)?\\b', '\\btask\\b', '\\bneed to\\b', '\\bhave to\\b', '\\bmust\\b', '\\bpoint\\b', '\\bask (him|her|them)\\b', '\\bcheck with\\b', '\\bsend\\b', '\\bshare\\b', '\\bpromised?\\b']],
  ['points', ['\\bopen points\\b', '\\bto-?dos\\b', '\\bpending\\b', '\\boverdue\\b', '\\bpoints\\b', '\\bactions\\b', '\\btasks\\b']],
  ['note', ['\\bnote\\b', '\\bpark\\b', '\\bdiscuss\\b', '\\bbring up\\b', '\\braise in\\b', '\\bmention\\b', '\\btalk about\\b', '\\bjot\\b']],
  ['goal', ['\\bgoals?\\b', '\\bobjectives?\\b', '\\bokrs?\\b', '\\btargets?\\b']],
  ['learning', ['\\blearn(ing|t|ed)?\\b', '\\bcourses?\\b', '\\btraining\\b', '\\bstud(y|ied)\\b', '\\bcertification\\b', '\\btutorial\\b']],
  ['bench', ['\\bbench\\b', '\\bfree\\b', '\\bavailable\\b', '\\bunallocated\\b', '\\bspare capacity\\b', '\\bunder ?utili[sz]ed\\b']],
  ['risk', ['\\bat risk\\b', '\\bconcerns?\\b', '\\bproblems?\\b', '\\bissues?\\b', '\\bblock(ed|ers?)\\b', '\\bstruggl']],
  ['allocation', ['\\ballocat', '\\bprojects?\\b', '\\bworkload\\b', '\\bcapacity\\b', '\\bstaff(ed|ing)\\b', '\\bwhat is .* working on\\b', '\\bworking on\\b', '\\bassigned\\b', '\\bbusy\\b', '\\bhours\\b']],
  ['profile', ['\\bedit\\b', '\\bprofile\\b', '\\bdetails\\b', '\\bupdate (his|her|their)\\b', '\\bchange (his|her|their)\\b', '\\bphone\\b', '\\bemail\\b', '\\baddress\\b']],
  ['links', ['\\blinks?\\b', '\\bwiki\\b', '\\burl\\b', '\\bbookmark']],
  ['report', ['\\breports?\\b', '\\bweekly\\b', '\\bmonthly\\b', '\\byear in review\\b', '\\bsummary for (my )?manager\\b', '\\bstatus update\\b']],
  ['coverage', ['\\bcover(age)?\\b', '\\bbackups?\\b', '\\bwho can cover\\b', '\\bstand-?in\\b']],
  ['scenario', ['\\bwhat[ -]if\\b', '\\bscenarios?\\b', '\\bsimulat']],
  ['event', ['\\bevents?\\b', '\\bteam (lunch|dinner|outing)\\b', '\\bouting\\b', '\\bcelebrat', '\\bparty\\b', '\\boffsite\\b']],
  ['birthday', ['\\bbirthdays?\\b', '\\banniversar', '\\bbday\\b']],
  ['summary', ['\\bsummary\\b', '\\boverview\\b', '\\bhow is\\b', "\\bhow's\\b", '\\btell me about\\b', '\\bstatus of\\b', '\\bwhat about\\b', '\\bdoing\\b']],
];
const QUESTION = /\?\s*$|^(who|what|when|where|which|how|is|are|does|do|did|can|show|list|any|tell|find|give)\b/;

const DAYS: Record<string, number> = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
const MONTHS: Record<string, number> = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3 };
const DAY_RE = Object.keys(DAYS).sort((a, b) => b.length - a.length).join('|');
const MON_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

/** One date phrase at the start of `s` → the date, and how many characters it used. */
function oneDate(s: string, today: ISODate, weekStart: number): { d: ISODate; len: number; week?: boolean } | null {
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(today|tonight|now)\b/))) return { d: today, len: m[0].length };
  if ((m = s.match(/^(tomorrow|tmrw|tmr)\b/))) return { d: addDays(today, 1), len: m[0].length };
  if ((m = s.match(/^(day after tomorrow)\b/))) return { d: addDays(today, 2), len: m[0].length };
  if ((m = s.match(/^yesterday\b/))) return { d: addDays(today, -1), len: m[0].length };
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})\b/))) { const d = makeISODate(+m[1], +m[2], +m[3]); if (d) return { d, len: m[0].length }; }
  if ((m = s.match(new RegExp(`^(\\d{1,2})(st|nd|rd|th)?( of)? (${MON_RE})\\b( (\\d{4}))?`))) || (m = s.match(new RegExp(`^(${MON_RE}) (\\d{1,2})(st|nd|rd|th)?\\b(,? (\\d{4}))?`)))) {
    const monthFirst = isNaN(+m[1]);
    const day = monthFirst ? +m[2] : +m[1];
    const mon = MONTHS[monthFirst ? m[1] : m[4]];
    const yr = monthFirst ? m[5] : m[6];
    let y = yr ? +yr : +today.slice(0, 4);
    let d = makeISODate(y, mon, day);
    // "5 Jan" in December means next January
    if (d && !yr && d < addDays(today, -60)) { y += 1; d = makeISODate(y, mon, day); }
    if (d) return { d, len: m[0].length };
  }
  if ((m = s.match(new RegExp(`^(next|this|coming|on)? ?(${DAY_RE})\\b`)))) {
    const want = DAYS[m[2]];
    // "Thursday" / "this Thursday" / "on Thursday": the coming one (today if it is Thursday); "next Thursday": the
    // coming one too, or a week later if today is Thursday
    let diff = (want - weekday(today) + 7) % 7;
    if (m[1] === 'next' && diff === 0) diff = 7;
    return { d: addDays(today, diff), len: m[0].length };
  }
  if ((m = s.match(/^in (\d+|a|an|one|two|three|four|five|six|seven|ten|a couple of|a few) (day|days|week|weeks)\b/))) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1].replace(/^a (couple|few) of$/, '$1')] ?? 1;
    return { d: addDays(today, n * (m[2].startsWith('week') ? 7 : 1)), len: m[0].length };
  }
  return null;
}

/** Monday (or the team's week start) of the week holding `d`. */
const weekOf = (d: ISODate, weekStart: number) => addDays(d, -((weekday(d) - weekStart + 7) % 7));

export function parse(raw: string, people: PersonRef[], opts: { today?: ISODate; weekStart?: number; workingDays?: number[] } = {}): Parsed {
  const today = opts.today ?? todayISO();
  const weekStart = opts.weekStart ?? 1;
  const working = opts.workingDays ?? [1, 2, 3, 4, 5];
  let s = ' ' + norm(raw).replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim() + ' ';
  const out: Parsed = { text: '', people: [], question: false, also: [], flags: {} };
  const cut: [number, number][] = [];

  // people: @mentions first (a whole name or a short name), then bare names and aliases, then "me"/"I"/"my"
  const names = people.flatMap(p => [p.name, p.shortName, ...(p.aliases ?? []), p.name.split(' ')[0]].filter((x): x is string => !!x && x.length > 1).map(n => ({ p, n: norm(n) })))
    .sort((a, b) => b.n.length - a.n.length);
  const take = (re: RegExp, id: string) => {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(s))) {
      if (!out.people.includes(id)) out.people.push(id);
      cut.push([m.index, m.index + m[0].length]);
      s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length);
    }
  };
  for (const { p, n } of names) take(new RegExp(`@${esc(n)}(?='s\\b|\\b)('s)?`, 'g'), p.id);
  for (const { p, n } of names) take(new RegExp(`(?<=[\\s(,])${esc(n)}('s)?(?=[\\s,.!?:;)])`, 'g'), p.id);
  const me = people.find(p => p.isMe);
  if (me && /\b(i|i'm|im|me|my|myself|mine)\b/.test(s) && !out.people.length) out.people.push(me.id);

  // dates: ranges first ("from X to Y", "X to Y", "X - Y", "X till Y"), then single ones, weeks and months
  const findDates = () => {
    const found: { d: ISODate; at: number; len: number }[] = [];
    for (let i = 0; i < s.length; i++) {
      if (i > 0 && /[a-z0-9]/.test(s[i - 1])) continue;
      const r = oneDate(s.slice(i), today, weekStart);
      if (r) { found.push({ d: r.d, at: i, len: r.len }); i += r.len; }
    }
    return found;
  };
  const blank = (at: number, len: number) => { s = s.slice(0, at) + ' '.repeat(len) + s.slice(at + len); };
  let m: RegExpMatchArray | null;
  const wk = s.match(/\b(next|this|coming) week\b/);
  const mo = s.match(/\b(next|this) month\b/);
  const dates = findDates();
  if (/\bswap\b/.test(s) && dates.length >= 2) {
    out.swap = { from: dates[0].d, to: dates[1].d };
    out.flags.swap = true;
    dates.forEach(x => blank(x.at, x.len));
  } else if (dates.length >= 2 && /\b(to|till|until|through|thru|-|and)\b/.test(s.slice(dates[0].at + dates[0].len, dates[1].at))) {
    out.start = dates[0].d; out.end = dates[1].d;
    blank(dates[0].at, dates[1].at + dates[1].len - dates[0].at);
  } else if (dates.length) {
    out.start = dates[0].d;
    blank(dates[0].at, dates[0].len);
    const till = s.match(/\b(till|until|through|to) (end of )?(the )?week\b/);
    if (till) { out.end = addDays(weekOf(out.start, weekStart), 6); while (!working.includes(weekday(out.end)) && out.end > out.start) out.end = addDays(out.end, -1); }
  } else if (wk) {
    const ws = wk[1] === 'this' ? weekOf(today, weekStart) : addDays(weekOf(today, weekStart), 7);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(d => working.includes(weekday(d)));
    out.start = wk[1] === 'this' && days.some(d => d >= today) ? days.find(d => d >= today)! : days[0];
    out.end = days[days.length - 1];
    blank(wk.index!, wk[0].length);
  } else if (mo) {
    const y = +today.slice(0, 4), mm = +today.slice(5, 7) + (mo[1] === 'next' ? 1 : 0);
    const first = makeISODate(y + Math.floor((mm - 1) / 12), ((mm - 1) % 12) + 1, 1)!;
    out.start = mo[1] === 'this' ? today : first;
    out.end = addDays(makeISODate(+first.slice(0, 4) + (+first.slice(5, 7) === 12 ? 1 : 0), (+first.slice(5, 7) % 12) + 1, 1)!, -1);
    blank(mo.index!, mo[0].length);
  }
  if ((m = s.match(/\bfor (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few) (working |business )?(day|days|week|weeks)\b/))) {
    const n = /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1].replace(/^a (couple|few) of$/, '$1')] ?? 1;
    out.days = n * (m[3].startsWith('week') ? 5 : 1);
    blank(m.index!, m[0].length);
    if (out.start && !out.end) {
      // count working days from the start
      let d = out.start, left = out.days - (working.includes(weekday(out.start)) ? 1 : 0);
      while (left > 0) { d = addDays(d, 1); if (working.includes(weekday(d))) left--; }
      out.end = d;
    }
  }
  if (out.start && out.end && out.end < out.start) [out.start, out.end] = [out.end, out.start];
  if ((m = s.match(/\b(\d+(?:\.\d+)?) ?(h|hr|hrs|hours?)\b/))) { out.hours = +m[1]; blank(m.index!, m[0].length); }
  if (/\bhalf[ -]?day\b|\bhalf\b/.test(s)) out.half = true;

  // flags
  const t = s;
  if (/\b(sick|ill|unwell|not well|doctor)\b/.test(t)) out.flags.sick = true;
  if (/\bin (the )?office\b|\bcome in\b|\bonsite\b/.test(t)) out.flags.office = true;
  if (/\bswap\b|\binstead of\b/.test(t)) out.flags.swap = true;
  if (/\boverdue\b|\blate\b/.test(t)) out.flags.overdue = true;
  if (/\b(upcoming|next|coming|soon|ahead|planned)\b/.test(t)) out.flags.upcoming = true;
  if (/\b(last|past|previous|recent|did)\b/.test(t)) out.flags.past = true;

  // intent: count matches per intent (a match at the very start counts double)
  const scores: { i: Intent; n: number }[] = [];
  for (const [intent, res] of INTENTS) {
    let n = 0;
    for (const r of res) { const mm = new RegExp(r).exec(t.trim()); if (mm) n += mm.index === 0 ? 2 : 1; }
    if (n) scores.push({ i: intent, n });
  }
  out.question = QUESTION.test(norm(raw).trim().replace(/^@\S+\s*/, '')) || /\?/.test(raw);
  // a question about to-dos means the list, a statement means a new one
  if (out.question) for (const x of scores) if (x.i === 'point' && scores.some(y => y.i === 'points')) x.n = 0;
  if (!out.question) for (const x of scores) if (x.i === 'points' && scores.some(y => y.i === 'point')) x.n = 0;
  // "projects at risk": the risk words decide; a project word alone is about allocation
  if (scores.some(x => x.i === 'risk')) for (const x of scores) if (x.i === 'allocation') x.n = 0;
  scores.sort((a, b) => b.n - a.n || INTENTS.findIndex(e => e[0] === a.i) - INTENTS.findIndex(e => e[0] === b.i));
  const best = scores.filter(x => x.n > 0);
  out.intent = best[0]?.i;
  out.also = best.slice(1, 4).map(x => x.i);
  if (!out.intent && out.people.length && !t.trim().replace(/[^a-z]/g, '')) out.intent = 'summary';

  // the text: what is left, without leading command words and filler
  out.text = t.replace(/\s+/g, ' ').trim()
    .replace(/^(please |pls |can you |could you |kindly )+/, '')
    .replace(/^(log|add|create|make|record|note down|save|new|put|set( up)?|mark|jot( down)?)( an?| the)?\b ?/, '')
    .replace(/^(win|to ?-?do|todo|task|point|action( item)?|note|reminder|remind me( to)?|follow[ -]?up( on)?)\b[:\- ]*/, '')
    .replace(/^(for|about|from|with|to|on|by|that)\b ?/, '')
    .replace(/\b(for|about|with|on|by|to|from)\s*$/, '')
    .replace(/^[:\-–, ]+|[:\-–, ]+$/g, '')
    .trim();
  // keep the original casing of the remaining words
  out.text = recase(raw, out.text);
  out.people = [...new Set(out.people)];
  return out;
}

/** Give each remaining word its casing from the original sentence ("rap" → "RAP"). */
function recase(raw: string, lower: string): string {
  if (!lower) return '';
  const orig = new Map<string, string>();
  for (const w of raw.split(/\s+/)) { const k = norm(w); if (!orig.has(k)) orig.set(k, w); }
  return cap(lower.split(' ').map(w => orig.get(w) ?? w).join(' '));
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
