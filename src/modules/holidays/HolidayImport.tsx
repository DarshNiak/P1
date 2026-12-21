// Add holidays in bulk: paste a list or read an .ics calendar file, preview, then add (PRD LEV-02).
import { useState } from 'preact/hooks';
import { parseHolidayList, parseIcs, type DateOrder, type ParseResult } from '../../core/calc/holidayParse';
import { formatDate, weekday } from '../../core/dates';
import type { Holiday, HolidayCalendar } from '../../core/model/types';
import { pickFile, readText } from '../../app/files';
import { app, run } from '../../app/state';
import { Area, Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';

export function mergeHolidays(existing: Holiday[], add: Holiday[]): Holiday[] {
  const m = new Map(existing.map(h => [h.date, h]));
  for (const h of add) m.set(h.date, h);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function HolidayPreview({ result }: { result: ParseResult }) {
  if (!result.holidays.length && !result.skipped.length) return null;
  return (
    <div class="stack tight">
      <p class="small"><b>{result.holidays.length}</b> holiday{result.holidays.length === 1 ? '' : 's'} found{result.skipped.length ? `, ${result.skipped.length} line(s) not understood` : ''}.</p>
      <div style={{ maxHeight: '220px', overflowY: 'auto' }} class="card card-pad">
        {result.holidays.map(h => (
          <div key={h.date} class="hol-row">
            <span class="d">{formatDate(h.date, { weekday: true })}</span>
            <span class="n">{h.name}</span>
            {h.optional && <span class="chip">optional</span>}
            {(weekday(h.date) === 0 || weekday(h.date) === 6) && <span class="chip">weekend</span>}
          </div>
        ))}
      </div>
      {result.skipped.length > 0 && <p class="faint xs">Not understood: {result.skipped.slice(0, 5).join(' · ')}{result.skipped.length > 5 ? ' …' : ''}</p>}
    </div>
  );
}

export function HolidayImport({ cal, onClose }: { cal: HolidayCalendar; onClose: () => void }) {
  const [text, setText] = useState('');
  const [order, setOrder] = useState<DateOrder>('DMY');
  const [ics, setIcs] = useState<{ name: string; result: ParseResult } | null>(null);
  const result = ics ? ics.result : parseHolidayList(text, order);

  const openIcs = async () => {
    const file = await pickFile('.ics,text/calendar');
    if (file) setIcs({ name: file.name, result: parseIcs(await readText(file)) });
  };
  const add = async () => {
    const n = result.holidays.length;
    const res = await run(`Added ${n} holiday${n === 1 ? '' : 's'}`, () =>
      app.cmd.update('holidayCalendar', cal.id, { holidays: mergeHolidays(cal.holidays, result.holidays) }, `Added ${n} holidays to ${cal.name}`));
    if (res.ok) onClose();
  };

  return (
    <Sheet title={`Add holidays to ${cal.name}`} onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="button" class="btn primary" disabled={!result.holidays.length} onClick={add}>Add {result.holidays.length || ''}</button>
    </>}>
      <div class="form">
        {ics ? (
          <div class="notice">From <b>{ics.name}</b>. <button class="btn sm ghost" onClick={() => setIcs(null)}>Paste a list instead</button></div>
        ) : (
          <>
            <Area label="Paste the holiday list" value={text} set={setText} rows={7}
              placeholder={'26/01/2027  Republic Day\n2027-08-15, Independence Day\n02-Oct-2027  Saturday  Gandhi Jayanti'}
              hint="One holiday per line: a date and a name. Copy straight from the HR portal, Excel or an email. Words like 'optional' or 'RH' mark optional holidays." />
            <div class="field">
              <span class="label">Dates like 03/04/2027 mean</span>
              <Seg label="Date order" value={order} set={setOrder} options={[{ value: 'DMY', label: '3 April (day first)' }, { value: 'MDY', label: 'March 4 (month first)' }]} />
            </div>
            <div><button type="button" class="btn sm" onClick={openIcs}><Icon name="calendar" />Or read an .ics calendar file</button></div>
          </>
        )}
        <HolidayPreview result={result} />
        <p class="faint xs">Holidays on a date that is already in the calendar replace it.</p>
      </div>
    </Sheet>
  );
}
