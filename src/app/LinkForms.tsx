// Forms for links: the lead's own sidebar groups (synced like everything else) and a member's useful links.
import { useState } from 'preact/hooks';
import type { LinkGroup, Member } from '../core/model/types';
import { app, run } from './state';
import { confirmDialog } from '../ui/dialog';
import { Errors, Text } from '../ui/form';
import { LinksEditor, checkDrafts, useDrafts } from '../ui/links';
import { Sheet } from '../ui/Sheet';

export const linkGroups = () => app.repo.list('linkGroup').slice().sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));

/** Links starred in the side panel's groups, in group order: shown at the top of the panel and of More. */
export const favGroupLinks = () => linkGroups().flatMap(g => g.links.filter(l => l.fav).map(l => ({ group: g, link: l })));

/** Star or unstar a link inside a side-panel group (saved and synced; undo from the toast). */
export function toggleGroupLinkFav(g: LinkGroup, linkId: string) {
  const l = g.links.find(x => x.id === linkId);
  if (!l) return;
  const label = l.label || l.url;
  const msg = l.fav ? `Removed ${label} from favourites` : `Added ${label} to favourites`;
  const links = g.links.map(x => x.id !== linkId ? x : (x.fav ? (({ fav: _f, ...rest }) => rest)(x) : { ...x, fav: true }));
  return run(msg, () => app.cmd.update('linkGroup', g.id, { links }, msg));
}

export function LinkGroupForm({ group, onClose }: { group?: LinkGroup; onClose: () => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [rows, setRows] = useDrafts(group?.links);
  const [problems, setProblems] = useState<string[]>([]);
  const all = linkGroups();
  const idx = group ? all.findIndex(g => g.id === group.id) : -1;

  const save = async (e: Event) => {
    e.preventDefault();
    const { links, problems: p } = checkDrafts(rows);
    if (!name.trim()) p.unshift('Give the group a name.');
    if (p.length) { setProblems(p); return; }
    const res = group
      ? await run(`Saved ${name.trim()}`, () => app.cmd.update('linkGroup', group.id, { name: name.trim(), links }, `Saved ${name.trim()}`))
      : await run(`Added ${name.trim()} to the side panel`, () => app.cmd.create('linkGroup', { name: name.trim(), links, order: (all.at(-1)?.order ?? 0) + 1 }, `Added ${name.trim()}`));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!group || !await confirmDialog({ title: `Delete ${group.name}?`, confirm: 'Delete', danger: true, body: <p>The group and its {group.links.length} link{group.links.length === 1 ? '' : 's'} leave the side panel. You can undo right after.</p> })) return;
    await run(`Deleted ${group.name}`, () => app.cmd.remove('linkGroup', group.id, `Deleted ${group.name}`));
    onClose();
  };
  const move = async (d: number) => {
    if (!group) return;
    const other = all[idx + d];
    if (!other) return;
    await run('Moved the group', () => app.cmd.apply('Moved the group', [
      { id: group.id, type: 'linkGroup', next: { name: group.name, links: group.links, order: other.order } },
      { id: other.id, type: 'linkGroup', next: { name: other.name, links: other.links, order: group.order === other.order ? other.order - d : group.order } },
    ]));
  };

  return (
    <Sheet title={group ? 'Edit link group' : 'New link group'} onClose={onClose}
      footer={<>{group && <button type="button" class="btn ghost danger" onClick={remove}>Delete group</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="linkgroup-form" class="btn primary">Save</button></>}>
      <form id="linkgroup-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Group name" value={name} set={setName} maxLength={40} placeholder="e.g. SAP systems, HR, Client" />
        <div class="field"><span class="label">Links</span><LinksEditor rows={rows} set={setRows} /><span class="hint">Each opens in a new tab. Saved with your data and synced to your devices.</span></div>
        {group && all.length > 1 && (
          <div class="actions">
            <span class="small muted grow">Place in the side panel</span>
            <button type="button" class="btn sm" disabled={idx <= 0} onClick={() => move(-1)}>Move up</button>
            <button type="button" class="btn sm" disabled={idx >= all.length - 1} onClick={() => move(1)}>Move down</button>
          </div>
        )}
      </form>
    </Sheet>
  );
}

export function MemberLinksForm({ m, onClose }: { m: Member; onClose: () => void }) {
  const [rows, setRows] = useDrafts(m.links);
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e: Event) => {
    e.preventDefault();
    const { links, problems: p } = checkDrafts(rows);
    if (p.length) { setProblems(p); return; }
    const res = await run(`Saved links for ${m.shortName || m.name}`, () => app.cmd.update('member', m.id, { links: links.length ? links : undefined }, 'Saved links'));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  return (
    <Sheet title={`Useful links · ${m.shortName || m.name}`} onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="mlinks-form" class="btn primary">Save</button></>}>
      <form id="mlinks-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <LinksEditor rows={rows} set={setRows} />
        <span class="hint">For example their project wiki, timesheet, CV, the client's ticket queue. Each opens in a new tab.</span>
      </form>
    </Sheet>
  );
}
