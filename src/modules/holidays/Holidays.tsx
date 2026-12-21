// Holiday calendars (PRD LEV-02): one per location; members link to one. Holidays and peak periods feed coverage (M4).
import { useState } from 'preact/hooks';
import { addDays, formatDate, isValidISODate, todayISO, weekday } from '../../core/dates';
import type { HolidayCalendar } from '../../core/model/types';
import { SETTINGS_ID } from '../../core/model/types';
import { go } from '../../app/router';
import { app, calendars, run, settings } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Check, DateField, Errors, Seg, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';
import { HolidayImport } from './HolidayImport';

function membersOn(calId: string) { return app.repo.list('member').filter(m => m.holidayCalendarId === calId && m.status === 'active'); }

export function CalendarForm({ cal, onClose, onSaved }: { cal?: HolidayCalendar; onClose: () => void; onSaved?: (c: HolidayCalendar) => void }) {
  const [f, set] = useForm({ name: cal?.name ?? '', location: cal?.location ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const res = cal
      ? await run('Saved calendar', () => app.cmd.update('holidayCalendar', cal.id, f, 'Saved calendar'))
      : await run(`Added ${f.name.trim() || 'calendar'}`, async () => {
          const c = await app.cmd.create('holidayCalendar', { ...f, holidays: [], peaks: [] }, `Added calendar ${f.name}`);
          if (!settings().defaultCalendarId) await app.cmd.upsert('settings', SETTINGS_ID, { defaultCalendarId: c.id }, 'Set default calendar', { undoable: false });
          return c;
        });
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };
  return (
    <Sheet title={cal ? 'Edit calendar' : 'New holiday calendar'} onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="cal-form" class="btn primary">{cal ? 'Save' : 'Create'}</button>
    </>}>
      <form id="cal-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Name" value={f.name} set={v => set('name', v)} autoFocus maxLength={80} placeholder="e.g. Office holidays" />
        <Text label="Location" value={f.location} set={v => set('location', v)} maxLength={80} hint="The office or city these holidays apply to." />
      </form>
    </Sheet>
  );
}

