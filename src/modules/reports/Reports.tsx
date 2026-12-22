// Reports (PRD §6.18): list, generate, edit the story, save as a frozen snapshot, print / copy / share.
import { useMemo, useRef, useState } from 'preact/hooks';
import { addDays, formatDate, todayISO } from '../../core/dates';
import { activeNudges } from '../../core/calc/nudges';
import { weekStartOf } from '../../core/calc/people';
import {
  MAX_LINES, addMonths, monthEnd, monthLabel, monthStart, monthlySnapshot, startNarrative, weekLabel, weeklySnapshot, yearSnapshot,
} from '../../core/calc/report';
import { REPORT_KIND_LABELS, type Report, type ReportKind, type ReportNarrative, type ReportSnapshot } from '../../core/model/types';
import { memberById, teamData } from '../../app/data';
import { go } from '../../app/router';
import { app, members, run, settings } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Check, DateField, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { copyForEmail, plainText, shareReport } from './output';
import { ReportPage } from './ReportPage';

export const allReports = (): Report[] => app.repo.list('report').slice().sort((a, b) => b.periodStart.localeCompare(a.periodStart) || a.kind.localeCompare(b.kind));
const reportName = (r: Pick<Report, 'kind' | 'snapshot' | 'memberId'>) => r.kind === 'yearInReview' ? `Year in review · ${r.snapshot.year?.name ?? memberById(r.memberId ?? '')?.name ?? ''}` : `${REPORT_KIND_LABELS[r.kind]} · ${r.snapshot.periodLabel}`;
export const reportTitle = (p: Record<string, string>) => { const r = app.repo.find('report', p.id); return r ? reportName(r) : 'Report'; };

