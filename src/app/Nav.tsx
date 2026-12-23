// Navigation in groups (sidebar on PC, More page on phones). A few main pages are always shown; the rest sit in
// groups that fold away (the group of the page you are on opens by itself). Any page can be pinned to the top (☆);
// pins and open groups are remembered on this device.
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import type { LinkGroup, LinkItem } from '../core/model/types';
import { linkLabel } from '../core/model/validate';
import { ExtLink } from '../ui/links';
import { LinkGroupForm, favGroupLinks, linkGroups, toggleGroupLinkFav } from './LinkForms';
import { navItems } from '../modules';
import type { NavDef, NavGroup } from '../modules/types';
import { Icon } from '../ui/icons';

export const GROUPS: { id: Exclude<NavGroup, 'main'>; label: string }[] = [
  { id: 'people', label: 'People' },
  { id: 'work', label: 'Work' },
  { id: 'lead', label: 'Lead & plan' },
  { id: 'setup', label: 'Setup' },
];

const read = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const save = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const pins = signal<string[]>(read('tc.navPins'));
export const openGroups = signal<string[]>(read('tc.navOpen'));

export function togglePin(path: string) {
  pins.value = pins.value.includes(path) ? pins.value.filter(p => p !== path) : [...pins.value, path];
  save('tc.navPins', pins.value);
}
export function toggleGroup(id: string) {
  openGroups.value = openGroups.value.includes(id) ? openGroups.value.filter(g => g !== id) : [...openGroups.value, id];
  save('tc.navOpen', openGroups.value);
}

export const isOnPath = (path: string, p: string, extra: string[] = []) => path === p || path.startsWith(p + '/') || extra.some(x => path.startsWith(x));

/** Main pages, then pinned ones (in the order pinned), then each group with what is left. */
export function navLayout(items: NavDef[] = navItems()) {
  const pinned = pins.value.map(p => items.find(n => n.path === p)).filter((n): n is NavDef => !!n && n.group !== 'main' && n.path !== '/settings');
  const top = [...items.filter(n => n.group === 'main'), ...pinned];
  const groups = GROUPS.map(g => ({ ...g, items: items.filter(n => n.group === g.id && !pinned.includes(n) && n.path !== '/search') })).filter(g => g.items.length);
  return { top, groups };
}

