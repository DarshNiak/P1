// Search (PRD CAP-03): one box over members, stakeholders, points, wins, notes and 1:1 notes. All local.
import { useState } from 'preact/hooks';
import { formatDate } from '../../core/dates';
import { allNotes, allOneOnOnes, allPoints, allWins, shortName } from '../../app/data';
import { app } from '../../app/state';
import { Card, Empty } from '../../ui/bits';
import { Text } from '../../ui/form';

export interface Hit { kind: string; title: string; sub: string; href: string }

function norm(s: string) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

export function search(q: string): Hit[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hit = (...fields: (string | undefined)[]) => { const t = norm(fields.filter(Boolean).join(' ')); return words.every(w => t.includes(w)); };
  const out: Hit[] = [];
  for (const m of app.repo.list('member')) if (hit(m.name, m.shortName, m.role, m.aliases.join(' '), m.tags.join(' '), m.location)) out.push({ kind: 'Member', title: m.name, sub: m.role ?? '', href: `#/member/${m.id}` });
  for (const s of app.repo.list('stakeholder')) if (hit(s.name, s.role)) out.push({ kind: 'Stakeholder', title: s.name, sub: s.role ?? '', href: '#/stakeholders' });
  for (const p of allPoints()) if (hit(p.title, p.detail, p.resolution, p.memberIds.map(shortName).join(' '))) out.push({ kind: 'Point', title: p.title, sub: `${p.status}${p.memberIds.length ? ' · ' + p.memberIds.map(shortName).join(', ') : ''}`, href: `#/points/${p.id}` });
  for (const w of allWins()) if (hit(w.title, w.detail, w.memberIds.map(shortName).join(' '))) out.push({ kind: 'Win', title: w.title, sub: `${w.memberIds.map(shortName).join(', ')} · ${formatDate(w.date, { year: false })}`, href: w.memberIds[0] ? `#/member/${w.memberIds[0]}` : '#/wins' });
  for (const n of allNotes()) if (hit(n.text, n.memberIds.map(shortName).join(' '))) out.push({ kind: 'Note', title: n.text.split('\n')[0].slice(0, 120), sub: `${n.memberIds.map(shortName).join(', ')} · ${formatDate(n.date, { year: false })}`, href: n.memberIds[0] ? `#/member/${n.memberIds[0]}` : '#/today' });
  for (const r of app.repo.list('report')) if (hit(r.snapshot.periodLabel, r.snapshot.year?.name, r.narrative.headline, r.narrative.highlights.join(' '))) out.push({ kind: 'Report', title: `${r.kind === 'yearInReview' ? 'Year in review' : r.kind === 'weekly' ? 'Weekly report' : 'Monthly report'} · ${r.snapshot.year?.name ?? r.snapshot.periodLabel}`, sub: r.status, href: `#/reports/${r.id}` });
  for (const o of app.repo.list('opportunity')) if (hit(o.name, o.client, o.log.map(l => l.text).join(' '))) out.push({ kind: 'Opportunity', title: o.name, sub: `${o.status}${o.client ? ' · ' + o.client : ''}`, href: `#/pipeline/${o.id}` });
  for (const e of app.repo.list('teamEvent')) if (hit(e.title, e.topic, e.notes, e.kind)) out.push({ kind: 'Team event', title: e.title, sub: `${e.kind} · ${formatDate(e.date, { year: false })}`, href: '#/events' });
  for (const o of app.repo.list('objective')) if (hit(o.code, o.title, o.why)) out.push({ kind: 'Objective', title: `${o.code ? o.code + ' · ' : ''}${o.title}`, sub: String(o.year), href: '#/plan' });
  for (const o of allOneOnOnes()) if (o.withMemberId && hit(o.notes, o.summary, shortName(o.withMemberId))) out.push({ kind: '1:1', title: `1:1 with ${shortName(o.withMemberId)}`, sub: `${formatDate(o.date, { year: false })}${o.summary ? ' · ' + o.summary : ''}`, href: `#/one-on-one/${o.id}` });
  return out.slice(0, 100);
}

export function SearchPage() {
  const [q, setQ] = useState('');
  const hits = search(q);
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Search</h1></div></div>
      <Text label="Search everything" type="search" value={q} set={setQ} autoFocus placeholder="Name, point, win, note…" />
      {q.trim() && (
        <Card>
          {hits.length === 0 ? <Empty icon="search" title="Nothing found" /> : (
            <ul class="list">
              {hits.map((h, i) => (
                <li key={i}><a class="row" href={h.href}>
                  <div class="grow"><div class="t">{h.title}</div><div class="s"><span class="faint">{h.kind}</span>{h.sub ? ` · ${h.sub}` : ''}</div></div>
                </a></li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
