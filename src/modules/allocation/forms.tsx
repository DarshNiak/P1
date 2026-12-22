// Forms: project, allocation (manual or my plan), workload.
import { useState } from 'preact/hooks';
import { addDays, todayISO } from '../../core/dates';
import { ulid } from '../../core/ids';
import { weekStartOf } from '../../core/calc/people';
import { basisText, weekBasis, workloadId } from '../../core/calc/alloc';
import { PROJECT_KIND_LABELS, type Allocation, type AllocationLayer, type Project, type ProjectKind, type Scale5, type Workload } from '../../core/model/types';
import { app, members, run, settings } from '../../app/state';
import { confirmDialog } from '../../ui/dialog';
import { Area, DateField, Errors, NumberField, Seg, Select, Text, joinList, splitList, useForm } from '../../ui/form';
import { MemberPicker, Scale } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';

const kindOptions = (Object.keys(PROJECT_KIND_LABELS) as ProjectKind[]).map(k => ({ value: k, label: PROJECT_KIND_LABELS[k] }));

export function ProjectForm({ project, onClose, onSaved }: { project?: Project; onClose: () => void; onSaved?: (p: Project) => void }) {
  const [f, set] = useForm({
    name: project?.name ?? '', code: project?.code ?? '', client: project?.client ?? '', kind: (project?.kind ?? 'billable') as ProjectKind,
    start: project?.start, end: project?.end, status: project?.status ?? 'active', aliases: joinList(project?.aliases),
  });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const fields = { ...f, aliases: splitList(f.aliases) };
    const label = project ? `Saved ${f.name}` : `Added ${f.name}`;
    const res = project ? await run(label, () => app.cmd.update('project', project.id, fields, label)) : await run(label, () => app.cmd.create('project', fields, label));
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };
  const used = project ? app.repo.list('allocation').filter(a => a.projectId === project.id).length : 0;
  const remove = async () => {
    if (!project || !await confirmDialog({ title: `Delete ${project.name}?`, confirm: 'Delete', danger: true, body: <p>{used ? `It is used by ${used} allocation${used === 1 ? '' : 's'}; they are deleted too.` : 'You can undo right after.'}</p> })) return;
    const changes = [
      ...app.repo.list('allocation').filter(a => a.projectId === project.id).map(a => ({ id: a.id, type: 'allocation' as const, next: 'delete' as const })),
      { id: project.id, type: 'project' as const, next: 'delete' as const },
    ];
    await run(`Deleted ${project.name}`, () => app.cmd.apply(`Deleted ${project.name}`, changes));
    onClose();
  };
  return (
    <Sheet title={project ? 'Project' : 'New project'} onClose={onClose}
      footer={<>{project && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="project-form" class="btn primary">Save</button></>}>
      <form id="project-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Name" value={f.name} set={v => set('name', v)} maxLength={120} autoFocus />
        <div class="row2">
          <Select label="Kind" value={f.kind} set={v => set('kind', v as ProjectKind)} options={kindOptions} />
          <Text label="Client (optional)" value={f.client} set={v => set('client', v)} maxLength={80} />
        </div>
        <div class="row2">
          <Text label="Code (optional)" value={f.code} set={v => set('code', v)} maxLength={40} />
          <Select label="Status" value={f.status} set={v => set('status', v as 'active' | 'closed')} options={[{ value: 'active', label: 'Active' }, { value: 'closed', label: 'Closed' }]} />
        </div>
        <div class="row2">
          <DateField label="Start (optional)" value={f.start} set={v => set('start', v)} />
          <DateField label="End (optional)" value={f.end} set={v => set('end', v)} />
        </div>
        <Text label="Other spellings (comma-separated)" hint="How it is written in Smartsheet, if different" value={f.aliases} set={v => set('aliases', v)} maxLength={400} />
      </form>
    </Sheet>
  );
}

/** `scenarioId`: the allocation belongs to that what-if scenario only. `replaces`: a real allocation changed in the
 *  scenario (the form starts from it; saving hides it in the scenario and adds the changed copy). */
