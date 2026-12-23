// Member profile (PRD MEM-05): the people side (1:1s, points, wins, notes), then the master data.
import { useState } from 'preact/hooks';
import { formatDate, formatMMDD, formatSpan, relativeDays, todayISO } from '../../core/dates';
import { trackLabel, type Member } from '../../core/model/types';
import { isFull } from '../../app/prefs';
import { go } from '../../app/router';
import { app, run, settings } from '../../app/state';
import { Avatar, Card, Chip, Details, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { BuddyLine } from '../events/Events';
import { Icon } from '../../ui/icons';
import { toast } from '../../ui/toast';
import { MemberActivity } from './MemberActivity';
import { MemberForm } from './MemberForm';
import { MemberLinksForm } from '../../app/LinkForms';
import { LinkList } from '../../ui/links';

const RECOGNITION: Record<string, string> = { public: 'In public', private: 'In private', written: 'In writing' };

function since(d: string | undefined, today: string) {
  return d ? <>{formatDate(d)} <span class="faint">({formatSpan(d, today) || 'from today'})</span></> : undefined;
}

export function MemberProfile({ params }: { params: Record<string, string> }) {
  const m = app.repo.find('member', params.id);
  const [editing, setEditing] = useState(false);
  if (!m) return <div class="page"><Card><Empty icon="users" title="Member not found" action={<a class="btn" href="#/team">Back to team</a>}>It may have been deleted.</Empty></Card></div>;

  const full = isFull();
  const today = todayISO();
  const cal = m.holidayCalendarId ? app.repo.find('holidayCalendar', m.holidayCalendarId) : undefined;
  const archived = m.status === 'archived';

  const archive = () => run(`Archived ${m.name}`, () => app.cmd.update('member', m.id, { status: 'archived', archivedOn: today }, `Archived ${m.name}`));
  const restore = () => run(`Restored ${m.name}`, () => app.cmd.update('member', m.id, { status: 'active', archivedOn: undefined }, `Restored ${m.name}`));
  const purge = async () => {
    const ok = await confirmDialog({
      title: `Delete ${m.name} permanently?`, danger: true, confirm: 'Delete permanently', typeToConfirm: 'DELETE',
      body: <><p>All details of this person are removed from this device (and from your other devices once sync is on). This cannot be undone.</p><p>Tip: export a backup first if you might need it later.</p></>,
    });
    if (!ok) return;
    await app.cmd.purge('member', m.id);
    toast(`Deleted ${m.name} permanently`);
    go('/team');
  };

  return (
    <div class="page">
      <section class="card card-pad">
        <div class="profile-head">
          <Avatar name={m.name} colour={m.colour} size="lg" />
          <div class="grow">
            <h1>{m.name}</h1>
            <p class="muted">{[m.role, m.level].filter(Boolean).join(' · ') || trackLabel(m.track)}</p>
            <div class="chips">
              {m.isMe && <Chip kind="accent">You</Chip>}
              <Chip kind={m.track === 'sap-experienced' ? 'info' : m.track === 'new-to-sap' ? 'bench' : 'muted'}>{trackLabel(m.track)}</Chip>
              {archived && <Chip kind="warn">Archived {m.archivedOn ? relativeDays(m.archivedOn, today) : ''}</Chip>}
              {m.tags.map(t => <Chip key={t}>{t}</Chip>)}
            </div>
          </div>
          <div class="actions">
            <button class="btn" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>
            {!m.isMe && <a class="btn" href={`#/reports/new/year/${m.id}`}><Icon name="file" />Year in review</a>}
            {!m.isMe && (archived
              ? <><button class="btn" onClick={restore}><Icon name="restore" />Restore</button><button class="btn danger" onClick={purge}><Icon name="trash" />Delete</button></>
              : <button class="btn" onClick={archive}><Icon name="archive" />Archive</button>)}
          </div>
        </div>
      </section>

      {!archived && <MemberActivity m={m} />}

      <MemberLinks m={m} />

      <div class="grid2">
        <Card title="Work">
          <Details showEmpty={full} rows={[
            ['Role', m.role],
            ['Level / band', m.level],
            ['Background', trackLabel(m.track)],
            ['Location', m.location],
            ['Holiday calendar', cal ? <a href={`#/holidays/${cal.id}`}>{cal.name}</a> : undefined],
            ['Hours per day', m.hoursPerDay ? `${m.hoursPerDay} h` : `${settings().hoursPerDay} h (team default)`],
            ...(m.isMe ? [] : [['1:1 every', `${m.oneOnOneCadenceDays} days`] as [string, string]]),
          ]} />
        </Card>
        <Card title="Dates">
          <Details showEmpty={full} rows={[
            ['In the company', since(m.joinedCompanyOn, today)],
            ['Work anniversary', m.joinedCompanyOn ? formatMMDD(m.joinedCompanyOn.slice(5)) : undefined],
            ['In the team', since(m.joinedTeamOn, today)],
            ['With SAP', since(m.sapSince, today)],
          ]} />
        </Card>
        <Card title="Personal">
          {!m.isMe && <BuddyLine m={m} />}
          <Details showEmpty={full} rows={[
            ['Hobbies', m.personal.hobbies.length ? m.personal.hobbies.map(h => h.text).join(', ') : undefined],
            ['Personal goals', m.personal.goals.length ? <ul style={{ margin: 0, paddingLeft: '18px' }}>{m.personal.goals.map(g => <li key={g.id}>{g.text}{g.updates.length ? <span class="faint"> · {g.updates.at(-1)!.text}</span> : null}</li>)}</ul> : undefined],
            ['Birthday', formatMMDD(m.personal.birthdayMMDD) || undefined],
            ['Likes recognition', m.personal.recognition ? RECOGNITION[m.personal.recognition] : undefined],
            ['Notes', m.personal.notes ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.personal.notes}</span> : undefined],
          ]} />
        </Card>
        <Card title="Matching & contact">
          <Details showEmpty={full} rows={[
            ['Other spellings', m.aliases.join(', ') || undefined],
            ['Employee ID', m.employeeId],
            ['Email', m.email ? <a href={`mailto:${m.email}`}>{m.email}</a> : undefined],
          ]} />
        </Card>
      </div>

      {(m.notes || full) && (
        <Card title="Notes">
          {m.notes ? <p style={{ whiteSpace: 'pre-wrap' }}>{m.notes}</p> : <p class="faint small">No notes.</p>}
        </Card>
      )}

      {full && <p class="faint xs">Added {formatDate(m.createdAt.slice(0, 10))} · last changed {formatDate(m.updatedAt.slice(0, 10))}</p>}

      {editing && <MemberForm member={m} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** Useful links for this person (their project wiki, timesheet, CV, …); each opens in a new tab. */
export function MemberLinks({ m, compact }: { m: Member; compact?: boolean }) {
  const [editing, setEditing] = useState(false);
  const links = m.links ?? [];
  if (compact && !links.length) return null;
  const toggleFav = (id: string) => {
    const l = links.find(x => x.id === id);
    if (!l) return;
    const label = l.fav ? 'Removed from favourites' : 'Favourite: shown in 1:1s';
    void run(label, () => app.cmd.update('member', m.id, { links: links.map(x => (x.id === id ? { ...x, fav: !x.fav || undefined } : x)) }, label));
  };
  return (
    <Card title="Useful links" action={<button class="btn sm ghost" onClick={() => setEditing(true)}><Icon name={links.length ? 'edit' : 'plus'} />{links.length ? 'Edit' : 'Add link'}</button>}>
      <LinkList links={links} onFav={compact ? undefined : toggleFav} empty="No links yet. Add their project wiki, timesheet, CV or the client's ticket queue." />
      {!compact && links.length > 0 && !links.some(l => l.fav) && <p class="faint xs" style={{ margin: '6px 0 0' }}>Star a link to show it at the top of their 1:1s.</p>}
      {editing && <MemberLinksForm m={m} onClose={() => setEditing(false)} />}
    </Card>
  );
}

export function memberTitle(params: Record<string, string>): string {
  const m: Member | undefined = app.repo.find('member', params.id);
  return m ? (m.isMe ? 'Your profile' : m.shortName || m.name) : 'Member';
}
