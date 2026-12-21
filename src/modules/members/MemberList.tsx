// Team list (PRD MEM-01): cards in Focus mode, a table in Full mode.
import { useState } from 'preact/hooks';
import { formatDate, formatSpan, todayISO } from '../../core/dates';
import { trackLabel, type Member } from '../../core/model/types';
import { isFull } from '../../app/prefs';
import { go } from '../../app/router';
import { app, me, members } from '../../app/state';
import { Avatar, Card, Chip, Empty } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { MemberForm } from './MemberForm';
import { PasteMembers } from './PasteMembers';

const trackKind = (t: string) => (t === 'sap-experienced' ? 'info' : t === 'new-to-sap' ? 'bench' : 'muted');

export function MemberList() {
  const [adding, setAdding] = useState<false | 'one' | 'many' | 'me'>(false);
  const [showArchived, setShowArchived] = useState(false);
  const list = members({ archived: showArchived });
  const archivedCount = members({ archived: true }).length;
  const mine = me();
  const full = isFull();

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow">
          <h1>Team</h1>
          <p class="muted small">{members().length} active member{members().length === 1 ? '' : 's'}{archivedCount ? ` · ${archivedCount} archived` : ''}</p>
        </div>
        <div class="actions">
          <button class="btn" onClick={() => setAdding('many')}><Icon name="clipboard" />Paste names</button>
          <button class="btn primary" onClick={() => setAdding('one')}><Icon name="plus" />Add member</button>
        </div>
      </div>

      {!mine && (
        <div class="notice">Add your own profile too: your goals, skills and learning are tracked the same way. <button class="btn sm ghost" onClick={() => setAdding('me')}>Add my profile</button></div>
      )}

      {list.length === 0 && !showArchived ? (
        <Card>
          <Empty icon="users" title="Add your first team member"
            action={<div class="actions"><button class="btn primary" onClick={() => setAdding('one')}><Icon name="plus" />Add member</button><button class="btn" onClick={() => setAdding('many')}>Paste several names</button></div>}>
            Nothing is pre-filled. Add the real people in your team; you can add details at any time.
          </Empty>
        </Card>
      ) : full ? <MemberTable list={showArchived ? list : mine ? [mine, ...list] : list} /> : <MemberCards list={showArchived ? list : mine ? [mine, ...list] : list} />}

      {(archivedCount > 0 || showArchived) && (
        <div><button class="btn ghost sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Show active members' : `Show archived (${archivedCount})`}</button></div>
      )}

      {(adding === 'one' || adding === 'me') && <MemberForm isMe={adding === 'me'} onClose={() => setAdding(false)} />}
      {adding === 'many' && <PasteMembers onClose={() => setAdding(false)} />}
    </div>
  );
}

function sub(m: Member) {
  return [m.role, m.location].filter(Boolean).join(' · ');
}

function MemberCards({ list }: { list: Member[] }) {
  return (
    <section class="card">
      <ul class="list">
        {list.map(m => (
          <li key={m.id}>
            <a class="row" href={`#/member/${m.id}`}>
              <Avatar name={m.name} colour={m.colour} />
              <div class="grow">
                <div class="t">{m.name}</div>
                <div class="s">{sub(m) || trackLabel(m.track)}</div>
              </div>
              {m.isMe ? <Chip kind="accent">You</Chip> : <Chip kind={trackKind(m.track)}>{trackLabel(m.track)}</Chip>}
              <Icon name="chevron-right" class="chev" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemberTable({ list }: { list: Member[] }) {
  const today = todayISO();
  const cal = (id?: string) => (id ? app.repo.find('holidayCalendar', id)?.name : undefined);
  return (
    <section class="card table-wrap">
      <table class="table">
        <thead><tr><th>Name</th><th>Role</th><th>Track</th><th>Location</th><th>1:1 every</th><th>In team</th><th>Holidays</th></tr></thead>
        <tbody>
          {list.map(m => (
            <tr key={m.id} onClick={() => go(`/member/${m.id}`)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') go(`/member/${m.id}`); }}>
              <td><span class="name"><Avatar name={m.name} colour={m.colour} size="sm" />{m.name}{m.isMe && <Chip kind="accent">You</Chip>}</span></td>
              <td>{m.role ?? <span class="faint">—</span>}</td>
              <td><Chip kind={trackKind(m.track)}>{trackLabel(m.track)}</Chip></td>
              <td>{m.location ?? <span class="faint">—</span>}</td>
              <td>{m.isMe ? <span class="faint">—</span> : `${m.oneOnOneCadenceDays} days`}</td>
              <td>{m.joinedTeamOn ? <span title={formatDate(m.joinedTeamOn)}>{formatSpan(m.joinedTeamOn, today)}</span> : <span class="faint">—</span>}</td>
              <td>{cal(m.holidayCalendarId) ?? <span class="faint">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
