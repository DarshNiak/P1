// Add / edit a member (PRD MEM-01, PER-01). Adding opens as a sheet; editing is a full page (MemberEdit.tsx) with a
// search box that narrows the fields. Both use the same form state and fields.
import { useRef, useState } from 'preact/hooks';
import { Fragment, type ComponentChildren } from 'preact';
import { ulid } from '../../core/ids';
import { defaultShortName, pickColour } from '../../core/model/validate';
import { TRACK_LABELS, type Member, type PersonalItem, type RecognitionStyle } from '../../core/model/types';
import { app, calendars, run, settings } from '../../app/state';
import { Area, ColourPicker, DateField, Errors, MonthDay, NumberField, Select, Text, WeekdayPicker, joinList, splitList, useForm } from '../../ui/form';
import { Sheet } from '../../ui/Sheet';
import { checkDrafts, type LinkDraft } from '../../ui/links';

export const TRACK_OPTIONS = [
  { value: 'sap-experienced', label: TRACK_LABELS['sap-experienced'] },
  { value: 'new-to-sap', label: TRACK_LABELS['new-to-sap'] },
  { value: 'custom', label: 'Other…' },
];

/** Keep ids and "last asked" dates of personal items whose text did not change. */
function linesToItems(text: string, existing: PersonalItem[]): PersonalItem[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(t => existing.find(x => x.text === t) ?? { id: ulid(), text: t, updates: [] });
}

export function useMemberForm(member: Member | undefined, isMe: boolean | undefined, links?: LinkDraft[]) {
  const known = member?.track && !TRACK_LABELS[member.track];
  const [f, set] = useForm({
    name: member?.name ?? '',
    shortName: member?.shortName ?? '',
    role: member?.role ?? '',
    level: member?.level ?? '',
    trackSel: known ? 'custom' : (member?.track ?? (isMe ? 'sap-experienced' : 'new-to-sap')),
    trackCustom: known ? member!.track : '',
    location: member?.location ?? '',
    holidayCalendarId: member?.holidayCalendarId ?? (member ? '' : settings().defaultCalendarId ?? ''),
    hoursPerDay: member?.hoursPerDay,
    wfhDays: member?.wfhDays ?? [] as number[],
    oneOnOneCadenceDays: member?.oneOnOneCadenceDays ?? 14,
    colour: member?.colour ?? pickColour(app.repo.list('member').map(m => m.colour)),
    joinedCompanyOn: member?.joinedCompanyOn,
    joinedTeamOn: member?.joinedTeamOn,
    sapSince: member?.sapSince,
    employeeId: member?.employeeId ?? '',
    email: member?.email ?? '',
    aliases: joinList(member?.aliases),
    tags: joinList(member?.tags),
    hobbies: (member?.personal.hobbies ?? []).map(h => h.text).join('\n'),
    goals: (member?.personal.goals ?? []).map(h => h.text).join('\n'),
    birthday: member?.personal.birthdayMMDD,
    recognition: (member?.personal.recognition ?? '') as RecognitionStyle | '',
    personalNotes: member?.personal.notes ?? '',
    notes: member?.notes ?? '',
  });
  const initial = useRef(JSON.stringify(f));
  const initialLinks = useRef(JSON.stringify(links ?? null));
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const team = settings();
  const dirty = JSON.stringify(f) !== initial.current || JSON.stringify(links ?? null) !== initialLinks.current;

  /** Saves; returns the member, or null with the problems shown. */
  const save = async (): Promise<Member | null> => {
    if (busy) return null;
    const lk = links ? checkDrafts(links) : null;
    if (lk?.problems.length) { setProblems(lk.problems); return null; }
    setBusy(true);
    const fields: Partial<Member> = {
      name: f.name, shortName: f.shortName || defaultShortName(f.name), role: f.role, level: f.level,
      track: f.trackSel === 'custom' ? f.trackCustom || 'Other' : f.trackSel,
      location: f.location, holidayCalendarId: f.holidayCalendarId || undefined,
      // the same as the team means "follow the team" (so a later team change applies)
      hoursPerDay: f.hoursPerDay === team.hoursPerDay ? undefined : f.hoursPerDay,
      wfhDays: f.wfhDays.length ? f.wfhDays : undefined,
      oneOnOneCadenceDays: f.oneOnOneCadenceDays, colour: f.colour,
      joinedCompanyOn: f.joinedCompanyOn, joinedTeamOn: f.joinedTeamOn, sapSince: f.sapSince,
      employeeId: f.employeeId, email: f.email, aliases: splitList(f.aliases), tags: splitList(f.tags),
      personal: {
        hobbies: linesToItems(f.hobbies, member?.personal.hobbies ?? []),
        goals: linesToItems(f.goals, member?.personal.goals ?? []),
        birthdayMMDD: f.birthday, recognition: f.recognition || undefined, notes: f.personalNotes,
      },
      notes: f.notes,
      ...(lk ? { links: lk.links.length ? lk.links : undefined } : {}),
    };
    const name = f.name.trim() || 'member';
    const res = member
      ? await run(`Saved ${name}`, () => app.cmd.update('member', member.id, fields, `Saved ${name}`))
      : await run(`Added ${name}`, () => app.cmd.create('member', { ...fields, isMe: isMe || undefined, status: 'active', readiness: {} }, `Added ${name}`));
    setBusy(false);
    if (res.ok) { initial.current = JSON.stringify(f); initialLinks.current = JSON.stringify(links ?? null); return res.value; }
    setProblems(res.problems);
    return null;
  };
  return { f, set, save, problems, busy, dirty };
}

