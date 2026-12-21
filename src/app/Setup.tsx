// First run (PRD §6.1): the app starts empty. Five short steps, each can be skipped; each saves on "Next",
// so closing the app halfway keeps what was entered. Or restore everything from a backup instead.
import { useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { parseHolidayList } from '../core/calc/holidayParse';
import { ValidationError } from '../core/commands/commands';
import { SETTINGS_ID, trackLabel } from '../core/model/types';
import { pickColour } from '../core/model/validate';
import { HolidayPreview } from '../modules/holidays/HolidayImport';
import { TRACK_OPTIONS } from '../modules/members/MemberForm';
import { addMembers, parseNameLines } from '../modules/members/PasteMembers';
import { ImportSheet } from '../modules/settings/Backup';
import { ConnectSheet } from '../modules/settings/Sync';
import { Avatar } from '../ui/bits';
import { Area, Errors, NumberField, Seg, Select, Text, WeekdayPicker, useForm } from '../ui/form';
import { Icon } from '../ui/icons';
import { app, calendars, me, members, settings, stakeholders } from './state';
import { cloudAvailable } from './sync';

const STEPS = 5;

async function attempt(fn: () => Promise<unknown>, setProblems: (p: string[]) => void): Promise<boolean> {
  try { await fn(); setProblems([]); return true; }
  catch (e) { setProblems(e instanceof ValidationError ? e.problems : [e instanceof Error ? e.message : String(e)]); return false; }
}

export function Setup() {
  const [step, setStep] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [joining, setJoining] = useState(false);
  const next = () => { setStep(step + 1); window.scrollTo(0, 0); };
  const prev = () => { setStep(step - 1); window.scrollTo(0, 0); };
  return (
    <div class="setup">
      <div class="card">
        <div class="card-b">
          <div class="brand"><img src="./icon.svg" alt="" />{APP_NAME}</div>
          {step > 0 && <div class="steps" aria-label={`Step ${step} of ${STEPS}`}>{Array.from({ length: STEPS }, (_, i) => <span key={i} class={i < step ? 'on' : ''} />)}</div>}
          {step === 0 && <Welcome onStart={next} onRestore={() => setRestoring(true)} onJoin={() => setJoining(true)} />}
          {step === 1 && <AboutYou onNext={next} />}
          {step === 2 && <WorkWeek onNext={next} onBack={prev} />}
          {step === 3 && <Holidays onNext={next} onBack={prev} />}
          {step === 4 && <TeamStep onNext={next} onBack={prev} />}
          {step === 5 && <Finish onBack={prev} />}
        </div>
      </div>
      {restoring && <ImportSheet onClose={() => setRestoring(false)} />}
      {joining && <ConnectSheet initialMode="signin" onClose={() => setJoining(false)} />}
    </div>
  );
}

function Nav({ onBack, onNext, nextLabel = 'Next', skip }: { onBack?: () => void; onNext: () => void; nextLabel?: string; skip?: () => void }) {
  return (
    <div class="actions" style={{ marginTop: '8px' }}>
      {onBack && <button type="button" class="btn ghost" onClick={onBack}><Icon name="chevron-left" />Back</button>}
      <span class="spacer" />
      {skip && <button type="button" class="btn ghost" onClick={skip}>Skip</button>}
      <button type="button" class="btn primary" onClick={onNext}>{nextLabel}</button>
    </div>
  );
}

function Welcome({ onStart, onRestore, onJoin }: { onStart: () => void; onRestore: () => void; onJoin: () => void }) {
  const cloud = cloudAvailable();
  return (
    <div class="stack">
      <h1>Your team, in one place</h1>
      <p class="muted">1:1s, wins, goals, learning, allocation, leave and reports for your team, on your phone and your PC. It also helps you grow as a lead.</p>
      <p class="muted">Nothing is pre-filled. Setup takes about three minutes, and every step can be done later.</p>
      <div class="notice"><Icon name="shield" /> {cloud ? 'Your data stays on this device. If you turn on sync, it is encrypted here before it goes to your own cloud account.' : 'Your data stays on this device. Nothing is sent anywhere.'}</div>
      <div class="actions">
        <button class="btn primary" onClick={onStart}>Start setup</button>
        {cloud && <button class="btn" onClick={onJoin}><Icon name="cloud" />Sync from my cloud</button>}
        <button class="btn" onClick={onRestore}><Icon name="upload" />Restore from a backup</button>
      </div>
    </div>
  );
}

function AboutYou({ onNext }: { onNext: () => void }) {
  const mine = me();
  const manager = stakeholders().find(s => s.relation === 'manager');
  const [f, set] = useForm({
    name: mine?.name ?? '', role: mine?.role ?? '', track: mine?.track ?? 'sap-experienced',
    teamName: settings().teamName, manager: manager?.name ?? '', managerRole: manager?.role ?? '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async () => {
    if (!f.name.trim()) { setProblems(['Your name is needed for your own profile (or press Skip).']); return; }
    const ok = await attempt(async () => {
      await app.cmd.upsert('settings', SETTINGS_ID, { teamName: f.teamName }, 'Team name', { undoable: false });
      if (mine) await app.cmd.update('member', mine.id, { name: f.name, role: f.role, track: f.track }, 'Your profile', { undoable: false });
      else await app.cmd.create('member', { name: f.name, role: f.role, track: f.track, isMe: true, status: 'active', readiness: {}, colour: pickColour([]) }, 'Your profile', { undoable: false });
      if (f.manager.trim()) {
        if (manager) await app.cmd.update('stakeholder', manager.id, { name: f.manager, role: f.managerRole }, 'Manager', { undoable: false });
        else await app.cmd.create('stakeholder', { name: f.manager, role: f.managerRole, relation: 'manager', status: 'active' }, 'Manager', { undoable: false });
      }
    }, setProblems);
    if (ok) onNext();
  };
  return (
    <div class="form">
      <h1>About you</h1>
      <Errors list={problems} />
      <Text label="Your name" value={f.name} set={v => set('name', v)} autoFocus maxLength={80} autoComplete="name" />
      <Text label="Your role" value={f.role} set={v => set('role', v)} maxLength={80} placeholder="e.g. Team Lead" />
      <Select label="Your background" value={f.track} set={v => set('track', v)} options={TRACK_OPTIONS.filter(o => o.value !== 'custom')} />
      <Text label="Team name" value={f.teamName} set={v => set('teamName', v)} maxLength={80} hint="Shown on your reports." />
      <div class="row2">
        <Text label="Your manager (optional)" value={f.manager} set={v => set('manager', v)} maxLength={80} />
        <Text label="Their role" value={f.managerRole} set={v => set('managerRole', v)} maxLength={80} />
      </div>
      <Nav onNext={save} skip={onNext} />
    </div>
  );
}

function WorkWeek({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const s = settings();
  const [f, set] = useForm({ workingDays: s.workingDays, hoursPerDay: s.hoursPerDay as number | undefined, weekStart: s.weekStart });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async () => {
    if (await attempt(() => app.cmd.upsert('settings', SETTINGS_ID, { workingDays: f.workingDays, hoursPerDay: f.hoursPerDay, weekStart: f.weekStart }, 'Work week', { undoable: false }), setProblems)) onNext();
  };
  return (
    <div class="form">
      <h1>Work week</h1>
      <p class="muted">Used for capacity, coverage and timesheet due dates.</p>
      <Errors list={problems} />
      <WeekdayPicker label="Working days" value={f.workingDays} set={v => set('workingDays', v)} />
      <NumberField label="Hours per working day" value={f.hoursPerDay} set={v => set('hoursPerDay', v)} min={1} max={24} step={0.5} />
      <div class="field"><span class="label">Week starts on</span>
        <Seg label="Week starts on" value={f.weekStart} set={v => set('weekStart', v)} options={[{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }, { value: 6, label: 'Saturday' }]} />
      </div>
      <Nav onBack={onBack} onNext={save} />
    </div>
  );
}

function Holidays({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const existing = calendars().find(c => c.id === settings().defaultCalendarId) ?? calendars()[0];
  const [f, set] = useForm({ name: existing?.name ?? '', location: existing?.location ?? '', text: '' });
  const [problems, setProblems] = useState<string[]>([]);
  const parsed = parseHolidayList(f.text);
  const save = async () => {
    if (!f.name.trim() && !parsed.holidays.length) { onNext(); return; }
    const ok = await attempt(async () => {
      const name = f.name.trim() || 'Public holidays';
      let calId = existing?.id;
      if (existing) {
        const map = new Map(existing.holidays.map(h => [h.date, h]));
        for (const h of parsed.holidays) map.set(h.date, h);
        await app.cmd.update('holidayCalendar', existing.id, { name, location: f.location, holidays: [...map.values()] }, 'Holidays', { undoable: false });
      } else {
        calId = (await app.cmd.create('holidayCalendar', { name, location: f.location, holidays: parsed.holidays, peaks: [] }, 'Holidays', { undoable: false })).id;
      }
      await app.cmd.upsert('settings', SETTINGS_ID, { defaultCalendarId: calId }, 'Default calendar', { undoable: false });
      const mine = me();
      if (mine && !mine.holidayCalendarId) await app.cmd.update('member', mine.id, { holidayCalendarId: calId }, 'Calendar', { undoable: false });
    }, setProblems);
    if (ok) { set('text', ''); onNext(); }
  };
  return (
    <div class="form">
      <h1>Public holidays</h1>
      <p class="muted">Paste your office's holiday list. You can add more calendars (other locations) later under Holidays.</p>
      <Errors list={problems} />
      <div class="row2">
        <Text label="Calendar name" value={f.name} set={v => set('name', v)} maxLength={80} placeholder="e.g. Office holidays" />
        <Text label="Location" value={f.location} set={v => set('location', v)} maxLength={80} />
      </div>
      {existing && existing.holidays.length > 0 && <p class="small muted">{existing.holidays.length} holidays already in this calendar.</p>}
      <Area label="Holiday list" value={f.text} set={v => set('text', v)} rows={6}
        placeholder={'26/01/2027  Republic Day\n2027-08-15, Independence Day'}
        hint="One per line: a date and a name. Copy it from the HR portal, Excel or an email. Day-first dates (26/01/2027) are expected." />
      <HolidayPreview result={parsed} />
      <Nav onBack={onBack} onNext={save} skip={onNext} />
    </div>
  );
}

function TeamStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [name, setName] = useState('');
  const [track, setTrack] = useState('new-to-sap');
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const list = members();
  const known = new Set(list.map(m => m.name.toLowerCase()));

  const addOne = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (known.has(name.trim().toLowerCase())) { setProblems([`${name.trim()} is already in the list.`]); return; }
    if (await attempt(() => addMembers([{ name: name.trim(), track }]), setProblems)) setName('');
  };
  const fresh = parseNameLines(text).filter(r => !known.has(r.name.toLowerCase()));
  const addPasted = async () => {
    if (fresh.length && await attempt(() => addMembers(fresh.map(r => ({ ...r, track }))), setProblems)) { setText(''); setPaste(false); }
  };
  const remove = (id: string) => attempt(() => app.cmd.remove('member', id, 'Removed', { undoable: false }), setProblems);

  return (
    <div class="form">
      <h1>Your team</h1>
      <p class="muted">Add the people you lead. Only a name is needed now; add roles, dates, hobbies and more later from each profile.</p>
      <Errors list={problems} />
      <Select label="Background" value={track} set={setTrack} options={TRACK_OPTIONS.filter(o => o.value !== 'custom')} />
      {paste ? (
        <div class="stack">
          <Area label="One person per line" value={text} set={setText} rows={5} placeholder={'Full name\nFull name, Role'} />
          <div class="actions"><button type="button" class="btn ghost" onClick={() => setPaste(false)}>Add one by one</button><span class="spacer" />
            <button type="button" class="btn" onClick={addPasted} disabled={!fresh.length}><Icon name="plus" />Add {fresh.length || ''}</button></div>
          {fresh.length < parseNameLines(text).length && <p class="faint xs">{parseNameLines(text).length - fresh.length} already in the list (skipped).</p>}
        </div>
      ) : (
        <form class="stack" onSubmit={addOne}>
          <Text label="Full name" value={name} set={setName} maxLength={80} />
          <div class="actions"><button type="button" class="btn ghost" onClick={() => setPaste(true)}><Icon name="clipboard" />Paste several names</button><span class="spacer" />
            <button type="submit" class="btn" disabled={!name.trim()}><Icon name="plus" />Add</button></div>
        </form>
      )}
      {list.length > 0 && (
        <ul class="list card">
          {list.map(m => (
            <li key={m.id} class="row" style={{ minHeight: '52px', cursor: 'default' }}>
              <Avatar name={m.name} colour={m.colour} size="sm" />
              <div class="grow"><div class="t">{m.name}</div><div class="s">{trackLabel(m.track)}</div></div>
              <button type="button" class="icon-btn" aria-label={`Remove ${m.name}`} onClick={() => remove(m.id)}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
      )}
      <Nav onBack={onBack} onNext={onNext} nextLabel={list.length ? 'Next' : 'Skip for now'} />
    </div>
  );
}

function Finish({ onBack }: { onBack: () => void }) {
  const [problems, setProblems] = useState<string[]>([]);
  const done = () => attempt(() => app.cmd.upsert('settings', SETTINGS_ID, { setupDone: true }, 'Setup done', { undoable: false }), setProblems)
    .then(ok => { if (ok) { app.cmd.clearUndo(); location.hash = '#/today'; } });
  return (
    <div class="stack">
      <h1>All set</h1>
      <Errors list={problems} />
      <ul class="checklist">
        <li><span class="tick done"><Icon name="check" /></span>{members().length} team member{members().length === 1 ? '' : 's'}{me() ? ' and your profile' : ''}</li>
        <li><span class="tick done"><Icon name="check" /></span>{calendars().reduce((n, c) => n + c.holidays.length, 0)} public holidays</li>
      </ul>
      <div class="notice"><b>On a phone:</b> add {APP_NAME} to your Home Screen (Share → Add to Home Screen, or the browser menu → Install). It opens full screen, and the browser keeps your data.</div>
      <div class="notice"><b>Backups:</b> your data is stored on this device. Export a backup now and then (Settings → Export everything). Until cloud sync is switched on, the same file moves your data between phone and PC.</div>
      <div class="actions">
        <button type="button" class="btn ghost" onClick={onBack}><Icon name="chevron-left" />Back</button>
        <span class="spacer" />
        <button type="button" class="btn primary" onClick={done}>Open {APP_NAME}</button>
      </div>
    </div>
  );
}
