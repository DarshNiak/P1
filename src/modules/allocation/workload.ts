// The 1:1 pulse feeds actual workload (WRK-01): hours worked last week go to last week; how full the plate is
// and stress go to the week of the 1:1. Existing entries keep what the pulse does not say.
import { addDays } from '../../core/dates';
import { workloadId } from '../../core/calc/alloc';
import { weekStartOf } from '../../core/calc/people';
import type { Change } from '../../core/commands/commands';
import { stripBase as fieldsOf } from '../../core/commands/commands';
import type { OneOnOne } from '../../core/model/types';
import { app, settings } from '../../app/state';

export function workloadFromPulse(o: OneOnOne): Change[] {
  if (!o.withMemberId) return [];
  const memberId = o.withMemberId;
  const ws = weekStartOf(o.date, settings().weekStart);
  const out: Change[] = [];
  const put = (week: string, patch: Record<string, unknown>) => {
    const id = workloadId(memberId, week);
    const cur = app.repo.find('workload', id);
    out.push({ id, type: 'workload', next: { ...(cur ? fieldsOf(cur) : { memberId, weekStart: week, source: 'oneOnOne' }), ...patch } });
  };
  if (o.pulse.actualHours !== undefined) put(addDays(ws, -7), { actualHours: o.pulse.actualHours });
  const now: Record<string, unknown> = {};
  if (o.pulse.workload) now.load = o.pulse.workload;
  if (o.pulse.stress) now.stress = o.pulse.stress;
  if (Object.keys(now).length) put(ws, now);
  return out;
}