export function Calendars() {
  const [adding, setAdding] = useState(false);
  const list = calendars();
  const year = todayISO().slice(0, 4), next = String(+year + 1);
  const def = settings().defaultCalendarId;
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow">
          <h1>Holidays</h1>
          <p class="muted small">Public holiday calendars, one per location. Each member links to one.</p>
        </div>
        <button class="btn primary" onClick={() => setAdding(true)}><Icon name="plus" />New calendar</button>
      </div>
      {list.length === 0 ? (
        <Card><Empty icon="calendar" title="Add your holiday calendar" action={<button class="btn primary" onClick={() => setAdding(true)}><Icon name="plus" />New calendar</button>}>
          Public holidays reduce capacity and decide when you need enough people at work. Paste your office's list in one go.
        </Empty></Card>
      ) : (
        <section class="card">
          <ul class="list">
            {list.map(c => {
              const n = (y: string) => c.holidays.filter(h => h.date.startsWith(y)).length;
              return (
                <li key={c.id}>
                  <a class="row" href={`#/holidays/${c.id}`}>
                    <div class="grow">
                      <div class="t">{c.name}</div>
                      <div class="s">{[c.location, `${n(year)} in ${year}`, `${n(next)} in ${next}`, `${membersOn(c.id).length} member(s)`].filter(Boolean).join(' · ')}</div>
                    </div>
                    {def === c.id && <Chip kind="accent">Team default</Chip>}
                    <Icon name="chevron-right" class="chev" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {adding && <CalendarForm onClose={() => setAdding(false)} onSaved={c => go(`/holidays/${c.id}`)} />}
    </div>
  );
}

export function CalendarDetail({ params }: { params: Record<string, string> }) {
  const cal = app.repo.find('holidayCalendar', params.id);
  const [editing, setEditing] = useState(false);
  const [importing, setImporting] = useState(false);
  const today = todayISO();
  const years = [...new Set([today.slice(0, 4), String(+today.slice(0, 4) + 1), ...(cal?.holidays.map(h => h.date.slice(0, 4)) ?? [])])].sort();
  // open on the year of the next upcoming holiday (in December that is usually next year)
  const [year, setYear] = useState((cal?.holidays.find(h => h.date >= today)?.date ?? today).slice(0, 4));
  const [nf, setNf] = useForm({ date: undefined as string | undefined, name: '', optional: false });
  if (!cal) return <div class="page"><Card><Empty icon="calendar" title="Calendar not found" action={<a class="btn" href="#/holidays">Back</a>} /></Card></div>;

  const isDefault = settings().defaultCalendarId === cal.id;
  const linked = membersOn(cal.id);
  const shown = cal.holidays.filter(h => h.date.startsWith(year));

  const addOne = async (e: Event) => {
    e.preventDefault();
    if (!nf.date || !isValidISODate(nf.date)) { toast('Pick a date first', { kind: 'error' }); return; }
    const res = await run(`Added ${nf.name || 'holiday'}`, () => app.cmd.update('holidayCalendar', cal.id, {
      holidays: [...cal.holidays.filter(h => h.date !== nf.date), { date: nf.date!, name: nf.name || 'Holiday', optional: nf.optional || undefined }],
    }, `Added ${nf.name || 'holiday'} on ${formatDate(nf.date)}`));
    if (res.ok) { setYear(nf.date.slice(0, 4)); setNf('date', undefined); setNf('name', ''); setNf('optional', false); }
  };
  const removeOne = (date: string) => run('Removed holiday', () => app.cmd.update('holidayCalendar', cal.id, { holidays: cal.holidays.filter(h => h.date !== date) }, `Removed holiday on ${formatDate(date)}`));
  const makeDefault = () => run('Set as team default', () => app.cmd.upsert('settings', SETTINGS_ID, { defaultCalendarId: cal.id }, 'Changed default calendar'));
  const remove = async () => {
    if (!await confirmDialog({ title: `Delete ${cal.name}?`, danger: true, confirm: 'Delete', body: linked.length ? `${linked.length} member(s) use this calendar; they will have none.` : 'The calendar and its holidays are removed.' })) return;
    await run(`Deleted ${cal.name}`, async () => {
      await app.cmd.apply(`Deleted ${cal.name}`, [
        { id: cal.id, type: 'holidayCalendar', next: 'delete' },
        ...linked.map(m => ({ id: m.id, type: 'member' as const, next: { ...m, holidayCalendarId: undefined } })),
        ...(isDefault ? [{ id: SETTINGS_ID, type: 'settings' as const, next: { ...settings(), defaultCalendarId: undefined } }] : []),
      ]);
    });
    go('/holidays');
  };

  return (
    <div class="page">
      <section class="card card-pad">
        <div class="profile-head">
          <div class="grow">
            <h1>{cal.name}</h1>
            <p class="muted">{[cal.location, `${linked.length} member(s)`].filter(Boolean).join(' · ')}</p>
            {isDefault && <div class="chips"><Chip kind="accent">Team default</Chip></div>}
          </div>
          <div class="actions">
            <button class="btn primary" onClick={() => setImporting(true)}><Icon name="clipboard" />Paste or import</button>
            {!isDefault && <button class="btn" onClick={makeDefault}>Make team default</button>}
            <button class="btn" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>
            <button class="icon-btn" aria-label="Delete calendar" onClick={remove}><Icon name="trash" /></button>
          </div>
        </div>
      </section>

      <Card title={`Holidays ${year}`} action={<Seg label="Year" value={year} set={setYear} options={years.map(y => ({ value: y, label: y }))} />}>
        {shown.length === 0 ? <p class="faint small">No holidays in {year} yet.</p> : (
          <div>
            {shown.map(h => (
              <div key={h.date} class="hol-row" style={{ borderBottom: '1px solid var(--border)' }}>
                <span class="d">{formatDate(h.date, { weekday: true, year: false })}</span>
                <span class="n">{h.name} {h.optional && <Chip>optional</Chip>} {(weekday(h.date) === 0 || weekday(h.date) === 6) && <Chip>weekend</Chip>} {h.date < today && <span class="faint xs">past</span>}</span>
                <button class="icon-btn" aria-label={`Remove ${h.name}`} onClick={() => removeOne(h.date)}><Icon name="x" /></button>
              </div>
            ))}
          </div>
        )}
        <form class="stack" onSubmit={addOne}>
          <p class="section-title">Add one holiday</p>
          <div class="row2">
            <DateField label="Date" value={nf.date} set={v => setNf('date', v)} />
            <Text label="Name" value={nf.name} set={v => setNf('name', v)} maxLength={80} />
          </div>
          <div class="actions">
            <Check checked={nf.optional} set={v => setNf('optional', v)}>Optional / restricted holiday</Check>
            <span class="spacer" />
            <button type="submit" class="btn"><Icon name="plus" />Add</button>
          </div>
        </form>
      </Card>

      <PeaksCard cal={cal} />

      {editing && <CalendarForm cal={cal} onClose={() => setEditing(false)} />}
      {importing && <HolidayImport cal={cal} onClose={() => setImporting(false)} />}
    </div>
  );
}

/** Peak periods (LEV-06): weeks when many people want leave; Leave & coverage plans them 4 weeks ahead. */
function PeaksCard({ cal }: { cal: HolidayCalendar }) {
  const today = todayISO();
  const [f, set] = useForm({ name: '', start: undefined as string | undefined, end: undefined as string | undefined });
  const add = async (e: Event) => {
    e.preventDefault();
    if (!f.start || !f.end || f.end < f.start) { toast('Pick a first and a last day', { kind: 'error' }); return; }
    const name = f.name.trim() || 'Peak period';
    const res = await run(`Added ${name}`, () => app.cmd.update('holidayCalendar', cal.id, {
      peaks: [...cal.peaks.filter(p => p.start !== f.start), { name, start: f.start!, end: f.end! }].sort((a, b) => a.start.localeCompare(b.start)),
    }, `Added peak period ${name}`));
    if (res.ok) { set('name', ''); set('start', undefined); set('end', undefined); }
  };
  const remove = (start: string) => run('Removed peak period', () => app.cmd.update('holidayCalendar', cal.id, { peaks: cal.peaks.filter(p => p.start !== start) }, 'Removed peak period'));
  const shown = cal.peaks.filter(p => p.end >= addDays(today, -60));
  return (
    <Card title="Peak periods">
      <p class="muted small" style={{ margin: 0 }}>Weeks when many people want leave (year end, festival weeks). <a href="#/leave">Leave & coverage</a> shows the expected coverage and reminds you 4 weeks ahead to agree who is on duty.</p>
      {shown.length > 0 && <div>{shown.map(p => (
        <div key={p.start} class="hol-row" style={{ borderBottom: '1px solid var(--border)' }}>
          <span class="n"><b>{p.name}</b> <span class="muted small">{formatDate(p.start, { weekday: true })} – {formatDate(p.end, { weekday: true })}</span></span>
          <a class="btn sm ghost" href={`#/leave/plan/${p.start}`}>Plan</a>
          <button class="icon-btn" aria-label={`Remove ${p.name}`} onClick={() => remove(p.start)}><Icon name="x" /></button>
        </div>
      ))}</div>}
      <form class="stack" onSubmit={add}>
        <p class="section-title">Add a peak period</p>
        <Text label="Name" value={f.name} set={v => set('name', v)} maxLength={80} placeholder="e.g. Year end" />
        <div class="row2">
          <DateField label="First day" value={f.start} set={v => { set('start', v); if (v && (!f.end || f.end < v)) set('end', v); }} />
          <DateField label="Last day" value={f.end} set={v => set('end', v)} />
        </div>
        <div class="actions end"><button type="submit" class="btn"><Icon name="plus" />Add period</button></div>
      </form>
    </Card>
  );
}

export function calendarTitle(params: Record<string, string>) {
  return app.repo.find('holidayCalendar', params.id)?.name ?? 'Holidays';
}