export function AllocationForm({ allocation: given, memberId, layer, start, onClose, scenarioId, replaces }: { allocation?: Allocation; memberId?: string; layer?: AllocationLayer; start?: string; onClose: () => void; scenarioId?: string; replaces?: Allocation }) {
  const allocation = given ?? replaces;
  const inScenario = scenarioId ?? given?.scenarioId;
  const projects = app.repo.list('project').filter(p => p.status === 'active' || p.id === allocation?.projectId).sort((a, b) => a.name.localeCompare(b.name));
  const today = todayISO();
  const [f, set] = useForm({
    memberIds: allocation ? [allocation.memberId] : memberId ? [memberId] : [] as string[],
    projectId: allocation?.projectId ?? projects[0]?.id ?? '__new',
    newProject: '',
    start: allocation?.start ?? start ?? weekStartOf(today, settings().weekStart),
    end: allocation?.end ?? addDays(start ?? today, 90),
    unit: allocation?.hoursPerWeek !== undefined && allocation.percent === undefined ? 'hours' : 'percent',
    value: allocation ? (allocation.percent ?? allocation.hoursPerWeek) : 100,
    layer: (inScenario ? 'manual' : allocation?.layer ?? layer ?? 'manual') as AllocationLayer,
    confidence: allocation?.confidence ?? 'confirmed',
    role: allocation?.role ?? '',
    note: allocation?.note ?? '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const fromSmartsheet = allocation?.layer === 'smartsheet' && !inScenario;
  const save = async (e?: Event) => {
    e?.preventDefault();
    const n = f.memberIds.length;
    const label = inScenario ? (replaces ? 'Changed in the scenario' : given ? 'Saved in the scenario' : 'Added to the scenario')
      : allocation ? 'Saved allocation' : f.layer === 'plan' ? 'Added to my plan' : n > 1 ? `Added ${n} allocations` : 'Added allocation';
    const res = await run(label, async () => {
      let projectId = f.projectId;
      const changes = [];
      if (projectId === '__new') {
        if (!f.newProject.trim()) throw new Error('Name the new project.');
        projectId = ulid();
        changes.push({ id: projectId, type: 'project' as const, next: { name: f.newProject, kind: f.layer === 'plan' ? 'presales' : 'billable', status: 'active', aliases: [] } });
      }
      if (!f.memberIds.length) throw new Error('Pick who it is for.');
      // a new allocation can be for several people at once (one record each)
      for (const mid of f.memberIds) {
        const fields = {
          memberId: mid, projectId, start: f.start, end: f.end, layer: f.layer, confidence: f.confidence, role: f.role, note: f.note,
          percent: f.unit === 'percent' ? f.value : undefined, hoursPerWeek: f.unit === 'hours' ? f.value : undefined,
          batchId: inScenario ? undefined : allocation?.batchId, scenarioId: inScenario,
        };
        changes.push({ id: (given?.id) ?? (replaces ? ulid() : allocation?.id ?? ulid()), type: 'allocation' as const, next: fields });
      }
      if (replaces && scenarioId) {
        const sc = app.repo.find('scenario', scenarioId);
        if (sc) changes.push({ id: sc.id, type: 'scenario' as const, next: { name: sc.name, note: sc.note, status: sc.status, hiddenIds: [...new Set([...sc.hiddenIds, replaces.id])] } } as never);
      }
      return app.cmd.apply(label, changes);
    });
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!given) return;
    const allocation = given;
    await run('Deleted allocation', () => app.cmd.remove('allocation', allocation.id, 'Deleted allocation'));
    onClose();
  };
  return (
    <Sheet title={inScenario ? (replaces ? 'Change in the scenario' : given ? 'Scenario assignment' : 'Add to the scenario') : allocation ? 'Allocation' : f.layer === 'plan' ? 'Add to my plan' : 'Add allocation'} onClose={onClose}
      footer={<>{given && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="alloc-form" class="btn primary">Save</button></>}>
      <form id="alloc-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {fromSmartsheet && <p class="notice warn small" style={{ margin: 0 }}>From a Smartsheet import: the next import replaces changes made here.</p>}
        {inScenario && <p class="notice small" style={{ margin: 0 }}>Only in this scenario: your real plan does not change until you apply it.</p>}
        {!memberId && !allocation && <MemberPicker label="Who (one or more)" multi value={f.memberIds} set={v => set('memberIds', v)} list={members()} />}
        <Select label="Project" value={f.projectId} set={v => set('projectId', v)} options={[...projects.map(p => ({ value: p.id, label: p.name + (p.client ? ` (${p.client})` : '') })), { value: '__new', label: '+ New project…' }]} />
        {f.projectId === '__new' && <Text label="New project name" value={f.newProject} set={v => set('newProject', v)} maxLength={120} autoFocus />}
        <div class="row2">
          <DateField label="From" value={f.start} set={v => set('start', v ?? '')} />
          <DateField label="To" value={f.end} set={v => set('end', v ?? '')} />
        </div>
        <div class="row2">
          <NumberField label={f.unit === 'percent' ? '% of their time' : 'Hours per week'} value={f.value} set={v => set('value', v)} min={0} max={f.unit === 'percent' ? 300 : 120} step={f.unit === 'percent' ? 5 : 1} />
          <div class="field"><span class="label">In</span><Seg label="Unit" block value={f.unit} set={v => set('unit', v)} options={[{ value: 'percent', label: '%' }, { value: 'hours', label: 'Hours' }]} /></div>
        </div>
        {f.unit === 'hours' && f.value !== undefined && f.memberIds.length > 0 && (
          <ul class="hint basis" aria-label="As a % of their week">
            {f.memberIds.map(id => members().find(m => m.id === id)).filter(m => !!m).map(m => {
              const b = weekBasis(m!, settings());
              return <li key={m!.id}>{f.memberIds.length > 1 ? `${m!.shortName || m!.name}: ` : ''}{f.value} h = <strong>{Math.round((f.value! / b.hours) * 100)}%</strong> of {basisText(b)}</li>;
            })}
          </ul>
        )}
        {!fromSmartsheet && !inScenario && <div class="field"><span class="label">Kind</span><Seg label="Kind" block value={f.layer} set={v => set('layer', v as AllocationLayer)} options={[{ value: 'manual', label: 'Allocated' }, { value: 'plan', label: 'My plan / proposal' }]} />
          <span class="hint">{f.layer === 'plan' ? 'Your proposal: shown hatched, never counted as allocated, never overwritten by an import.' : 'Counts as allocated, like Smartsheet.'}</span></div>}
        {f.layer !== 'plan' && <Seg label="Confidence" block value={f.confidence} set={v => set('confidence', v as 'confirmed' | 'tentative')} options={[{ value: 'confirmed', label: 'Confirmed' }, { value: 'tentative', label: 'Tentative' }]} />}
        <Text label="Role (optional)" value={f.role} set={v => set('role', v)} maxLength={80} />
        <Area label="Note (optional)" rows={2} value={f.note} set={v => set('note', v)} maxLength={500} />
      </form>
    </Sheet>
  );
}

export function WorkloadForm({ memberId, weekStart, onClose }: { memberId: string; weekStart?: string; onClose: () => void }) {
  const s = settings();
  const ws0 = weekStart ?? addDays(weekStartOf(todayISO(), s.weekStart), -7);
  const cur = (ws: string) => app.repo.find('workload', workloadId(memberId, ws));
  const [ws, setWs] = useState(ws0);
  const w = cur(ws);
  const [f, set] = useForm({ actualHours: w?.actualHours, overtimeHours: w?.overtimeHours, load: w?.load as number | undefined, stress: w?.stress as number | undefined, note: w?.note ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weekStartOf(todayISO(), s.weekStart), -7 * i));
  const pickWeek = (v: string) => {
    setWs(v);
    const x = cur(v);
    set('actualHours', x?.actualHours); set('overtimeHours', x?.overtimeHours); set('load', x?.load); set('stress', x?.stress); set('note', x?.note ?? '');
  };
  const save = async (e?: Event) => {
    e?.preventDefault();
    const fields: Partial<Workload> = { memberId, weekStart: ws, actualHours: f.actualHours, overtimeHours: f.overtimeHours, load: f.load as Scale5 | undefined, stress: f.stress as Scale5 | undefined, note: f.note, source: w?.source ?? 'manual' };
    const res = await run('Workload saved', () => app.cmd.upsert('workload', workloadId(memberId, ws), fields, 'Workload saved'));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title="Actual workload" onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="wl-form" class="btn primary">Save</button></>}>
      <form id="wl-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Select label="Week" value={ws} set={pickWeek} options={weeks.map((x, i) => ({ value: x, label: `${i === 0 ? 'This week' : i === 1 ? 'Last week' : `${i} weeks ago`} (from ${x.slice(8)}/${x.slice(5, 7)})` }))} />
        <div class="row2">
          <NumberField label="Hours worked" value={f.actualHours} set={v => set('actualHours', v)} min={0} max={120} />
          <NumberField label="Of which overtime (optional)" value={f.overtimeHours} set={v => set('overtimeHours', v)} min={0} max={80} />
        </div>
        <Scale label="How full was their plate?" value={f.load} set={v => set('load', v)} hint={['light', 'too much']} />
        <Scale label="Stress" value={f.stress} set={v => set('stress', v)} hint={['calm', 'very high']} />
        <Area label="Note (optional)" rows={2} value={f.note} set={v => set('note', v)} maxLength={500} />
      </form>
    </Sheet>
  );
}
