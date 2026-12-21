// Add several members at once: one name per line, optionally "Name, Role". One Undo removes them all.
import { useState } from 'preact/hooks';
import { ulid } from '../../core/ids';
import { pickColour } from '../../core/model/validate';
import { app, run, settings } from '../../app/state';
import { Area, Errors, Select } from '../../ui/form';
import { Sheet } from '../../ui/Sheet';
import { TRACK_OPTIONS } from './MemberForm';

export function parseNameLines(text: string): { name: string; role?: string }[] {
  const seen = new Set<string>();
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [name, ...rest] = l.split(/[,\t;|]/).map(x => x.trim());
    return { name, role: rest.filter(Boolean).join(', ') || undefined };
  }).filter(x => x.name && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase()));
}

export async function addMembers(rows: { name: string; role?: string; track: string }[]) {
  const used = app.repo.list('member').map(m => m.colour);
  const cal = settings().defaultCalendarId;
  const changes = rows.map(r => {
    const colour = pickColour(used); used.push(colour);
    return { id: ulid(), type: 'member' as const, next: { name: r.name, role: r.role, track: r.track, colour, holidayCalendarId: cal, status: 'active', readiness: {} } };
  });
  const label = `Added ${rows.length} member${rows.length === 1 ? '' : 's'}`;
  return app.cmd.apply(label, changes);
}

export function PasteMembers({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [track, setTrack] = useState('new-to-sap');
  const [problems, setProblems] = useState<string[]>([]);
  const existing = new Set(app.repo.list('member').map(m => m.name.toLowerCase()));
  const rows = parseNameLines(text);
  const fresh = rows.filter(r => !existing.has(r.name.toLowerCase()));
  const save = async () => {
    if (!fresh.length) return;
    const res = await run(`Added ${fresh.length} member${fresh.length === 1 ? '' : 's'}`, () => addMembers(fresh.map(r => ({ ...r, track }))));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title="Add several members" onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="button" class="btn primary" disabled={!fresh.length} onClick={save}>Add {fresh.length || ''}</button>
    </>}>
      <div class="form">
        <Errors list={problems} />
        <Area label="One person per line" value={text} set={setText} rows={7} placeholder={'Full name\nFull name, Role'} hint="You can add details for each person afterwards." />
        <Select label="Background for all of them" value={track} set={setTrack} options={TRACK_OPTIONS.filter(o => o.value !== 'custom')} />
        {rows.length > 0 && (
          <p class="muted small">
            {fresh.length} to add{rows.length - fresh.length > 0 ? `, ${rows.length - fresh.length} already in the team (skipped)` : ''}.
          </p>
        )}
      </div>
    </Sheet>
  );
}
