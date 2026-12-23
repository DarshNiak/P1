// Learning forms: a learning item (LRN-01, LRN-04), logging hours (LRN-02) and adding a path from a template (LRN-05).
import { useState } from 'preact/hooks';
import { todayISO } from '../../core/dates';
import { isOpenItem, itemsOf } from '../../core/calc/learning';
import { PATH_TEMPLATES, SAP_PACK, SAP_SKILLS, stepDue, stepStart } from '../../core/content/growth';
import { LEARNING_KIND_LABELS, LEARNING_STATUS_LABELS, type LearningItem, type LearningKind, type LearningLog, type LearningStatus } from '../../core/model/types';
import { allSkills, memberById } from '../../app/data';
import { ulid } from '../../core/ids';
import { app, members, run } from '../../app/state';
import { Area, DateField, Errors, NumberField, Select, Text, useForm } from '../../ui/form';
import { MemberPicker } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';
import type { Change } from '../../core/commands/commands';

const kindOptions = (Object.keys(LEARNING_KIND_LABELS) as LearningKind[]).map(k => ({ value: k, label: LEARNING_KIND_LABELS[k] }));
const statusOptions = (Object.keys(LEARNING_STATUS_LABELS) as LearningStatus[]).map(k => ({ value: k, label: LEARNING_STATUS_LABELS[k] }));
const nameOf = (id: string) => { const m = memberById(id); return m ? (m.isMe ? 'me' : m.shortName || m.name) : ''; };

