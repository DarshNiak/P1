// Today (PRD §6.15). In M0: greeting, a "get set up" checklist, the team at a glance and the backup reminder.
// Nudges and the agenda arrive with M1; every module can add cards through `todayCards` in its manifest.
import { DEFAULTS } from '../../config';
import { daysBetween, formatDate, partOfDay, todayISO } from '../../core/dates';
import { trackLabel } from '../../core/model/types';
import { isFull } from '../../app/prefs';
import { calendars, lastExportAt, me, members, settings, stakeholders } from '../../app/state';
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
  ];
  const done = items.filter(i => i.done).length;
  if (done === items.length) return null;
  return (
    <Card title="Get set up" action={<span class="muted small">{done} of {items.length}</span>}>
      <div class="progress" aria-hidden="true"><span style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <ul class="checklist">
        {items.map(i => (
          <li key={i.label}>
            <span class={`tick ${i.done ? 'done' : ''}`}>{i.done && <Icon name="check" />}</span>
            {i.done ? <span class="done-text">{i.label}</span> : <a href={i.href}>{i.label}</a>}
          </li>
        ))}
      </ul>
    </Card>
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

export function BackupReminder() {
  const last = lastExportAt.value;
  if (!members().length) return null;
  const days = last ? daysBetween(last.slice(0, 10), todayISO()) : null;
  if (days !== null && days < DEFAULTS.exportReminderDays) return null;
  return (
    <Card title="Back up your data">
      <p class="muted small">
        {days === null ? 'You have not exported a backup yet.' : `Your last backup is ${days} days old.`} Your data lives on this device until cloud sync is switched on, so keep a copy somewhere safe.
      </p>
      <div><a class="btn primary" href="#/settings"><Icon name="download" />Export a backup</a></div>
    </Card>
  );
}
