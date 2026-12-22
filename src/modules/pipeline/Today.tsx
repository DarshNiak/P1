// Today card: pipeline follow-ups due and opportunities starting soon (only when there is something to do).
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { isOpenOpp, needCandidates } from '../../core/calc/pipeline';
import { allOpportunities } from '../../app/data';
import { Card } from '../../ui/bits';

export function PipelineToday() {
  const today = todayISO();
  const opps = allOpportunities().filter(isOpenOpp);
  const follow = opps.filter(o => o.followUpOn && o.followUpOn <= today);
  const noCand = needCandidates(opps, today);
  if (!follow.length && !noCand.length) return null;
  return (
    <Card title="Pipeline" action={<a class="btn sm ghost" href="#/pipeline">Open</a>} pad={false}>
      <ul class="list">
        {follow.map(o => <li key={o.id}><a class="row" href={`#/pipeline/${o.id}`}><div class="grow"><div class="t">Follow up: {o.name}</div><div class="s">due {relativeDays(o.followUpOn!, today)}</div></div></a></li>)}
        {noCand.filter(o => !follow.includes(o)).map(o => <li key={o.id}><a class="row" href={`#/pipeline/${o.id}`}><div class="grow"><div class="t">Propose candidates: {o.name}</div><div class="s">starts {formatDate(o.expectedStart!, { year: false })}</div></div></a></li>)}
      </ul>
    </Card>
  );
}
