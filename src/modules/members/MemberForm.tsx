// Add / edit a member (PRD MEM-01, PER-01). Opens as a sheet.
import { useState } from 'preact/hooks';
import { ulid } from '../../core/ids';
import { defaultShortName, pickColour } from '../../core/model/validate';
import { TRACK_LABELS, type Member, type PersonalItem, type RecognitionStyle } from '../../core/model/types';
import { app, calendars, run, settings } from '../../app/state';
import { Area, ColourPicker, DateField, Errors, MonthDay, NumberField, Select, Text, WeekdayPicker, joinList, splitList, useForm } from '../../ui/form';
import { Sheet } from '../../ui/Sheet';

export const TRACK_OPTIONS = [
  { value: 'sap-experienced', label: TRACK_LABELS['sap-experienced'] },
  { value: 'new-to-sap', label: TRACK_LABELS['new-to-sap'] },
  { value: 'custom', label: 'Other…' },
];

/** Keep ids and "last asked" dates of personal items whose text did not change. */
function linesToItems(text: string, existing: PersonalItem[]): PersonalItem[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(t => existing.find(x => x.text === t) ?? { id: ulid(), text: t, updates: [] });
}

export function MemberForm({ member, isMe, onClose, onSaved }: { member?: Member; isMe?: boolean; onClose: () => void; onSaved?: (m: Member) => void }) {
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
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cals = calendars();
  const team = settings();

  const save = async (e?: Event) => {
    e?.preventDefault();
    if (busy) return;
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
    };
    const name = f.name.trim() || 'member';
    const res = member
      ? await run(`Saved ${name}`, () => app.cmd.update('member', member.id, fields, `Saved ${name}`))
      : await run(`Added ${name}`, () => app.cmd.create('member', { ...fields, isMe: isMe || undefined, status: 'active', readiness: {} }, `Added ${name}`));
    setBusy(false);
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };

  const title = member ? `Edit ${member.isMe ? 'your profile' : member.name}` : isMe ? 'Your profile' : 'Add member';
  return (
    <Sheet title={title} onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="member-form" class="btn primary" disabled={busy}>{member ? 'Save' : 'Add'}</button>
    </>}>
      <form id="member-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <fieldset class="fieldset">
          <legend class="section-title">Basics</legend>
          <Text label="Full name" value={f.name} set={v => set('name', v)} autoFocus maxLength={80} placeholder="As used at work" />
          <div class="row2">
            <Text label="Short name" value={f.shortName} set={v => set('shortName', v)} maxLength={30} placeholder={defaultShortName(f.name) || 'First name'} />
            <Text label="Level / band" value={f.level} set={v => set('level', v)} maxLength={40} />
          </div>
          <Text label="Role / designation" value={f.role} set={v => set('role', v)} maxLength={80} />
          <Select label="Background (track)" value={f.trackSel} set={v => set('trackSel', v)} options={TRACK_OPTIONS} />
          {f.trackSel === 'custom' && <Text label="Track name" value={f.trackCustom} set={v => set('trackCustom', v)} maxLength={40} />}
        </fieldset>

        <fieldset class="fieldset">
          <legend class="section-title">Work</legend>
          <Text label="Location" value={f.location} set={v => set('location', v)} maxLength={80} />
          <Select label="Holiday calendar" value={f.holidayCalendarId} set={v => set('holidayCalendarId', v)}
            options={[{ value: '', label: cals.length ? 'None' : 'No calendars yet (add under Holidays)' }, ...cals.map(c => ({ value: c.id, label: c.name }))]} />
          <WeekdayPicker label="Usual work-from-home days" value={f.wfhDays} set={v => set('wfhDays', v)} days={team.workingDays}
            hint="Any number of days. A swap in one week or a temporary stretch: Leave → Work from home." />
          <div class="row2">
            <NumberField label="Hours per day" value={f.hoursPerDay} set={v => set('hoursPerDay', v)} min={1} max={24} step={0.5} placeholder={`Team: ${team.hoursPerDay}`} hint="Leave empty to follow the team setting." />
            {!isMe && !member?.isMe && <NumberField label="1:1 every (days)" value={f.oneOnOneCadenceDays} set={v => set('oneOnOneCadenceDays', v ?? 14)} min={1} max={120} />}
          </div>
          <ColourPicker value={f.colour} set={v => set('colour', v)} />
        </fieldset>

        <fieldset class="fieldset">
          <legend class="section-title">Dates</legend>
          <div class="row2">
            <DateField label="Joined company" value={f.joinedCompanyOn} set={v => set('joinedCompanyOn', v)} />
            <DateField label="Joined team" value={f.joinedTeamOn} set={v => set('joinedTeamOn', v)} />
          </div>
          <DateField label="Working with SAP since" value={f.sapSince} set={v => set('sapSince', v)} hint="Leave empty if not yet." />
        </fieldset>

        <fieldset class="fieldset">
          <legend class="section-title">Matching & contact</legend>
          <Text label="Other spellings of the name" value={f.aliases} set={v => set('aliases', v)} hint="Comma-separated. Used to match rows when importing Smartsheet or timesheet files." />
          <Text label="Tags" value={f.tags} set={v => set('tags', v)} hint="Comma-separated, e.g. buddy, CAP, client-facing" />
          <div class="row2">
            <Text label="Employee ID" value={f.employeeId} set={v => set('employeeId', v)} maxLength={40} />
            <Text label="Email" type="email" value={f.email} set={v => set('email', v)} maxLength={120} inputMode="email" />
          </div>
        </fieldset>

        <fieldset class="fieldset">
          <legend class="section-title">Personal (only what they shared)</legend>
          <Area label="Hobbies" value={f.hobbies} set={v => set('hobbies', v)} rows={2} hint="One per line. You will be reminded to ask about them in 1:1s." />
          <Area label="Personal goals" value={f.goals} set={v => set('goals', v)} rows={2} hint="One per line, e.g. run a half marathon." />
          <MonthDay label="Birthday" value={f.birthday} set={v => set('birthday', v)} hint="Day and month only, and only if they shared it." />
          <Select label="Likes recognition" value={f.recognition} set={v => set('recognition', v)}
            options={[{ value: '', label: 'Not sure yet' }, { value: 'public', label: 'In public (team, managers)' }, { value: 'private', label: 'In private' }, { value: 'written', label: 'In writing' }]} />
          <Area label="Personal notes" value={f.personalNotes} set={v => set('personalNotes', v)} rows={2} hint="Write it as if they will read it." />
        </fieldset>

        <Area label="Notes" value={f.notes} set={v => set('notes', v)} rows={3} hint="Write it as if they will read it." />
      </form>
    </Sheet>
  );
}
