// Output of a report (REP-06): copy for email (HTML with inline styles + plain text fallback), share, print.
import type { ReportKind, ReportNarrative, ReportSnapshot } from '../../core/model/types';
import { REPORT_KIND_LABELS } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { toast } from '../../ui/toast';
import { deltaText, statusText } from './ReportPage';

// Email clients ignore style sheets, so the copy carries its styles inline.
const INLINE: [string, string][] = [
  ['.report-page', 'font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1f2328;max-width:720px;line-height:1.4'],
  ['.rp-head', 'border-bottom:2px solid #1f2328;padding-bottom:6px;margin-bottom:10px'],
  ['.rp-kind', 'font-size:12px;color:#57606a;text-transform:uppercase;letter-spacing:.04em'],
  ['.rp-period', 'font-size:20px;margin:2px 0'],
  ['.rp-by', 'font-size:12px;color:#57606a'],
  ['.rp-headline', 'font-size:15px;font-weight:600;margin:8px 0'],
  ['.rp-kpi', 'display:inline-block;vertical-align:top;width:160px;border:1px solid #d0d7de;border-radius:6px;padding:8px;margin:0 6px 6px 0'],
  ['.rp-kpi-l', 'font-size:12px;color:#57606a'],
  ['.rp-kpi-v', 'font-size:22px;font-weight:700'],
  ['.rp-kpi-s', 'font-size:12px;color:#57606a'],
  ['h3', 'font-size:14px;margin:14px 0 4px;text-transform:uppercase;letter-spacing:.03em;color:#57606a'],
  ['table', 'border-collapse:collapse;width:100%;font-size:13px'],
  ['th', 'text-align:left;border-bottom:1px solid #d0d7de;padding:3px 6px;color:#57606a;font-weight:600'],
  ['td', 'border-bottom:1px solid #eaeef2;padding:3px 6px'],
  ['.num', 'text-align:right'],
  ['ul,ol', 'margin:2px 0 2px 18px;padding:0'],
  ['p', 'margin:3px 0'],
  ['.rp-empty', 'color:#57606a'],
  ['.rp-foot', 'font-size:11px;color:#8c959f;margin-top:12px'],
];

export function emailHtml(page: HTMLElement): string {
  const c = page.cloneNode(true) as HTMLElement;
  // sparklines do not survive email; the numbers next to them stay
  c.querySelectorAll('svg').forEach(s => s.remove());
  for (const [sel, css] of INLINE) {
    if (c.matches(sel)) c.setAttribute('style', css);
    c.querySelectorAll<HTMLElement>(sel).forEach(e => e.setAttribute('style', `${e.getAttribute('style') ?? ''};${css}`));
  }
  c.querySelectorAll('[class]').forEach(e => e.removeAttribute('class'));
  return c.outerHTML;
}

const bullet = (list: string[]) => list.map(x => `• ${x}`).join('\n');
export function plainText(kind: ReportKind, s: ReportSnapshot, n: ReportNarrative, showLoad?: boolean): string {
  const out: string[] = [];
  out.push(kind === 'yearInReview' ? `Year in review · ${s.year?.name ?? ''}` : `${s.team} · ${REPORT_KIND_LABELS[kind]}`, s.periodLabel);
  if (s.preparedBy) out.push(`Prepared by ${s.preparedBy}`);
  if (n.headline) out.push('', n.headline);
  out.push('', s.kpis.map(k => `${k.label}: ${k.value}${k.sub ? ` (${k.sub})` : ''}${k.delta !== undefined ? ` (${deltaText(k)})` : ''}`).join('\n'));
  const sec = (title: string, body: string) => { if (body.trim()) out.push('', title.toUpperCase(), body); };
  if (kind === 'yearInReview' && s.year) {
    sec('Highlights', bullet(n.highlights));
    sec('Wins', bullet(s.year.wins));
    sec('Goals achieved', bullet(s.year.goalsAchieved));
    sec('Working on', bullet(s.year.goalsActive));
    sec('Skills grown', bullet(s.year.skills));
    sec('Learning', [`${s.year.learningHours} h logged`, ...s.year.certs.map(c => `Certified: ${c}`), ...s.year.itemsDone].join('\n'));
    sec('Projects', bullet(s.year.projects));
    return out.join('\n');
  }
  sec(kind === 'weekly' ? 'Highlights' : 'Highlights of the month', bullet(n.highlights));
  if (s.goals) sec('Goals progress', s.goals.map(g => `${g.name}: ${g.onTrack} on track, ${g.atRisk} at risk, ${g.offTrack} off track${g.key ? ` · ${g.key}` : ''}`).join('\n'));
  sec(kind === 'weekly' ? 'Staffing' : 'Staffing & pipeline', [
    ...s.staffing.map(r => `${r.name}: ${r.projects.map(p => p.name).join(', ') || '—'} ${r.pct}% · ${statusText(r)}${showLoad && r.load ? ` · load ${r.load}` : ''}`),
    ...(s.pipeline ? [`Bench, last 6 months: ${s.pipeline.benchLabels.map((l, i) => `${l} ${s.pipeline!.benchTrend[i]}`).join(', ')}`, s.pipeline.byStatus.length ? `Opportunities: ${s.pipeline.byStatus.map(x => `${x.count} ${x.status.toLowerCase()}`).join(', ')}${s.pipeline.expected ? ` · expected placements ${s.pipeline.expected}` : ''}` : ''] : []),
  ].filter(Boolean).join('\n'));
  const L = s.learning;
  sec(kind === 'weekly' ? 'Learning' : 'Skills & learning', [`${L.hours} h logged · ${L.itemsDone} items completed`, ...L.certs.map(c => `Certified: ${c}`), ...L.levelMoves].join('\n'));
  if (s.people) sec('People next month', [s.people.leave.length ? `Leave: ${s.people.leave.join('; ')}` : 'No leave planned.', ...s.people.coverage].join('\n'));
  sec('Risks & asks', bullet([...n.risks, ...n.asks.map(a => `Ask: ${a}`)]) || 'Nothing to raise.');
  sec(kind === 'weekly' ? 'Next week focus' : 'Next month focus', n.nextFocus.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  return out.join('\n');
}

export async function copyForEmail(page: HTMLElement, text: string): Promise<void> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([emailHtml(page)], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
      toast('Copied with formatting. Paste it into an Outlook or Gmail message.');
      return;
    }
  } catch { /* fall back to plain text */ }
  await copyText(text, 'Copied as text');
}

/** Share sheet on phones: the report as an HTML file when files can be shared, else as text. */
export async function shareReport(page: HTMLElement, text: string, title: string): Promise<void> {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title></head><body>${emailHtml(page)}</body></html>`;
  const file = new File([html], `${title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-')}.html`, { type: 'text/html' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ title, files: [file] }); return; }
    if (typeof navigator.share === 'function') { await navigator.share({ title, text }); return; }
  } catch (e) { if ((e as Error).name === 'AbortError') return; }
  await copyText(text, 'Sharing is not available here, so the report was copied');
}
