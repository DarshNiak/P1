// Settings (PRD §6.22): team, appearance, data (export / import / snapshots / erase), about.
import { useEffect, useRef, useState } from 'preact/hooks';
import { APP_NAME, DEFAULTS, SCHEMA_VERSION, VERSION } from '../../config';
import { deviceId } from '../../core/ids';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { planImport } from '../../core/io/backup';
import { safetySnapshot } from '../../core/io/snapshots';
import type { SnapshotInfo } from '../../core/db/backend';
import { SETTINGS_ID } from '../../core/model/types';
import { density, setDensity, setTextSize, setTheme, textSize, theme } from '../../app/prefs';
import { app, calendars, lastExportAt, members, run, settings } from '../../app/state';
import { stripBase } from '../../core/commands/commands';
import { checkForUpdate } from '../../app/update';
import { Card } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Check, Errors, NumberField, Seg, Select, Text, WeekdayPicker, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { toast } from '../../ui/toast';
import { ExportSheet, ImportSheet } from './Backup';
import { readableFileName, readableSheets, toCsv } from '../../core/io/readable';
import { teamData } from '../../app/data';
import { downloadFile } from '../../app/files';
import { SyncSummaryCard } from './Sync';
import { RemindersSheet } from '../timesheets/Timesheets';
import { cloudAvailable, signOutDevice, syncView } from '../../app/sync';

export function TeamSettings() {
  const s = settings();
  const [f, set, setAll] = useForm({ teamName: s.teamName, workingDays: s.workingDays, hoursPerDay: s.hoursPerDay as number | undefined, weekStart: String(s.weekStart), defaultCalendarId: s.defaultCalendarId ?? '', countMeInMetrics: s.countMeInMetrics });
  const [problems, setProblems] = useState<string[]>([]);
  // reload the form when the settings change elsewhere (sync, undo), not on first show: that would wipe what was just typed
  const seen = useRef(s.rev);
  useEffect(() => { if (seen.current === s.rev) return; seen.current = s.rev; setAll({ teamName: s.teamName, workingDays: s.workingDays, hoursPerDay: s.hoursPerDay, weekStart: String(s.weekStart), defaultCalendarId: s.defaultCalendarId ?? '', countMeInMetrics: s.countMeInMetrics }); }, [s.rev]);
  const dirty = f.teamName !== s.teamName || f.workingDays.join() !== s.workingDays.join() || f.hoursPerDay !== s.hoursPerDay || f.weekStart !== String(s.weekStart) || f.defaultCalendarId !== (s.defaultCalendarId ?? '') || f.countMeInMetrics !== s.countMeInMetrics;
  const save = async (e: Event) => {
    e.preventDefault();
    const fields = {
      teamName: f.teamName, workingDays: f.workingDays, hoursPerDay: f.hoursPerDay, weekStart: Number(f.weekStart) as 0 | 1 | 6,
      defaultCalendarId: f.defaultCalendarId || undefined, countMeInMetrics: f.countMeInMetrics,
    };
    // people whose own hours per day were the old team value follow the team to the new one
    const follow = f.hoursPerDay !== s.hoursPerDay ? members().filter(m => m.hoursPerDay !== undefined && m.hoursPerDay === s.hoursPerDay) : [];
    const label = follow.length ? `Saved team settings · ${follow.length === 1 ? follow[0].shortName || follow[0].name : `${follow.length} people`} now on ${f.hoursPerDay} h` : 'Saved team settings';
    const res = await run(label, () => app.cmd.apply(label, [
      { id: SETTINGS_ID, type: 'settings', next: { ...(app.repo.find('settings', SETTINGS_ID) ? stripBase(app.repo.find('settings', SETTINGS_ID)!) : {}), ...fields } },
      ...follow.map(m => ({ id: m.id, type: 'member' as const, next: { ...stripBase(m), hoursPerDay: undefined } })),
    ]));
    setProblems(res.ok ? [] : res.problems);
  };
  return (
    <Card title="Team">
      <form class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Team name" value={f.teamName} set={v => set('teamName', v)} maxLength={80} />
        <WeekdayPicker label="Working days" value={f.workingDays} set={v => set('workingDays', v)} />
        <div class="row2">
          <NumberField label="Hours per day" value={f.hoursPerDay} set={v => set('hoursPerDay', v)} min={1} max={24} step={0.5} />
          <Select label="Week starts on" value={f.weekStart} set={v => set('weekStart', v)} options={[{ value: '1', label: 'Monday' }, { value: '0', label: 'Sunday' }, { value: '6', label: 'Saturday' }]} />
        </div>
        <OwnHours team={s.hoursPerDay} />
        <Select label="Default holiday calendar" value={f.defaultCalendarId} set={v => set('defaultCalendarId', v)}
          options={[{ value: '', label: 'None' }, ...calendars().map(c => ({ value: c.id, label: c.name }))]} />
        <Check checked={f.countMeInMetrics} set={v => set('countMeInMetrics', v)}>Count me in team numbers (utilization, bench, …)</Check>
        <div class="actions end"><button type="submit" class="btn primary" disabled={!dirty}>Save</button></div>
      </form>
    </Card>
  );
}

