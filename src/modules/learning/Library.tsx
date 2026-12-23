// Learning library: the lead's own pool of learning topics (name, area, type, source, links, hours, notes).
// Topics can be ticked and exported to Excel (clickable links, notes) to share with the extended team, or
// assigned to team members, which adds a learning item for each person (linked back to the topic).
import { useMemo, useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { linkLabel } from '../../core/model/validate';
import { LEARNING_KIND_LABELS, type LearningKind, type LearningTopic } from '../../core/model/types';
import type { Change } from '../../core/commands/commands';
import type { Cell, Sheet as XSheet } from '../../core/io/readable';
import { ulid } from '../../core/ids';
import { allSkills, memberById } from '../../app/data';
import { downloadFile } from '../../app/files';
import { app, members, run } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, DateField, Errors, NumberField, Select, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { ExtLink, LinksEditor, checkDrafts, useDrafts } from '../../ui/links';
import { MemberPicker } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';

const kindOptions = (Object.keys(LEARNING_KIND_LABELS) as LearningKind[]).map(k => ({ value: k, label: LEARNING_KIND_LABELS[k] }));
const NO_AREA = 'No area';
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** By order number (topics without one last), then name. */
export const byOrder = (a: LearningTopic, b: LearningTopic) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.title.localeCompare(b.title);
export const libraryTopics = () => app.repo.list('learningTopic').slice()
  .sort((a, b) => (a.area ?? '~').localeCompare(b.area ?? '~') || byOrder(a, b));
const nextOrder = () => Math.floor(Math.max(0, ...app.repo.list('learningTopic').map(t => t.order ?? 0))) + 1;
const no = (t: LearningTopic) => (t.order !== undefined ? `${t.order}` : '');

/** People who have a learning item made from this topic (not dropped). */
function assignedTo(topicId: string): string[] {
  const ids = new Set(app.repo.list('learningItem').filter(i => i.topicId === topicId && i.status !== 'dropped').map(i => i.memberId));
  return [...ids].map(id => memberById(id)).filter(Boolean).map(m => (m!.isMe ? 'me' : m!.shortName || m!.name));
}

/** The Excel sheet for the chosen topics: one row each; every link in its own clickable column. */
export function librarySheet(topics: LearningTopic[]): XSheet {
  const skills = new Map(allSkills().map(s => [s.id, s.name]));
  const maxLinks = Math.max(1, ...topics.map(t => t.links.length));
  topics = topics.slice().sort(byOrder);
  const head: Cell[] = ['No.', 'Topic', 'Area', 'Type', 'Source', 'Est. hours', 'Skills', 'Notes', ...Array.from({ length: maxLinks }, (_, i) => (maxLinks === 1 ? 'Link' : `Link ${i + 1}`))];
  const rows: Cell[][] = topics.map(t => [
    t.order, t.title, t.area, LEARNING_KIND_LABELS[t.kind], t.source, t.hours, t.skillIds.map(id => skills.get(id)).filter(Boolean).join(', ') || undefined, t.note,
    ...t.links.map(l => ({ text: l.label || l.url, url: l.url })),
  ]);
  return { name: 'Learning library', rows: [head, ...rows], wrap: true };
}

export function LibraryPage() {
  const all = libraryTopics();
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | { edit?: LearningTopic } | { assign: string[] }>(null);
  const areas = useMemo(() => [...new Set(all.map(t => t.area).filter(Boolean))].sort() as string[], [all]);
  const shown = all.filter(t => (!area || (area === NO_AREA ? !t.area : t.area === area))
    && (!q || norm([no(t), t.title, t.area, t.source, t.note, ...t.links.map(l => `${l.label} ${l.url}`)].join(' ')).includes(norm(q))));
  const pickedTopics = all.filter(t => picked.includes(t.id));
  const allShownPicked = shown.length > 0 && shown.every(t => picked.includes(t.id));
  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const pickShown = () => setPicked(p => (allShownPicked ? p.filter(id => !shown.some(t => t.id === id)) : [...new Set([...p, ...shown.map(t => t.id)])]));

  const exportXlsx = async () => {
    if (!pickedTopics.length) return;
    const { toXlsx } = await import('../../core/io/xlsxWrite');
    downloadFile(`learning-library-${todayISO()}.xlsx`, toXlsx([librarySheet(pickedTopics)]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast(`Excel file saved with ${pickedTopics.length} topic${pickedTopics.length === 1 ? '' : 's'}`);
  };

  // group by area for reading
  const groups: { name: string; list: LearningTopic[] }[] = [];
  for (const t of shown) {
    const n = t.area || NO_AREA;
    const g = groups.find(x => x.name === n);
    if (g) g.list.push(t); else groups.push({ name: n, list: [t] });
  }

  return (
    <div class="page library">
      <div class="page-head">
        <div class="grow"><h1>Learning library</h1><p class="muted small">Your pool of learning topics. Tick topics to export them to Excel (to share with the extended team) or to assign them to people.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setSheet({})}><Icon name="plus" />Add topic</button></div>
      </div>
      {!all.length ? (
        <Card><Empty icon="cap" title="No topics yet" action={<button class="btn primary" onClick={() => setSheet({})}><Icon name="plus" />Add the first topic</button>}>
          Collect courses, tutorials, blogs and sessions here once; share them as an Excel file or assign them to your team.
        </Empty></Card>
      ) : <>
        <div class="lib-tools">
          <input class="input grow" type="search" aria-label="Search topics" placeholder="Search name, area, source, notes, links…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
          {(areas.length > 0) && (
            <select class="input" aria-label="Area" value={area} onChange={e => setArea((e.target as HTMLSelectElement).value)}>
              <option value="">All areas</option>
              {areas.map(a => <option key={a} value={a}>{a}</option>)}
              {all.some(t => !t.area) && <option value={NO_AREA}>{NO_AREA}</option>}
            </select>
          )}
        </div>
        <div class="lib-bar" role="toolbar" aria-label="Selected topics">
          <label class="check"><input type="checkbox" checked={allShownPicked} onChange={pickShown} aria-label="Select all shown topics" />
            <span>{picked.length ? `${picked.length} selected` : `Select all (${shown.length})`}</span></label>
          {picked.length > 0 && <button type="button" class="btn sm ghost" onClick={() => setPicked([])}>Clear</button>}
          <span class="spacer" />
          <button type="button" class="btn sm" disabled={!picked.length} onClick={() => setSheet({ assign: picked })}><Icon name="users" />Assign to people</button>
          <button type="button" class="btn sm primary" disabled={!picked.length} onClick={exportXlsx}><Icon name="grid" />Export to Excel</button>
        </div>
        {!shown.length && <Card><p class="muted small" style={{ margin: 0 }}>No topic matches.</p></Card>}
        {groups.map(g => (
          <Card key={g.name} title={g.name} action={<span class="muted small">{g.list.length}</span>} pad={false}>
            <ul class="list">{g.list.map(t => <TopicRow key={t.id} t={t} on={picked.includes(t.id)} toggle={() => toggle(t.id)} open={() => setSheet({ edit: t })} />)}</ul>
          </Card>
        ))}
      </>}
      {sheet && ('assign' in sheet
        ? <AssignSheet topics={all.filter(t => sheet.assign.includes(t.id))} onClose={() => setSheet(null)} onDone={() => setPicked([])} />
        : <TopicForm topic={sheet.edit} areas={areas} onClose={() => setSheet(null)} />)}
    </div>
  );
}

function TopicRow({ t, on, toggle, open }: { t: LearningTopic; on: boolean; toggle: () => void; open: () => void }) {
  const who = assignedTo(t.id);
  const meta = [LEARNING_KIND_LABELS[t.kind], t.source, t.hours ? `${t.hours} h` : ''].filter(Boolean).join(' · ');
  return (
    <li class={`item lib-row ${on ? 'on' : ''}`}>
      <input type="checkbox" checked={on} onChange={toggle} aria-label={`Select ${t.title}`} />
      <div class="grow">
        <button type="button" class="plain t" onClick={open}>{t.order !== undefined && <span class="lib-no" aria-hidden="true">{t.order}.</span>}{t.title}</button>
        <div class="s">{meta}{who.length ? ` · assigned to ${who.join(', ')}` : ''}</div>
        {t.note && <p class="lib-note">{t.note}</p>}
        {t.links.length > 0 && <div class="lib-links">{t.links.map(l => <ExtLink key={l.id} l={l} class="btn sm ghost" />)}</div>}
      </div>
      {who.length > 0 && <Chip kind="info">{who.length}</Chip>}
    </li>
  );
}

export function TopicForm({ topic, areas, onClose }: { topic?: LearningTopic; areas: string[]; onClose: () => void }) {
  const [f, set] = useForm({
    title: topic?.title ?? '', order: topic ? topic.order : nextOrder() as number | undefined, area: topic?.area ?? '', kind: (topic?.kind ?? 'course') as LearningKind, source: topic?.source ?? '',
    hours: topic?.hours, skillIds: topic?.skillIds ?? [] as string[], note: topic?.note ?? '',
  });
  const [rows, setRows] = useDrafts(topic?.links);
  const [problems, setProblems] = useState<string[]>([]);
  const skills = allSkills();
  const sources = [...new Set(app.repo.list('learningTopic').map(t => t.source).filter(Boolean))] as string[];
  const save = async (e?: Event) => {
    e?.preventDefault();
    const { links, problems: p } = checkDrafts(rows);
    if (!f.title.trim()) p.unshift('Give the topic a name.');
    if (p.length) { setProblems(p); return; }
    const fields = { title: f.title.trim(), order: f.order, area: f.area.trim(), kind: f.kind, source: f.source.trim(), hours: f.hours, skillIds: f.skillIds, note: f.note, links: links.map(({ fav: _f, ...l }) => l) };
    const label = topic ? `Saved: ${fields.title}` : `Added to the library: ${fields.title}`;
    const res = await run(label, () => (topic ? app.cmd.update('learningTopic', topic.id, fields, label) : app.cmd.create('learningTopic', fields, label)));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!topic) return;
    const n = assignedTo(topic.id).length;
    if (!await confirmDialog({ title: `Delete ${topic.title}?`, confirm: 'Delete', danger: true,
      body: <p>It leaves the library.{n ? ` The learning items of the ${n} people it was assigned to stay.` : ''} You can undo right after.</p> })) return;
    await run(`Deleted: ${topic.title}`, () => app.cmd.remove('learningTopic', topic.id, `Deleted: ${topic.title}`));
    onClose();
  };
  return (
    <Sheet title={topic ? 'Library topic' : 'Add a library topic'} onClose={onClose}
      footer={<>{topic && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="topic-form" class="btn primary">Save</button></>}>
      <form id="topic-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <div class="row-no">
          <NumberField label="Order no." value={f.order} set={v => set('order', v)} min={0} step={1} />
          <Text label="Name" value={f.title} set={v => set('title', v)} placeholder="CAP (Node.js) – getting started" maxLength={200} autoFocus={!topic} />
        </div>
        <div class="row2">
          <Text label="Area" value={f.area} set={v => set('area', v)} list="topic-areas" placeholder="CAP, ABAP Cloud, Fiori…" maxLength={60} />
          <Select label="Type" value={f.kind} set={v => set('kind', v)} options={kindOptions} />
        </div>
        <datalist id="topic-areas">{areas.map(a => <option key={a} value={a} />)}</datalist>
        <div class="row2">
          <Text label="Source (optional)" value={f.source} set={v => set('source', v)} list="topic-sources" placeholder="SAP Learning, openSAP, blog…" maxLength={80} />
          <NumberField label="Est. hours (optional)" value={f.hours} set={v => set('hours', v)} min={0} step={0.5} />
        </div>
        <datalist id="topic-sources">{sources.map(a => <option key={a} value={a} />)}</datalist>
        <div class="field"><span class="label">Links</span><LinksEditor rows={rows} set={setRows} /><span class="hint">Courses, tutorials, docs, repos. Each opens in a new tab and becomes a clickable cell in the Excel export.</span></div>
        {skills.length > 0 && (
          <div class="field"><span class="label">Skills it builds (optional)</span>
            <div class="toggle-chips" role="group" aria-label="Skills it builds">
              {skills.map(s => { const on = f.skillIds.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => set('skillIds', on ? f.skillIds.filter(x => x !== s.id) : [...f.skillIds, s.id])}>{s.name}</button>; })}
            </div></div>
        )}
        <Area label="Notes (optional)" rows={4} value={f.note} set={v => set('note', v)} maxLength={4000} placeholder="What it covers, prerequisites, which chapters matter…" />
      </form>
    </Sheet>
  );
}

/** Adds a learning item per person per topic (skipping ones they already have open from the same topic). */
function AssignSheet({ topics, onClose, onDone }: { topics: LearningTopic[]; onClose: () => void; onDone: () => void }) {
  const [who, setWho] = useState<string[]>([]);
  const [due, setDue] = useState<string | undefined>(undefined);
  const [path, setPath] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const items = app.repo.list('learningItem');
  const has = (m: string, t: string) => items.some(i => i.memberId === m && i.topicId === t && i.status !== 'dropped');
  const pairs = who.flatMap(m => topics.slice().sort(byOrder).filter(t => !has(m, t.id)).map(t => ({ m, t })));
  const skipped = who.length * topics.length - pairs.length;
  const assign = async () => {
    if (!who.length) { setProblems(['Pick at least one person.']); return; }
    if (!pairs.length) { setProblems(['Everyone picked already has these topics.']); return; }
    const changes: Change[] = pairs.map(({ m, t }) => ({ id: ulid(), type: 'learningItem', next: {
      memberId: m, topicId: t.id, title: t.title, order: t.order, kind: t.kind, provider: t.source, url: t.links[0]?.url, plannedHours: t.hours,
      skillIds: t.skillIds, status: 'planned', due, path: path.trim() || undefined,
      note: [t.note, ...t.links.slice(1).map(l => `${linkLabel(l)}: ${l.url}`)].filter(Boolean).join('\n') || undefined,
    } }));
    const got = [...new Set(pairs.map(x => x.m))];
    const gotTopics = new Set(pairs.map(x => x.t.id)).size;
    const label = `Assigned ${gotTopics === 1 ? pairs[0].t.title : `${gotTopics} topics`} to ${got.length === 1 ? (memberById(got[0])?.shortName || memberById(got[0])?.name) : `${got.length} people`}`;
    const res = await run(label, () => app.cmd.apply(label, changes));
    if (res.ok) { onDone(); onClose(); } else setProblems(res.problems);
  };
  return (
    <Sheet title="Assign to people" onClose={onClose}
      footer={<><span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="button" class="btn primary" onClick={assign}>Assign{pairs.length ? ` (${pairs.length})` : ''}</button></>}>
      <div class="form">
        <Errors list={problems} />
        <p class="small muted" style={{ margin: 0 }}>{topics.length === 1 ? topics[0].title : `${topics.length} topics: ${topics.map(t => t.title).join(', ')}`}</p>
        <MemberPicker label="Who" multi value={who} set={setWho} list={members({ withMe: true })} />
        <div class="row2">
          <DateField label="Due (optional)" value={due} set={setDue} />
          <Text label="Path (optional)" value={path} set={setPath} placeholder="e.g. Q1 CAP ramp-up" maxLength={80} />
        </div>
        {skipped > 0 && <div class="notice">{skipped} already assigned; {skipped === 1 ? 'it is' : 'they are'} skipped.</div>}
        <p class="faint small" style={{ margin: 0 }}>Each person gets a planned learning item with the topic's type, source, first link, hours and notes{due ? `, due ${formatDate(due)}` : ''}.</p>
      </div>
    </Sheet>
  );
}

/** Small card for the Learning page. */
export function LibraryCard() {
  const n = app.repo.list('learningTopic').length;
  return (
    <Card title="Learning library" action={<a class="btn sm ghost" href="#/learning/library">Open</a>}>
      <p class="muted small" style={{ margin: 0 }}>{n ? `${n} topic${n === 1 ? '' : 's'} in your pool. Export a selection to Excel or assign topics to people.` : 'Keep a pool of courses, tutorials and sessions to share with the extended team (Excel) or assign to people.'}</p>
    </Card>
  );
}
