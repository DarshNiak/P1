// Pipeline & staffing (PRD §6.12): opportunities, bench board (PIP-04), demand vs supply (PIP-06).
import { useState } from 'preact/hooks';
import { daysBetween, formatDate, relativeDays, todayISO } from '../../core/dates';
import { dataFrom } from '../../core/calc/alloc';
import { benchBoard, demandSupply, isOpenOpp, needCandidates, pipelineOrder } from '../../core/calc/pipeline';
import { OPPORTUNITY_STATUS_LABELS, type Member, type Opportunity } from '../../core/model/types';
import { allocCtx, allOpportunities, allSkills, importBatches, memberById, shortName, staffingCtx } from '../../app/data';
import { go } from '../../app/router';
import { app, members } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Seg } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { AskManagerSheet, ManagerLogSheet, OpportunityForm } from './forms';
import { ScoreChip } from './Readiness';

type Tab = 'opps' | 'bench' | 'demand';
const TAB_PATH: Record<Tab, string> = { opps: '/pipeline', bench: '/pipeline/bench', demand: '/pipeline/demand' };

export const statusKind = (o: Opportunity) => (o.status === 'lost' ? 'muted' : o.status === 'started' ? 'ok' : o.status === 'confirmed' || o.status === 'staffing' ? 'info' : o.status === 'likely' ? 'accent' : 'muted') as 'muted' | 'ok' | 'info' | 'accent';

export function OppRow({ o, today }: { o: Opportunity; today: string }) {
  const followDue = o.followUpOn && o.followUpOn <= today && isOpenOpp(o);
  const people = o.roles.reduce((s, r) => s + r.count, 0);
  return (
    <li>
      <a class="row" href={`#/pipeline/${o.id}`}>
        <div class="grow">
          <div class="t">{o.name}{o.client ? <span class="muted"> · {o.client}</span> : null}</div>
          <div class="s">
            {o.expectedStart ? `starts ${formatDate(o.expectedStart, { year: false })}` : 'start unknown'}
            {o.weeks ? ` · ${o.weeks} wk` : ''}
            {people ? ` · ${people} ${people === 1 ? 'person' : 'people'}` : ''}
            {o.candidateIds.length ? ` · ${o.candidateIds.map(shortName).join(', ')}` : people && isOpenOpp(o) ? ' · no candidate' : ''}
          </div>
          <div class="chips">
            <Chip kind={statusKind(o)}>{OPPORTUNITY_STATUS_LABELS[o.status]}</Chip>
            {isOpenOpp(o) && <Chip>{o.probability}%</Chip>}
            {followDue && <Chip kind="warn">follow up {relativeDays(o.followUpOn!, today)}</Chip>}
          </div>
        </div>
        <Icon name="chevron-right" class="chev" />
      </a>
    </li>
  );
}

export function PipelinePage({ params }: { params: Record<string, string> }) {
  const path = location.hash.slice(1);
  const tab: Tab = path.startsWith('/pipeline/bench') || path.startsWith('/pipeline/ask') ? 'bench' : path.startsWith('/pipeline/demand') ? 'demand' : 'opps';
  const [sheet, setSheet] = useState<'new' | 'log' | null>(path === '/pipeline/new' ? 'new' : path === '/pipeline/log' ? 'log' : null);
  const [showClosed, setShowClosed] = useState(false);
  const today = todayISO();
  const opps = allOpportunities();
  const open = opps.filter(isOpenOpp);
  const ask = params.member ? memberById(params.member) : undefined;
  const close = () => { setSheet(null); if (path === '/pipeline/new' || path === '/pipeline/log') go('/pipeline'); };

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Pipeline</h1><p class="muted small">Upcoming work, who could do it, and who needs a project.</p></div>
        <div class="actions">
          <button class="btn" onClick={() => setSheet('log')}><Icon name="note" />Manager log</button>
          <button class="btn primary" onClick={() => setSheet('new')}><Icon name="plus" />Opportunity</button>
        </div>
      </div>
      <Seg label="View" value={tab} set={t => go(TAB_PATH[t])} options={[
        { value: 'opps', label: `Opportunities (${open.length})` }, { value: 'bench', label: 'Bench' }, { value: 'demand', label: 'Demand vs supply' },
      ]} />
      {tab === 'opps' && <Opportunities opps={opps} today={today} showClosed={showClosed} setShowClosed={setShowClosed} onNew={() => setSheet('new')} onLog={() => setSheet('log')} />}
      {tab === 'bench' && <BenchBoard today={today} />}
      {tab === 'demand' && <Demand />}
      {sheet === 'new' && <OpportunityForm onClose={close} onSaved={o => go(`/pipeline/${o.id}`)} />}
      {sheet === 'log' && <ManagerLogSheet onClose={close} />}
      {ask && <AskManagerSheet member={ask} onClose={() => go('/pipeline/bench')} />}
    </div>
  );
}

