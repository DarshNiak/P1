// Edit a member on a full page: a search box narrows the fields ("birthday", "hours", "wfh" …), buttons jump to a
// section, the sections sit side by side on wide screens, and Save stays in reach at the bottom (Ctrl/⌘+S works).
import { Fragment } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { Member } from '../../core/model/types';
import { go } from '../../app/router';
import { app } from '../../app/state';
import { Avatar, Card, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Errors } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { LinksEditor, useDrafts } from '../../ui/links';
import { matches, memberSections, useMemberForm, type SectionDef } from './MemberForm';

export function MemberEditPage({ params }: { params: Record<string, string> }) {
  const m = app.repo.find('member', params.id);
  if (!m) return <div class="page"><Card><Empty icon="user" title="This person no longer exists" action={<a class="btn" href="#/team">Team</a>} /></Card></div>;
  return <Editor key={m.id} m={m} />;
}

function Editor({ m }: { m: Member }) {
  const [links, setLinks] = useDrafts(m.links);
  const form = useMemberForm(m, m.isMe, links);
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const back = `/member/${m.id}`;

  const linksSection: SectionDef = { id: 'links', title: 'Useful links', fields: [
    { kw: 'useful links url wiki timesheet cv address favourite', el: <div class="field"><LinksEditor rows={links} set={setLinks} /><span class="hint">Star favourites on the profile to show them in 1:1s.</span></div> },
  ] };
  const sections = [...memberSections(form, m, m.isMe), linksSection];
  const shown = sections.map(s => ({ ...s, fields: matches(q, s.title) ? s.fields : s.fields.filter(x => matches(q, x.kw)) })).filter(s => s.fields.length);
  const count = shown.reduce((n, s) => n + s.fields.length, 0);

  const save = async (e?: Event) => { e?.preventDefault(); if (await form.save()) go(back); };
  const cancel = async () => {
    if (form.dirty && !await confirmDialog({ title: 'Leave without saving?', confirm: 'Leave', danger: true, body: <p>Your changes to {m.shortName || m.name} are not saved.</p> })) return;
    go(back);
  };
  const jump = (id: string) => {
    setQ('');
    requestAnimationFrame(() => document.getElementById('sec-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
  };

  return (
    <div class="page member-edit" onKeyDown={keys}>
      <div class="page-head">
        <Avatar name={form.f.name || m.name} colour={form.f.colour} size="lg" />
        <div class="grow"><h1 style={{ margin: 0 }}>Edit {m.isMe ? 'your profile' : m.name}</h1><p class="muted small" style={{ margin: 0 }}>{form.dirty ? 'Unsaved changes' : 'No changes yet'}</p></div>
      </div>

      <div class="edit-tools">
        <div class="search-field">
          <Icon name="search" />
          <input ref={searchRef} class="input" type="search" placeholder="Find a field: birthday, hours, wfh, email…" aria-label="Find a field" value={q}
            onInput={e => setQ((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }} />
          {q && <button type="button" class="icon-btn" aria-label="Clear search" onClick={() => { setQ(''); searchRef.current?.focus(); }}><Icon name="x" /></button>}
        </div>
        {!q && <nav class="chips sec-jump" aria-label="Sections">{sections.map(s => <button key={s.id} type="button" class="btn sm ghost" onClick={() => jump(s.id)}>{s.title.replace(/ \(.*\)$/, '')}</button>)}</nav>}
        {q && <p class="small muted" style={{ margin: 0 }} aria-live="polite">{count ? `${count} field${count === 1 ? '' : 's'} match “${q}”` : `No field matches “${q}”.`}</p>}
      </div>

      <form id="member-edit-form" onSubmit={save}>
        <Errors list={form.problems} />
        <div class="edit-grid">
          {shown.map(s => (
            <section key={s.id} id={'sec-' + s.id} class={`card ${s.id === 'personal' || s.id === 'links' ? 'wide' : ''}`} aria-labelledby={'h-' + s.id}>
              <div class="card-h"><h2 id={'h-' + s.id}>{s.title}</h2></div>
              <div class="card-pad form">{s.fields.map((x, i) => <Fragment key={i}>{x.el}</Fragment>)}</div>
            </section>
          ))}
        </div>
      </form>

      <div class="finish-bar actions">
        <span class="faint xs hide-phone">Ctrl+S saves</span>
        <span class="spacer" />
        <button type="button" class="btn" onClick={cancel}>Cancel</button>
        <button type="submit" form="member-edit-form" class="btn primary" disabled={form.busy}><Icon name="check" />Save</button>
      </div>
    </div>
  );
}
