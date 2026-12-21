// Today (PRD §6.15). In M0: greeting, a "get set up" checklist, the team at a glance and the backup reminder.
// M1 adds nudges, the agenda and lead habits; every module can add cards through `todayCards` in its manifest.
import { formatDate, partOfDay, todayISO } from '../../core/dates';
import { trackLabel } from '../../core/model/types';
import { isFull, setSetupFolded, setupFolded } from '../../app/prefs';
import { app, calendars, lastExportAt, me, members, settings, stakeholders } from '../../app/state';
import { Avatar, Card, Chip } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { todayCards } from '../index';

export function Today() {
  const today = todayISO();
  const mine = me();
  const name = mine?.shortName || mine?.name;
  const team = settings().teamName;
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow">
          <h1>Good {partOfDay()}{name ? `, ${name}` : ''}</h1>
          <p class="muted">{formatDate(today, { weekday: true })}{team ? ` · ${team}` : ''}</p>
        </div>
      </div>
      <div class="grid2">
        {todayCards().map(c => <c.view key={c.id} />)}
      </div>
    </div>
  );
}

export function SetupChecklist() {
  const items = [
    { done: !!me(), label: 'Add your own profile', href: '#/team' },
    { done: members().length > 0, label: 'Add your team members', href: '#/team' },
    { done: calendars().some(c => c.holidays.length > 0), label: 'Add your public holidays', href: '#/holidays' },
    { done: stakeholders().some(s => s.relation === 'manager'), label: 'Add your manager', href: '#/stakeholders' },
    { done: !!lastExportAt.value, label: 'Make your first backup', href: '#/settings' },
    { done: app.repo.list('importBatch').length > 0 || app.repo.list('allocation').length > 0, label: 'Enter or import your team\'s allocation', href: '#/allocation' },
    { done: app.repo.list('goal').some(g => g.status === 'active'), label: 'Agree a measurable goal with each person', href: '#/goals' },
    { done: app.repo.list('learningItem').length > 0, label: 'Plan a learning path', href: '#/learning' },
  ];
  const done = items.filter(i => i.done).length;
  if (done === items.length) return null;
  const folded = setupFolded.value;
  const next = items.find(i => !i.done)!;
  return (
    <section class="card setup-card">
      <div class="card-h">
        <h2>
          <button type="button" class="plain fold" aria-expanded={!folded} aria-controls="setup-list" onClick={() => setSetupFolded(!folded)}>
            <Icon name="chevron-right" class={`fold-ico ${folded ? '' : 'open'}`} />Get set up
          </button>
        </h2>
        <span class="muted small">{done} of {items.length}</span>
      </div>
      <div class="card-b">
        <div class="progress" aria-hidden="true"><span style={{ width: `${(done / items.length) * 100}%` }} /></div>
        {folded
          ? <p class="small" style={{ margin: '8px 0 0' }}>Next: <a href={next.href}>{next.label}</a></p>
          : (
            <ul class="checklist" id="setup-list">
              {items.map(i => (
                <li key={i.label}>
                  <span class={`tick ${i.done ? 'done' : ''}`}>{i.done && <Icon name="check" />}</span>
                  {i.done ? <span class="done-text">{i.label}</span> : <a href={i.href}>{i.label}</a>}
                </li>
              ))}
            </ul>
          )}
      </div>
    </section>
  );
}

export function TeamGlance() {
  const list = members();
  if (!list.length) return null;
  const byTrack = new Map<string, number>();
  for (const m of list) byTrack.set(m.track, (byTrack.get(m.track) ?? 0) + 1);
  return (
    <Card title="Your team" action={<a class="btn sm ghost" href="#/team">All</a>}>
      <div class="chips">
        <Chip kind="accent">{list.length} member{list.length === 1 ? '' : 's'}</Chip>
        {[...byTrack].map(([t, n]) => <Chip key={t} kind={t === 'sap-experienced' ? 'info' : t === 'new-to-sap' ? 'bench' : 'muted'}>{n} {trackLabel(t)}</Chip>)}
      </div>
      <div class="avatars">
        {list.map(m => (
          <a key={m.id} href={`#/member/${m.id}`}>
            <Avatar name={m.name} colour={m.colour} />
            <span class="n">{m.shortName || m.name}</span>
            {isFull() && m.role && <span class="n faint">{m.role}</span>}
          </a>
        ))}
      </div>
    </Card>
  );
}
