// Readiness checklist (PIP-03): score 0–100, tick items by hand; some tick themselves from the data.
import { useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { readiness, type Readiness } from '../../core/calc/pipeline';
import { type Member, type ReadinessItemId } from '../../core/model/types';
import { staffingCtx } from '../../app/data';
import { app, run } from '../../app/state';
import { Card, Chip } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { AskManagerSheet } from './forms';

export const scoreKind = (s: number) => (s >= 70 ? 'ok' : s >= 40 ? 'warn' : 'risk') as 'ok' | 'warn' | 'risk';
export const ScoreChip = ({ r }: { r: Readiness }) => <Chip kind={scoreKind(r.score)}>Readiness {r.score}</Chip>;

export function toggleReadiness(m: Member, id: ReadinessItemId, done: boolean) {
  const today = todayISO();
  const next = { ...(m.readiness ?? {}), [id]: done ? { done: true, on: today } : { done: false } };
  const label = `${m.shortName || m.name}: ${done ? 'ticked' : 'unticked'} readiness item`;
  return run(label, () => app.cmd.update('member', m.id, { readiness: next }, label));
}

export function ReadinessList({ m, r }: { m: Member; r: Readiness }) {
  return (
    <ul class="readiness-list" aria-label={`Readiness of ${m.name}`}>
      {r.lines.map(l => (
        <li key={l.id}>
          <label class={`check ${l.done ? 'done' : ''}`}>
            <input type="checkbox" checked={l.done} disabled={l.auto} onChange={e => toggleReadiness(m, l.id, (e.target as HTMLInputElement).checked)} />
            <span class="grow">{l.label}{(l.hint || l.on) && <span class="faint xs"> · {l.auto ? 'from the data: ' : ''}{l.hint ?? ''}{l.on && !l.hint ? formatDate(l.on, { year: false }) : ''}</span>}</span>
            <span class="faint xs">{l.points}/{l.weight}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** Profile / 1:1 card: score, the checklist and "Ask my manager". */
export function MemberReadiness({ m, compact }: { m: Member; compact?: boolean }) {
  const [ask, setAsk] = useState(false);
  const [open, setOpen] = useState(!compact);
  if (m.isMe) return null;
  const r = readiness(m, todayISO(), staffingCtx());
  return (
    <Card title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Readiness <ScoreChip r={r} /></span>}
      action={<button class="btn sm" onClick={() => setAsk(true)}><Icon name="send" />Ask my manager</button>}>
      <div class={`progress ${r.score >= 70 ? 'ok' : r.score >= 40 ? 'warn' : 'risk'}`} role="progressbar" aria-label="Readiness score" aria-valuenow={r.score} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${r.score}%` }} /></div>
      {open ? <ReadinessList m={m} r={r} /> : (
        <p class="muted small" style={{ margin: '8px 0 0' }}>
          {r.missing.length ? <>Next: {r.missing.slice(0, 2).map(x => x.label.toLowerCase()).join(' · ')}. </> : 'All done. '}
          <button class="plain link" onClick={() => setOpen(true)}>Checklist</button>
        </p>
      )}
      {ask && <AskManagerSheet member={m} onClose={() => setAsk(false)} />}
    </Card>
  );
}
