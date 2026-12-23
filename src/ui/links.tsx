// Links: a list that opens each link in a new tab, and an editor (name + address rows, add, remove, move).
import { useState } from 'preact/hooks';
import { ulid } from '../core/ids';
import { cleanUrl, linkLabel } from '../core/model/validate';
import type { LinkItem } from '../core/model/types';
import { Icon } from './icons';

/** Opens in a new tab; no referrer is sent. */
export function ExtLink({ l, class: cls }: { l: LinkItem; class?: string }) {
  const name = linkLabel(l);
  return (
    <a class={cls} href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} aria-label={`${name} (opens in a new tab)`}>
      <Icon name="link" /><span class="grow ell">{name}</span><Icon name="external" class="ext" />
    </a>
  );
}

export function LinkList({ links, empty, onFav }: { links: LinkItem[]; empty?: string; onFav?: (id: string) => void }) {
  if (!links.length) return empty ? <p class="muted small" style={{ margin: 0 }}>{empty}</p> : null;
  return (
    <ul class="link-list">{links.map(l => (
      <li key={l.id} class={onFav ? 'with-fav' : ''}>
        <ExtLink l={l} />
        {onFav && <button type="button" class={`pin ${l.fav ? 'on' : ''}`} aria-pressed={!!l.fav} title={l.fav ? 'Favourite: shown in 1:1s' : 'Mark as favourite (shown in 1:1s)'}
          aria-label={l.fav ? `Remove ${linkLabel(l)} from favourites` : `Mark ${linkLabel(l)} as favourite`} onClick={() => onFav(l.id)}><Icon name="star" /></button>}
      </li>
    ))}</ul>
  );
}

/** Favourite links as a compact row (top of a 1:1). */
export function FavLinks({ links }: { links?: LinkItem[] }) {
  const fav = (links ?? []).filter(l => l.fav);
  if (!fav.length) return null;
  return <nav class="fav-links" aria-label="Favourite links">{fav.map(l => <ExtLink key={l.id} l={l} class="btn sm" />)}</nav>;
}

export interface LinkDraft { id: string; label: string; url: string; fav?: boolean }
export const newDraft = (): LinkDraft => ({ id: ulid(), label: '', url: '' });
/** The rows that will be saved, and a problem per row that has a name but an address that cannot be used. */
export function checkDrafts(rows: LinkDraft[]): { links: LinkItem[]; problems: string[] } {
  const problems: string[] = [];
  const links: LinkItem[] = [];
  rows.forEach((r, i) => {
    if (!r.url.trim()) { if (r.label.trim()) problems.push(`Link ${i + 1} (${r.label.trim()}) needs an address.`); return; }
    const url = cleanUrl(r.url);
    if (!url) problems.push(`Link ${i + 1}: "${r.url.trim()}" is not a web address (https://…, mail or phone).`);
    else links.push({ id: r.id, label: r.label.trim(), url, ...(r.fav ? { fav: true } : {}) });
  });
  return { links, problems };
}

export function LinksEditor({ rows, set }: { rows: LinkDraft[]; set: (r: LinkDraft[]) => void }) {
  const up = (i: number, k: 'label' | 'url', v: string) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i: number, d: number) => { const n = [...rows]; [n[i], n[i + d]] = [n[i + d], n[i]]; set(n); };
  return (
    <div class="stack" style={{ gap: '10px' }}>
      {rows.map((r, i) => (
        <div key={r.id} class="link-edit">
          <input class="input" aria-label={`Name of link ${i + 1}`} placeholder="Name (e.g. Project wiki)" value={r.label} maxLength={80} onInput={e => up(i, 'label', (e.target as HTMLInputElement).value)} />
          <input class="input" aria-label={`Address of link ${i + 1}`} placeholder="https://…" inputMode="url" value={r.url} maxLength={2000} onInput={e => up(i, 'url', (e.target as HTMLInputElement).value)} />
          <div class="actions">
            <button type="button" class="icon-btn" aria-label={`Move link ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevron-right" class="rot-up" /></button>
            <button type="button" class="icon-btn" aria-label={`Move link ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}><Icon name="chevron-right" class="rot-down" /></button>
            <button type="button" class="icon-btn" aria-label={`Remove link ${i + 1}`} onClick={() => set(rows.filter((_, j) => j !== i))}><Icon name="trash" /></button>
          </div>
        </div>
      ))}
      <button type="button" class="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => set([...rows, newDraft()])}><Icon name="plus" />Add link</button>
    </div>
  );
}

export const useDrafts = (links: LinkItem[] | undefined) => useState<LinkDraft[]>(() => (links?.length ? links.map(l => ({ ...l })) : [newDraft()]));
