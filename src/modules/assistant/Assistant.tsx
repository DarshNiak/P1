// The assistant: a chat-style page. Type like you would to a colleague; @ suggests people, / suggests actions.
// Replies are answers from the app's data or a confirm card; nothing is saved without a tap, and every save can be
// undone like any other change. The conversation stays on this page until the app is closed (it is not stored).
import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { go } from '../../app/router';
import { members } from '../../app/state';
import { Avatar } from '../../ui/bits';
import { Icon } from '../../ui/icons';
import { ExtLink } from '../../ui/links';
import type { Member } from '../../core/model/types';
import { LeaveForm } from '../leave/LeaveForm';
import { WfhForm } from '../leave/WfhForm';
import { LogForm } from '../learning/forms';
import { NoteForm } from '../capture/NoteForm';
import { PointForm } from '../points/PointForm';
import { WinForm } from '../wins/WinForm';
import { SLASH, examples, handle, personActs, respond, type Act, type FormReq, type Reply } from './brain';

interface Msg { id: number; me?: string; reply?: Reply; saved?: string; problems?: string[]; cancelled?: boolean }
const history = signal<Msg[]>([]);
let seq = 0;

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const nm = (m: Member) => m.shortName || m.name;

/** The @name being typed at the caret, if any: spaces are allowed while the text still starts someone's name. */
function mentionAt(v: string, caret: number, names: string[]): { start: number; q: string } | null {
  const before = v.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null;
  const q = before.slice(at + 1);
  if (!/\s/.test(q)) return { start: at, q };
  return names.some(n => norm(n).startsWith(norm(q))) ? { start: at, q } : null;
}

