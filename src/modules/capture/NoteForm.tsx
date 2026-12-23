// A free note about members; "for next 1:1" parks it on their 1:1 agenda (ONE-11).
import { useState } from 'preact/hooks';
import { todayISO } from '../../core/dates';
import type { Note } from '../../core/model/types';
import { app, members, run } from '../../app/state';
import { Area, Check, Errors, useForm } from '../../ui/form';
import { MemberPicker } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';
import { confirmDialog } from '../../ui/dialog';

export function NoteForm({ note, memberIds, forOneOnOne, onClose, onSaved, text }: {
  text?: string; note?: Note; memberIds?: string[]; forOneOnOne?: boolean; onClose: () => void; onSaved?: (n: Note) => void;
}) {
  const [f, set] = useForm({
    memberIds: note?.memberIds ?? memberIds ?? [],
    text: note?.text ?? text ?? '',
    forOneOnOne: note?.forOneOnOne ?? forOneOnOne ?? true,
  });
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const team = members();
  const park = f.forOneOnOne && f.memberIds.length > 0;

  const save = async (e?: Event) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const fields = { memberIds: f.memberIds, text: f.text, forOneOnOne: park, date: note?.date ?? todayISO() };
    const label = park ? 'Parked for the next 1:1' : 'Note saved';
    const res = note ? await run(label, () => app.cmd.update('note', note.id, fields, label)) : await run(label, () => app.cmd.create('note', fields, label));
    setBusy(false);
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };
  const remove = async () => {
    if (!note || !await confirmDialog({ title: 'Delete this note?', confirm: 'Delete', danger: true, body: <p>You can undo right after.</p> })) return;
    await run('Deleted note', () => app.cmd.remove('note', note.id, 'Deleted note'));
    onClose();
  };

  return (
    <Sheet title={note ? 'Note' : 'New note'} onClose={onClose}
      footer={<>{note && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="note-form" class="btn primary" disabled={busy}>Save</button></>}>
      <form id="note-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {team.length > 0 && <MemberPicker label="About" multi value={f.memberIds} set={v => set('memberIds', v)} list={team} />}
        <Area label="Note" rows={4} value={f.text} set={v => set('text', v)} placeholder="e.g. Ask how the CAP course is going" />
        {f.memberIds.length > 0 && <Check checked={f.forOneOnOne} set={v => set('forOneOnOne', v)}>Bring it up in the next 1:1</Check>}
        {note?.discussedIn && <p class="faint small">Discussed in a 1:1.</p>}
      </form>
    </Sheet>
  );
}
