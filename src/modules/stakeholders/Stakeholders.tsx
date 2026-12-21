// Stakeholders master (PRD MEM-04): your manager(s), leadership, PMs, staffing — owners of open points,
// sources of pipeline news and readers of your reports.
import { useState } from 'preact/hooks';
import { RELATION_LABELS, type Stakeholder, type StakeholderRelation } from '../../core/model/types';
import { app, run, stakeholders } from '../../app/state';
import { isFull } from '../../app/prefs';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, Errors, Select, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';

const RELATIONS = Object.entries(RELATION_LABELS).map(([value, label]) => ({ value: value as StakeholderRelation, label }));
const COLOUR = '#64748B';

export function StakeholderForm({ s, onClose, presetRelation }: { s?: Stakeholder; onClose: () => void; presetRelation?: StakeholderRelation }) {
  const [f, set] = useForm({ name: s?.name ?? '', role: s?.role ?? '', relation: s?.relation ?? presetRelation ?? 'manager', email: s?.email ?? '', notes: s?.notes ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const name = f.name.trim() || 'stakeholder';
    const res = s
      ? await run(`Saved ${name}`, () => app.cmd.update('stakeholder', s.id, f, `Saved ${name}`))
      : await run(`Added ${name}`, () => app.cmd.create('stakeholder', { ...f, status: 'active' }, `Added ${name}`));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title={s ? `Edit ${s.name}` : 'Add stakeholder'} onClose={onClose} footer={<>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="sh-form" class="btn primary">{s ? 'Save' : 'Add'}</button>
    </>}>
      <form id="sh-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Name" value={f.name} set={v => set('name', v)} autoFocus maxLength={80} />
        <Select label="Relation to you" value={f.relation} set={v => set('relation', v)} options={RELATIONS} />
        <Text label="Role / title" value={f.role} set={v => set('role', v)} maxLength={80} />
        <Text label="Email" type="email" value={f.email} set={v => set('email', v)} maxLength={120} inputMode="email" />
        <Area label="Notes" value={f.notes} set={v => set('notes', v)} rows={3} hint="What they care about, how they like updates, …" />
      </form>
    </Sheet>
  );
}

export function Stakeholders() {
  const [editing, setEditing] = useState<Stakeholder | 'new' | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const list = stakeholders({ archived: showArchived });
  const archivedCount = stakeholders({ archived: true }).length;
  const full = isFull();

  const toggleArchive = (s: Stakeholder) => s.status === 'archived'
    ? run(`Restored ${s.name}`, () => app.cmd.update('stakeholder', s.id, { status: 'active' }, `Restored ${s.name}`))
    : run(`Archived ${s.name}`, () => app.cmd.update('stakeholder', s.id, { status: 'archived' }, `Archived ${s.name}`));
  const purge = async (s: Stakeholder) => {
    if (!await confirmDialog({ title: `Delete ${s.name} permanently?`, danger: true, confirm: 'Delete permanently', typeToConfirm: 'DELETE', body: 'Their details are removed. This cannot be undone.' })) return;
    await app.cmd.purge('stakeholder', s.id);
    toast(`Deleted ${s.name} permanently`);
  };

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow">
          <h1>Stakeholders</h1>
          <p class="muted small">Your manager(s), leadership, project managers and staffing contacts.</p>
        </div>
        <button class="btn primary" onClick={() => setEditing('new')}><Icon name="plus" />Add stakeholder</button>
      </div>

      {list.length === 0 && !showArchived ? (
        <Card><Empty icon="briefcase" title="Add your manager" action={<button class="btn primary" onClick={() => setEditing('new')}><Icon name="plus" />Add stakeholder</button>}>
          Open points for your manager, news about upcoming projects and your reports will link to the people here.
        </Empty></Card>
      ) : (
        <section class="card">
          <ul class="list">
            {list.map(s => (
              <li key={s.id} class="row" style={{ cursor: 'default' }}>
                <Avatar name={s.name} colour={COLOUR} />
                <div class="grow">
                  <div class="t">{s.name}</div>
                  <div class="s">{[s.role, full ? s.email : ''].filter(Boolean).join(' · ') || RELATION_LABELS[s.relation]}</div>
                  {full && s.notes && <div class="s" style={{ whiteSpace: 'normal' }}>{s.notes}</div>}
                </div>
                <Chip kind={s.relation === 'manager' ? 'accent' : 'muted'}>{RELATION_LABELS[s.relation]}</Chip>
                <button class="icon-btn" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><Icon name="edit" /></button>
                <button class="icon-btn" aria-label={`${s.status === 'archived' ? 'Restore' : 'Archive'} ${s.name}`} onClick={() => toggleArchive(s)}><Icon name={s.status === 'archived' ? 'restore' : 'archive'} /></button>
                {s.status === 'archived' && <button class="icon-btn" aria-label={`Delete ${s.name} permanently`} onClick={() => purge(s)}><Icon name="trash" /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(archivedCount > 0 || showArchived) && (
        <div><button class="btn ghost sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Show active' : `Show archived (${archivedCount})`}</button></div>
      )}
      {editing && <StakeholderForm s={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
