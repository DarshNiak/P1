// A 1:1 that did not happen (missed or cancelled because someone was unavailable): recorded with who was
// unavailable, a short note and the new date. It does not count as held; the next 1:1 is due on the new date.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { MISSED_BY_LABELS, type Member, type MissedBy, type OneOnOne } from '../../core/model/types';
import { app, run } from '../../app/state';
import { confirmDialog } from '../../ui/dialog';
import { DateField, Errors, Seg, Text } from '../../ui/form';
import { Sheet } from '../../ui/Sheet';

const reasons = (Object.keys(MISSED_BY_LABELS) as MissedBy[]).map(k => ({ value: k, label: MISSED_BY_LABELS[k] }));

/** `o`: a missed 1:1 to edit, or the draft that did not happen (it becomes the missed record). */
export function MissedForm({ m, o, onClose, onSaved }: { m: Member; o?: OneOnOne; onClose: () => void; onSaved?: () => void }) {
  const today = todayISO();
  const editing = o?.status === 'missed';
  const [date, setDate] = useState<string | undefined>(o?.date ?? today);
  const [by, setBy] = useState<MissedBy>(o?.missedBy ?? 'member');
  const [note, setNote] = useState(editing ? o?.summary ?? '' : '');
  const [next, setNext] = useState<string | undefined>(o?.nextDate ?? addDays(date ?? today, Math.min(7, m.oneOnOneCadenceDays)));
  const [problems, setProblems] = useState<string[]>([]);
  const who = m.shortName || m.name;

  const save = async (e?: Event) => {
    e?.preventDefault();
    if (!date) { setProblems(['Pick the day it was planned for.']); return; }
    const fields = { status: 'missed' as const, missedBy: by, date, summary: note.trim() || undefined, nextDate: next };
    const label = editing ? `Saved missed 1:1 with ${who}` : `1:1 with ${who} marked as missed${next ? ` · next ${formatDate(next, { year: false })}` : ''}`;
    const res = await run(label, () => (o
      ? app.cmd.update('oneOnOne', o.id, fields, label)
      : app.cmd.create('oneOnOne', { ...fields, withMemberId: m.id, pulse: {}, notes: '', createdIds: [], closedIds: [] }, label)));
    if (res.ok) { onSaved?.(); onClose(); } else setProblems(res.problems);
  };
  const remove = async () => {
    if (!o || !editing) return;
    if (!await confirmDialog({ title: 'Delete this missed 1:1?', confirm: 'Delete', danger: true, body: <p>The record goes; the next 1:1 is due as if it had never been planned. You can undo right after.</p> })) return;
    await run('Deleted missed 1:1', () => app.cmd.remove('oneOnOne', o.id, 'Deleted missed 1:1'));
    onClose();
  };

  return (
    <Sheet title={editing ? 'Missed 1:1' : `1:1 with ${who} didn't happen`} onClose={onClose}
      footer={<>{editing && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="missed-form" class="btn primary">{editing ? 'Save' : 'Close as missed'}</button></>}>
      <form id="missed-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <div class="field"><span class="label">Why</span><Seg label="Why" block value={by} set={setBy} options={reasons} /></div>
        <div class="row2">
          <DateField label="Planned for" value={date} set={setDate} />
          <DateField label="Next 1:1 on" hint={next ? undefined : `Without a date it is due ${m.oneOnOneCadenceDays} days after the planned day.`} value={next} set={setNext} />
        </div>
        <Text label="Note (optional)" value={note} set={setNote} maxLength={300} placeholder="On leave, client workshop, sick…" />
        {o?.status === 'draft' && (o.notes || o.createdIds.length > 0) && <p class="faint small" style={{ margin: 0 }}>Notes already typed and points or wins added stay with the record.</p>}
        <p class="faint small" style={{ margin: 0 }}>It does not count as a 1:1 held; reminders move to the new date.</p>
      </form>
    </Sheet>
  );
}