type FormState = ReturnType<typeof useMemberForm>;

/** Lower-case, no accents: for matching the search box against labels and hints. */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const matches = (q: string, text: string) => { const n = norm(text); return norm(q).split(/\s+/).filter(Boolean).every(w => n.includes(w)); };

export interface SectionDef { id: string; title: string; fields: { kw: string; el: ComponentChildren }[] }

/** The sections and their fields, each field with the words the search box matches (label, hint, synonyms). */
export function memberSections({ f, set }: FormState, member: Member | undefined, isMe: boolean | undefined): SectionDef[] {
  const cals = calendars();
  const team = settings();
  const me = isMe || member?.isMe;
  return [
    { id: 'basics', title: 'Basics', fields: [
      { kw: 'full name', el: <Text label="Full name" value={f.name} set={v => set('name', v)} autoFocus={!member} maxLength={80} placeholder="As used at work" /> },
      { kw: 'short name nickname first name', el: <Text label="Short name" value={f.shortName} set={v => set('shortName', v)} maxLength={30} placeholder={defaultShortName(f.name) || 'First name'} /> },
      { kw: 'level band grade', el: <Text label="Level / band" value={f.level} set={v => set('level', v)} maxLength={40} /> },
      { kw: 'role designation title job', el: <Text label="Role / designation" value={f.role} set={v => set('role', v)} maxLength={80} /> },
      { kw: 'background track sap experienced new to sap', el: <>
        <Select label="Background (track)" value={f.trackSel} set={v => set('trackSel', v)} options={TRACK_OPTIONS} />
        {f.trackSel === 'custom' && <Text label="Track name" value={f.trackCustom} set={v => set('trackCustom', v)} maxLength={40} />}
      </> },
    ] },
    { id: 'work', title: 'Work', fields: [
      { kw: 'location city office country', el: <Text label="Location" value={f.location} set={v => set('location', v)} maxLength={80} /> },
      { kw: 'holiday calendar public holidays', el: <Select label="Holiday calendar" value={f.holidayCalendarId} set={v => set('holidayCalendarId', v)}
        options={[{ value: '', label: cals.length ? 'None' : 'No calendars yet (add under Holidays)' }, ...cals.map(c => ({ value: c.id, label: c.name }))]} /> },
      { kw: 'usual work from home days wfh remote', el: <WeekdayPicker label="Usual work-from-home days" value={f.wfhDays} set={v => set('wfhDays', v)} days={team.workingDays}
        hint="Any number of days. A swap in one week or a temporary stretch: Leave → Work from home." /> },
      { kw: 'hours per day capacity working hours', el: <NumberField label="Hours per day" value={f.hoursPerDay} set={v => set('hoursPerDay', v)} min={1} max={24} step={0.5} placeholder={`Team: ${team.hoursPerDay}`} hint="Leave empty to follow the team setting." /> },
      ...(me ? [] : [{ kw: '1:1 one on one every days cadence frequency', el: <NumberField label="1:1 every (days)" value={f.oneOnOneCadenceDays} set={v => set('oneOnOneCadenceDays', v ?? 14)} min={1} max={120} /> }]),
      { kw: 'colour color avatar', el: <ColourPicker value={f.colour} set={v => set('colour', v)} /> },
    ] },
    { id: 'dates', title: 'Dates', fields: [
      { kw: 'joined company date anniversary start', el: <DateField label="Joined company" value={f.joinedCompanyOn} set={v => set('joinedCompanyOn', v)} /> },
      { kw: 'joined team date', el: <DateField label="Joined team" value={f.joinedTeamOn} set={v => set('joinedTeamOn', v)} /> },
      { kw: 'working with sap since experience date', el: <DateField label="Working with SAP since" value={f.sapSince} set={v => set('sapSince', v)} hint="Leave empty if not yet." /> },
    ] },
    { id: 'contact', title: 'Matching & contact', fields: [
      { kw: 'other spellings name aliases smartsheet timesheet import matching', el: <Text label="Other spellings of the name" value={f.aliases} set={v => set('aliases', v)} hint="Comma-separated. Used to match rows when importing Smartsheet or timesheet files." /> },
      { kw: 'tags labels', el: <Text label="Tags" value={f.tags} set={v => set('tags', v)} hint="Comma-separated, e.g. buddy, CAP, client-facing" /> },
      { kw: 'employee id number', el: <Text label="Employee ID" value={f.employeeId} set={v => set('employeeId', v)} maxLength={40} /> },
      { kw: 'email mail address contact', el: <Text label="Email" type="email" value={f.email} set={v => set('email', v)} maxLength={120} inputMode="email" /> },
    ] },
    { id: 'personal', title: 'Personal (only what they shared)', fields: [
      { kw: 'hobbies interests personal', el: <Area label="Hobbies" value={f.hobbies} set={v => set('hobbies', v)} rows={2} hint="One per line. You will be reminded to ask about them in 1:1s." /> },
      { kw: 'personal goals', el: <Area label="Personal goals" value={f.goals} set={v => set('goals', v)} rows={2} hint="One per line, e.g. run a half marathon." /> },
      { kw: 'birthday birth date', el: <MonthDay label="Birthday" value={f.birthday} set={v => set('birthday', v)} hint="Day and month only, and only if they shared it." /> },
      { kw: 'likes recognition praise public private written', el: <Select label="Likes recognition" value={f.recognition} set={v => set('recognition', v)}
        options={[{ value: '', label: 'Not sure yet' }, { value: 'public', label: 'In public (team, managers)' }, { value: 'private', label: 'In private' }, { value: 'written', label: 'In writing' }]} /> },
      { kw: 'personal notes', el: <Area label="Personal notes" value={f.personalNotes} set={v => set('personalNotes', v)} rows={2} hint="Write it as if they will read it." /> },
    ] },
    { id: 'notes', title: 'Notes', fields: [
      { kw: 'notes', el: <Area label="Notes" value={f.notes} set={v => set('notes', v)} rows={3} hint="Write it as if they will read it." /> },
    ] },
  ];
}

/** Adding a member (and the lead's own profile at setup): a sheet with every section. */
export function MemberForm({ member, isMe, onClose, onSaved }: { member?: Member; isMe?: boolean; onClose: () => void; onSaved?: (m: Member) => void }) {
  const form = useMemberForm(member, isMe);
  const submit = async (e: Event) => { e.preventDefault(); const m = await form.save(); if (m) { onSaved?.(m); onClose(); } };
  const title = member ? `Edit ${member.isMe ? 'your profile' : member.name}` : isMe ? 'Your profile' : 'Add member';
  return (
    <Sheet title={title} onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="member-form" class="btn primary" disabled={form.busy}>{member ? 'Save' : 'Add'}</button>
    </>}>
      <form id="member-form" class="form" onSubmit={submit}>
        <Errors list={form.problems} />
        {memberSections(form, member, isMe).map(s => (
          <fieldset key={s.id} class="fieldset">
            <legend class="section-title">{s.title}</legend>
            {s.fields.map((x, i) => <Fragment key={i}>{x.el}</Fragment>)}
          </fieldset>
        ))}
      </form>
    </Sheet>
  );
}