/** People with their own hours per day: they do not follow the team setting. */
function OwnHours({ team }: { team: number }) {
  const own = members().filter(m => m.hoursPerDay !== undefined && m.hoursPerDay !== team);
  if (!own.length) return null;
  const useTeam = () => run(`${own.length === 1 ? own[0].shortName || own[0].name : `${own.length} people`} now on the team's ${team} h`,
    () => app.cmd.apply('Use the team hours', own.map(m => ({ id: m.id, type: 'member' as const, next: { ...stripBase(m), hoursPerDay: undefined } }))));
  return (
    <div class="notice small own-hours">
      <span class="grow">Own hours per day (these people do not follow the {team} h above): {own.map(m => `${m.shortName || m.name} ${m.hoursPerDay} h`).join(', ')}.</span>
      <button type="button" class="btn sm" onClick={useTeam}>Use {team} h for {own.length === 1 ? 'them' : 'all of them'}</button>
    </div>
  );
}

function RulesCard() {
  const s = settings();
  const init = () => ({ coverageMinPct: (s.coverageMinPct ?? DEFAULTS.coverageMinPct) as number | undefined, monthEndRule: s.monthEndRule ?? DEFAULTS.monthEndRule,
    timesheetHour: (s.timesheetHour ?? DEFAULTS.timesheetHour) as number | undefined, timesheetDeadline: s.timesheetDeadline ?? DEFAULTS.timesheetDeadline,
    learningHoursTarget: (s.learningHoursTarget ?? DEFAULTS.learningHoursTarget) as number | undefined, benchLearningHours: (s.benchLearningHours ?? DEFAULTS.benchLearningHours) as number | undefined, rotaWeeks: (s.rotaWeeks ?? DEFAULTS.rotaWeeks) as number | undefined });
  const [f, set, setAll] = useForm(init());
  const [reminders, setReminders] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  // refresh the form when the settings change elsewhere (sync, undo), not on the first render
  const seen = useRef(s.rev);
  useEffect(() => { if (seen.current !== s.rev) { seen.current = s.rev; setAll(init()); } }, [s.rev]);
  const cur = init();
  const dirty = (Object.keys(cur) as (keyof typeof cur)[]).some(k => f[k] !== cur[k]);
  const save = async (e: Event) => {
    e.preventDefault();
    const res = await run('Saved the rules', () => app.cmd.upsert('settings', SETTINGS_ID, { ...f, timesheetDeadline: f.timesheetDeadline.trim() || DEFAULTS.timesheetDeadline }, 'Saved team rules'));
    setProblems(res.ok ? [] : res.problems);
  };
  return (
    <Card title="Team rules">
      <form class="form" onSubmit={save}>
        <Errors list={problems} />
        <NumberField label="Minimum at work on a working day (%)" hint="Days below are red, days at the rule amber." value={f.coverageMinPct} set={v => set('coverageMinPct', v)} min={0} max={100} step={5} />
        <div class="field"><span class="label">Month-end timesheet</span>
          <Seg label="Month-end timesheet" block value={f.monthEndRule} set={v => set('monthEndRule', v)} options={[{ value: 'last-working', label: 'Last working day' }, { value: 'last-calendar', label: 'Last calendar day' }]} /></div>
        <div class="row2">
          <NumberField label="Remind from (hour)" hint="On due days, and in calendar reminders" value={f.timesheetHour} set={v => set('timesheetHour', v)} min={0} max={23} />
          <Text label="Deadline in messages" value={f.timesheetDeadline} set={v => set('timesheetDeadline', v)} maxLength={40} />
        </div>
        <div class="row2">
          <NumberField label="Learning hours a week" hint="Target per person" value={f.learningHoursTarget} set={v => set('learningHoursTarget', v)} min={0} max={40} step={0.5} />
          <NumberField label="On bench" hint="Target when under 20% allocated" value={f.benchLearningHours} set={v => set('benchLearningHours', v)} min={0} max={40} step={0.5} />
          <NumberField label="Knowledge share every" hint="Weeks between a person's sessions" value={f.rotaWeeks} set={v => set('rotaWeeks', v)} min={1} max={26} step={1} />
        </div>
        <div class="actions"><button type="button" class="btn" onClick={() => setReminders(true)}><Icon name="calendar" />Calendar reminders</button><span class="spacer" /><button type="submit" class="btn primary" disabled={!dirty}>Save</button></div>
      </form>
      {reminders && <RemindersSheet onClose={() => setReminders(false)} />}
    </Card>
  );
}

