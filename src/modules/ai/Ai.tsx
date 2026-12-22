// AI Exchange (PRD §6.19): export a pack → give it to an AI assistant → import its answer → review in the AI Inbox.
// There is no AI in the app, and nothing from an answer changes your data until you accept it.
import { useState } from 'preact/hooks';
import { formatDate, todayISO } from '../../core/dates';
import { ulid } from '../../core/ids';
import { LOW_RISK, extractJson, parseInsights, planAccept, planBatchUndo, type Edits } from '../../core/ai/insights';
import { DEFAULT_OPTIONS, PROMPT, buildPack, packFileName } from '../../core/ai/pack';
import { AI_KIND_LABELS, AI_PURPOSES, type AiExchange, type AiPackOptions, type AiPurpose, type AiSuggestion } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { canShareFile, downloadFile, pickFile, readText } from '../../app/files';
import { shortName, teamData } from '../../app/data';
import { go } from '../../app/router';
import { app, members, run } from '../../app/state';
import { Card, Chip, Empty } from '../../ui/bits';
import { MemberPicker } from '../../ui/pickers';
import { Check, DateField, NumberField, Seg, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { toast } from '../../ui/toast';

export const exchanges = () => app.repo.list('aiExchange').slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const suggestionsOf = (exchangeId: string) => app.repo.list('aiSuggestion').filter(s => s.exchangeId === exchangeId);
export const newSuggestions = () => app.repo.list('aiSuggestion').filter(s => s.status === 'new');

export function AiPage() {
  const list = exchanges();
  const imports = list.filter(x => x.direction === 'import');
  const waiting = newSuggestions().length;
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>AI Exchange</h1><p class="muted small">Ask an AI assistant (such as Claude) for a review of your team. The app has no AI: you export a file, the AI answers with a file, and you decide what to keep.</p></div>
        {waiting > 0 && <div class="actions"><a class="btn primary" href={`#/ai/inbox/${imports[0]?.id ?? ''}`}><Icon name="bulb" />AI Inbox ({waiting})</a></div>}
      </div>
      <ol class="steps">
        <li><strong>Export</strong> the AI pack below (names are replaced by codes by default).</li>
        <li><strong>Upload</strong> it to the AI with the prompt (Copy prompt), and add your own question if you like.</li>
        <li><strong>Import</strong> the JSON file the AI sends back, then review each suggestion.</li>
      </ol>
      <div class="grid2">
        <ExportCard />
        <ImportCard />
      </div>
      <Card title="History" pad={!list.length}>
        {!list.length ? <p class="muted small" style={{ margin: 0 }}>No exports yet.</p> : (
          <ul class="list">{list.map(x => <HistoryRow key={x.id} x={x} />)}</ul>
        )}
      </Card>
    </div>
  );
}

function HistoryRow({ x }: { x: AiExchange }) {
  const when = `${formatDate(x.createdAt.slice(0, 10), { year: false })} ${x.createdAt.slice(11, 16)}`;
  if (x.direction === 'export') return (
    <li class="item"><Icon name="download" /><div class="grow"><div class="t">Pack exported · {x.options?.purpose}</div>
      <div class="s">{when} · {x.counts.people ?? 0} people{x.options?.pseudonymise ? ' · codes instead of names' : ' · with names'}{x.options?.freeText ? ' · with free text' : ''}</div></div></li>
  );
  const s = suggestionsOf(x.id);
  const acc = s.filter(y => y.status === 'accepted' || y.status === 'edited').length, dis = s.filter(y => y.status === 'dismissed').length;
  return (
    <li><a class="row" href={`#/ai/inbox/${x.id}`}><Icon name="upload" /><div class="grow"><div class="t">Answer imported{x.fileName ? ` · ${x.fileName}` : ''}</div>
      <div class="s">{when} · {s.length} suggestions: {acc} kept, {dis} dismissed, {s.length - acc - dis} to review{x.counts.rejected ? ` · ${x.counts.rejected} refused` : ''}</div></div></a></li>
  );
}