export function ItemForm({ item, memberId, onClose }: { item?: LearningItem; memberId?: string; onClose: () => void }) {
  const today = todayISO();
  const who = item?.memberId ?? memberId ?? '';
  const [f, set] = useForm({
    memberId: who, title: item?.title ?? '', kind: (item?.kind ?? 'course') as LearningKind, provider: item?.provider ?? '', url: item?.url ?? '',
    path: item?.path ?? '', plannedHours: item?.plannedHours, status: (item?.status ?? 'planned') as LearningStatus,
    start: item?.start, due: item?.due, doneOn: item?.doneOn, evidenceUrl: item?.evidenceUrl ?? '', goalId: item?.goalId ?? '',
    skillIds: item?.skillIds ?? [] as string[], note: item?.note ?? '',
    examDate: item?.cert?.examDate, result: (item?.cert?.result ?? '') as '' | 'pass' | 'fail', resultOn: item?.cert?.resultOn, credentialUrl: item?.cert?.credentialUrl ?? '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const skills = allSkills();
  const goals = app.repo.list('goal').filter(g => g.memberId === f.memberId && (g.status === 'active' || g.status === 'draft' || g.id === item?.goalId));
  const paths = [...new Set(itemsOf(app.repo.list('learningItem'), f.memberId).map(i => i.path).filter(Boolean))] as string[];
  const save = async (e?: Event) => {
    e?.preventDefault();
    const cert = f.kind === 'certification' ? { examDate: f.examDate, result: f.result || undefined, resultOn: f.result ? f.resultOn ?? today : undefined, credentialUrl: f.credentialUrl } : undefined;
    // a passed exam finishes the item
    const status: LearningStatus = f.kind === 'certification' && f.result === 'pass' && isOpenItem({ status: f.status } as LearningItem) ? 'done' : f.status;
    const fields = {
      memberId: f.memberId, title: f.title, kind: f.kind, provider: f.provider, url: f.url, path: f.path, order: item?.order, plannedHours: f.plannedHours,
      status, start: f.start ?? (status === 'in-progress' && !item ? today : undefined), due: f.due,
      doneOn: status === 'done' ? f.doneOn ?? cert?.resultOn ?? today : undefined, evidenceUrl: f.evidenceUrl, goalId: f.goalId || undefined,
      skillIds: f.skillIds, note: f.note, cert,
    };
    const label = item ? `Saved: ${f.title}` : `Added to ${nameOf(f.memberId)}'s learning: ${f.title}`;
    const res = await run(label, () => item ? app.cmd.update('learningItem', item.id, fields, label) : app.cmd.create('learningItem', fields, label));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!item) return;
    await run(`Deleted: ${item.title}`, () => app.cmd.remove('learningItem', item.id, `Deleted: ${item.title}`));
    onClose();
  };
  return (
    <Sheet title={item ? 'Learning item' : 'Add learning'} onClose={onClose}
      footer={<>{item && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="item-form" class="btn primary">Save</button></>}>
      <form id="item-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {!item && !memberId && <MemberPicker label="Who" value={f.memberId ? [f.memberId] : []} set={v => set('memberId', v[0] ?? '')} list={members({ withMe: true })} />}
        <Text label="What" value={f.title} set={v => set('title', v)} placeholder="CAP (Node.js) basics on SAP Learning" maxLength={200} />
        <div class="row2">
          <Select label="Kind" value={f.kind} set={v => set('kind', v)} options={kindOptions} />
          <Select label="Status" value={f.status} set={v => set('status', v)} options={statusOptions} />
        </div>
        <div class="row2">
          <NumberField label="Planned hours" value={f.plannedHours} set={v => set('plannedHours', v)} min={0} step={0.5} />
          <Text label="Path (optional)" value={f.path} set={v => set('path', v)} list="path-names" placeholder="New to SAP → CAP" maxLength={80} />
        </div>
        <datalist id="path-names">{paths.map(p => <option key={p} value={p} />)}</datalist>
        <div class="row2">
          <DateField label="Start" value={f.start} set={v => set('start', v)} />
          <DateField label="Due" value={f.due} set={v => set('due', v)} />
        </div>
        {f.status === 'done' && <DateField label="Done on" value={f.doneOn ?? today} set={v => set('doneOn', v)} />}
        {f.kind === 'certification' && <>
          <div class="row2">
            <DateField label="Exam date" value={f.examDate} set={v => set('examDate', v)} />
            <Select label="Result" value={f.result} set={v => set('result', v)} options={[{ value: '', label: 'Not yet' }, { value: 'pass', label: 'Passed' }, { value: 'fail', label: 'Not passed' }]} />
          </div>
          {f.result && <DateField label="Result date" value={f.resultOn ?? today} set={v => set('resultOn', v)} />}
          <Text label="Credential link (optional)" type="url" value={f.credentialUrl} set={v => set('credentialUrl', v)} placeholder="https://" maxLength={500} />
        </>}
        <div class="row2">
          <Text label="Provider (optional)" value={f.provider} set={v => set('provider', v)} placeholder="SAP Learning" maxLength={80} />
          <Text label="Link (optional)" type="url" value={f.url} set={v => set('url', v)} placeholder="https://" maxLength={500} />
        </div>
        {goals.length > 0 && <Select label="Counts towards goal" value={f.goalId} set={v => set('goalId', v)} options={[{ value: '', label: 'None' }, ...goals.map(g => ({ value: g.id, label: g.title }))]} />}
        {skills.length > 0 && (
          <div class="field"><span class="label">Skills it builds</span>
            <div class="toggle-chips" role="group" aria-label="Skills it builds">
              {skills.map(s => { const on = f.skillIds.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => set('skillIds', on ? f.skillIds.filter(x => x !== s.id) : [...f.skillIds, s.id])}>{s.name}</button>; })}
            </div></div>
        )}
        <Text label="Evidence link (optional)" type="url" hint="A repo, a demo recording, a certificate." value={f.evidenceUrl} set={v => set('evidenceUrl', v)} placeholder="https://" maxLength={500} />
        <Area label="Note (optional)" rows={2} value={f.note} set={v => set('note', v)} maxLength={2000} />
      </form>
    </Sheet>
  );
}

export function LogForm({ memberId, itemId, log, onClose, onSaved, hours }: { hours?: number; memberId?: string; itemId?: string; log?: LearningLog; onClose: () => void; onSaved?: (l: LearningLog) => void }) {
  const today = todayISO();
  const [f, set] = useForm({ memberId: log?.memberId ?? memberId ?? '', on: (log?.on ?? today) as string | undefined, hours: log?.hours ?? hours, itemId: log?.itemId ?? itemId ?? '', note: log?.note ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const items = itemsOf(app.repo.list('learningItem'), f.memberId).filter(i => isOpenItem(i) || i.id === f.itemId);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const fields = { memberId: f.memberId, on: f.on ?? '', hours: f.hours ?? 0, itemId: f.itemId || undefined, note: f.note };
    const label = log ? 'Saved learning hours' : `Logged ${f.hours ?? 0} h for ${nameOf(f.memberId)}`;
    const res = await run(label, async () => {
      // logging hours on a planned item starts it
      const it = fields.itemId ? app.repo.find('learningItem', fields.itemId) : undefined;
      const changes: Change[] = [{ id: log?.id ?? ulid(), type: 'learningLog', next: { ...fields } }];
      if (it && it.status === 'planned') changes.push({ id: it.id, type: 'learningItem', next: { ...it, status: 'in-progress', start: it.start ?? fields.on } });
      const [saved] = await app.cmd.apply(label, changes);
      return saved as LearningLog;
    });
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };
  const remove = async () => { if (!log) return; await run('Deleted learning hours', () => app.cmd.remove('learningLog', log.id, 'Deleted learning hours')); onClose(); };
  return (
    <Sheet title={log ? 'Learning hours' : 'Log learning hours'} onClose={onClose}
      footer={<>{log && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="log-form" class="btn primary">Save</button></>}>
      <form id="log-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {!memberId && !log && <MemberPicker label="Who" value={f.memberId ? [f.memberId] : []} set={v => set('memberId', v[0] ?? '')} list={members({ withMe: true })} />}
        <div class="row2">
          <NumberField label="Hours" value={f.hours} set={v => set('hours', v)} min={0.25} max={24} step={0.25} />
          <DateField label="Day" value={f.on} set={v => set('on', v)} />
        </div>
        <div class="chipbar">{[0.5, 1, 2, 4].map(h => <button key={h} type="button" class="btn sm" onClick={() => set('hours', h)}>{h} h</button>)}</div>
        {items.length > 0 && <Select label="Learning item" value={f.itemId} set={v => set('itemId', v)} options={[{ value: '', label: 'General learning' }, ...items.map(i => ({ value: i.id, label: i.title }))]} />}
        <Text label="Note (optional)" value={f.note} set={v => set('note', v)} maxLength={500} placeholder="Finished the CDS chapter" />
      </form>
    </Sheet>
  );
}

/** Adds a learning path from a template (Appendix C): items with hours and quarter due dates, and the skills they link to. */
export function TemplateSheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const today = todayISO();
  const m = memberById(memberId);
  const suggested = m?.isMe ? 'lead' : m?.track === 'sap-experienced' ? 'abap-to-cap' : 'new-to-cap';
  const [id, setId] = useState(suggested);
  const [start, setStart] = useState<string | undefined>(today);
  const t = PATH_TEMPLATES.find(x => x.id === id)!;
  const existing = itemsOf(app.repo.list('learningItem'), memberId).some(i => i.path === t.name && i.status !== 'dropped');
  const add = async () => {
    const from = start ?? today;
    const skills = app.repo.list('skill');
    const byName = new Map(skills.map(s => [s.name.toLowerCase(), s.id]));
    const changes: Change[] = [];
    for (const n of new Set(t.steps.flatMap(s => s.skills ?? []))) {
      if (byName.has(n.toLowerCase())) continue;
      const sid = ulid();
      byName.set(n.toLowerCase(), sid);
      const cat = SAP_SKILLS.find(c => c.names.includes(n))?.category ?? 'Other';
      changes.push({ id: sid, type: 'skill', next: { name: n, category: cat, pack: SAP_PACK } });
    }
    t.steps.forEach((s, i) => changes.push({ id: ulid(), type: 'learningItem', next: {
      memberId, title: s.title, kind: s.kind, plannedHours: s.hours, status: 'planned', path: t.name, order: i + 1,
      start: stepStart(from, s.quarter), due: stepDue(from, s.quarter), skillIds: (s.skills ?? []).map(n => byName.get(n.toLowerCase())!).filter(Boolean),
      provider: s.title.includes('SAP Learning') ? 'SAP Learning' : undefined,
    } }));
    const label = `Added path "${t.name}" for ${nameOf(memberId)}`;
    const res = await run(label, () => app.cmd.apply(label, changes));
    if (res.ok) onClose();
  };
  const hours = t.steps.reduce((s, x) => s + (x.hours ?? 0), 0);
  return (
    <Sheet title="Add a learning path" onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="button" class="btn primary" onClick={add}>Add {t.steps.length} items</button></>}>
      <div class="form">
        <Select label="Path" value={id} set={setId} options={PATH_TEMPLATES.map(x => ({ value: x.id, label: `${x.name} (${x.forWhom})` }))} />
        <DateField label="Start" hint="Each quarter's items are due 13 weeks apart from here." value={start} set={setStart} />
        {existing && <div class="notice warn">{nameOf(memberId)} already has this path. Adding it again makes a second copy.</div>}
        <p class="muted small" style={{ margin: 0 }}>{t.steps.length} items, about {hours} hours over a year. Change or delete any of them afterwards; skills it needs are added to your skill list.</p>
        <ol class="small" style={{ margin: 0, paddingLeft: 20 }}>
          {t.steps.map(s => <li key={s.title}>Q{s.quarter}: {s.title}{s.hours ? ` (${s.hours} h)` : ''}</li>)}
        </ol>
      </div>
    </Sheet>
  );
}
