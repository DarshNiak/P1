// Open points board (PRD OPN-02, OPN-03, OPN-06): For my manager · Team · My promises · All.
import { useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { agendaText } from '../../core/calc/lead';
import { isManagerPoint, isOpen, isPromise, managerIds, pointAge, pointFlag, sortPoints } from '../../core/calc/people';
import type { OpenPoint } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { allPoints, shortName } from '../../app/data';
import { go } from '../../app/router';
import { app, run, stakeholders } from '../../app/state';
import { Card, Empty } from '../../ui/bits';
import { Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { PointForm, type PointDefaults } from './PointForm';

export function ownerName(p: OpenPoint): string {
  if (p.owner.kind === 'me') return 'me';
  if (p.owner.kind === 'member') return shortName(p.owner.id);
  const id = p.owner.id;
  return app.repo.find('stakeholder', id)?.name ?? 'someone';
}

/** Tick a point done (or back to open). */
export function togglePoint(p: OpenPoint, extra: Partial<OpenPoint> = {}) {
  const done = isOpen(p);
  const label = done ? `Done: ${p.title}` : `Reopened: ${p.title}`;
  return run(label, () => app.cmd.update('openPoint', p.id, done ? { status: 'done', closedOn: todayISO(), ...extra } : { status: 'open', closedOn: undefined, ...extra }, label));
}

export function PointRow({ p, onOpen, showAbout = true }: { p: OpenPoint; onOpen: (p: OpenPoint) => void; showAbout?: boolean }) {
  const today = todayISO();
  const flag = pointFlag(p, today);
  const open = isOpen(p);
  return (
    <li class={`item ${open ? '' : 'done'}`}>
      <button class={`tickbox ${open ? '' : 'on'}`} role="checkbox" aria-checked={!open} aria-label={`${open ? 'Mark done' : 'Reopen'}: ${p.title}`} onClick={() => togglePoint(p)}>
        {!open && <Icon name="check" />}
      </button>
      <button class="grow" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => onOpen(p)}>
        <div class="t">{p.priority === 'high' && open && <span class="flag-overdue">! </span>}{p.title}</div>
        <div class="s">
          {ownerName(p)}
          {showAbout && p.memberIds.length > 0 && <> · about {p.memberIds.map(shortName).join(', ')}</>}
          {p.due && <> · <span class={flag === 'overdue' ? 'flag-overdue' : ''}>due {formatDate(p.due, { year: false })}</span></>}
          {open && <> · <span class={flag === 'old' ? 'flag-old' : ''}>{pointAge(p, today)} d</span></>}
          {p.status === 'waiting' && ' · waiting'}
        </div>
      </button>
    </li>
  );
}

type View = 'manager' | 'team' | 'promises' | 'all';
const VIEWS: { value: View; label: string }[] = [
  { value: 'manager', label: 'Manager' }, { value: 'team', label: 'Team' }, { value: 'promises', label: 'My promises' }, { value: 'all', label: 'All' },
];

export function PointsPage({ params }: { params: Record<string, string> }) {
  const [view, setView] = useState<View>('team');
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState<PointDefaults | null>(null);
  const opened = params.id ? app.repo.find('openPoint', params.id) : undefined;
  const [editing, setEditing] = useState<OpenPoint | null>(null);
  const mgr = managerIds(stakeholders());
  const inView = (p: OpenPoint) =>
    view === 'manager' ? isManagerPoint(p, mgr)
    : view === 'team' ? !isManagerPoint(p, mgr) && p.audience !== 'private'
    : view === 'promises' ? isPromise(p) : true;
  const all = allPoints().filter(inView);
  const open = all.filter(isOpen).sort(sortPoints);
  const closed = all.filter(p => !isOpen(p)).sort((a, b) => (b.closedOn ?? '').localeCompare(a.closedOn ?? ''));
  const title = VIEWS.find(v => v.value === view)!.label;
  const copy = () => copyText(agendaText(view === 'manager' ? 'For my manager:' : `${title}:`, open, p => (p.owner.kind === 'me' ? '' : ownerName(p))), 'Agenda copied');
  const defaults: PointDefaults = view === 'manager' ? { audience: 'manager' } : {};

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Open points</h1><p class="muted small">Promises kept build trust. Old points turn amber after 14 days.</p></div>
        <div class="actions">
          {open.length > 0 && <button class="btn" onClick={copy}><Icon name="copy" />Copy as agenda</button>}
          <button class="btn primary" onClick={() => setAdding(defaults)}><Icon name="plus" />Add point</button>
        </div>
      </div>
      <Seg label="View" block value={view} set={setView} options={VIEWS} />
      <Card>
        {open.length === 0
          ? <Empty icon="target" title="Nothing open here" action={<button class="btn" onClick={() => setAdding(defaults)}>Add point</button>}>
              {view === 'manager' ? 'Things to raise with, or wait for from, your manager.' : view === 'promises' ? 'Things you promised to someone in the team.' : 'Actions agreed in 1:1s and meetings.'}
            </Empty>
          : <ul class="list">{open.map(p => <PointRow key={p.id} p={p} onOpen={setEditing} />)}</ul>}
      </Card>
      {closed.length > 0 && (
        <div>
          <button class="btn ghost sm" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} done ({closed.length})</button>
          {showDone && <Card><ul class="list">{closed.slice(0, 50).map(p => <PointRow key={p.id} p={p} onOpen={setEditing} />)}</ul></Card>}
        </div>
      )}
      {adding && <PointForm defaults={adding} onClose={() => setAdding(null)} />}
      {(editing || opened) && <PointForm point={editing ?? opened} onClose={() => { setEditing(null); if (params.id) go('/points'); }} />}
    </div>
  );
}
