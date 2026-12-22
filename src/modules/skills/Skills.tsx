// Skills (PRD §6.7 SKL-01…04): your catalog (with an optional SAP starter pack), levels 0–4 with a target and date,
// the matrix (heatmap in Full mode, one person's list in Focus mode) and the gaps.
import { useState } from 'preact/hooks';
import { formatDate, relativeDays, todayISO } from '../../core/dates';
import { assess, assessmentId, byCategory, gaps, levelOf, strength } from '../../core/calc/learning';
import { SAP_PACK, SAP_SKILLS, skillPackSize } from '../../core/content/growth';
import { ASSESS_SOURCE_LABELS, SKILL_LEVEL_HINTS, SKILL_LEVEL_LABELS, type AssessSource, type Member, type Skill, type SkillAssessment, type SkillLevel } from '../../core/model/types';
import { allSkills, memberById } from '../../app/data';
import { isFull } from '../../app/prefs';

import { app, members, run } from '../../app/state';
import { ulid } from '../../core/ids';
import { Avatar, Card, Empty } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Area, DateField, Errors, Select, Seg, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';

export function Level({ a, onClick, label }: { a?: SkillAssessment; onClick?: () => void; label: string }) {
  const cls = `lvl ${a ? `l${a.level}` : 'none'}`;
  const text = a ? <>{a.level}{a.target !== undefined && a.target > a.level && <span class="tg">→{a.target}</span>}</> : '–';
  const title = a ? `${SKILL_LEVEL_LABELS[a.level]}${a.target !== undefined && a.target > a.level ? `, target ${SKILL_LEVEL_LABELS[a.target]}` : ''}` : 'Not assessed';
  return onClick ? <button type="button" class={cls} aria-label={`${label}: ${title}`} title={title} onClick={onClick}>{text}</button> : <span class={cls} title={title}>{text}</span>;
}

/** Adds the SAP starter skills that are not in the catalog yet (same name, any case). */
export async function loadSapPack() {
  const have = new Set(app.repo.list('skill').map(s => s.name.toLowerCase()));
  const missing = SAP_SKILLS.flatMap(c => c.names.filter(n => !have.has(n.toLowerCase())).map(name => ({ name, category: c.category })));
  if (!missing.length) return;
  const label = `Added ${missing.length} SAP skills`;
  await run(label, () => app.cmd.apply(label, missing.map(s => ({ id: ulid(), type: 'skill', next: { ...s, pack: SAP_PACK } }))));
}

