// The one-pager itself (REP-02/03/04/08): the same markup on screen, in print (A4 portrait) and as the base of the email copy.
import type { ReportKind, ReportKpi, ReportNarrative, ReportSnapshot, ReportStaffRow } from '../../core/model/types';
import { REPORT_KIND_LABELS } from '../../core/model/types';

export interface PageProps { kind: ReportKind; snap: ReportSnapshot; n: ReportNarrative; showLoad?: boolean }

/** Single-series line, drawn in the accent colour; the value is printed next to it, so the line only shows the shape. */
export function Spark({ values, labels, label }: { values: number[]; labels?: string[]; label: string }) {
  if (values.length < 2) return null;
  const w = 96, h = 26, pad = 3;
  const max = Math.max(...values), min = Math.min(0, ...values);
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (values.length - 1);
  const y = (v: number) => h - pad - ((v - min) / (max - min || 1)) * (h - 2 * pad);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg class="spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`${label}, last ${values.length} months: ${values.join(', ')}`}>
      <polyline points={pts} fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      {values.map((v, i) => (
        <circle cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 3 : 6} fill={i === values.length - 1 ? 'currentColor' : 'transparent'}>
          <title>{`${labels?.[i] ?? ''} ${v}`.trim()}</title>
        </circle>
      ))}
    </svg>
  );
}

export const deltaText = (k: ReportKpi) => k.delta === undefined ? '' : k.delta === 0 ? 'same as last month' : `${k.delta > 0 ? '+' : '−'}${Math.abs(k.delta)}${k.unit === '%' ? ' pts' : ''} vs last month`;

function Kpis({ list }: { list: ReportKpi[] }) {
  return (
    <div class="rp-kpis">
      {list.map(k => (
        <div class="rp-kpi" key={k.label}>
          <div class="rp-kpi-l">{k.label}</div>
          <div class="rp-kpi-v">{k.value}</div>
          {k.sub && <div class="rp-kpi-s">{k.sub}</div>}
          {k.delta !== undefined && <div class="rp-kpi-s">{deltaText(k)}</div>}
          {k.spark && <Spark values={k.spark} label={k.label} />}
        </div>
      ))}
    </div>
  );
}

function Lines({ title, list, empty, ordered }: { title: string; list: string[]; empty?: string; ordered?: boolean }) {
  if (!list.length && !empty) return null;
  const L = ordered ? 'ol' : 'ul';
  return (
    <section class="rp-sec">
      <h3>{title}</h3>
      {list.length ? <L>{list.map((x, i) => <li key={i}>{x}</li>)}</L> : <p class="rp-empty">{empty}</p>}
    </section>
  );
}

export const statusText = (r: ReportStaffRow) => r.status === 'bench'
  ? `bench${r.benchWeeks ? ` ${r.benchWeeks} wk` : ''}${r.readiness !== undefined ? ` · readiness ${r.readiness}` : ''}`
  : r.status;

