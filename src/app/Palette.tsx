// Command palette (Ctrl/⌘+K): go to any page, run a common action, open a person or any record found by search.
// Keyboard: ↑ ↓ to move, Enter to run, Esc to close. Also the shortcut list (?).
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { navItems } from '../modules';
import { search } from '../modules/capture/Search';
import { openCapture } from '../modules/capture/Capture';
import { Icon, type IconName } from '../ui/icons';
import { toggleDensity } from './prefs';
import { go } from './router';
import { members, undoLast } from './state';

export const paletteOpen = signal(false);
export const helpOpen = signal(false);
export const openPalette = () => { paletteOpen.value = true; };

interface Cmd { id: string; label: string; hint?: string; icon: IconName; group: string; run: () => void; keys?: string }

/** G then a letter: go to a page. Kept in one place so the help list and the handler agree. */
export const GO_KEYS: Record<string, { path: string; label: string }> = {
  t: { path: '/today', label: 'Today' }, m: { path: '/team', label: 'Team' }, o: { path: '/one-on-one', label: '1:1s' },
  l: { path: '/lead', label: 'Lead' }, a: { path: '/allocation', label: 'Allocation' }, g: { path: '/goals', label: 'Goals' },
  p: { path: '/points', label: 'Open points' }, w: { path: '/wins', label: 'Wins' }, r: { path: '/reports', label: 'Reports' },
  e: { path: '/events', label: 'Team events' }, h: { path: '/plan', label: 'Path ahead' }, i: { path: '/ai', label: 'AI Exchange' },
  s: { path: '/settings', label: 'Settings' },
};

function commands(): Cmd[] {
  const nav: Cmd[] = navItems().map(n => {
    const k = Object.entries(GO_KEYS).find(([, v]) => v.path === n.path)?.[0];
    return { id: `go:${n.path}`, label: n.label, icon: n.icon, group: 'Go to', run: () => go(n.path), keys: k ? `G ${k.toUpperCase()}` : undefined };
  });
  const actions: Cmd[] = [
    { id: 'capture', label: 'Quick capture', hint: 'win, point or note', icon: 'plus', group: 'Do', run: () => openCapture(), keys: 'N' },
    { id: 'win', label: 'Log a win', icon: 'star', group: 'Do', run: () => openCapture('win') },
    { id: 'point', label: 'Add an open point', icon: 'checklist', group: 'Do', run: () => openCapture('point') },
    { id: 'event', label: 'Plan a team event', icon: 'users', group: 'Do', run: () => go('/events/new') },
    { id: 'weekly', label: 'Weekly report', icon: 'file', group: 'Do', run: () => go('/reports/new/weekly') },
    { id: 'reflection', label: 'Weekly reflection', icon: 'edit', group: 'Do', run: () => go('/lead/reflection') },
    { id: 'assess', label: 'Self-assessment', icon: 'target', group: 'Do', run: () => go('/lead/assessment') },
    { id: 'prep', label: 'Manager 1:1 prep', icon: 'clipboard', group: 'Do', run: () => go('/lead/prep') },
    { id: 'scenario', label: 'What-if scenarios', hint: 'allocation', icon: 'layers', group: 'Do', run: () => go('/allocation/scenarios') },
    { id: 'ai', label: 'Export AI pack', icon: 'bulb', group: 'Do', run: () => go('/ai') },
    { id: 'search', label: 'Search everything', icon: 'search', group: 'Do', run: () => go('/search'), keys: '/' },
    { id: 'density', label: 'Switch Focus / Full', icon: 'focus', group: 'Do', run: () => toggleDensity(), keys: 'D' },
    { id: 'undo', label: 'Undo the last change', icon: 'undo', group: 'Do', run: () => void undoLast(), keys: 'Ctrl Z' },
    { id: 'help', label: 'Keyboard shortcuts', icon: 'info', group: 'Do', run: () => { helpOpen.value = true; }, keys: '?' },
  ];
  const people: Cmd[] = members().flatMap(m => [
    { id: `m:${m.id}`, label: m.name, hint: m.role, icon: 'user' as IconName, group: 'People', run: () => go(`/member/${m.id}`) },
    { id: `1on1:${m.id}`, label: `1:1 with ${m.shortName || m.name}`, icon: 'chat' as IconName, group: 'People', run: () => go(`/one-on-one/start/${m.id}`) },
  ]);
  return [...nav, ...actions, ...people];
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Words in any order; a word matches the start of a word in the label first. */
export function rank(list: Cmd[], q: string): Cmd[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return list.filter(c => c.group !== 'People' || !c.id.startsWith('1on1:'));
  return list.map(c => {
    const t = norm(`${c.label} ${c.hint ?? ''}`);
    if (!words.every(w => t.includes(w))) return null;
    const score = words.reduce((s, w) => s + (t.startsWith(w) ? 3 : new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t) ? 2 : 1), 0);
    return { c, score };
  }).filter((x): x is { c: Cmd; score: number } => !!x).sort((a, b) => b.score - a.score).map(x => x.c);
}

