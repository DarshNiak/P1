// Hash routing (#/member/<id>): deep links and refresh work on GitHub Pages without server rewrites.
import { signal } from '@preact/signals';

export interface Location { path: string; query: URLSearchParams }

function parse(hash: string): Location {
  const raw = hash.replace(/^#/, '') || '/today';
  const [path, q] = raw.split('?');
  return { path: path.startsWith('/') ? path : '/' + path, query: new URLSearchParams(q ?? '') };
}

export const route = signal<Location>(parse(typeof location !== 'undefined' ? location.hash : ''));
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { route.value = parse(location.hash); window.scrollTo(0, 0); });
}

export function go(path: string) { location.hash = '#' + path; }

/** Go without leaving a history entry (redirect screens, so Back does not bounce). */
export function replace(path: string) {
  history.replaceState(history.state, '', '#' + path);
  route.value = parse('#' + path);
  window.scrollTo(0, 0);
}

/** match('/member/:id', '/member/01J…') → { id: '01J…' } */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
