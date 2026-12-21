// Wins wall (WIN-03) and the Friday win check (WIN-04).
import { useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { weekStartOf, winsBetween } from '../../core/calc/people';
import { WIN_CATEGORY_LABELS, type Win } from '../../core/model/types';
import { isFull } from '../../app/prefs';
import { allWins, memberById, shortName } from '../../app/data';
import { go } from '../../app/router';
import { members, settings } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Select } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { ThanksButtons, WinForm, deleteWin } from './WinForm';

const SIZE_KIND = { small: 'muted', medium: 'info', big: 'accent' } as const;

export function WinRow({ w, showWho = true, onEdit }: { w: Win; showWho?: boolean; onEdit?: (w: Win) => void }) {
  const first = memberById(w.memberIds[0]);
  return (
    <li class="item">
      {showWho && first && <Avatar name={first.name} colour={first.colour} size="sm" />}
      <div class="grow">
        <div class="t">{w.title}</div>
        <div class="s">
          {showWho && <>{w.memberIds.map(shortName).join(', ')} · </>}{formatDate(w.date, { year: false })} · {WIN_CATEGORY_LABELS[w.category]}
          {w.sharedWithMember && ' · thanked'}
        </div>
        {w.detail && isFull() && <div class="s">{w.detail}</div>}
        {!w.sharedWithMember && <ThanksButtons win={w} />}
      </div>
      {w.size !== 'small' && <Chip kind={SIZE_KIND[w.size]}>{w.size}</Chip>}
      {onEdit && <button class="icon-btn" aria-label={`Edit win: ${w.title}`} onClick={() => onEdit(w)}><Icon name="edit" /></button>}
      {onEdit && <button class="icon-btn" aria-label={`Delete win: ${w.title}`} onClick={() => deleteWin(w)}><Icon name="trash" /></button>}
    </li>
  );
}

export function WinsPage({ params }: { params: Record<string, string> }) {
  const [adding, setAdding] = useState<string[] | null>(params.memberId ? [params.memberId] : null);
  const [editing, setEditing] = useState<Win | null>(null);
  const [who, setWho] = useState('');
  const [period, setPeriod] = useState('90');
  const today = todayISO();
  const from = period === 'all' ? '0000' : new Date(Date.now() - Number(period) * 86_400_000).toISOString().slice(0, 10);
  const list = allWins().filter(w => (!who || w.memberIds.includes(who)) && w.date >= from);
  const close = () => { setAdding(null); if (params.memberId) go('/wins'); };
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Wins</h1><p class="muted small">Small achievements, noticed and shared.</p></div>
        <div class="actions">
          <a class="btn" href="#/wins/friday">Friday check</a>
          <button class="btn primary" onClick={() => setAdding([])}><Icon name="plus" />Log a win</button>
        </div>
      </div>
      <div class="row2">
        <Select label="Who" value={who} set={setWho} options={[{ value: '', label: 'Everyone' }, ...members().map(m => ({ value: m.id, label: m.name }))]} />
        <Select label="Period" value={period} set={setPeriod} options={[{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'all', label: 'All time' }]} />
      </div>
      <Card>
        {list.length === 0
          ? <Empty icon="star" title="No wins here yet" action={<button class="btn primary" onClick={() => setAdding([])}>Log a win</button>}>Finished an exercise, helped a colleague, asked a good question in a call: small counts.</Empty>
          : <ul class="list">{list.map(w => <WinRow key={w.id} w={w} onEdit={setEditing} />)}</ul>}
      </Card>
      {list.length > 0 && <p class="faint xs">{list.length} win{list.length === 1 ? '' : 's'} · newest {relativeDays(list[0].date, today)}</p>}
      {adding && <WinForm memberIds={adding} onClose={close} />}
      {editing && <WinForm win={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function FridayCheck() {
  const [adding, setAdding] = useState<string | null>(null);
  const today = todayISO();
  const ws = weekStartOf(today, settings().weekStart);
  const week = winsBetween(allWins(), ws, today);
  const team = members();
  const without = team.filter(m => !week.some(w => w.memberIds.includes(m.id)));
  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>Friday win check</h1><p class="muted small">Look for one small win for each person this week (since {formatDate(ws, { weekday: true, year: false })}).</p></div></div>
      <Card title={without.length ? `${without.length} without a win this week` : 'Everyone has a win this week'}>
        {without.length === 0 ? <p class="muted">Well done. Consider thanking each of them.</p> : (
          <ul class="list">
            {without.map(m => (
              <li key={m.id}>
                <button class="row" style={{ width: '100%', background: 'none', border: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }} onClick={() => setAdding(m.id)}>
                  <Avatar name={m.name} colour={m.colour} />
                  <div class="grow"><div class="t">{m.name}</div><div class="s">Tap to log a win</div></div>
                  <Icon name="plus" class="chev" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {week.length > 0 && <Card title="This week's wins"><ul class="list">{week.map(w => <WinRow key={w.id} w={w} />)}</ul></Card>}
      <p class="faint small">Ideas: finished a learning step, helped someone, asked a good question, kept a promise, fixed something small, shared knowledge.</p>
      {adding && <WinForm memberIds={[adding]} onClose={() => setAdding(null)} />}
    </div>
  );
}

