// The Projects card of a 1:1: one row per project the person is allocated to (now or starting in two weeks), with
// their share and dates, what was said last time, how it is going (on track / some concerns / at risk) and a note.
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatDate } from '../../core/dates';
import { allocationPct } from '../../core/calc/alloc';
import { oneOnOneProjects, setProjectCheck, type OneOnOneProject } from '../../core/calc/oneonone-projects';
import { PROJECT_HEALTH_LABELS, type Member, type OneOnOne, type ProjectCheck, type ProjectHealth } from '../../core/model/types';
import { allOneOnOnes, projectName, realAllocations } from '../../app/data';
import { app, settings } from '../../app/state';
import { Card, Chip, type ChipKind } from '../../ui/bits';
import { Seg } from '../../ui/form';
import { toast } from '../../ui/toast';

export const HEALTH_CHIP: Record<ProjectHealth, ChipKind> = { good: 'ok', concern: 'warn', risk: 'risk' };
const d = (s: string) => formatDate(s, { year: false });

async function save(id: string, projectId: string, patch: Partial<ProjectCheck>) {
  const cur = app.repo.find('oneOnOne', id);
  if (!cur || cur.status !== 'draft') return;
  try { await app.cmd.update('oneOnOne', id, { projects: setProjectCheck(cur.projects, projectId, patch) }, 'Saved 1:1', { undoable: false }); }
  catch (e) { toast(e instanceof Error ? e.message : String(e), { kind: 'error' }); }
}

function share(p: OneOnOneProject, m: Member): string {
  const s = settings();
  const pct = p.current.reduce((t, a) => t + allocationPct(a, m, s), 0);
  const role = [...new Set(p.current.map(a => a.role).filter(Boolean))].join(', ');
  const tent = p.current.every(a => a.confidence === 'tentative') ? ' · tentative' : '';
  const when = p.startsLater ? `starts ${d(p.start)}` : `until ${d(p.end)}`;
  return [pct ? `${Math.round(pct)}%` : '', role, when].filter(Boolean).join(' · ') + tent;
}

function Row({ o, p, m, flushers }: { o: OneOnOne; p: OneOnOneProject; m: Member; flushers: Map<string, () => Promise<void>> }) {
  const check = o.projects?.find(x => x.projectId === p.projectId);
  const name = projectName(p.projectId);
  const [note, setNote] = useState(check?.note ?? '');
  const saved = useRef(check?.note ?? '');
  const noteRef = useRef(note);
  noteRef.current = note;
  const flush = async () => { if (noteRef.current !== saved.current) { saved.current = noteRef.current; await save(o.id, p.projectId, { note: noteRef.current.trim() || undefined }); } };
  useEffect(() => {
    flushers.set(p.projectId, flush);
    return () => { flushers.delete(p.projectId); void flush(); };
  }, []);
  useEffect(() => {
    if (note === saved.current) return;
    const t = setTimeout(() => void flush(), 1500);
    return () => clearTimeout(t);
  }, [note]);
  const last = p.last?.check;
  return (
    <li class="proj-check">
      <div class="actions" style={{ alignItems: 'baseline' }}>
        <div class="grow"><div class="t">{name}</div><div class="s">{share(p, m)}</div></div>
        {check?.health && <Chip kind={HEALTH_CHIP[check.health]}>{PROJECT_HEALTH_LABELS[check.health]}</Chip>}
      </div>
      {last && <div class="faint small">Last 1:1 ({d(p.last!.date)}): {last.health ? PROJECT_HEALTH_LABELS[last.health] : ''}{last.health && last.note ? ' · ' : ''}{last.note}</div>}
      <Seg label={`How is ${name} going`} value={check?.health ?? ('' as ProjectHealth)} set={h => void save(o.id, p.projectId, { health: check?.health === h ? undefined : h })}
        options={(['good', 'concern', 'risk'] as const).map(h => ({ value: h, label: PROJECT_HEALTH_LABELS[h] }))} />
      <textarea class="textarea" rows={2} aria-label={`Notes on ${name}`} placeholder="Workload, blockers, client, what they learn…" value={note} maxLength={4000}
        onInput={e => setNote((e.target as HTMLTextAreaElement).value)} onBlur={() => void flush()} />
    </li>
  );
}

export function ProjectsCard({ o, m, flushers }: { o: OneOnOne; m: Member; flushers: Map<string, () => Promise<void>> }) {
  const list = oneOnOneProjects(m.id, o.date, realAllocations(), allOneOnOnes(), o.id);
  // a project checked in this 1:1 that has since left the plan stays visible
  const extra = (o.projects ?? []).filter(c => !list.some(p => p.projectId === c.projectId));
  return (
    <Card title="Projects" action={<a class="btn sm ghost" href={`#/allocation/member/${m.id}`}>Allocation</a>}>
      {list.length === 0 && extra.length === 0 ? <p class="muted small" style={{ margin: 0 }}>No project allocated now or in the next 2 weeks.</p> : (
        <ul class="list stack" style={{ gap: '14px' }}>
          {list.map(p => <Row key={p.projectId} o={o} p={p} m={m} flushers={flushers} />)}
          {extra.map(c => <li key={c.projectId} class="proj-check"><div class="t">{projectName(c.projectId)}</div><div class="s">{c.health ? PROJECT_HEALTH_LABELS[c.health] : ''}{c.health && c.note ? ' · ' : ''}{c.note}</div></li>)}
        </ul>
      )}
    </Card>
  );
}

/** Read-only, for a finished 1:1. */
export function ProjectsDone({ o }: { o: OneOnOne }) {
  if (!o.projects?.length) return null;
  return (
    <Card title="Projects">
      <ul class="list stack" style={{ gap: '10px' }}>{o.projects.map(c => (
        <li key={c.projectId}>
          <div class="actions" style={{ alignItems: 'baseline' }}><span class="t grow">{projectName(c.projectId)}</span>{c.health && <Chip kind={HEALTH_CHIP[c.health]}>{PROJECT_HEALTH_LABELS[c.health]}</Chip>}</div>
          {c.note && <div class="small" style={{ whiteSpace: 'pre-wrap' }}>{c.note}</div>}
        </li>
      ))}</ul>
    </Card>
  );
}
