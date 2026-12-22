// The app shell: sidebar (PC) / bottom bar (phone), top bar with the Focus ⇄ Full switch, routed page,
// dialogs and toasts. Until setup is done, the first-run setup takes the whole screen.
import { useEffect, useState } from 'preact/hooks';
import { APP_NAME, VERSION } from '../config';
import { navItems, resolveRoute } from '../modules';
import { Card, Empty } from '../ui/bits';
import { DialogHost } from '../ui/dialog';
import { Icon } from '../ui/icons';
import { Toasts } from '../ui/toast';
import { density, toggleDensity } from './prefs';
import { go, route } from './router';
import { Setup } from './Setup';
import { LockScreen } from './LockScreen';
import { locked } from './lock';
import { SyncIndicator } from '../modules/settings/Sync';
import { CaptureFab, CaptureHost, openCapture } from '../modules/capture/Capture';
import { app, settings, undoLast } from './state';
import { newVersion } from './update';
import { GO_KEYS, Palette, ShortcutHelp, helpOpen, openPalette, paletteOpen } from './Palette';

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

function useShortcuts() {
  useEffect(() => {
    let gAt = 0;
    const onKey = (e: KeyboardEvent) => {
      const ready = settings().setupDone && !locked.value;
      // Ctrl/⌘+K works everywhere, also in a field, and toggles the palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && ready) { e.preventDefault(); paletteOpen.value = !paletteOpen.value; return; }
      if (isTyping(e.target) || document.querySelector('.backdrop')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); void undoLast(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (gAt && Date.now() - gAt < 1500) {
        gAt = 0;
        const to = GO_KEYS[k];
        if (to && ready) { e.preventDefault(); go(to.path); }
        return;
      }
      if (k === 'd') toggleDensity();
      if (!ready) return;
      if (k === 'g') { gAt = Date.now(); return; }
      if (k === 'n') { e.preventDefault(); openCapture(); }
      if (e.key === '/') { e.preventDefault(); go('/search'); }
      if (e.key === '?') { e.preventDefault(); helpOpen.value = true; }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

function useScrolled() {
  const [s, set] = useState(false);
  useEffect(() => {
    const on = () => set(window.scrollY > 4);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return s;
}

function DensitySwitch() {
  const focus = density.value === 'focus';
  return (
    <div class="seg" role="radiogroup" aria-label="Detail level (D)">
      <button type="button" role="radio" aria-checked={focus} class={focus ? 'on' : ''} onClick={() => !focus && toggleDensity()} title="Focus: minimal (D)">Focus</button>
      <button type="button" role="radio" aria-checked={!focus} class={!focus ? 'on' : ''} onClick={() => focus && toggleDensity()} title="Full: everything (D)">Full</button>
    </div>
  );
}

export function App() {
  useShortcuts();
  const scrolled = useScrolled();
  const s = settings();
  const { path } = route.value;
  const resolved = resolveRoute(path);
  const nav = navItems();
  const isOn = (p: string, extra: string[] = []) => path === p || path.startsWith(p + '/') || extra.some(x => path.startsWith(x));
  const moreOn = nav.filter(n => n.phone === 'more').some(n => isOn(n.path, n.match)) || path === '/more';
  const title = resolved ? (typeof resolved.route.title === 'function' ? resolved.route.title(resolved.params) : resolved.route.title) : 'Not found';
  const backTo = resolved?.route.back ? (typeof resolved.route.back === 'function' ? resolved.route.back(resolved.params) : resolved.route.back) : null;
  const View = resolved?.route.view;

  useEffect(() => { document.title = s.setupDone ? `${title} · ${APP_NAME}` : APP_NAME; }, [title, s.setupDone]);

  if (locked.value) return <><LockScreen /><DialogHost /></>;
  if (!s.setupDone) return <><Setup /><DialogHost /><Toasts /></>;

  return (
    <>
      <nav class="side" aria-label="Main">
        <div class="brand"><img src="./icon.svg" alt="" />{APP_NAME}</div>
        {nav.map(n => (
          <a key={n.path} href={`#${n.path}`} class={isOn(n.path, n.match) ? 'on' : ''} aria-current={isOn(n.path, n.match) ? 'page' : undefined}>
            <Icon name={n.icon} />{n.label}
          </a>
        ))}
        <div class="grow" />
        <div class="foot">v{VERSION}{s.teamName ? ` · ${s.teamName}` : ''}</div>
      </nav>

      <div class="main">
        {newVersion.value && (
          <div class="banner" role="status">
            <Icon name="refresh" />
            <span class="grow">Version {newVersion.value} is ready. Your data is saved.</span>
            <button class="btn sm primary" onClick={() => location.reload()}>Reload</button>
          </div>
        )}
        <header class={`topbar ${scrolled ? 'scrolled' : ''}`}>
          {backTo && <button class="icon-btn back" aria-label="Back" onClick={() => go(backTo)}><Icon name="chevron-left" /></button>}
          {/* top-level pages already show a big heading: the bar title appears once it scrolls away */}
          <div class="title" aria-hidden={!backTo && !scrolled ? 'true' : undefined} style={!backTo && !scrolled ? { visibility: 'hidden' } : undefined}>{title}</div>
          {app.cmd.canUndo.value && <button class="icon-btn" aria-label={`Undo: ${app.cmd.lastLabel.value}`} title={`Undo: ${app.cmd.lastLabel.value} (Ctrl+Z)`} onClick={undoLast}><Icon name="undo" /></button>}
          <button class="icon-btn pc-only" aria-label="Command palette (Ctrl+K)" title="Go to anything (Ctrl+K)" onClick={openPalette}><Icon name="search" /></button>
          <button class="icon-btn pc-only" aria-label="Quick capture (N)" title="Quick capture (N)" onClick={() => openCapture()}><Icon name="plus" /></button>
          <SyncIndicator />
          <DensitySwitch />
        </header>
        <main id="content">
          {View ? <View key={path} params={resolved!.params} /> : (
            <div class="page"><Card><Empty icon="compass" title="Page not found" action={<a class="btn" href="#/today">Go to Today</a>} /></Card></div>
          )}
        </main>
      </div>

      <nav class="bottom" aria-label="Main">
        {nav.filter(n => n.phone === 'tab').map(n => (
          <a key={n.path} href={`#${n.path}`} class={isOn(n.path, n.match) ? 'on' : ''} aria-current={isOn(n.path, n.match) ? 'page' : undefined}>
            <Icon name={n.icon} />{n.label}
          </a>
        ))}
        <a href="#/more" class={moreOn ? 'on' : ''} aria-current={moreOn ? 'page' : undefined}><Icon name="more" />More</a>
      </nav>

      {!path.startsWith('/one-on-one/') && <CaptureFab />}
      <CaptureHost />
      <Palette />
      <ShortcutHelp />
      <DialogHost />
      <Toasts />
    </>
  );
}