function Staffing({ rows, showLoad, compact }: { rows: ReportStaffRow[]; showLoad?: boolean; compact?: boolean }) {
  if (!rows.length) return <p class="rp-empty">No allocation entered yet.</p>;
  return (
    <table class="rp-table">
      <thead><tr><th>Person</th>{!compact && <th>Project(s)</th>}<th class="num">Alloc.</th><th>Status</th>{showLoad && <th>Load</th>}</tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.memberId}>
            <td>{r.name}</td>
            {!compact && <td>{r.projects.length ? r.projects.map(p => `${p.name}${r.projects.length > 1 ? ` ${p.pct}%` : ''}`).join(', ') : '—'}</td>}
            <td class="num">{r.pct}%</td>
            <td><span class={`rp-status ${r.status.replace(' ', '-')}`}>{statusText(r)}</span></td>
            {showLoad && <td>{r.load ?? '—'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RisksAsks({ n }: { n: ReportNarrative }) {
  return <Lines title="Risks & asks" list={[...n.risks, ...n.asks.map(a => `Ask: ${a}`)]} empty="Nothing to raise." />;
}

export function ReportPage({ kind, snap, n, showLoad }: PageProps) {
  const L = snap.learning;
  return (
    <article class={`report-page rp-${kind}`} aria-label={REPORT_KIND_LABELS[kind]}>
      <header class="rp-head">
        <div>
          <div class="rp-kind">{kind === 'yearInReview' ? `Year in review · ${snap.year?.name ?? ''}` : `${snap.team} · ${REPORT_KIND_LABELS[kind]}`}</div>
          <h2 class="rp-period">{snap.periodLabel}</h2>
        </div>
        {snap.preparedBy && <div class="rp-by">Prepared by {snap.preparedBy}</div>}
      </header>
      {n.headline && <p class="rp-headline">{n.headline}</p>}
      <Kpis list={snap.kpis} />

      {kind === 'weekly' && <>
        <Lines title="Highlights" list={n.highlights} empty="No wins marked for the report this week." />
        <section class="rp-sec"><h3>Staffing</h3><Staffing rows={snap.staffing} showLoad={showLoad} /></section>
        <section class="rp-sec">
          <h3>Learning</h3>
          <p>{L.hours} h logged · {L.itemsDone} item{L.itemsDone === 1 ? '' : 's'} completed{L.certs.length ? ` · certified: ${L.certs.join('; ')}` : ''}</p>
        </section>
        <RisksAsks n={n} />
        <Lines title="Next week focus" list={n.nextFocus} ordered />
      </>}

      {kind === 'monthly' && <>
        <Lines title="Highlights of the month" list={n.highlights} empty="No wins marked for the report this month." />
        <div class="rp-cols">
          {snap.goals && (
            <section class="rp-sec">
              <h3>Goals progress</h3>
              {snap.goals.some(g => g.onTrack + g.atRisk + g.offTrack) ? (
                <table class="rp-table">
                  <thead><tr><th>Person</th><th class="num" title="On track">On</th><th class="num" title="At risk">Risk</th><th class="num" title="Off track">Off</th><th>Key goal</th></tr></thead>
                  <tbody>{snap.goals.map(g => <tr key={g.name}><td>{g.name}</td><td class="num">{g.onTrack}</td><td class="num">{g.atRisk}</td><td class="num">{g.offTrack}</td><td>{g.key ?? '—'}</td></tr>)}</tbody>
                </table>
              ) : <p class="rp-empty">No active goals.</p>}
            </section>
          )}
          <section class="rp-sec">
            <h3>Staffing & pipeline</h3>
            <Staffing rows={snap.staffing} showLoad={showLoad} compact />
            {snap.pipeline && <>
              <p class="rp-inline">Bench, last 6 months: <Spark values={snap.pipeline.benchTrend} labels={snap.pipeline.benchLabels} label="People on bench" /> {snap.pipeline.benchTrend[0]} in {snap.pipeline.benchLabels[0]}, {snap.pipeline.benchTrend.at(-1)} now</p>
              <p>{snap.pipeline.byStatus.length ? `Opportunities: ${snap.pipeline.byStatus.map(s => `${s.count} ${s.status.toLowerCase()}`).join(', ')}` : 'No opportunities in play.'}
                {snap.pipeline.expected ? ` · expected placements ${snap.pipeline.expected}` : ''}</p>
            </>}
          </section>
        </div>
        <div class="rp-cols">
          <section class="rp-sec">
            <h3>Skills & learning</h3>
            <p>{L.hours} h logged · {L.itemsDone} item{L.itemsDone === 1 ? '' : 's'} completed</p>
            {L.certs.length > 0 && <p>Certified: {L.certs.join('; ')}</p>}
            {L.levelMoves.length > 0 && <ul>{L.levelMoves.slice(0, 5).map(x => <li key={x}>{x}</li>)}</ul>}
          </section>
          {snap.people && (
            <section class="rp-sec">
              <h3>People next month</h3>
              <p>{snap.people.leave.length ? `Leave: ${snap.people.leave.join('; ')}` : 'No leave planned.'}</p>
              {snap.people.coverage.length > 0 && <ul>{snap.people.coverage.map(x => <li key={x}>{x}</li>)}</ul>}
            </section>
          )}
        </div>
        <RisksAsks n={n} />
        <Lines title="Next month focus" list={n.nextFocus} ordered />
      </>}

      {kind === 'yearInReview' && snap.year && <>
        <Lines title="Highlights" list={n.highlights} />
        <div class="rp-cols">
          <Lines title={`Wins (${snap.year.wins.length})`} list={snap.year.wins.slice(0, 12)} empty="No wins logged in this period." />
          <section class="rp-sec">
            <h3>Goals</h3>
            {snap.year.goalsAchieved.length ? <><p>Achieved:</p><ul>{snap.year.goalsAchieved.map(x => <li key={x}>{x}</li>)}</ul></> : <p class="rp-empty">No goal achieved in this period.</p>}
            {snap.year.goalsActive.length > 0 && <><p>Working on:</p><ul>{snap.year.goalsActive.map(x => <li key={x}>{x}</li>)}</ul></>}
          </section>
        </div>
        <div class="rp-cols">
          <Lines title="Skills grown" list={snap.year.skills} empty="No skill level moves recorded." />
          <section class="rp-sec">
            <h3>Learning</h3>
            <p>{snap.year.learningHours} h logged{snap.year.certs.length ? ` · certified: ${snap.year.certs.join('; ')}` : ''}</p>
            {snap.year.itemsDone.length > 0 && <ul>{snap.year.itemsDone.slice(0, 8).map(x => <li key={x}>{x}</li>)}</ul>}
          </section>
        </div>
        <Lines title="Projects" list={snap.year.projects} empty="No confirmed project allocation in this period." />
      </>}
      <footer class="rp-foot">Team Compass · generated {new Date(snap.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</footer>
    </article>
  );
}