// ---------------- list
export function ReportsPage() {
  const list = allReports();
  const today = todayISO();
  const ws = weekStartOf(today, settings().weekStart);
  const thisWeek = list.find(r => r.kind === 'weekly' && r.periodStart === ws);
  const thisMonth = list.find(r => r.kind === 'monthly' && r.periodStart === monthStart(today));
  const [year, setYear] = useState(false);
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Reports</h1><p class="muted small">Weekly and monthly one-pagers for your manager, and a year in review per person.</p></div>
      </div>
      <div class="grid2">
        <Card title="Weekly report">
          <p class="muted small">{weekLabel(ws)} · due Friday 16:00</p>
          {thisWeek ? <a class="btn" href={`#/reports/${thisWeek.id}`}>Open this week's report</a> : <a class="btn primary" href="#/reports/new/weekly"><Icon name="file" /> Generate weekly report</a>}
        </Card>
        <Card title="Monthly report">
          <p class="muted small">{monthLabel(today)} · due on the last working day</p>
          {thisMonth ? <a class="btn" href={`#/reports/${thisMonth.id}`}>Open this month's report</a> : <a class="btn primary" href="#/reports/new/monthly"><Icon name="chart" /> Generate monthly report</a>}
        </Card>
      </div>
      <Card title="Year in review" action={!year && <button class="btn sm" onClick={() => setYear(true)}>Make one</button>}>
        {year ? <YearPick onDone={() => setYear(false)} /> : <p class="muted small">A one-page summary for one person over any dates: wins, goals, skills grown, learning and projects. Useful at appraisal time.</p>}
      </Card>
      <Card title={`Saved reports${list.length ? ` (${list.length})` : ''}`} pad={!list.length}>
        {list.length === 0 ? <Empty icon="file" title="No reports yet">Generate the weekly report on Friday. The numbers are filled in from your data; you add the story.</Empty> : (
          <ul class="list">
            {list.map(r => (
              <li key={r.id}>
                <a class="row" href={`#/reports/${r.id}`}>
                  <div class="grow">
                    <div class="t">{reportName(r)}</div>
                    <div class="chips">
                      {r.status === 'final' ? <Chip kind="ok">final</Chip> : <Chip kind="warn">draft</Chip>}
                      {r.sentOn ? <Chip kind="info">sent {formatDate(r.sentOn, { year: false })}</Chip> : r.status === 'final' && r.kind !== 'yearInReview' ? <Chip>not sent</Chip> : null}
                    </div>
                  </div>
                  <Icon name="file" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function YearPick({ onDone }: { onDone: () => void }) {
  const today = todayISO();
  const [who, setWho] = useState(members()[0]?.id ?? '');
  const [from, setFrom] = useState<string | undefined>(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState<string | undefined>(today);
  if (!members().length) return <p class="muted small">Add your team first.</p>;
  return (
    <form class="form" onSubmit={e => { e.preventDefault(); if (who && from && to) { onDone(); go(`/reports/new/year/${who}/${from}/${to}`); } }}>
      <div class="field"><label class="label" for="yr-who">Person</label>
        <select id="yr-who" value={who} onChange={e => setWho((e.target as HTMLSelectElement).value)}>{members().map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      </div>
      <div class="row2">
        <DateField label="From" value={from} set={setFrom} />
        <DateField label="To" value={to} set={setTo} />
      </div>
      <div class="chips">
        <button type="button" class="btn sm ghost" onClick={() => { setFrom(addDays(today, -365)); setTo(today); }}>Last 12 months</button>
        <button type="button" class="btn sm ghost" onClick={() => { setFrom(`${Number(today.slice(0, 4)) - 1}-01-01`); setTo(`${Number(today.slice(0, 4)) - 1}-12-31`); }}>Last year</button>
      </div>
      <div class="actions"><button type="button" class="btn" onClick={onDone}>Cancel</button><button class="btn primary" disabled={!from || !to || from > to}>Make year in review</button></div>
    </form>
  );
}

// ---------------- generate
interface Spec { kind: ReportKind; start: string; end: string; memberId?: string }
function specFrom(params: Record<string, string>, path: string): Spec | null {
  const today = todayISO();
  if (path.includes('/weekly')) { const s = weekStartOf(params.date ?? today, settings().weekStart); return { kind: 'weekly', start: s, end: addDays(s, 6) }; }
  if (path.includes('/monthly')) { const s = monthStart(params.date ?? today); return { kind: 'monthly', start: s, end: monthEnd(s) }; }
  if (params.member && memberById(params.member)) return { kind: 'yearInReview', memberId: params.member, start: params.from ?? `${today.slice(0, 4)}-01-01`, end: params.to ?? today };
  return null;
}
function snapshotFor(spec: Spec, showLoad: boolean): ReportSnapshot {
  const td = teamData();
  const opts = { showLoad, nudges: activeNudges(td) };
  if (spec.kind === 'weekly') return weeklySnapshot(td, spec.start, opts);
  if (spec.kind === 'monthly') return monthlySnapshot(td, spec.start, opts);
  return yearSnapshot(td, memberById(spec.memberId!)!, spec.start, spec.end);
}

export function NewReport({ params }: { params: Record<string, string> }) {
  const path = location.hash;
  const spec = specFrom(params, path);
  if (!spec) return <div class="page"><Empty icon="file" title="Report not found" /></div>;
  const existing = allReports().find(r => r.kind === spec.kind && r.periodStart === spec.start && (spec.kind !== 'yearInReview' || (r.memberId === spec.memberId && r.periodEnd === spec.end)));
  const step = (n: number) => spec.kind === 'weekly' ? `/reports/new/weekly/${addDays(spec.start, 7 * n)}` : `/reports/new/monthly/${addMonths(spec.start, n)}`;
  return (
    <>
      {spec.kind !== 'yearInReview' && (
        <div class="actions page-tools no-print">
          <button class="btn sm ghost" onClick={() => go(step(-1))}>‹ {spec.kind === 'weekly' ? 'Previous week' : 'Previous month'}</button>
          <button class="btn sm ghost" onClick={() => go(step(1))}>{spec.kind === 'weekly' ? 'Next week' : 'Next month'} ›</button>
        </div>
      )}
      {existing && <div class="notice no-print">There is already a {REPORT_KIND_LABELS[spec.kind].toLowerCase()} for this period. <a href={`#/reports/${existing.id}`}>Open it</a></div>}
      <Editor key={`${spec.kind}${spec.start}${spec.end}${spec.memberId ?? ''}`} spec={spec} />
    </>
  );
}

export function ReportView({ params }: { params: Record<string, string> }) {
  const r = app.repo.find('report', params.id);
  if (!r) return <div class="page"><Empty icon="file" title="Report not found">It may have been deleted.</Empty></div>;
  return <Editor key={r.id} spec={{ kind: r.kind, start: r.periodStart, end: r.periodEnd, memberId: r.memberId }} report={r} />;
}

// ---------------- the editor
function LinesEdit({ label, list, set, max = MAX_LINES, suggest, placeholder }: { label: string; list: string[]; set: (l: string[]) => void; max?: number; suggest: string[]; placeholder: string }) {
  const unused = suggest.filter(s => !list.includes(s));
  return (
    <fieldset class="lines-edit">
      <legend>{label} <span class="faint">{list.length}/{max}</span></legend>
      {list.map((x, i) => (
        <div class="line" key={i}>
          <input class="input" aria-label={`${label} ${i + 1}`} value={x} maxLength={300} onInput={e => { const n = list.slice(); n[i] = (e.target as HTMLInputElement).value; set(n); }} />
          <button type="button" class="btn sm ghost icon" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => set(list.filter((_, j) => j !== i))}><Icon name="x" /></button>
        </div>
      ))}
      {list.length < max && <button type="button" class="btn sm ghost" onClick={() => set([...list, ''])}><Icon name="plus" /> {placeholder}</button>}
      {list.length < max && unused.length > 0 && (
        <div class="toggle-chips suggest">{unused.slice(0, 4).map(s => <button type="button" key={s} title="Add" onClick={() => set([...list, s].slice(0, max))}>+ {s}</button>)}</div>
      )}
    </fieldset>
  );
}

const clean = (n: ReportNarrative): ReportNarrative => ({ headline: n.headline?.trim() || undefined, highlights: n.highlights.map(x => x.trim()).filter(Boolean), risks: n.risks.map(x => x.trim()).filter(Boolean), asks: n.asks.map(x => x.trim()).filter(Boolean), nextFocus: n.nextFocus.map(x => x.trim()).filter(Boolean) });

function Editor({ spec, report }: { spec: Spec; report?: Report }) {
  const [showLoad, setShowLoad] = useState(report?.showLoad ?? false);
  const [snap, setSnap] = useState<ReportSnapshot>(() => report?.snapshot ?? snapshotFor(spec, false));
  const [n, setN] = useState<ReportNarrative>(() => report?.narrative ?? (spec.kind === 'yearInReview' ? { highlights: snapshotFor(spec, false).suggest.highlights, risks: [], asks: [], nextFocus: [] } : startNarrative(snap)));
  const [busy, setBusy] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const final = report?.status === 'final';
  const dirty = useMemo(() => !report || JSON.stringify(clean(n)) !== JSON.stringify(clean(report.narrative)) || !!report.showLoad !== showLoad || snap !== report.snapshot, [n, report, showLoad, snap]);
  const upd = (k: keyof ReportNarrative, v: string[]) => setN({ ...n, [k]: v });
  const title = reportName({ kind: spec.kind, snapshot: snap, memberId: spec.memberId });

  const save = async (status: 'draft' | 'final' = report?.status ?? 'draft') => {
    if (busy) return report;
    setBusy(true);
    const fields: Partial<Report> = { kind: spec.kind, periodStart: spec.start, periodEnd: spec.end, memberId: spec.memberId, snapshot: snap, narrative: clean(n), status, sentOn: report?.sentOn, showLoad };
    const label = status === 'final' && !final ? 'Saved as final' : report ? 'Saved report' : 'Saved report as draft';
    const res = report ? await run(label, () => app.cmd.update('report', report.id, fields, label)) : await run(label, () => app.cmd.create('report', fields, label));
    setBusy(false);
    if (res.ok && !report) go(`/reports/${res.value.id}`);
    return res.ok ? res.value : undefined;
  };
  const refresh = (load = showLoad) => { const s = snapshotFor(spec, load); setSnap(s); };
  const markSent = async () => {
    const r = report?.status === 'final' ? report : await save('final');
    if (!r) return;
    await run('Marked as sent', () => app.cmd.update('report', r.id, { sentOn: todayISO() }, 'Marked as sent'));
  };
  const remove = async () => {
    if (!report || !await confirmDialog({ title: 'Delete this report?', confirm: 'Delete', danger: true, body: <p>You can undo right after.</p> })) return;
    await run('Deleted report', () => app.cmd.remove('report', report.id, 'Deleted report'));
    go('/reports');
  };
  const page = () => pageRef.current?.querySelector<HTMLElement>('.report-page');
  const text = () => plainText(spec.kind, snap, clean(n), showLoad);

  return (
    <div class="page report-editor">
      <div class="report-actions no-print">
        <button class="btn" onClick={() => window.print()}><Icon name="printer" /> Print / PDF</button>
        <button class="btn" onClick={() => page() && copyForEmail(page()!, text())}><Icon name="copy" /> Copy for email</button>
        <button class="btn" onClick={() => page() && shareReport(page()!, text(), title)}><Icon name="share" /> Share</button>
        <span class="spacer" />
        {report?.sentOn ? <Chip kind="info">sent {formatDate(report.sentOn, { year: false })}</Chip> : spec.kind !== 'yearInReview' && <button class="btn" onClick={markSent} disabled={busy}><Icon name="send" /> Mark as sent</button>}
      </div>

      {!final && (
        <Card title={report ? 'Draft: edit the story' : 'Add the story'}>
          <p class="muted small">The numbers come from your data. Keep it to one page: at most {MAX_LINES} lines each. Saving as final freezes numbers and text.</p>
          <div class="form">
            <Text label="Headline (optional)" value={n.headline ?? ''} set={v => setN({ ...n, headline: v })} maxLength={200} placeholder={spec.kind === 'yearInReview' ? 'e.g. A strong first year on CAP' : 'e.g. Two people placed, CAP training on track'} />
            <LinesEdit label="Highlights" list={n.highlights} set={v => upd('highlights', v)} max={spec.kind === 'yearInReview' ? 10 : MAX_LINES} suggest={snap.suggest.highlights} placeholder="Highlight" />
            {spec.kind !== 'yearInReview' && <>
              <LinesEdit label="Risks" list={n.risks} set={v => upd('risks', v)} suggest={snap.suggest.risks} placeholder="Risk" />
              <LinesEdit label="Asks" list={n.asks} set={v => upd('asks', v)} suggest={snap.suggest.asks} placeholder="Ask" />
              <LinesEdit label={spec.kind === 'weekly' ? 'Next week focus' : 'Next month focus'} list={n.nextFocus} set={v => upd('nextFocus', v)} suggest={snap.suggest.nextFocus} placeholder="Focus" />
              <Check checked={showLoad} set={v => { setShowLoad(v); refresh(v); }}>Show workload as load bands (light / normal / high). Stress scores and personal notes are never in a report.</Check>
            </>}
            <p class="faint small">Tip: tick "Show under Risks & asks in the report" on an open point, or "Include in the weekly report" on a win, and it is suggested here.</p>
          </div>
          <div class="actions">
            {report && <button class="btn ghost danger" onClick={remove}>Delete</button>}
            <button class="btn ghost" onClick={() => refresh()} title="Take the latest numbers from your data">Refresh numbers</button>
            <span class="spacer" />
            <button class="btn" onClick={() => save('draft')} disabled={busy || !dirty}>Save draft</button>
            <button class="btn primary" onClick={() => save('final')} disabled={busy}>Save as final</button>
          </div>
        </Card>
      )}
      {final && (
        <div class="notice no-print">
          Final, saved {formatDate(report!.updatedAt.slice(0, 10), { year: false })}: these numbers stay as they were.
          <span class="spacer" />
          <button class="btn sm ghost danger" onClick={remove}>Delete</button>
        </div>
      )}

      <div ref={pageRef} class="report-wrap">
        <ReportPage kind={spec.kind} snap={snap} n={clean(n)} showLoad={showLoad} />
      </div>
    </div>
  );
}
