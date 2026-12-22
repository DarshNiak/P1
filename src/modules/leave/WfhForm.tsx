// Change someone's work from home: swap a usual WFH day for another day (that week only), work from home for a
// while (temporary), or come to the office on a usual WFH day. Deleting a swap deletes both halves.
import { useState } from 'preact/hooks';
import { addDays, formatDate, todayISO, WEEKDAYS_LONG, weekday } from '../../core/dates';
import { ulid } from '../../core/ids';
import { weekStartOf } from '../../core/calc/people';
import { swapChanges, wfhOn } from '../../core/calc/wfh';
import type { WfhChange } from '../../core/model/types';
import { memberById, wfhChanges } from '../../app/data';
import { app, members, run, settings } from '../../app/state';
import { Area, DateField, Errors, Seg, Select } from '../../ui/form';
import { Sheet } from '../../ui/Sheet';

type Kind = 'swap' | 'temporary' | 'office';
const usualText = (days?: number[]) => (days?.length ? days.map(d => WEEKDAYS_LONG[d]).join(', ') : 'none set');

/** Another working day in the same week that is not a usual WFH day: the default day to swap to. */
function swapTarget(days: number[] | undefined, usual: string, weekStart: 0 | 1 | 6, working: number[]): string {
  const ws = weekStartOf(usual, weekStart);
  for (let i = 0; i < 7; i++) { const d = addDays(ws, i); if (d !== usual && working.includes(weekday(d)) && !days?.includes(weekday(d))) return d; }
  return usual;
}
/** The next date on or after `from` that is one of the person's usual WFH days. */
function nextUsual(days: number[] | undefined, from: string): string {
  if (!days?.length) return from;
  for (let i = 0; i < 14; i++) { const d = addDays(from, i); if (days.includes(weekday(d))) return d; }
  return from;
}

export function WfhForm({ memberId, change, onClose }: { memberId?: string; change?: WfhChange; onClose: () => void }) {
  const today = todayISO();
  const team = members();
  const [who, setWho] = useState(change?.memberId ?? memberId ?? (team.find(m => m.isMe) ?? team[0])?.id ?? '');
  const m = memberById(who);
  const pair = change?.swapId ? wfhChanges().filter(c => c.swapId === change.swapId) : change ? [change] : [];
  const st = settings();
  const defaults = (days?: number[]) => { const u = nextUsual(days, today); return { from: u, to: swapTarget(days, u, st.weekStart, st.workingDays) }; };
  const d0 = defaults(m?.wfhDays);
  const [kind, setKind] = useState<Kind>(change?.kind ?? (m?.wfhDays?.length ? 'swap' : 'temporary'));
  const [from, setFrom] = useState(pair.find(c => c.mode === 'office')?.start ?? change?.start ?? d0.from);
  const [to, setTo] = useState(pair.find(c => c.mode === 'home')?.start ?? (change?.kind === 'temporary' ? change.end : d0.to));
  const [note, setNote] = useState(change?.note ?? '');
  const [problems, setProblems] = useState<string[]>([]);
  const pickWho = (id: string) => {
    setWho(id);
    const days = memberById(id)?.wfhDays, d = defaults(days);
    setFrom(d.from); setTo(d.to); setKind(days?.length ? 'swap' : 'temporary');
  };

  const save = async (e: Event) => {
    e.preventDefault();
    const errs: string[] = [];
    if (!who) errs.push('Pick who.');
    if (kind === 'swap') {
      if (!from || !to) errs.push('Pick both days.');
      else if (from === to) errs.push('Pick a different day to work from home.');
      else if (weekStartOf(from, st.weekStart) !== weekStartOf(to, st.weekStart)) errs.push('A swap stays in the same week. For other changes use "Temporary" or "In the office".');
      else if (m && !wfhOn({ ...m }, from, wfhChanges().filter(c => !pair.includes(c))).home) errs.push(`${formatDate(from, { weekday: true, year: false })} is not a work-from-home day for ${m.shortName || m.name}.`);
    }
    if (kind === 'temporary' && (!from || !to || to < from)) errs.push('Pick the first and last day.');
    if (errs.length) { setProblems(errs); return; }
    const label = kind === 'swap' ? 'Swapped the WFH day' : kind === 'temporary' ? 'Temporary WFH saved' : 'In the office that day';
    const removeOld = pair.map(c => ({ id: c.id, type: 'wfh' as const, next: 'delete' as const }));
    const next = kind === 'swap' ? swapChanges(who, from, to, change?.swapId ?? ulid(), note)
      : kind === 'temporary' ? [{ memberId: who, start: from, end: to, mode: 'home' as const, kind: 'temporary' as const, note }]
        : [{ memberId: who, start: from, end: from, mode: 'office' as const, kind: 'office' as const, note }];
    const res = await run(label, () => app.cmd.apply(label, [...removeOld, ...next.map(n => ({ id: ulid(), type: 'wfh' as const, next: n }))]));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    await run('WFH change removed', () => app.cmd.apply('WFH change removed', pair.map(c => ({ id: c.id, type: 'wfh' as const, next: 'delete' as const }))));
    onClose();
  };

  return (
    <Sheet title={change ? 'Work from home change' : 'Change work from home'} onClose={onClose}
      footer={<>{change && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="wfh-form" class="btn primary">Save</button></>}>
      <form id="wfh-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        {!memberId && !change && <Select label="Who" value={who} set={pickWho} options={team.map(x => ({ value: x.id, label: x.isMe ? `${x.name} (me)` : x.name }))} />}
        <p class="muted small" style={{ margin: 0 }}>Usual WFH days{m ? ` of ${m.shortName || m.name}` : ''}: <b>{usualText(m?.wfhDays)}</b>. Change them in the person's profile (Edit).</p>
        <Seg label="Change" block value={kind} set={v => { const k = v as Kind; setKind(k); if (!change) { const d = defaults(m?.wfhDays); if (k === 'temporary') { setFrom(today); setTo(addDays(today, 4)); } else { setFrom(d.from); setTo(d.to); } } }} options={[{ value: 'swap', label: 'Swap a day' }, { value: 'temporary', label: 'Temporary' }, { value: 'office', label: 'In the office' }]} />
        {kind === 'swap' && <>
          <div class="row2">
            <DateField label="Instead of (usual WFH day)" value={from} set={v => setFrom(v ?? '')} />
            <DateField label="Work from home on" value={to} set={v => setTo(v ?? '')} />
          </div>
          <span class="hint">Only that week; the week after is as usual.</span>
        </>}
        {kind === 'temporary' && <>
          <div class="row2">
            <DateField label="From" value={from} set={v => setFrom(v ?? '')} />
            <DateField label="To" value={to} set={v => setTo(v ?? '')} />
          </div>
          <span class="hint">From home every working day in this stretch (e.g. a move, a family reason).</span>
        </>}
        {kind === 'office' && <DateField label="In the office on" value={from} set={v => setFrom(v ?? '')} />}
        <Area label="Note (optional)" rows={2} value={note} set={setNote} maxLength={300} />
      </form>
    </Sheet>
  );
}
