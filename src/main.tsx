import { render } from 'preact';
import './styles/tokens.css';
import './styles/base.css';
import './app/prefs';
import { App } from './app/App';
import { initLock } from './app/lock';
import { boot } from './app/state';
import { preload, warmLazy } from './ui/lazy';
import { initSync } from './app/sync';
import { watchForUpdates } from './app/update';
import { startMasonry } from './app/masonry';
import { APP_NAME } from './config';

const root = document.getElementById('app')!;

function fatal(message: string) {
  root.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'setup';
  box.innerHTML = `<div class="card"><div class="card-b"><h1>${APP_NAME} cannot start</h1><p class="muted"></p>
    <p class="small faint">Your data has not been changed. If this browser is in private mode, open the app in a normal window.</p>
    <div><button class="btn">Try again</button></div></div></div>`;
  box.querySelector('p')!.textContent = message;
  box.querySelector('button')!.addEventListener('click', () => location.reload());
  root.appendChild(box);
}

boot()
  .then(async () => {
    await initLock();
    render(<App />, root);
    startMasonry();
    watchForUpdates();
    if (import.meta.env.PROD) { preload(() => import('./core/io/xlsxWrite')); warmLazy(); }
    initSync().catch(e => console.error("sync", e)); // sync problems never stop the app
  })
  .catch(e => fatal(e instanceof Error ? e.message : String(e)));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
