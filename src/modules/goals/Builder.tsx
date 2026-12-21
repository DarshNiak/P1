// Goal builder (GOL-05): a guided form (what exactly, how measured, by when, why it matters), key results with a
// unit, a start and a target (typed in or computed from the data, GOL-06), templates (GOL-08) and live SMART hints.
import { useState } from 'preact/hooks';
import { addDays, todayISO } from '../../core/dates';
import { smartHints } from '../../core/calc/goals';
import { GOAL_TEMPLATES } from '../../core/content/growth';
import { AUTO_METRIC_LABELS, GOAL_CATEGORY_LABELS, KR_UNIT_LABELS, type AutoMetric, type Goal, type GoalCategory, type KeyResult, type KrUnit } from '../../core/model/types';
import { allSkills } from '../../app/data';
import { go } from '../../app/router';
import { app, members, run } from '../../app/state';
import { Card } from '../../ui/bits';
import { Area, Check, DateField, Errors, NumberField, Select, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { MemberPicker } from '../../ui/pickers';

const newId = () => Math.random().toString(36).slice(2, 10);
const addMonths = (d: string, n: number) => addDays(d, Math.round(n * 30.4) - 1);
const unitOptions = (Object.keys(KR_UNIT_LABELS) as KrUnit[]).map(u => ({ value: u, label: KR_UNIT_LABELS[u] }));
const categoryOptions = (Object.keys(GOAL_CATEGORY_LABELS) as GoalCategory[]).map(c => ({ value: c, label: GOAL_CATEGORY_LABELS[c] }));
/** Computed metrics that fit a unit */
const AUTO_FOR: Record<KrUnit, AutoMetric[]> = { hours: ['learning-hours'], level: ['skill-level'], bool: ['cert-passed'], count: ['items-done', 'wins'], '%': [] };

type KrDraft = Omit<KeyResult, 'baseline' | 'target' | 'current'> & { baseline?: number; target?: number; current?: number };
const blankKr = (): KrDraft => ({ id: newId(), metric: '', unit: 'hours', direction: 'up', baseline: 0, target: undefined });

export function GoalBuilder({ params }: { params: Record<string, string> }) {
  const editing = params.id ? app.repo.find('goal', params.id) : undefined;
  if (params.id && !editing) return <div class="page"><Card><p>This goal no longer exists. <a href="#/goals">All goals</a></p></Card></div>;
  return <Builder key={params.id ?? params.member ?? 'new'} goal={editing} memberId={params.member} />;
}

function Builder({ goal, memberId }: { goal?: Goal; memberId?: string }) {
  const today = todayISO();
  const skills = allSkills();
  const [f, set, setAll] = useForm({
    memberId: goal?.memberId ?? memberId ?? '',
    title: goal?.title ?? '',
    why: goal?.why ?? '',
    category: (goal?.category ?? 'skill') as GoalCategory,
    start: (goal?.start ?? today) as string | undefined,
    due: (goal?.due ?? addMonths(today, 3)) as string | undefined,
    skillIds: goal?.skillIds ?? [] as string[],
  });
  const [krs, setKrs] = useState<KrDraft[]>(goal?.keyResults.map(k => ({ ...k })) ?? [blankKr()]);
  const [problems, setProblems] = useState<string[]>([]);
  const people = members({ withMe: true });
  const who = app.repo.find('member', f.memberId);

  const useTemplate = (id: string) => {
    const t = GOAL_TEMPLATES.find(x => x.id === id);
    if (!t) return;
    const byName = new Map(skills.map(s => [s.name.toLowerCase(), s.id]));
    const start = f.start ?? today;
    setAll({ ...f, title: t.title, why: t.why, category: t.category, due: addMonths(start, t.months), skillIds: (t.skills ?? []).map(n => byName.get(n.toLowerCase())).filter((x): x is string => !!x) });
    setKrs(t.keyResults.map(k => {
      const skillId = k.skill ? byName.get(k.skill.toLowerCase()) : undefined;
      // a skill-level key result needs the skill in the catalog; without it the level is typed in
      const auto = k.auto && (k.auto !== 'skill-level' || skillId) ? { metric: k.auto, skillId } : undefined;
      return { id: newId(), metric: k.metric, unit: k.unit, direction: 'up', baseline: k.baseline, target: k.target, current: k.baseline, auto };
    }));
  };
  const setKr = (i: number, patch: Partial<KrDraft>) => setKrs(krs.map((k, j) => {
    if (j !== i) return k;
    const next = { ...k, ...patch };
    if (patch.unit && next.auto && !AUTO_FOR[patch.unit].includes(next.auto.metric)) next.auto = undefined;
    if (patch.unit === 'bool') { next.baseline = 0; next.target = 1; }
    return next;
  }));

  const cleanKrs = (): KeyResult[] => krs.filter(k => k.metric.trim()).map(k => ({
    id: k.id, metric: k.metric.trim(), unit: k.unit, direction: k.direction, auto: k.auto,
    baseline: k.baseline ?? 0, target: k.target ?? 0, current: k.current ?? k.baseline ?? 0,
  }));
  const hints = smartHints({ title: f.title, why: f.why, start: f.start, due: f.due, keyResults: cleanKrs() });

  const save = async (status: Goal['status']) => {
    if (!f.memberId) { setProblems(['Pick whose goal it is.']); return; }
    const fields = {
      memberId: f.memberId, title: f.title, why: f.why, category: f.category, start: f.start ?? '', due: f.due ?? '',
      status, keyResults: cleanKrs(), checkIns: goal?.checkIns ?? [], skillIds: f.skillIds,
    };
    const label = goal ? `Saved goal: ${f.title}` : status === 'active' ? `Goal set: ${f.title}` : `Saved draft: ${f.title}`;
    const res = await run(label, () => goal ? app.cmd.update('goal', goal.id, fields, label) : app.cmd.create('goal', fields, label));
    if (res.ok) go(`/goals/${res.value.id}`); else setProblems(res.problems);
  };
  const keep = goal && goal.status !== 'draft' ? goal.status : undefined;

  return (
    <div class="page narrow">
      <div class="page-head"><div class="grow"><h1>{goal ? 'Edit goal' : 'New goal'}</h1>
        <p class="muted small">A goal is measurable: at least one key result with a number, and a date.</p></div></div>
      <Errors list={problems} />
      <Card>
        <div class="form">
          {!goal && !memberId && <MemberPicker label="Whose goal" value={f.memberId ? [f.memberId] : []} set={v => set('memberId', v[0] ?? '')} list={people} />}
          {!goal && (
            <Select label="Start from a template (optional)" value="" set={useTemplate}
              options={[{ value: '', label: 'Blank goal' }, ...GOAL_TEMPLATES.map(t => ({ value: t.id, label: t.title }))]} />
          )}
          <Text label="What exactly?" hint="One outcome, in plain words." value={f.title} set={v => set('title', v)} placeholder="Deliver a CAP service on BTP on their own" maxLength={200} />
          <Area label="Why does it matter for getting on a project?" rows={2} value={f.why} set={v => set('why', v)} maxLength={1000} placeholder="The next BTP project needs someone who can…" />
          <div class="row2">
            <DateField label="Start" value={f.start} set={v => set('start', v)} />
            <DateField label="By when?" value={f.due} set={v => set('due', v)} />
          </div>
          <div class="chipbar">
            {[1, 3, 6].map(n => <button key={n} type="button" class="btn sm" onClick={() => set('due', addMonths(f.start ?? today, n))}>{n} month{n === 1 ? '' : 's'}</button>)}
          </div>
          <Select label="Kind of goal" value={f.category} set={v => set('category', v)} options={categoryOptions} />
        </div>
      </Card>

      <Card title="How will you measure it?" action={krs.length < 4 && <button type="button" class="btn sm" onClick={() => setKrs([...krs, blankKr()])}><Icon name="plus" />Key result</button>}>
        <div class="form">
          {krs.map((k, i) => (
            <div key={k.id} class="kr-edit">
              <div class="actions" style={{ alignItems: 'flex-end' }}>
                <div class="grow"><Text label={`Key result ${i + 1}`} value={k.metric} set={v => setKr(i, { metric: v })} placeholder="Learning hours" maxLength={160} /></div>
                <button type="button" class="icon-btn" aria-label={`Remove key result ${i + 1}`} onClick={() => setKrs(krs.filter((_, j) => j !== i))}><Icon name="trash" /></button>
              </div>
              <div class="row2">
                <Select label="Unit" value={k.unit} set={v => setKr(i, { unit: v })} options={unitOptions} />
                {AUTO_FOR[k.unit].length > 0 && (
                  <Select label="Value comes from" value={k.auto?.metric ?? ''} set={v => setKr(i, { auto: v ? { metric: v as AutoMetric, skillId: v === 'skill-level' ? (k.auto?.skillId ?? skills[0]?.id) : undefined } : undefined })}
                    options={[{ value: '', label: 'Check-ins (typed in)' }, ...AUTO_FOR[k.unit].filter(m => m !== 'skill-level' || skills.length).map(m => ({ value: m, label: AUTO_METRIC_LABELS[m] }))]} />
                )}
              </div>
              {k.auto?.metric === 'skill-level' && (
                <Select label="Skill" value={k.auto.skillId ?? ''} set={v => setKr(i, { auto: { metric: 'skill-level', skillId: v } })} options={skills.map(s => ({ value: s.id, label: s.name }))} />
              )}
              {k.unit !== 'bool' && (
                <div class="row2">
                  <NumberField label="From" value={k.baseline} set={v => setKr(i, { baseline: v, current: k.current === k.baseline ? v : k.current })} step={0.5} />
                  <NumberField label="To" value={k.target} set={v => setKr(i, { target: v })} step={0.5} />
                </div>
              )}
              {k.unit !== 'bool' && !k.auto && <Check checked={k.direction === 'down'} set={on => setKr(i, { direction: on ? 'down' : 'up' })}>Lower is better</Check>}
            </div>
          ))}
          {!krs.length && <p class="muted small">No key result yet: it can be saved as a draft only.</p>}
        </div>
      </Card>

      {skills.length > 0 && (
        <Card title="Skills it builds (optional)">
          <div class="toggle-chips" role="group" aria-label="Skills it builds">
            {skills.map(s => {
              const on = f.skillIds.includes(s.id);
              return <button key={s.id} type="button" aria-pressed={on} class={on ? 'on' : ''} onClick={() => set('skillIds', on ? f.skillIds.filter(x => x !== s.id) : [...f.skillIds, s.id])}>{s.name}</button>;
            })}
          </div>
        </Card>
      )}

      {hints.length > 0 && (
        <div class="notice warn" role="status">
          <b>Make it SMART</b>
          <ul class="hints">{hints.map(h => <li key={h}>{h}</li>)}</ul>
        </div>
      )}

      <div class="actions">
        <span class="spacer" />
        <a class="btn" href={goal ? `#/goals/${goal.id}` : '#/goals'}>Cancel</a>
        {keep ? <button type="button" class="btn primary" onClick={() => save(keep)}>Save</button> : <>
          <button type="button" class="btn" onClick={() => save('draft')}>Save as draft</button>
          <button type="button" class="btn primary" onClick={() => save('active')}><Icon name="flag" />Save and start{who ? ` for ${who.isMe ? 'me' : who.shortName || who.name}` : ''}</button>
        </>}
      </div>
    </div>
  );
}
