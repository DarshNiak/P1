// Field-level merge (PRD §8.3, "S"): the same record changed on two devices before they synced. With the last
// version both had (the base), a field changed on one side only takes that side; a field changed on both sides to
// the same value is fine; only a field changed on both sides to different values is a real clash.
// Lists: of plain values or append-only entries → items added or removed on either side are combined;
// of objects with an `id` → merged item by item. Nested objects are merged key by key.
import type { AnyRecord } from '../model/types';

const META_KEYS = new Set(['id', 'type', 'createdAt', 'updatedAt', 'rev', 'dev']);
type Json = unknown;
const key = (v: Json) => JSON.stringify(v);
const same = (a: Json, b: Json) => key(a) === key(b);
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v);
const withIds = (v: Json): v is { id: string }[] => Array.isArray(v) && v.every(x => isObj(x) && typeof x.id === 'string');

export interface MergeResult { ok: boolean; merged?: AnyRecord; clashes: string[] }

/** Merge one value; returns [value, clash paths]. */
function mergeValue(base: Json, mine: Json, theirs: Json, path: string): [Json, string[]] {
  if (same(mine, theirs)) return [mine, []];
  if (same(base, mine)) return [theirs, []];
  if (same(base, theirs)) return [mine, []];
  if (isObj(mine) && isObj(theirs) && (isObj(base) || base === undefined)) return mergeObject(isObj(base) ? base : {}, mine, theirs, path);
  if (Array.isArray(mine) && Array.isArray(theirs) && (Array.isArray(base) || base === undefined)) {
    const b = Array.isArray(base) ? base : [];
    if (withIds(mine) && withIds(theirs) && withIds(b)) return mergeById(b, mine, theirs, path);
    return [mergeSet(b, mine, theirs), []];
  }
  return [theirs, [path]];
}

function mergeObject(base: Record<string, Json>, mine: Record<string, Json>, theirs: Record<string, Json>, path: string): [Record<string, Json>, string[]] {
  const out: Record<string, Json> = {};
  const clashes: string[] = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    if (!path && META_KEYS.has(k)) continue;
    const [v, c] = mergeValue(base[k], mine[k], theirs[k], path ? `${path}.${k}` : k);
    if (v !== undefined) out[k] = v;
    clashes.push(...c);
  }
  return [out, clashes];
}

/** Items kept in theirs' order, then mine's new ones; an item removed on either side (and unchanged on the other) goes. */
function mergeSet(base: Json[], mine: Json[], theirs: Json[]): Json[] {
  const b = new Set(base.map(key)), m = new Set(mine.map(key)), t = new Set(theirs.map(key));
  const out: Json[] = [], seen = new Set<string>();
  for (const x of [...theirs, ...mine]) {
    const k = key(x);
    if (seen.has(k)) continue;
    seen.add(k);
    const removed = b.has(k) && (!m.has(k) || !t.has(k));
    if (!removed) out.push(x);
  }
  return out;
}

function mergeById(base: { id: string }[], mine: { id: string }[], theirs: { id: string }[], path: string): [Json[], string[]] {
  const B = new Map(base.map(x => [x.id, x])), M = new Map(mine.map(x => [x.id, x])), T = new Map(theirs.map(x => [x.id, x]));
  const out: Json[] = [], clashes: string[] = [];
  const order = [...theirs.map(x => x.id), ...mine.map(x => x.id).filter(id => !T.has(id))];
  for (const id of order) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (b && (!m || !t)) {
      // removed on one side: gone, unless the other side changed it (then a clash, keep theirs' view)
      const other = m ?? t;
      if (other && !same(other, b)) { clashes.push(`${path}[${id}]`); if (t) out.push(t); }
      continue;
    }
    if (m && t) { const [v, c] = mergeValue(b, m, t, `${path}[${id}]`); out.push(v); clashes.push(...c); }
    else out.push(m ?? t);
  }
  return [out, clashes];
}

/** Merge mine (changed here, not yet pushed) with theirs (from the cloud) over base (the last synced version). */
export function mergeRecords(base: AnyRecord, mine: AnyRecord, theirs: AnyRecord, nowISO: string): MergeResult {
  if (base.id !== mine.id || mine.id !== theirs.id || mine.type !== theirs.type) return { ok: false, clashes: ['type'] };
  // a delete against an edit is always a decision for you
  const del = (r: AnyRecord) => !!r.deletedAt;
  if (del(mine) !== del(theirs)) {
    const editedSide = del(mine) ? theirs : mine;
    if (!same({ ...editedSide, ...stamp(base) }, base)) return { ok: false, clashes: ['deleted'] };
  }
  const [fields, clashes] = mergeObject(base as unknown as Record<string, Json>, mine as unknown as Record<string, Json>, theirs as unknown as Record<string, Json>, '');
  if (clashes.length) return { ok: false, clashes };
  const merged = { ...fields, id: mine.id, type: mine.type, createdAt: base.createdAt, updatedAt: nowISO > mine.updatedAt && nowISO > theirs.updatedAt ? nowISO : maxISO(mine.updatedAt, theirs.updatedAt),
    rev: Math.max(mine.rev, theirs.rev) + 1, dev: mine.dev } as unknown as AnyRecord;
  return { ok: true, merged, clashes: [] };
}
const stamp = (r: AnyRecord) => ({ updatedAt: r.updatedAt, rev: r.rev, dev: r.dev });
const maxISO = (a: string, b: string) => (a > b ? a : b);

/** Field names for people: "personal.hobbies" → "personal → hobbies", list ids left out. */
export const clashLabel = (p: string) => p.replace(/\[[^\]]*\]/g, '').replace(/\./g, ' → ');