export function SkillsPage({ params }: { params: Record<string, string> }) {
  const full = isFull();
  const today = todayISO();
  const skills = allSkills();
  const people = members({ withMe: true });
  const all = app.repo.list('skillAssessment');
  const [who, setWho] = useState(params.member ?? people.find(m => !m.isMe)?.id ?? people[0]?.id ?? '');
  const [cat, setCat] = useState('');
  const [sheet, setSheet] = useState<{ memberId: string; skillId: string } | null>(null);

  if (!skills.length) return (
    <div class="page">
      <div class="page-head"><div class="grow"><h1>Skills</h1></div></div>
      <Card><Empty icon="chart" title="No skills yet" action={<div class="actions" style={{ justifyContent: 'center' }}>
        <button class="btn primary" onClick={loadSapPack}>Load the SAP starter list ({skillPackSize()} skills)</button>
        <a class="btn" href="#/skills/catalog">Add your own</a></div>}>
        List the skills your projects need (ABAP, RAP, CAP, Fiori…), then rate each person 0–4 with a target.
      </Empty></Card>
    </div>
  );

  const cats = byCategory(skills);
  const shown = cats.filter(([c]) => !cat || c === cat);
  const memberIds = people.filter(m => !m.isMe).map(m => m.id);
  const m = memberById(who);
  // short names in the matrix head, unless two people share one
  const short = (p: Member) => p.isMe ? 'Me' : p.shortName || p.name;
  const col = (p: Member) => people.filter(o => short(o) === short(p)).length > 1 ? p.name : short(p);

  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>Skills</h1><p class="muted small">0 None · 1 Aware · 2 Guided · 3 Independent · 4 Expert. Tap a level to rate it.</p></div>
        <div class="actions"><a class="btn" href="#/skills/catalog"><Icon name="edit" />Skill list</a></div>
      </div>
      <div class="row2">
        {!full && <Select label="Person" value={who} set={setWho} options={people.map(x => ({ value: x.id, label: x.isMe ? `${x.name} (me)` : x.name }))} />}
        <Select label="Area" value={cat} set={setCat} options={[{ value: '', label: 'All areas' }, ...cats.map(([c]) => ({ value: c, label: c }))]} />
      </div>

      {full ? (
        <Card pad={false}>
          <div class="table-wrap">
            <table class="agrid smatrix">
              <thead><tr><th class="who">Skill</th>{people.map(p => <th key={p.id} scope="col"><a href={`#/member/${p.id}`} title={p.name}>{col(p)}</a></th>)}<th scope="col" title="People at level 3 or more">≥ 3</th></tr></thead>
              <tbody>
                {shown.map(([c, list]) => [
                  <tr key={c} class="cat"><td colSpan={people.length + 2}>{c}</td></tr>,
                  ...list.map(s => (
                    <tr key={s.id}>
                      <th class="who" scope="row" title={s.description ?? s.name}>{s.name}</th>
                      {people.map(p => <td key={p.id}><Level a={levelOf(all, p.id, s.id)} label={`${p.isMe ? 'Me' : p.name}, ${s.name}`} onClick={() => setSheet({ memberId: p.id, skillId: s.id })} /></td>)}
                      <td class={strength(s.id, memberIds, all) < 2 ? 'faint' : ''}>{strength(s.id, memberIds, all)}</td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
        </Card>
      ) : m && (
        <Card title={<span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar name={m.name} colour={m.colour} size="sm" />{m.isMe ? 'Me' : m.name}</span>}>
          {shown.map(([c, list]) => (
            <div key={c}>
              <h3 class="faint xs" style={{ textTransform: 'uppercase', letterSpacing: '.04em', margin: '12px 0 2px' }}>{c}</h3>
              {list.map(s => {
                const a = levelOf(all, m.id, s.id);
                return (
                  <div key={s.id} class="skill-row">
                    <div class="grow"><div>{s.name}</div>{a && <div class="faint xs">{SKILL_LEVEL_LABELS[a.level]}{a.targetBy ? ` · target by ${formatDate(a.targetBy, { year: false })}` : ''}</div>}</div>
                    <Level a={a} label={s.name} onClick={() => setSheet({ memberId: m.id, skillId: s.id })} />
                  </div>
                );
              })}
            </div>
          ))}
        </Card>
      )}

      <GapsCard people={full ? people : people.filter(p => p.id === who)} skills={skills} all={all} today={today} onOpen={(memberId, skillId) => setSheet({ memberId, skillId })} />
      {sheet && <AssessSheet memberId={sheet.memberId} skillId={sheet.skillId} onClose={() => setSheet(null)} />}
    </div>
  );
}

function GapsCard({ people, skills, all, today, onOpen }: { people: Member[]; skills: Skill[]; all: SkillAssessment[]; today: string; onOpen: (m: string, s: string) => void }) {
  const rows = people.map(p => ({ p, g: gaps(p.id, skills, all) })).filter(x => x.g.length);
  return (
    <Card title="Gaps to close">
      {!rows.length ? <p class="muted small" style={{ margin: 0 }}>No targets above the current level. Set a target when you rate a skill.</p> : rows.map(({ p, g }) => (
        <div key={p.id}>
          <div class="small" style={{ fontWeight: 650, marginTop: 8 }}>{p.isMe ? 'Me' : p.name}</div>
          <ul class="list">
            {g.slice(0, 6).map(x => (
              <li key={x.skill.id} class="item">
                <div class="grow"><button class="plain" onClick={() => onOpen(p.id, x.skill.id)}>{x.skill.name}</button>
                  <div class="s">{SKILL_LEVEL_LABELS[x.level]} → {SKILL_LEVEL_LABELS[x.target]}{x.targetBy ? ` by ${formatDate(x.targetBy, { year: false })}${x.targetBy < today ? ' (past)' : ` (${relativeDays(x.targetBy, today)})`}` : ''}</div></div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}

const levelOptions = SKILL_LEVEL_LABELS.map((l, i) => ({ value: i as SkillLevel, label: `${i} ${l}` }));

/** Rate a member in a skill: level, target, target date and source (SKL-02/03). One record per member and skill, with history. */
export function AssessSheet({ memberId, skillId, onClose }: { memberId: string; skillId: string; onClose: () => void }) {
  const today = todayISO();
  const id = assessmentId(memberId, skillId);
  const prev = app.repo.find('skillAssessment', id);
  const skill = app.repo.find('skill', skillId);
  const m = memberById(memberId);
  const [f, set] = useForm({
    level: (prev?.level ?? 0) as SkillLevel, target: (prev?.target ?? -1) as SkillLevel | -1, targetBy: prev?.targetBy,
    source: (prev?.source ?? 'lead') as AssessSource,
  });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const target = f.target === -1 ? undefined : f.target;
    const next = assess(prev, { level: f.level, target, targetBy: target !== undefined ? f.targetBy : undefined, source: f.source, on: today });
    const label = `${m?.isMe ? 'Me' : m?.shortName || m?.name || 'Member'} · ${skill?.name ?? 'skill'}: ${SKILL_LEVEL_LABELS[f.level]}`;
    const res = await run(label, () => app.cmd.upsert('skillAssessment', id, { memberId, skillId, ...next }, label));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => { await run('Removed rating', () => app.cmd.remove('skillAssessment', id, 'Removed rating')); onClose(); };
  return (
    <Sheet title={`${skill?.name ?? 'Skill'}: ${m?.isMe ? 'me' : m?.shortName || m?.name || ''}`} onClose={onClose}
      footer={<>{prev && <button type="button" class="btn ghost danger" onClick={remove}>Remove</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="assess-form" class="btn primary">Save</button></>}>
      <form id="assess-form" class="form lvl-seg" onSubmit={save}>
        <Errors list={problems} />
        <div class="field"><span class="label">Level now</span>
          <Seg label="Level now" block value={f.level} set={v => set('level', v)} options={levelOptions.map(o => ({ ...o, label: String(o.value) }))} />
          <span class="hint">{f.level} {SKILL_LEVEL_LABELS[f.level]}: {SKILL_LEVEL_HINTS[f.level]}</span></div>
        <div class="field"><span class="label">Target</span>
          <Seg label="Target" block value={f.target} set={v => set('target', v)} options={[{ value: -1 as const, label: 'None' }, ...levelOptions.slice(1).map(o => ({ value: o.value, label: String(o.value) }))]} />
          {f.target !== -1 && <span class="hint">{SKILL_LEVEL_LABELS[f.target]}: {SKILL_LEVEL_HINTS[f.target]}</span>}</div>
        {f.target !== -1 && <DateField label="Target by" value={f.targetBy} set={v => set('targetBy', v)} />}
        <div class="field"><span class="label">Rated by</span>
          <Seg label="Rated by" value={f.source} set={v => set('source', v)} options={(Object.keys(ASSESS_SOURCE_LABELS) as AssessSource[]).map(s => ({ value: s, label: ASSESS_SOURCE_LABELS[s] }))} /></div>
        {prev && prev.history.length > 0 && (
          <p class="faint xs" style={{ margin: 0 }}>History: {prev.history.slice(-6).map(h => `${formatDate(h.on, { year: false })} ${h.level} (${ASSESS_SOURCE_LABELS[h.source].toLowerCase()})`).join(' · ')}</p>
        )}
      </form>
    </Sheet>
  );
}

export function CatalogPage() {
  const skills = allSkills();
  const [editing, setEditing] = useState<Skill | 'new' | null>(null);
  const missing = SAP_SKILLS.flatMap(c => c.names).filter(n => !skills.some(s => s.name.toLowerCase() === n.toLowerCase())).length;
  return (
    <div class="page narrow">
      <div class="page-head">
        <div class="grow"><h1>Skill list</h1><p class="muted small">The skills your projects need. Only yours: nothing is added unless you choose it.</p></div>
        <div class="actions"><button class="btn primary" onClick={() => setEditing('new')}><Icon name="plus" />Add skill</button></div>
      </div>
      {missing > 0 && (
        <div class="notice">
          {skills.length ? `${missing} skills of the SAP starter list are not in yours.` : 'Start from the SAP starter list: ABAP, BTP & CAP, UI, foundations, domain and professional skills.'}{' '}
          <button class="btn sm" onClick={loadSapPack}>Add {missing === skillPackSize() ? 'the SAP starter list' : `the ${missing} missing`}</button>
        </div>
      )}
      {byCategory(skills).map(([c, list]) => (
        <Card key={c} title={c}>
          <ul class="list">
            {list.map(s => (
              <li key={s.id} class="item">
                <div class="grow"><div class="t">{s.name}</div>{s.description && <div class="s">{s.description}</div>}</div>
                <button class="icon-btn" aria-label={`Edit skill: ${s.name}`} onClick={() => setEditing(s)}><Icon name="edit" /></button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {!skills.length && !missing && <Card><p class="muted">No skills.</p></Card>}
      {editing && <SkillForm skill={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function SkillForm({ skill, onClose }: { skill?: Skill; onClose: () => void }) {
  const cats = [...new Set(app.repo.list('skill').map(s => s.category))].sort();
  const [f, set] = useForm({ name: skill?.name ?? '', category: skill?.category ?? '', description: skill?.description ?? '' });
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e?: Event) => {
    e?.preventDefault();
    const dup = app.repo.list('skill').find(s => s.id !== skill?.id && s.name.toLowerCase() === f.name.trim().toLowerCase());
    if (dup) { setProblems([`"${dup.name}" is already in the list.`]); return; }
    const fields = { name: f.name, category: f.category, description: f.description, pack: skill?.pack };
    const label = skill ? `Saved skill: ${f.name}` : `Added skill: ${f.name}`;
    const res = await run(label, () => skill ? app.cmd.update('skill', skill.id, fields, label) : app.cmd.create('skill', fields, label));
    if (res.ok) onClose(); else setProblems(res.problems);
  };
  const remove = async () => {
    if (!skill) return;
    const ratings = app.repo.list('skillAssessment').filter(a => a.skillId === skill.id);
    if (ratings.length && !await confirmDialog({ title: `Delete ${skill.name}?`, body: <p>{ratings.length} rating{ratings.length === 1 ? '' : 's'} of this skill go too. You can undo right after.</p>, confirm: 'Delete', danger: true })) return;
    const label = `Deleted skill: ${skill.name}`;
    await run(label, () => app.cmd.apply(label, [{ id: skill.id, type: 'skill', next: 'delete' }, ...ratings.map(a => ({ id: a.id, type: 'skillAssessment' as const, next: 'delete' as const }))]));
    onClose();
  };
  return (
    <Sheet title={skill ? 'Skill' : 'Add skill'} onClose={onClose}
      footer={<>{skill && <button type="button" class="btn ghost danger" onClick={remove}>Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="skill-form" class="btn primary">Save</button></>}>
      <form id="skill-form" class="form" onSubmit={save}>
        <Errors list={problems} />
        <Text label="Skill" value={f.name} set={v => set('name', v)} placeholder="CAP (Node.js)" maxLength={80} autoFocus />
        <Text label="Area" value={f.category} set={v => set('category', v)} placeholder="BTP & CAP" list="skill-cats" maxLength={60} />
        <datalist id="skill-cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
        <Area label="What it covers (optional)" rows={2} value={f.description} set={v => set('description', v)} maxLength={500} />
      </form>
    </Sheet>
  );
}

/** Skills card on a profile: the biggest gaps and the strongest skills. */
export function MemberSkills({ m }: { m: Member }) {
  const [sheet, setSheet] = useState<string | null>(null);
  const skills = allSkills();
  const all = app.repo.list('skillAssessment');
  const mine = all.filter(a => a.memberId === m.id && skills.some(s => s.id === a.skillId));
  const g = gaps(m.id, skills, all);
  const top = mine.filter(a => a.level > 0 && !g.slice(0, 3).some(x => x.assessment.id === a.id)).sort((a, b) => b.level - a.level).slice(0, 4);
  const name = (id: string) => skills.find(s => s.id === id)?.name ?? '';
  return (
    <Card title="Skills" action={<a class="btn sm" href={`#/skills/member/${m.id}`}>Rate</a>}>
      {!mine.length ? <p class="muted small" style={{ margin: 0 }}>Not rated yet.{skills.length ? '' : ' Start with the skill list.'}</p> : <>
        {g.length > 0 && <><div class="faint xs">Gaps</div>{g.slice(0, 3).map(x => (
          <div key={x.skill.id} class="skill-row"><div class="grow">{x.skill.name}{x.targetBy && <span class="faint xs"> · by {formatDate(x.targetBy, { year: false })}</span>}</div><Level a={x.assessment} label={x.skill.name} onClick={() => setSheet(x.skill.id)} /></div>
        ))}</>}
        {top.length > 0 && <div class="faint xs" style={{ marginTop: 6 }}>Strongest</div>}
        {top.map(a => <div key={a.id} class="skill-row"><div class="grow">{name(a.skillId)}</div><Level a={a} label={name(a.skillId)} onClick={() => setSheet(a.skillId)} /></div>)}
      </>}
      {sheet && <AssessSheet memberId={m.id} skillId={sheet} onClose={() => setSheet(null)} />}
    </Card>
  );
}