export function Palette() {
  if (!paletteOpen.value) return null;
  return <PaletteDialog />;
}

function PaletteDialog() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const prev = useRef<Element | null>(document.activeElement);
  useEffect(() => { input.current?.focus(); return () => (prev.current as HTMLElement | null)?.focus?.(); }, []);
  const cmds = rank(commands(), q);
  const found: Cmd[] = q.trim().length >= 2 ? search(q).slice(0, 8).map((h, i) => ({ id: `s:${i}`, label: h.title, hint: `${h.kind}${h.sub ? ' · ' + h.sub : ''}`, icon: 'search' as IconName, group: 'Found', run: () => { location.hash = h.href; } })) : [];
  const all = [...cmds.slice(0, 30), ...found];
  const close = () => { paletteOpen.value = false; };
  const runAt = (i: number) => { const c = all[i]; if (!c) return; close(); c.run(); };
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(all.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); runAt(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  let lastGroup = '';
  return (
    <div class="backdrop palette-bd" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <div class="palette-in"><Icon name="search" />
          <input ref={input} autoFocus class="palette-q" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={all[sel] ? `pc-${sel}` : undefined}
            aria-label="Type a command, a page or a name" placeholder="Type a command, a page or a name…" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} onKeyDown={onKey} />
          <kbd>Esc</kbd>
        </div>
        <ul id="palette-list" class="palette-list" role="listbox" ref={listRef} aria-label="Commands">
          {all.length === 0 && <li class="faint small palette-empty">Nothing matches.</li>}
          {all.map((c, i) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return [
              head && <li key={`h-${head}`} role="presentation" class="palette-g">{head}</li>,
              <li key={c.id} id={`pc-${i}`} role="option" aria-selected={i === sel} class={i === sel ? 'on' : ''} onMouseMove={() => i !== sel && setSel(i)} onClick={() => runAt(i)}>
                <Icon name={c.icon} /><span class="grow">{c.label}{c.hint ? <span class="faint"> · {c.hint}</span> : null}</span>{c.keys && <kbd>{c.keys}</kbd>}
              </li>,
            ];
          })}
        </ul>
      </div>
    </div>
  );
}

export function ShortcutHelp() {
  if (!helpOpen.value) return null;
  const close = () => { helpOpen.value = false; };
  const rows: [string, string][] = [
    ['Ctrl K / ⌘ K', 'Command palette'], ['N', 'Quick capture'], ['/', 'Search'], ['D', 'Focus / Full'], ['Ctrl Z / ⌘ Z', 'Undo'], ['?', 'This list'], ['Esc', 'Close a sheet or dialog'],
    ...Object.entries(GO_KEYS).map(([k, v]) => [`G ${k.toUpperCase()}`, v.label] as [string, string]),
  ];
  return (
    <div class="backdrop center" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <h2>Keyboard shortcuts</h2>
        <table class="keys"><tbody>{rows.map(([k, l]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{l}</td></tr>)}</tbody></table>
        <div class="actions end"><button class="btn primary" autoFocus onClick={close}>Close</button></div>
      </div>
    </div>
  );
}