function Opportunities({ opps, today, showClosed, setShowClosed, onNew, onLog }: { opps: Opportunity[]; today: string; showClosed: boolean; setShowClosed: (v: boolean) => void; onNew: () => void; onLog: () => void }) {
  if (!opps.length) return (
    <Card><Empty icon="briefcase" title="No opportunities yet" action={<div class="actions"><button class="btn primary" onClick={onNew}><Icon name="plus" />Opportunity</button><button class="btn" onClick={onLog}>Manager log</button></div>}>
      Whenever your manager or staffing mentions upcoming work, log it here: who, when, which skills. Then propose your people.
    </Empty></Card>
  );
  const ordered = pipelineOrder(opps, today);
  const open = ordered.filter(isOpenOpp);
  const closed = ordered.filter(o => !isOpenOpp(o));
  const noCand = needCandidates(opps, today);
  const follow = open.filter(o => o.followUpOn && o.followUpOn <= today);
  const expected = open.reduce((s, o) => s + (o.probability / 100) * o.roles.reduce((n, r) => n + r.count, 0), 0);
  return (
    <>
      <div class="stats card card-pad">
        <div><div class="n">{open.length}</div><div class="l">open</div></div>
        <div><div class="n">{Math.round(expected * 10) / 10}</div><div class="l">expected placements</div></div>
        <div><div class="n">{noCand.length}</div><div class="l">starting soon, no candidate</div></div>
        <div><div class="n">{follow.length}</div><div class="l">follow-ups due</div></div>
      </div>
      <Card title="Open" pad={false}>
        {open.length ? <ul class="list">{open.map(o => <OppRow key={o.id} o={o} today={today} />)}</ul> : <p class="muted small card-pad">Nothing open.</p>}
      </Card>
      {closed.length > 0 && (
        <Card title={`Started and lost (${closed.length})`} action={<button class="btn sm ghost" onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Hide' : 'Show'}</button>} pad={false}>
          {showClosed && <ul class="list">{closed.map(o => <OppRow key={o.id} o={o} today={today} />)}</ul>}
        </Card>
      )}
    </>
  );
}

export function BenchBoard({ today }: { today: string }) {
  const [ask, setAsk] = useState<{ m: Member; o?: Opportunity } | null>(null);
  const alloc = allocCtx();
  const from = dataFrom(alloc, importBatches().filter(b => !b.undoneAt).map(b => b.window.from));
  const rows = benchBoard(members(), today, alloc, from, allOpportunities(), staffingCtx());
  if (!rows.length) return <Card><Empty icon="users" title="Nobody on the bench">Everyone is at least {20}% allocated this week{alloc.allocations.length ? '' : ' (or no allocation entered yet: see Allocation)'}.</Empty></Card>;
  return (
    <>
      {rows.map(r => {
        const n = r.member.shortName || r.member.name;
        const raisedDays = r.raised ? daysBetween(r.raised, today) : undefined;
        return (
          <Card key={r.member.id} title={<span class="name" style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar name={r.member.name} colour={r.member.colour} size="sm" />{r.member.name}</span>}
            action={<button class="btn sm primary" onClick={() => setAsk({ m: r.member })}><Icon name="send" />Ask my manager</button>}>
            <div class="chips" style={{ marginBottom: 8 }}>
              {r.weeks === null ? <Chip>no allocation entered</Chip> : <Chip kind={r.weeks >= 4 ? 'risk' : 'bench'}>bench {r.weeks} wk</Chip>}
              <ScoreChip r={r.readiness} />
              <Chip kind={raisedDays !== undefined && raisedDays <= 14 ? 'ok' : 'warn'}>{raisedDays === undefined ? 'not raised yet' : `raised ${raisedDays === 0 ? 'today' : `${raisedDays} d ago`}`}</Chip>
            </div>
            {r.readiness.missing.length > 0 && <p class="small" style={{ margin: '0 0 6px' }}><span class="muted">To get ready:</span> {r.readiness.missing.slice(0, 3).map(x => x.label).join(' · ')}</p>}
            {r.opportunities.length ? (
              <ul class="list">
                {r.opportunities.map(x => (
                  <li key={x.opp.id} class="item">
                    <div class="grow"><a href={`#/pipeline/${x.opp.id}`} class="t">{x.opp.name}</a>
                      <div class="s">{x.candidate ? 'candidate · ' : ''}{x.opp.roles.length ? `fit ${x.fit}%` : 'no roles yet'}{x.opp.expectedStart ? ` · starts ${formatDate(x.opp.expectedStart, { year: false })}` : ''}</div></div>
                    <button class="btn sm" onClick={() => setAsk({ m: r.member, o: x.opp })} aria-label={`Ask my manager about ${x.opp.name} for ${n}`}>Ask about it</button>
                  </li>
                ))}
              </ul>
            ) : <p class="faint small" style={{ margin: 0 }}>No matching opportunity yet. <a href={`#/member/${r.member.id}`}>Profile</a> · <a href={`#/learning/member/${r.member.id}`}>Learning</a></p>}
          </Card>
        );
      })}
      {ask && <AskManagerSheet member={ask.m} opp={ask.o} onClose={() => setAsk(null)} />}
    </>
  );
}

function Demand() {
  const skills = allSkills();
  const lines = demandSupply(allOpportunities(), skills, members(), staffingCtx().growth.assessments);
  if (!lines.length) return <Card><Empty icon="chart" title="No demand yet">Add needed roles with skills to your opportunities to see where to invest learning.</Empty></Card>;
  const max = Math.max(1, ...lines.map(l => Math.max(l.demand, l.supply)));
  return (
    <Card title="Skills asked by open opportunities">
      <p class="faint xs" style={{ margin: '0 0 8px' }}>Demand = people needed × probability. Supply = people at Independent (3) or above. Short first.</p>
      <table class="match-table">
        <thead><tr><th>Skill</th><th>Demand</th><th>Supply</th><th aria-label="Bars" /><th /></tr></thead>
        <tbody>
          {lines.map(l => (
            <tr key={l.skill.id}>
              <td><strong>{l.skill.name}</strong><div class="faint xs">{l.opportunities.map(o => o.name).join(', ')}</div></td>
              <td>{l.demand}</td>
              <td>{l.supply}</td>
              <td style={{ width: '30%' }}><div class="demand-bar" aria-hidden="true"><span class="d" style={{ width: `${(l.demand / max) * 50}%` }} /><span class="s" style={{ width: `${(l.supply / max) * 50}%` }} /></div></td>
              <td>{l.gap > 0 ? <Chip kind={l.likely >= 2 && l.supply < 2 ? 'risk' : 'warn'}>short {l.gap}</Chip> : <Chip kind="ok">covered</Chip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="small" style={{ margin: '10px 0 0' }}><a href="#/skills">Skills matrix</a> · <a href="#/learning">Plan learning</a></p>
    </Card>
  );
}

export const oppTitle = (p: Record<string, string>) => app.repo.find('opportunity', p.id)?.name ?? 'Opportunity';