export function AssistantPage() {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState(0);
  const [form, setForm] = useState<FormReq | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const people = members({ withMe: true });

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [history.value.length]);

  // suggestions: @ → people; / at the start → actions
  const men = mentionAt(text, caret, people.flatMap(m => [m.name, m.shortName ?? '']));
  const slash = !men && text.startsWith('/') ? text.slice(1) : null;
  const peopleSugg = men ? people.filter(m => !men.q || [m.name, m.shortName ?? '', ...(m.aliases ?? []), ...m.name.split(' ')].some(w => norm(w).startsWith(norm(men.q)))).slice(0, 8) : [];
  const slashSugg = slash !== null ? SLASH.filter(s => !slash || norm(s.label).includes(norm(slash))) : [];
  // the name is already typed in full and fits one person: no list, so Enter sends
  const complete = men && peopleSugg.length === 1 && [handle(peopleSugg[0]), peopleSugg[0].name].some(n => norm(n) === norm(men.q.trim()));
  const listLen = men ? (complete ? 0 : peopleSugg.length) : slashSugg.length;
  // a person picked and nothing else typed: offer what to do with them
  const only = text.trim().match(/^@(.+)$/);
  const picked = only ? people.find(m => norm(handle(m)) === norm(only[1].trim())) ?? people.find(m => norm(m.name) === norm(only[1].trim())) : undefined;

  // put the caret where it belongs once the new text is on screen
  const pendingCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = pendingCaret.current, el = input.current;
    if (at === null || !el) return;
    if (el.value !== text) el.value = text;
    pendingCaret.current = null;
    el.focus();
    el.setSelectionRange(at, at);
  }, [text, pendingCaret.current]);
  const setValue = (v: string, at = v.length) => { pendingCaret.current = at; setText(v); setCaret(at); setSel(0); };
  const pickPerson = (m: Member) => {
    if (!men) return;
    const before = text.slice(0, men.start), after = text.slice(caret).replace(/^\S*/, '');
    const ins = `@${handle(m)} `;
    setValue(before + ins + after.replace(/^\s+/, ''), (before + ins).length);
  };
  const pickSlash = (s: typeof SLASH[number]) => { if (/[?]$|^(who|any|open|upcoming|projects|plan|weekly|new|help)/.test(s.text)) send(s.text); else setValue(s.text); };

  const send = (v = text) => {
    const t = v.trim().replace(/^\//, '');
    if (!t) return;
    history.value = [...history.value, { id: ++seq, me: t }, { id: ++seq, reply: respond(t) }].slice(-60);
    setValue('');
  };
  const runAct = (a: Act) => {
    if (a.kind === 'go') go(a.path);
    else if (a.kind === 'form') setForm(a.req);
    else if (a.kind === 'say') { if (a.send) send(a.text); else setValue(a.text); }
  };
  const patch = (id: number, p: Partial<Msg>) => { history.value = history.value.map(m => (m.id === id ? { ...m, ...p } : m)); };

  const keys = (e: KeyboardEvent) => {
    if (listLen) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % listLen); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + listLen) % listLen); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (men) pickPerson(peopleSugg[sel]); else pickSlash(slashSugg[sel]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setValue(text.replace(/@\S*$/, '').replace(/^\/.*/, '')); return; }
    }
    if (e.key === 'Enter') { e.preventDefault(); send(); }
    if (e.key === 'ArrowUp' && !text) { const last = [...history.value].reverse().find(m => m.me); if (last?.me) { e.preventDefault(); setValue(last.me); } }
  };

  const msgs = history.value;
  return (
    <div class="page assistant">
      <div class="chat" role="log" aria-label="Conversation" aria-live="polite">
        {msgs.length === 0 && (
          <div class="chat-hello">
            <div class="chat-icon"><Icon name="sparkle" /></div>
            <h1>How can I help?</h1>
            <p class="muted">Type like you would to a colleague. <b>@</b> picks a person, <b>/</b> lists what I can do. I ask before saving anything, and every change can be undone.</p>
            <div class="chips center">{examples().slice(0, 8).map(t => <button key={t} type="button" class="btn sm" onClick={() => send(t)}>{t}</button>)}</div>
            <p class="faint xs">Works offline; nothing you type leaves this device.</p>
          </div>
        )}
        {msgs.map(m => m.me
          ? <div key={m.id} class="bubble me">{m.me}</div>
          : <Bot key={m.id} msg={m} run={runAct} patch={p => patch(m.id, p)} openForm={setForm} />)}
        <div ref={end} />
      </div>

      <div class="chat-input">
        {listLen > 0 && (
          <ul class="suggest" role="listbox" aria-label={men ? 'People' : 'Actions'}>
            {men ? peopleSugg.map((m, i) => (
              <li key={m.id} role="option" aria-selected={i === sel} class={i === sel ? 'on' : ''} onMouseDown={e => { e.preventDefault(); pickPerson(m); }}>
                <Avatar name={m.name} colour={m.colour} size="sm" /><span class="grow">{m.name}{m.isMe ? ' (me)' : ''}</span><span class="faint xs">{m.role}</span>
              </li>
            )) : slashSugg.map((s, i) => (
              <li key={s.label} role="option" aria-selected={i === sel} class={i === sel ? 'on' : ''} onMouseDown={e => { e.preventDefault(); pickSlash(s); }}>
                <Icon name={s.icon} /><span class="grow">{s.label}</span>
              </li>
            ))}
          </ul>
        )}
        {picked && !listLen && (
          <div class="chips person-acts" aria-label={`What to do with ${nm(picked)}`}>
            {personActs(picked).map((a, i) => a.kind === 'link' ? null : <button key={i} type="button" class="btn sm" onClick={() => runAct(a)}>{a.icon && <Icon name={a.icon} />}{a.label}</button>)}
          </div>
        )}
        <form class="chat-bar" onSubmit={e => { e.preventDefault(); send(); }}>
          <input ref={input} class="input" aria-label="Message the assistant" placeholder="Ask or tell… (@ for people, / for actions)" value={text} autoComplete="off"
            role="combobox" aria-expanded={listLen > 0} aria-autocomplete="list"
            onInput={e => { const el = e.target as HTMLInputElement; setText(el.value); setCaret(el.selectionStart ?? el.value.length); setSel(0); }}
            onKeyUp={e => setCaret((e.target as HTMLInputElement).selectionStart ?? 0)} onClick={e => setCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
            onKeyDown={keys} />
          <button type="submit" class="btn primary send" aria-label="Send" disabled={!text.trim()}><Icon name="send" /></button>
          {msgs.length > 0 && <button type="button" class="icon-btn" aria-label="Clear the conversation" title="Clear" onClick={() => { history.value = []; input.current?.focus(); }}><Icon name="trash" /></button>}
        </form>
      </div>

      {form && <FormSheet req={form} onClose={() => setForm(null)} />}
    </div>
  );
}