function PinBtn({ n }: { n: NavDef }) {
  if (n.group === 'main' || n.path === '/settings') return null;
  const on = pins.value.includes(n.path);
  return (
    <button type="button" class={`pin ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? `Unpin ${n.label}` : `Pin ${n.label} to the top`} title={on ? 'Unpin' : 'Pin to the top'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); togglePin(n.path); }}>
      <Icon name="star" />
    </button>
  );
}

function Item({ n, path }: { n: NavDef; path: string }) {
  const on = isOnPath(path, n.path, n.match);
  return (
    <div class={`nav-item ${on ? 'on' : ''}`}>
      <a href={`#${n.path}`} class={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon name={n.icon} />{n.label}</a>
      <PinBtn n={n} />
    </div>
  );
}

/** A link from a side-panel group, with a star that adds it to (or removes it from) the favourites at the top. */
function LinkItemRow({ g, l }: { g: LinkGroup; l: LinkItem }) {
  const name = linkLabel(l);
  return (
    <div class="nav-item ext-item">
      <ExtLink l={l} />
      <button type="button" class={`pin ${l.fav ? 'on' : ''}`} aria-pressed={!!l.fav} title={l.fav ? 'Remove from favourites' : 'Add to favourites (top of the panel)'}
        aria-label={l.fav ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
        onClick={e => { e.preventDefault(); e.stopPropagation(); void toggleGroupLinkFav(g, l.id); }}>
        <Icon name="star" />
      </button>
    </div>
  );
}

/** The lead's own link groups: fold like the others; the pencil edits; links open in a new tab. */
function CustomGroups({ edit }: { edit: (g?: LinkGroup) => void }) {
  return (
    <>
      {linkGroups().map(g => {
        const key = 'links:' + g.id;
        const open = openGroups.value.includes(key);
        return (
          <div key={g.id} class={`nav-group custom ${open ? 'open' : ''}`}>
            <div class="nav-group-row">
              <button type="button" class="nav-group-h" aria-expanded={open} onClick={() => toggleGroup(key)}>
                <Icon name="chevron-right" class="caret" />{g.name}{!open && <span class="faint n">{g.links.length}</span>}
              </button>
              <button type="button" class="pin edit" aria-label={`Edit ${g.name}`} title="Edit group" onClick={() => edit(g)}><Icon name="edit" /></button>
            </div>
            {open && (g.links.length
              ? g.links.map(l => <LinkItemRow key={l.id} g={g} l={l} />)
              : <button type="button" class="nav-add" onClick={() => edit(g)}><Icon name="plus" />Add a link</button>)}
          </div>
        );
      })}
    </>
  );
}

/** The PC sidebar's links. */
export function SideNav({ path }: { path: string }) {
  const all = navItems();
  const { top, groups: g0 } = navLayout(all);
  const groups = g0.map(g => ({ ...g, items: g.items.filter(n => n.path !== '/settings') })).filter(g => g.items.length);
  const settingsItem = all.find(n => n.path === '/settings');
  const [form, setForm] = useState<{ group?: LinkGroup } | null>(null);
  return (
    <>
      {top.map(n => <Item key={n.path} n={n} path={path} />)}
      {favGroupLinks().map(({ group, link }) => <LinkItemRow key={`fav-${link.id}`} g={group} l={link} />)}
      {groups.map(g => {
        const here = g.items.some(n => isOnPath(path, n.path, n.match));
        const open = here || openGroups.value.includes(g.id);
        return (
          <div key={g.id} class={`nav-group ${open ? 'open' : ''}`}>
            <button type="button" class="nav-group-h" aria-expanded={open} disabled={here} onClick={() => toggleGroup(g.id)}>
              <Icon name="chevron-right" class="caret" />{g.label}{!open && <span class="faint n">{g.items.length}</span>}
            </button>
            {open && g.items.map(n => <Item key={n.path} n={n} path={path} />)}
          </div>
        );
      })}
      <CustomGroups edit={g => setForm({ group: g })} />
      <button type="button" class="nav-add" onClick={() => setForm({})}><Icon name="plus" />Add link group</button>
      <div class="grow" />
      {settingsItem && <Item n={settingsItem} path={path} />}
      {form && <LinkGroupForm group={form.group} onClose={() => setForm(null)} />}
    </>
  );
}

/** The phone's More page: pinned pages first, then the groups (always open: a phone page has room). */
export function MoreNav() {
  const items = navItems().filter(n => n.phone === 'more' || n.group === 'main');
  const tabs = new Set(navItems().filter(n => n.phone === 'tab').map(n => n.path));
  const { top, groups } = navLayout(items);
  const extra = top.filter(n => !tabs.has(n.path));
  const row = (n: NavDef) => (
    <li key={n.path} class="nav-row">
      <a class="row" href={`#${n.path}`}><Icon name={n.icon} /><div class="grow"><div class="t">{n.label}</div></div><Icon name="chevron-right" class="chev" /></a>
      <PinBtn n={n} />
    </li>
  );
  const linkRow = (g: LinkGroup, l: LinkItem) => (
    <li key={l.id} class="nav-row ext-item">
      <ExtLink l={l} class="row" />
      <button type="button" class={`pin ${l.fav ? 'on' : ''}`} aria-pressed={!!l.fav} title={l.fav ? 'Remove from favourites' : 'Add to favourites'}
        aria-label={l.fav ? `Remove ${linkLabel(l)} from favourites` : `Add ${linkLabel(l)} to favourites`} onClick={() => void toggleGroupLinkFav(g, l.id)}>
        <Icon name="star" />
      </button>
    </li>
  );
  const search = navItems().find(n => n.path === '/search');
  const [form, setForm] = useState<{ group?: LinkGroup } | null>(null);
  return (
    <>
      {search && <a class="btn block" href="#/search"><Icon name="search" />Search everything</a>}
      {extra.length > 0 && <section class="card"><div class="card-h"><h2>Main</h2></div><ul class="list">{extra.map(row)}</ul></section>}
      {favGroupLinks().length > 0 && (
        <section class="card">
          <div class="card-h"><h2>Favourite links</h2></div>
          <ul class="list">{favGroupLinks().map(({ group, link }) => linkRow(group, link))}</ul>
        </section>
      )}
      {groups.map(g => {
        const list = g.items.filter(n => !tabs.has(n.path));
        return list.length ? <section key={g.id} class="card"><div class="card-h"><h2>{g.label}</h2></div><ul class="list">{list.map(row)}</ul></section> : null;
      })}
      {linkGroups().map(g => (
        <section key={g.id} class="card">
          <div class="card-h"><h2>{g.name}</h2><button class="btn sm ghost" aria-label={`Edit ${g.name}`} onClick={() => setForm({ group: g })}><Icon name="edit" />Edit</button></div>
          {g.links.length ? <ul class="list">{g.links.map(l => linkRow(g, l))}</ul> : <div class="card-pad"><p class="muted small" style={{ margin: 0 }}>No links yet.</p></div>}
        </section>
      ))}
      <button class="btn block" onClick={() => setForm({})}><Icon name="plus" />Add link group</button>
      {form && <LinkGroupForm group={form.group} onClose={() => setForm(null)} />}
      <p class="faint small">Tap ☆ to pin a page to the top of this list (kept on this device), or to make a link a favourite (synced).</p>
    </>
  );
}