function ExportCard() {
  const [o, setO] = useState<AiPackOptions>(DEFAULT_OPTIONS);
  const set = <K extends keyof AiPackOptions>(k: K, v: AiPackOptions[K]) => setO({ ...o, [k]: v });
  const team = members();
  const exportPack = async () => {
    const exportId = ulid();
    const td = teamData();
    const { pack, pseudonyms, counts } = buildPack(td, o, exportId);
    const name = packFileName(td.today);
    const text = JSON.stringify(pack, null, 2);
    const res = await run('Exported the AI pack', () => app.cmd.create('aiExchange', { direction: 'export', exportId, options: o, pseudonyms, counts }, 'Exported the AI pack'), { undo: false });
    if (!res.ok) return;
    if (canShareFile(name, text) && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [new File([text], name, { type: 'application/json' })], title: name }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    downloadFile(name, text);
  };
  return (
    <Card title="1 · Export the AI pack">
      <div class="form">
        <div class="field"><span class="label">What should the AI look at?</span>
          <select class="select" aria-label="Purpose" value={o.purpose} onChange={e => set('purpose', (e.target as HTMLSelectElement).value as AiPurpose)}>
            {AI_PURPOSES.map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
          </select>
        </div>
        <div class="field"><span class="label">Who</span>
          <Seg label="Who" block value={o.scope} set={v => set('scope', v)} options={[{ value: 'team', label: 'Whole team' }, { value: 'members', label: 'Some people' }, { value: 'me', label: 'Me only' }]} />
        </div>
        {o.scope === 'members' && <MemberPicker label="People" multi value={o.memberIds ?? []} set={v => set('memberIds', v)} list={team} />}
        <NumberField label="Look ahead (weeks)" value={o.horizonWeeks} set={v => set('horizonWeeks', Math.max(4, Math.min(52, v ?? 12)))} min={4} max={52} />
        <Check checked={o.pseudonymise} set={v => set('pseudonymise', v)}>Replace names with codes (P1, P2 …; clients left out). The key stays in this app.</Check>
        <Check checked={o.freeText} set={v => set('freeText', v)}>Include free text (notes, point details, reflections). Off by default.</Check>
        {!o.pseudonymise && <p class="notice small">Names will be in the file. Only send it to an AI tool your company allows for this data.</p>}
      </div>
      <div class="actions">
        <button class="btn primary" onClick={exportPack} disabled={o.scope === 'members' && !o.memberIds?.length}><Icon name="download" />Export AI pack</button>
        <button class="btn" onClick={() => copyText(PROMPT, 'Prompt copied')}><Icon name="copy" />Copy prompt</button>
      </div>
    </Card>
  );
}

function ImportCard() {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const importText = async (raw: string, fileName?: string) => {
    setProblem('');
    setBusy(true);
    try {
      const today = todayISO();
      const p = parseInsights(extractJson(raw), app.repo.list('aiExchange'), app.repo, today);
      const id = ulid();
      const changes = [
        { id, type: 'aiExchange' as const, next: { direction: 'import', exportId: p.exportRec.exportId, options: p.exportRec.options, fileName, ...p.exchange, counts: p.exchange.counts, warnings: [...(p.exchange.warnings ?? []), ...p.rejected.map(r => `Refused "${r.title}": ${r.why}`)] } },
        ...p.suggestions.map(s => ({ id: ulid(), type: 'aiSuggestion' as const, next: { ...s, exchangeId: id } as Record<string, unknown> })),
      ];
      const label = `Imported ${p.suggestions.length} AI suggestion${p.suggestions.length === 1 ? '' : 's'}`;
      const res = await run(label, () => app.cmd.apply(label, changes, { src: `ai:${id}` }));
      if (res.ok) { setText(''); go(`/ai/inbox/${id}`); } else setProblem(res.problems.join(' '));
    } catch (e) { setProblem((e as Error).message); }
    setBusy(false);
  };
  const fromFile = async () => {
    const f = await pickFile();
    if (f) await importText(await readText(f), f.name.slice(0, 200));
  };
  return (
    <Card title="2 · Import the AI's answer">
      <p class="muted small">The answer is a file named like team-compass-ai-insights-….json, or a JSON block you can paste.</p>
      {problem && <div class="notice error" role="alert">{problem}</div>}
      <div class="actions"><button class="btn primary" onClick={fromFile} disabled={busy}><Icon name="upload" />Choose the answer file</button></div>
      <div class="field" style={{ marginTop: 12 }}>
        <label class="label" for="ai-paste">Or paste the answer</label>
        <textarea id="ai-paste" class="textarea" rows={4} value={text} onInput={e => setText((e.target as HTMLTextAreaElement).value)} placeholder='{ "format": "team-compass.ai-insights", … }' />
      </div>
      <div class="actions"><button class="btn" onClick={() => importText(text)} disabled={busy || !text.trim()}>Import pasted answer</button></div>
    </Card>
  );
}

// ---------------- AI Inbox (AIX-05)
export function AiInbox({ params }: { params: Record<string, string> }) {
  const x = app.repo.find('aiExchange', params.id);
  const [show, setShow] = useState<'new' | 'all'>('new');
  if (!x || x.direction !== 'import') return <div class="page"><Card><Empty icon="bulb" title="Nothing to review" action={<a class="btn" href="#/ai">AI Exchange</a>}>Import an AI answer first.</Empty></Card></div>;
  const all = suggestionsOf(x.id).sort((a, b) => ['high', 'medium', 'low'].indexOf(a.priority) - ['high', 'medium', 'low'].indexOf(b.priority) || a.createdAt.localeCompare(b.createdAt));
  const list = show === 'new' ? all.filter(s => s.status === 'new') : all;
  const lowRisk = all.filter(s => s.status === 'new' && LOW_RISK.includes(s.kind));
  const kept = all.filter(s => s.status === 'accepted' || s.status === 'edited');
  const acceptAll = async () => {
    const today = todayISO();
    const changes = lowRisk.flatMap(s => planAccept(s, x, app.repo, today).changes);
    await run(`Kept ${lowRisk.length} tips and reminders`, () => app.cmd.apply(`Kept ${lowRisk.length} tips and reminders`, changes, { src: `ai:${x.id}` }));
  };
  const undoAll = async () => {
    const changes = planBatchUndo(x.id, app.repo);
    await run(`Undid ${kept.length} AI changes`, () => app.cmd.apply(`Undid ${kept.length} AI changes`, changes, { src: `ai:${x.id}` }));
  };
  return (
    <div class="page">
      <div class="page-head">
        <div class="grow"><h1>AI Inbox</h1><p class="muted small">Answer imported {formatDate(x.createdAt.slice(0, 10))}. Nothing changes until you accept it.</p></div>
      </div>
      {x.summary && <Card title="Summary"><p style={{ margin: 0 }}>{x.summary}</p></Card>}
      {(x.warnings ?? []).length > 0 && <div class="notice">{x.warnings!.map((w, i) => <div key={i}>{w}</div>)}</div>}
      <div class="actions" style={{ margin: '12px 0' }}>
        <Seg label="Show" value={show} set={setShow} options={[{ value: 'new', label: `To review (${all.filter(s => s.status === 'new').length})` }, { value: 'all', label: `All (${all.length})` }]} />
        <span class="spacer" />
        {lowRisk.length > 0 && <button class="btn" onClick={acceptAll}>Keep all tips & reminders ({lowRisk.length})</button>}
        {kept.length > 0 && <button class="btn ghost danger" onClick={undoAll}><Icon name="undo" />Undo all kept from this answer</button>}
      </div>
      {list.length === 0 ? <Card><p class="muted small" style={{ margin: 0 }}>{all.length ? 'All reviewed.' : 'This answer had no suggestions.'}</p></Card>
        : list.map(s => <SuggestionCard key={s.id} s={s} x={x} />)}
      {(x.risks ?? []).length > 0 && (
        <Card title="Risks the AI sees">
          <ul class="list">{x.risks!.map((r, i) => <li key={i} class="item"><div class="grow"><div class="t">{r.title}</div><div class="s">{[r.memberId ? shortName(r.memberId) : '', r.mitigation].filter(Boolean).join(' · ')}</div></div>{r.severity && <Chip kind={r.severity === 'high' ? 'risk' : r.severity === 'medium' ? 'warn' : 'muted'}>{r.severity}</Chip>}</li>)}</ul>
        </Card>
      )}
      {(x.leadCoaching ?? []).length > 0 && (
        <Card title="Coaching for you"><p class="faint xs">Also shown on the Lead page until the next import.</p><LeadTips list={x.leadCoaching!} /></Card>
      )}
    </div>
  );
}

export function LeadTips({ list }: { list: { title: string; why?: string; tryThisWeek?: string }[] }) {
  return <ul class="list">{list.map((t, i) => <li key={i} class="item"><Icon name="bulb" /><div class="grow"><div class="t">{t.title}</div><div class="s">{[t.why, t.tryThisWeek ? `Try this week: ${t.tryThisWeek}` : ''].filter(Boolean).join(' · ')}</div></div></li>)}</ul>;
}

/** What accepting will create or change, in words (AIX-05 preview) */
function preview(s: AiSuggestion): string {
  const p = s.payload as Record<string, any>;
  const who = s.subjectRef ? shortName(s.subjectRef) : '';
  switch (s.kind) {
    case 'goal.create': return `Creates a goal for ${who}: "${p.title}", due ${p.due}${Array.isArray(p.keyResults) && p.keyResults.length ? `, ${p.keyResults.length} key result${p.keyResults.length > 1 ? 's' : ''}` : ' (as a draft: no key result)'}.`;
    case 'goal.keyResult.update': return `Records ${p.value} as a check-in on the goal.`;
    case 'learning.create': return `Adds learning for ${who}: "${p.title}"${p.plannedHours ? `, ${p.plannedHours} h` : ''}${p.due ? `, due ${p.due}` : ''}.`;
    case 'learningPath.create': return `Adds the path "${p.path}" for ${who} with ${(p.items ?? []).length} steps.`;
    case 'skill.target': return `Sets ${who}'s target in ${p.skill} to level ${p.target}${p.by ? ` by ${p.by}` : ''}.`;
    case 'openPoint.create': return `Adds an open point${who ? ` about ${who}` : ''}: "${p.title}".`;
    case 'nudge.create': return `Reminds you on ${p.on}: "${p.title}".`;
    case 'teamEvent.create': return `Reminds you on ${p.date} to hold the event "${p.title}".`;
    case 'pipeline.candidate': return `Proposes ${who} as a candidate.`;
    case 'report.narrative': return 'Puts this text into your current draft report.';
    case 'lead.tip': return p.tryThisWeek ? `Try this week: ${p.tryThisWeek}` : 'Keeps the tip on the Lead page.';
    case 'forecast': return 'Keeps the forecast (no change to your data).';
  }
}
const dateKey = (s: AiSuggestion) => (s.kind === 'nudge.create' ? 'on' : s.kind === 'teamEvent.create' ? 'date' : s.kind === 'skill.target' ? 'by' : ['goal.create', 'learning.create', 'openPoint.create'].includes(s.kind) ? 'due' : undefined);

function SuggestionCard({ s, x }: { s: AiSuggestion; x: AiExchange }) {
  const [editing, setEditing] = useState(false);
  const dk = dateKey(s);
  const [e, setE] = useState<Edits>({});
  const p = s.payload as Record<string, any>;
  const accept = async (edits: Edits = {}) => {
    try {
      const plan = planAccept(s, x, app.repo, todayISO(), edits);
      const res = await run(plan.label, () => app.cmd.apply(plan.label, plan.changes, { src: `ai:${x.id}` }));
      if (res.ok) setEditing(false);
    } catch (err) { toast((err as Error).message, { kind: 'error' }); }
  };
  const dismiss = () => run('Dismissed', () => app.cmd.update('aiSuggestion', s.id, { status: 'dismissed', decidedOn: todayISO() }, 'Dismissed'));
  const decided = s.status !== 'new';
  return (
    <section class={`card ai-card ${decided ? 'decided' : ''}`} aria-label={s.title}>
      <div class="card-b">
        <div class="chips"><Chip kind="accent">{AI_KIND_LABELS[s.kind]}</Chip>{s.subjectRef && <Chip>{shortName(s.subjectRef)}</Chip>}
          {s.priority === 'high' && <Chip kind="warn">high priority</Chip>}
          {decided && <Chip kind={s.status === 'dismissed' ? 'muted' : 'ok'}>{s.status === 'edited' ? 'kept (edited)' : s.status === 'accepted' ? 'kept' : 'dismissed'}</Chip>}</div>
        <h3 class="ai-title">{s.title}</h3>
        {s.rationale && <p class="muted small">{s.rationale}</p>}
        <p class="small ai-preview"><Icon name="info" /> {preview(s)}</p>
        {s.kind === 'report.narrative' && <ul class="small">{['headline', 'highlights', 'risks', 'asks', 'nextFocus'].flatMap(k => (Array.isArray(p[k]) ? p[k] : p[k] ? [p[k]] : []).map((t: string, i: number) => <li key={k + i}><span class="faint">{k}:</span> {t}</li>))}</ul>}
        {editing && (
          <div class="form ai-edit">
            {!['goal.keyResult.update', 'pipeline.candidate', 'report.narrative', 'skill.target', 'forecast'].includes(s.kind) && <Text label="Title" value={e.title ?? (p.title ?? s.title)} set={v => setE({ ...e, title: v })} />}
            {dk && <DateField label="Date" value={e.date ?? p[dk]} set={v => setE({ ...e, date: v })} />}
            {s.kind === 'learning.create' && <NumberField label="Planned hours" value={e.hours ?? p.plannedHours} set={v => setE({ ...e, hours: v })} min={0} max={500} />}
          </div>
        )}
        {!decided && (
          <div class="actions">
            {editing ? <>
              <button class="btn primary" onClick={() => accept(e)}>Save and keep</button>
              <button class="btn" onClick={() => setEditing(false)}>Cancel</button>
            </> : <>
              <button class="btn primary" onClick={() => accept()}>Accept</button>
              {!['forecast', 'goal.keyResult.update', 'pipeline.candidate', 'report.narrative'].includes(s.kind) && <button class="btn" onClick={() => setEditing(true)}>Edit & accept</button>}
              <button class="btn ghost" onClick={dismiss}>Dismiss</button>
            </>}
          </div>
        )}
      </div>
    </section>
  );
}