function Bot({ msg, run, patch, openForm }: { msg: Msg; run: (a: Act) => void; patch: (p: Partial<Msg>) => void; openForm: (r: FormReq) => void }) {
  const r = msg.reply!;
  const [busy, setBusy] = useState(false);
  const c = r.confirm;
  const doSave = async () => {
    if (!c) return;
    setBusy(true);
    const res = await c.save();
    setBusy(false);
    if (res.ok) patch({ saved: 'Saved. Undo is in the top bar if needed.', problems: undefined }); else patch({ problems: res.problems ?? ['Could not save.'] });
  };
  return (
    <div class="bubble bot">
      <div class="bot-icon" aria-hidden="true"><Icon name="sparkle" /></div>
      <div class="grow stack" style={{ gap: '8px', minWidth: 0 }}>
        <p style={{ margin: 0 }}>{r.text}</p>
        {r.lines && r.lines.length > 0 && (
          <ul class="answer">{r.lines.map((l, i) => (
            <li key={i}>{l.path ? <a href={`#${l.path}`}><b>{l.t}</b>{l.s && <span class="muted"> · {l.s}</span>}</a> : <><b>{l.t}</b>{l.s && <span class="muted"> · {l.s}</span>}</>}</li>
          ))}</ul>
        )}
        {c && (
          <div class={`confirm-card ${msg.saved ? 'done' : ''} ${msg.cancelled ? 'off' : ''}`}>
            <div class="t">{c.title}</div>
            <dl>{c.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {msg.problems && <ul class="errors">{msg.problems.map(p => <li key={p}>{p}</li>)}</ul>}
            {msg.saved ? <p class="ok small" style={{ margin: 0 }}><Icon name="check" /> {msg.saved}</p>
              : msg.cancelled ? <p class="faint small" style={{ margin: 0 }}>Not saved.</p>
                : (
                  <div class="actions">
                    <button type="button" class="btn primary sm" disabled={busy} onClick={doSave}><Icon name="check" />{c.saveLabel}</button>
                    {c.edit && <button type="button" class="btn sm" onClick={() => openForm(c.edit!)}><Icon name="edit" />Edit details</button>}
                    <button type="button" class="btn ghost sm" onClick={() => patch({ cancelled: true })}>Cancel</button>
                  </div>
                )}
          </div>
        )}
        {r.acts.length > 0 && (
          <div class="chips">
            {r.acts.map((a, i) => a.kind === 'link'
              ? <ExtLink key={i} l={a.link} class="btn sm" />
              : <button key={i} type="button" class={`btn sm ${a.kind !== 'say' && a.primary ? 'primary' : ''}`} onClick={() => run(a)}>{a.icon && <Icon name={a.icon} />}{a.label}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

function FormSheet({ req, onClose }: { req: FormReq; onClose: () => void }) {
  switch (req.form) {
    case 'win': return <WinForm memberIds={req.memberIds} title={req.title} date={req.date} onClose={onClose} />;
    case 'point': return <PointForm defaults={{ memberIds: req.memberIds, title: req.title, due: req.due }} onClose={onClose} />;
    case 'note': return <NoteForm memberIds={req.memberIds} text={req.text} onClose={onClose} />;
    case 'leave': return <LeaveForm memberId={req.memberId} start={req.start} end={req.end} kind={req.sick ? 'sick' : undefined} onClose={onClose} />;
    case 'wfh': return <WfhForm memberId={req.memberId} onClose={onClose} />;
    case 'learning': return <LogForm memberId={req.memberId} hours={req.hours} onClose={onClose} />;
  }
}
