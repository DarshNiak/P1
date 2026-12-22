// Commands: the ONLY way data changes (PRD §9.3). Each call validates, stamps the base fields
// (rev, updatedAt, device, source), writes in one go and keeps an undo entry.
// Imports and (later) AI suggestions and sync use the same path, so rules are identical everywhere.
import { signal } from '@preact/signals';
import { ulid } from '../ids';
import { checkRecord } from '../model/validate';
import type { AnyRecord, BaseRecord, RecordOf, RecordType } from '../model/types';
import type { Repo } from '../db/repo';

export class ValidationError extends Error {
  constructor(readonly problems: string[]) { super(problems.join(' ')); this.name = 'ValidationError'; }
}

type Fields<T extends RecordType> = Partial<Omit<RecordOf<T>, keyof BaseRecord>>;

/** One change inside a command. `next` = the record's new fields, 'delete' = tombstone, 'purge' = tombstone without content. */
export interface Change { id: string; type: RecordType; next: Record<string, unknown> | 'delete' | 'purge' }

export interface ApplyOptions { undoable?: boolean; src?: string }

interface UndoEntry { label: string; before: Map<string, AnyRecord | undefined> }

const BASE_KEYS = ['id', 'type', 'createdAt', 'updatedAt', 'rev', 'deletedAt', 'dev', 'src'] as const;
export function stripBase(r: AnyRecord): Record<string, unknown> {
  const o: Record<string, unknown> = { ...r };
  for (const k of BASE_KEYS) delete o[k];
  return o;
}

export class Commands {
  private undoStack: UndoEntry[] = [];
  readonly canUndo = signal(false);
  readonly lastLabel = signal('');

  constructor(private repo: Repo, private device: () => string, private clock: () => Date = () => new Date()) {}

  /** Apply a set of changes atomically. Throws ValidationError and writes nothing if any change is invalid. */
  async apply(label: string, changes: Change[], opts: ApplyOptions = {}): Promise<AnyRecord[]> {
    const now = this.clock().toISOString(), dev = this.device(), src = opts.src ?? 'ui';
    const before = new Map<string, AnyRecord | undefined>();
    const out: AnyRecord[] = [];
    const problems: string[] = [];
    for (const c of changes) {
      const prev = this.repo.get(c.id);
      if (prev && prev.type !== c.type) throw new Error(`Record ${c.id} is a ${prev.type}, not a ${c.type}.`);
      if (!before.has(c.id)) before.set(c.id, prev);
      const base = { id: c.id, type: c.type, createdAt: prev?.createdAt ?? now, updatedAt: now, rev: (prev?.rev ?? 0) + 1, dev, src };
      if (c.next === 'delete' || c.next === 'purge') {
        if (!prev) continue;
        const content = c.next === 'purge' ? {} : stripBase(prev);
        out.push({ ...content, ...base, deletedAt: now } as AnyRecord);
        continue;
      }
      const { record, errors } = checkRecord({ ...c.next, ...base, deletedAt: undefined } as AnyRecord);
      problems.push(...errors);
      out.push(record);
    }
    if (problems.length) throw new ValidationError([...new Set(problems)]);
    await this.repo.write(out);
    if (opts.undoable !== false && out.length) {
      this.undoStack.push({ label, before });
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.canUndo.value = true;
      this.lastLabel.value = label;
    }
    return out;
  }

  async create<T extends RecordType>(type: T, fields: Fields<T>, label = 'Added', opts?: ApplyOptions & { id?: string }): Promise<RecordOf<T>> {
    const id = opts?.id ?? ulid();
    const [r] = await this.apply(label, [{ id, type, next: fields as Record<string, unknown> }], opts);
    return r as RecordOf<T>;
  }

  async update<T extends RecordType>(type: T, id: string, patch: Fields<T>, label = 'Saved', opts?: ApplyOptions): Promise<RecordOf<T>> {
    const prev = this.repo.find(type, id);
    if (!prev) throw new Error('This item no longer exists.');
    const [r] = await this.apply(label, [{ id, type, next: { ...stripBase(prev), ...patch } }], opts);
    return r as RecordOf<T>;
  }

  /** Create or update a record with a fixed id (settings). */
  async upsert<T extends RecordType>(type: T, id: string, patch: Fields<T>, label = 'Saved', opts?: ApplyOptions): Promise<RecordOf<T>> {
    const prev = this.repo.find(type, id);
    const [r] = await this.apply(label, [{ id, type, next: { ...(prev ? stripBase(prev) : {}), ...patch } }], opts);
    return r as RecordOf<T>;
  }

  async remove(type: RecordType, id: string, label = 'Deleted', opts?: ApplyOptions): Promise<void> {
    await this.apply(label, [{ id, type, next: 'delete' }], opts);
  }

  /** Permanent delete for privacy: content is wiped; only a tombstone stays so other devices delete it too. Not undoable. */
  async purge(type: RecordType, id: string, label = 'Deleted permanently'): Promise<void> {
    await this.apply(label, [{ id, type, next: 'purge' }], { undoable: false });
    // a purged record must not come back through an older undo entry
    for (const e of this.undoStack) e.before.delete(id);
  }

  /** Undo the last undoable command. Returns its label, or null if there is nothing to undo. */
  async undo(): Promise<string | null> {
    const entry = this.undoStack.pop();
    this.canUndo.value = this.undoStack.length > 0;
    this.lastLabel.value = this.undoStack.at(-1)?.label ?? '';
    if (!entry) return null;
    const now = this.clock().toISOString(), dev = this.device();
    const out: AnyRecord[] = [];
    for (const [id, prev] of entry.before) {
      const cur = this.repo.get(id);
      if (!cur) continue;
      const base = { updatedAt: now, rev: cur.rev + 1, dev, src: 'undo' };
      out.push(prev
        ? ({ ...prev, ...base } as AnyRecord)                          // back to how it was (deleted or not)
        : ({ ...cur, ...base, deletedAt: now } as AnyRecord));          // it did not exist: remove it
    }
    await this.repo.write(out);
    return entry.label;
  }

  /**
   * Write records prepared by an import or a snapshot restore (already checked and stamped by planImport).
   * Undo is cleared: the safety snapshot taken before the import is the way back.
   */
  async importRecords(records: AnyRecord[]): Promise<void> {
    const problems = records.flatMap(r => checkRecord(r).errors);
    if (problems.length) throw new ValidationError([...new Set(problems)]);
    await this.repo.write(records);
    this.clearUndo();
  }

  clearUndo() { this.undoStack = []; this.canUndo.value = false; this.lastLabel.value = ''; }
}