function Appearance() {
  return (
    <Card title="Appearance (this device)">
      <div class="field"><span class="label">Detail level</span>
        <Seg label="Detail level" block value={density.value} set={setDensity} options={[{ value: 'focus', label: 'Focus (minimal)' }, { value: 'full', label: 'Full (everything)' }]} />
        <span class="hint">Also the switch in the top bar, or the D key on a PC.</span>
      </div>
      <div class="field"><span class="label">Theme</span>
        <Seg label="Theme" block value={theme.value} set={setTheme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </div>
      <div class="field"><span class="label">Text size</span>
        <Seg label="Text size" block value={textSize.value} set={setTextSize} options={[{ value: 'normal', label: 'Normal' }, { value: 'large', label: 'Large' }]} />
      </div>
    </Card>
  );
}

const REASONS: Record<string, string> = { daily: 'Daily copy', 'before-import': 'Before an import', 'before-restore': 'Before a restore', 'before-erase': 'Before erase' };

function DataCard() {
  const [sheet, setSheet] = useState<'export' | 'import' | null>(null);
  const [snaps, setSnaps] = useState<SnapshotInfo[]>([]);
  const reload = () => app.backend.listSnapshots().then(setSnaps);
  useEffect(() => { void reload(); }, []);
  const last = lastExportAt.value;

  const restore = async (s: SnapshotInfo) => {
    if (!await confirmDialog({ title: 'Restore this snapshot?', confirm: 'Restore', danger: true, typeToConfirm: 'RESTORE',
      body: `Your data goes back to ${formatDate(s.createdAt.slice(0, 10))} ${s.createdAt.slice(11, 16)} UTC (${s.count} items). A safety copy of the current data is kept first.` })) return;
    const snap = await app.backend.getSnapshot(s.id);
    if (!snap) { toast('Snapshot not found', { kind: 'error' }); return; }
    await safetySnapshot(app.backend, app.repo.all(), 'before-restore');
    const plan = planImport(app.repo.all(), snap.records, 'replace', new Date().toISOString(), deviceId());
    await app.cmd.importRecords(plan.write);
    toast('Snapshot restored');
    void reload();
  };

  const erase = async () => {
    if (!await confirmDialog({ title: 'Erase all data on this device?', danger: true, confirm: 'Erase everything', typeToConfirm: 'ERASE',
      body: <><p>Every member, setting, snapshot and preference on this device is deleted, and the app starts empty.</p><p>{syncView.value.phase !== 'off' && syncView.value.phase !== 'unavailable' ? 'Your cloud copy is not touched: sign in again to get it back.' : 'Export a backup first if you want to keep anything.'}</p></> })) return;
    if (syncView.value.phase !== 'off' && syncView.value.phase !== 'unavailable') await signOutDevice().catch(() => {});
    await app.backend.destroy();
    try { Object.keys(localStorage).filter(k => k.startsWith('tc.')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
    location.hash = '';
    location.reload();
  };

  return (
    <Card title="Data & backups">
      <p class="muted small">
        Everything is stored on this device{syncView.value.phase !== 'off' && syncView.value.phase !== 'unavailable' ? ' and synced, encrypted, to your cloud' : ''}. {last ? <>Last export: <b>{relativeDays(last.slice(0, 10), todayISO())}</b>.</> : <b>No export yet.</b>} Export regularly and keep the file somewhere safe{cloudAvailable() ? '' : '; it is also how you move data to another device'}.
      </p>
      <div class="actions">
        <button class="btn primary" onClick={() => setSheet('export')}><Icon name="download" />Export everything</button>
        <button class="btn" onClick={() => setSheet('import')}><Icon name="upload" />Import a backup</button>
      </div>
      <ReadableExport />
      <p class="section-title" style={{ marginTop: '8px' }}>Local snapshots</p>
      {snaps.length === 0 ? <p class="faint small">A copy of your data is kept automatically each day you use the app (last 14), and before every import or restore.</p> : (
        <ul class="list">
          {snaps.map(s => (
            <li key={s.id} class="hol-row">
              <span class="n"><b>{formatDate(s.createdAt.slice(0, 10), { weekday: true })}</b> <span class="faint small">{new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {REASONS[s.reason] ?? s.reason} · {s.count} items</span></span>
              <button class="btn sm" onClick={() => restore(s)}>Restore</button>
            </li>
          ))}
        </ul>
      )}
      <p class="section-title" style={{ marginTop: '8px' }}>Danger zone</p>
      <div><button class="btn danger" onClick={erase}><Icon name="trash" />Erase all data on this device</button></div>
      {sheet === 'export' && <ExportSheet onClose={() => setSheet(null)} />}
      {sheet === 'import' && <ImportSheet onClose={() => { setSheet(null); void reload(); }} />}
    </Card>
  );
}

function About() {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const v = await checkForUpdate(true);
    setChecking(false);
    if (v === null) toast('Could not check right now (offline?)');
    else if (v === VERSION) toast(`You have the latest version (v${VERSION})`);
  };
  return (
    <Card title="About">
      <dl class="kv">
        <dt>App</dt><dd>{APP_NAME} v{VERSION}</dd>
        <dt>Data format</dt><dd>{SCHEMA_VERSION}</dd>
        <dt>This device</dt><dd><code>{deviceId()}</code></dd>
        <dt>Storage</dt><dd>On this device (IndexedDB). Cloud sync: not switched on.</dd>
      </dl>
      <div><button class="btn sm" disabled={checking} onClick={check}><Icon name="refresh" />Check for a new version</button></div>
    </Card>
  );
}

/** Readable export (Excel / CSV): for reading and sharing, not for restoring. Private points are left out. */
function ReadableExport() {
  const [sheet, setSheet] = useState('');
  const sheets = readableSheets(teamData());
  const today = todayISO();
  const xlsx = async () => { const { toXlsx } = await import('../../core/io/xlsxWrite'); downloadFile(readableFileName(today, 'xlsx'), toXlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Excel file saved'); };
  const csv = () => { const s = sheets.find(x => x.name === (sheet || sheets[0].name))!; downloadFile(readableFileName(today, 'csv', s.name), toCsv(s), 'text/csv;charset=utf-8'); toast(`${s.name} saved as CSV`); };
  return <>
    <p class="section-title" style={{ marginTop: '8px' }}>Readable export</p>
    <p class="faint small">Your data as tables with names ({sheets.map(s => s.name).join(', ')}), to read, sort or share. Private points are left out. To move or restore data, use Export everything.</p>
    <div class="actions">
      <button class="btn" onClick={xlsx}><Icon name="grid" />Excel workbook</button>
      <select class="input" aria-label="Table for CSV" style={{ width: 'auto' }} value={sheet} onChange={e => setSheet((e.target as HTMLSelectElement).value)}>{sheets.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}</select>
      <button class="btn" onClick={csv}><Icon name="download" />CSV</button>
    </div>
  </>;
}

export function SettingsPage() {
  return (
    <div class="page">
      <div class="page-head"><div class="grow"><h1>Settings</h1></div></div>
      <div class="grid2">
        <div class="stack"><TeamSettings /><RulesCard /><Appearance /></div>
        <div class="stack"><SyncSummaryCard /><DataCard /><About /></div>
      </div>
    </div>
  );
}
