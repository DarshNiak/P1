// Shared goal pieces: health chip, progress bar with the "expected" mark, goal row and the check-in sheet (GOL-03),
// used by the goals pages, the profile and the 1:1.
import { useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { HEALTH_LABELS, applyCheckIn, goalView, type GoalHealth, type GoalView } from '../../core/calc/goals';
import type { Goal, KeyResult, Scale5 } from '../../core/model/types';
import { growthCtx, shortName } from '../../app/data';
import { app, run } from '../../app/state';
import { Chip, type ChipKind } from '../../ui/bits';
import { Area, Check, Errors, NumberField } from '../../ui/form';
import { Scale } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';

export const HEALTH_KIND: Record<GoalHealth, ChipKind> = {
  draft: 'muted', 'not-started': 'muted', 'on-track': 'ok', 'at-risk': 'warn', 'off-track': 'risk', complete: 'accent',
  achieved: 'ok', missed: 'risk', dropped: 'muted',
};
const BAR_KIND: Partial<Record<GoalHealth, string>> = { 'on-track': 'ok', 'at-risk': 'warn', 'off-track': 'risk', achieved: 'ok', missed: 'risk' };

export function HealthChip({ h }: { h: GoalHealth }) { return <Chip kind={HEALTH_KIND[h]}>{HEALTH_LABELS[h]}</Chip>; }

export function GoalBar({ v, h }: { v: { progress: number; expected?: number }; h?: GoalHealth }) {
  return (
    <div class={`progress gbar ${h ? BAR_KIND[h] ?? '' : ''}`} role="img" aria-label={`${v.progress}% done${v.expected !== undefined ? `, ${v.expected}% expected by now` : ''}`}>
      <span style={{ width: `${v.progress}%` }} />
      {v.expected !== undefined && v.expected > 0 && v.expected < 100 && <i class="exp" style={{ left: `${v.expected}%` }} />}
    </div>
  );
}

export const krText = (k: KeyResult, value: number) =>
  k.unit === 'bool' ? (value >= 1 ? 'Done' : 'Not yet') : `${fmt(value)} of ${fmt(k.target)}${k.unit === '%' ? '%' : k.unit === 'hours' ? ' h' : k.unit === 'level' ? ' (level)' : ''}`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function GoalRow({ g, v, showWho, onCheckIn }: { g: Goal; v: GoalView; showWho?: boolean; onCheckIn?: (g: Goal) => void }) {
  const today = todayISO();
  const active = g.status === 'active';
  return (
    <li class="goal-row">
      <div class="top">
        <div class="grow">
          <a class="t" href={`#/goals/${g.id}`}>{g.title}</a>
          <div class="s">
            {showWho && <>{shortName(g.memberId)} · </>}
            {active ? `${v.progress}% · due ${formatDate(g.due, { year: false })}${v.daysLeft >= 0 ? ` (${relativeDays(g.due, today)})` : ''}` : g.closedOn ? `Closed ${formatDate(g.closedOn, { year: false })}` : `Due ${formatDate(g.due, { year: false })}`}
            {active && v.lastCheckIn && ` · checked in ${relativeDays(v.lastCheckIn, today)}`}
          </div>
        </div>
        <HealthChip h={v.health} />
        {onCheckIn && active && <button class="btn sm" aria-label={`Check in: ${g.title}`} onClick={() => onCheckIn(g)}>Check in</button>}
      </div>
      {active && <GoalBar v={v} h={v.health} />}
    </li>
  );
}

/** Check-in: new values for the typed-in key results, confidence 1–5 and a note. Auto key results are shown as they are. */
export function CheckInSheet({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved?: (g: Goal) => void }) {
  const today = todayISO();
  const v = goalView(goal, growthCtx(), today);
  const [vals, setVals] = useState<Record<string, number | undefined>>(Object.fromEntries(goal.keyResults.map(k => [k.id, k.auto ? undefined : k.current])));
  const [confidence, setConfidence] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const typed: Record<string, number> = {};
    for (const k of goal.keyResults) if (!k.auto && vals[k.id] !== undefined) typed[k.id] = vals[k.id]!;
    const values = { ...v.values, ...typed };
    const keyResults = applyCheckIn(goal, typed);
    const checkIns = [...goal.checkIns.filter(c => c.on !== today), { on: today, values, confidence: confidence as Scale5 | undefined, note: note.trim() || undefined }];
    const label = `Checked in: ${goal.title}`;
    const res = await run(label, () => app.cmd.update('goal', goal.id, { keyResults, checkIns }, label));
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };
  return (
    <Sheet title={`Check in: ${goal.title}`} onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="checkin-form" class="btn primary">Save check-in</button></>}>
      <form id="checkin-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <p class="muted small" style={{ margin: 0 }}>{shortName(goal.memberId)} · {v.progress}% done, {v.expected}% of the time gone.</p>
        {goal.keyResults.map(k => k.auto
          ? <div key={k.id} class="field"><span class="label">{k.metric}</span><span class="small">{krText(k, v.values[k.id])} <span class="faint">(from the data)</span></span></div>
          : k.unit === 'bool'
            ? <Check key={k.id} checked={(vals[k.id] ?? 0) >= 1} set={on => setVals({ ...vals, [k.id]: on ? 1 : 0 })}>{k.metric}</Check>
            : <NumberField key={k.id} label={k.metric} hint={`Started at ${fmt(k.baseline)}, target ${fmt(k.target)}`} value={vals[k.id]} step={k.unit === 'level' ? 1 : 0.5}
              min={k.unit === 'level' ? 0 : undefined} max={k.unit === 'level' ? 4 : undefined} set={x => setVals({ ...vals, [k.id]: x })} />)}
        <Scale label="Confidence they will make it" value={confidence} set={setConfidence} hint={['Unlikely', 'Sure']} />
        <Area label="Note (optional)" rows={2} value={note} set={setNote} maxLength={1000} placeholder="What helped, what blocks, what next" />
      </form>
    </Sheet>
  );
}
