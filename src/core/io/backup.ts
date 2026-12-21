// Full export / import (PRD §6.20). A backup holds every record (tombstones included, so a merge
// also carries deletes), the schema version and a checksum. It can be encrypted with a passphrase:
// PBKDF2-SHA-256 → AES-GCM-256 over the gzipped JSON. Import validates, migrates and then either
// merges (newer wins, nothing deleted) or replaces everything.
import { APP_NAME, DEFAULTS, SCHEMA_VERSION, VERSION } from '../../config';
import { canGzip, decrypt, deriveKey, encrypt, fromBase64, fromUtf8, gunzip, gzip, randomBytes, sha256Hex, toBase64, utf8 } from '../crypto/crypto';
import { todayISO } from '../dates';
import { migrateRecords } from '../model/migrate';
import { checkRecord, isRecordShape } from '../model/validate';
import type { AnyRecord } from '../model/types';

export const BACKUP_FORMAT = 'team-compass.backup';
export const ENCRYPTED_FORMAT = 'team-compass.backup.encrypted';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  app: string;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  device: string;
  counts: Record<string, number>;
  /** SHA-256 of JSON.stringify(records) */
  checksum: string;
  records: AnyRecord[];
}

export interface EncryptedBackupFile {
  format: typeof ENCRYPTED_FORMAT;
  v: 1;
  app: string;
  exportedAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  gzip: boolean;
  data: string;
}

export class BackupError extends Error { constructor(msg: string, readonly code: 'not-backup' | 'passphrase' | 'damaged' | 'newer' | 'invalid') { super(msg); } }

export function countByType(records: AnyRecord[]): Record<string, number> {
  const c: Record<string, number> = {};
  for (const r of records) if (!r.deletedAt) c[r.type] = (c[r.type] ?? 0) + 1;
  return c;
}

export async function buildBackup(records: AnyRecord[], device: string, now = new Date()): Promise<BackupFile> {
  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  return {
    format: BACKUP_FORMAT, app: APP_NAME, appVersion: VERSION, schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(), device, counts: countByType(sorted),
    checksum: await sha256Hex(JSON.stringify(sorted)), records: sorted,
  };
}

export async function encryptBackup(file: BackupFile, passphrase: string, iterations = DEFAULTS.kdfIterations): Promise<EncryptedBackupFile> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, iterations);
  let bytes: Uint8Array = utf8(JSON.stringify(file));
  const zipped = canGzip();
  if (zipped) bytes = await gzip(bytes);
  const { iv, data } = await encrypt(key, bytes);
  return {
    format: ENCRYPTED_FORMAT, v: 1, app: APP_NAME, exportedAt: file.exportedAt,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) }, gzip: zipped, data: toBase64(data),
  };
}

export function backupFileName(encrypted: boolean, day = todayISO()): string {
  return `team-compass-backup-${day}${encrypted ? '.encrypted' : ''}.json`;
}

/** What kind of file is this? (without the passphrase) */
export function sniff(text: string): 'plain' | 'encrypted' | 'unknown' {
  try {
    const j = JSON.parse(text);
    if (j?.format === BACKUP_FORMAT) return 'plain';
    if (j?.format === ENCRYPTED_FORMAT) return 'encrypted';
  } catch { /* not JSON */ }
  return 'unknown';
}

/** Read a backup (decrypting it if needed), check it and migrate its records to the current schema. */
export async function readBackup(text: string, passphrase?: string): Promise<BackupFile> {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new BackupError('This is not a Team Compass backup file.', 'not-backup'); }
  if (j?.format === ENCRYPTED_FORMAT) {
    if (!passphrase) throw new BackupError('This backup is encrypted. Enter its passphrase.', 'passphrase');
    let bytes: Uint8Array;
    try {
      const key = await deriveKey(passphrase, fromBase64(j.kdf.salt), Number(j.kdf.iterations));
      bytes = await decrypt(key, fromBase64(j.cipher.iv), fromBase64(j.data));
    } catch { throw new BackupError('Wrong passphrase, or the file is damaged.', 'passphrase'); }
    try { j = JSON.parse(fromUtf8(j.gzip ? await gunzip(bytes) : bytes)); } catch { throw new BackupError('The backup could not be read (damaged file).', 'damaged'); }
  }
  if (j?.format !== BACKUP_FORMAT) throw new BackupError('This is not a Team Compass backup file.', 'not-backup');
  if (!Array.isArray(j.records)) throw new BackupError('The backup has no records.', 'damaged');
  const sv = Number(j.schemaVersion);
  if (!Number.isInteger(sv) || sv < 1) throw new BackupError('The backup has an unknown format version.', 'invalid');
  if (sv > SCHEMA_VERSION) throw new BackupError(`This backup was made by a newer version of ${APP_NAME} (format ${sv}). Update the app, then import again.`, 'newer');
  if (await sha256Hex(JSON.stringify(j.records)) !== j.checksum) throw new BackupError('The backup was changed or damaged (checksum does not match).', 'damaged');
  const bad = j.records.filter((r: unknown) => !isRecordShape(r)).length;
  if (bad) throw new BackupError(`The backup has ${bad} damaged record(s).`, 'damaged');
  const records = migrateRecords(j.records, sv).map(r => checkRecord(r).record);
  return { ...j, schemaVersion: SCHEMA_VERSION, records };
}

export interface ImportPlan {
  mode: 'merge' | 'replace';
  write: AnyRecord[];
  added: number;
  updated: number;
  unchanged: number;
  /** Local records that become tombstones (replace mode only) */
  removed: number;
}

const newer = (a: AnyRecord, b: AnyRecord) => a.updatedAt > b.updatedAt || (a.updatedAt === b.updatedAt && a.rev > b.rev);

/**
 * merge: add what is new, take an incoming record only if it is newer than ours, never delete local-only records.
 * replace: the result equals the backup; local records missing from it become tombstones (so sync spreads the
 * delete later), and every written record is bumped above our own revision.
 */
export function planImport(current: AnyRecord[], incoming: AnyRecord[], mode: 'merge' | 'replace', now: string, dev: string): ImportPlan {
  const cur = new Map(current.map(r => [r.id, r]));
  const plan: ImportPlan = { mode, write: [], added: 0, updated: 0, unchanged: 0, removed: 0 };
  const seen = new Set<string>();
  for (const r of incoming) {
    seen.add(r.id);
    const mine = cur.get(r.id);
    if (mode === 'merge') {
      if (!mine) { plan.write.push({ ...r, src: 'import' }); if (!r.deletedAt) plan.added++; }
      else if (newer(r, mine)) { plan.write.push({ ...r, src: 'import' }); plan.updated++; }
      else plan.unchanged++;
    } else {
      if (mine && JSON.stringify(mine) === JSON.stringify(r)) { plan.write.push(mine); plan.unchanged++; continue; }
      plan.write.push({ ...r, rev: Math.max(r.rev, mine?.rev ?? 0) + 1, updatedAt: now, dev, src: 'import' });
      if (!mine) { if (!r.deletedAt) plan.added++; } else plan.updated++;
    }
  }
  if (mode === 'replace') {
    for (const mine of current) {
      if (seen.has(mine.id)) continue;
      if (mine.deletedAt) { plan.write.push(mine); continue; }
      plan.write.push({ ...mine, deletedAt: now, updatedAt: now, rev: mine.rev + 1, dev, src: 'import' });
      plan.removed++;
    }
  }
  return plan;
}
