// Route views loaded on first use (performance pass): rarely used, heavy screens stay out of the start-up bundle.
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

type View = (p: { params: Record<string, string> }) => JSX.Element | null;

const loaders: (() => unknown)[] = [];
/** Code loaded on demand elsewhere (e.g. the Excel writer): also warmed for offline use. */
export const preload = (f: () => Promise<unknown>) => { loaders.push(f); };
/** Load every lazy screen once the app is idle, so the service worker has them for offline use. */
export function warmLazy() {
  const go = () => { for (const l of loaders) Promise.resolve(l()).catch(() => undefined); };
  if ('requestIdleCallback' in window) (window as Window & { requestIdleCallback: (f: () => void, o?: object) => void }).requestIdleCallback(go, { timeout: 8000 }); else setTimeout(go, 3000);
}

export function lazyView(load: () => Promise<View>): View {
  let cached: View | undefined;
  let pending: Promise<View> | undefined;
  const get = () => (pending ??= load().then(c => (cached = c)));
  loaders.push(get);
  return function Lazy(props) {
    const [C, set] = useState<View | undefined>(() => cached);
    const [err, setErr] = useState(false);
    useEffect(() => { if (!C) get().then(c => set(() => c), () => { pending = undefined; setErr(true); }); }, []);
    if (err) return <div class="page"><p class="muted">This screen could not be loaded. Check your connection and <button class="btn sm" onClick={() => location.reload()}>reload</button>.</p></div>;
    return C ? <C {...props} /> : <div class="page" aria-busy="true"><p class="faint small">Loading…</p></div>;
  };
}
