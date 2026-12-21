// Export everything / import a backup (PRD §6.20). Encrypted backups are the default.
import { useState } from 'preact/hooks';
import { APP_NAME, DEFAULTS } from '../../config';
import { deviceId } from '../../core/ids';
import { BackupError, backupFileName, buildBackup, encryptBackup, planImport, readBackup, sniff, type BackupFile, type ImportPlan } from '../../core/io/backup';
import { safetySnapshot } from '../../core/io/snapshots';
import { formatDate } from '../../core/dates';
import { canShareFile, downloadFile, pickFile, readText, shareFile } from '../../app/files';
import { app, markExported } from '../../app/state';
import { Errors, Seg, Text } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';

export const TYPE_LABELS: Record<string, [string, string]> = {
  member: ['member', 'members'], stakeholder: ['stakeholder', 'stakeholders'], holidayCalendar: ['holiday calendar', 'holiday calendars'],
};
export function describeCounts(counts: Record<string, number>): string {
  const parts = Object.entries(counts).filter(([t]) => t !== 'settings').map(([t, n]) => `${n} ${TYPE_LABELS[t]?.[n === 1 ? 0 : 1] ?? t}`);
  return parts.join(', ') || 'no records';
}

export function ExportSheet({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<'encrypted' | 'plain'>('encrypted');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const records = app.repo.all();
  const live = records.filter(r => !r.deletedAt);

  const create = async () => {
    const p: string[] = [];
    if (mode === 'encrypted') {
      if (pass.length < 10) p.push('Use a passphrase of at least 10 characters (a short sentence is easy to remember).');
      if (pass !== pass2) p.push('The two passphrases are different.');
    }
    setProblems(p);
    if (p.length) return;
    setBusy(true);
    try {
      const backup = await buildBackup(records, deviceId());
      const text = mode === 'encrypted'
        ? JSON.stringify(await encryptBackup(backup, pass, DEFAULTS.kdfIterations))
        : JSON.stringify(backup, null, 1);
      setFile({ name: backupFileName(mode === 'encrypted'), text });
    } catch (e) {
      setProblems([e instanceof Error ? e.message : String(e)]);
    } finally { setBusy(false); }
  };

  const save = async (how: 'download' | 'share') => {
    if (!file) return;
    if (how === 'share') { if (!await shareFile(file.name, file.text)) return; }
    else downloadFile(file.name, file.text);
    await markExported();
    toast('Backup saved');
    onClose();
  };

  return (
    <Sheet title="Export everything" onClose={onClose} footer={file ? <>
      {canShareFile(file.name, file.text) && <button type="button" class="btn" onClick={() => save('share')}><Icon name="share" />Share / save to…</button>}
      <button type="button" class="btn primary" onClick={() => save('download')}><Icon name="download" />Download</button>
    </> : <>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="button" class="btn primary" disabled={busy} onClick={create}>{busy ? (mode === 'encrypted' ? 'Encrypting…' : 'Preparing…') : 'Create backup'}</button>
    </>}>
      {file ? (
        <div class="stack">
          <div class="notice ok">Backup ready: <b>{file.name}</b> ({Math.ceil(file.text.length / 1024)} KB, {describeCounts(countLive(live))}).</div>
          <p class="muted small">Keep it somewhere safe, for example your OneDrive or Google Drive. To restore or move data: Settings → Import a backup.</p>
        </div>
      ) : (
        <div class="form">
          <Errors list={problems} />
          <p class="muted small">One file with everything in {APP_NAME}: {describeCounts(countLive(live))}.</p>
          <Seg label="Backup type" block value={mode} set={setMode} options={[{ value: 'encrypted', label: 'Encrypted (recommended)' }, { value: 'plain', label: 'Plain file' }]} />
          {mode === 'encrypted' ? (
            <>
              <Text label="Passphrase" type="password" value={pass} set={setPass} autoComplete="new-password" maxLength={200} />
              <Text label="Repeat passphrase" type="password" value={pass2} set={setPass2} autoComplete="new-password" maxLength={200} />
              <div class="notice warn">If you forget this passphrase, the backup cannot be opened by anyone, including you.</div>
            </>
          ) : (
            <div class="notice warn">Anyone who gets a plain file can read your team's data. Prefer an encrypted backup.</div>
          )}
        </div>
      )}
    </Sheet>
  );
}

function countLive(records: { type: string }[]): Record<string, number> {
  const c: Record<string, number> = {};
  for (const r of records) c[r.type] = (c[r.type] ?? 0) + 1;
  return c;
}

/** Import flow: pick → (passphrase) → preview → merge / replace. */
export function ImportSheet({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const [stage, setStage] = useState<'pick' | 'pass' | 'preview'>('pick');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [pass, setPass] = useState('');
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmWord, setConfirmWord] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const hasData = app.repo.all().some(r => !r.deletedAt);

  const open = async (t: string, passphrase?: string) => {
    setBusy(true); setProblems([]);
    try {
      setBackup(await readBackup(t, passphrase));
      setStage('preview');
    } catch (e) {
      setProblems([e instanceof BackupError || e instanceof Error ? e.message : String(e)]);
    } finally { setBusy(false); }
  };
  const choose = async () => {
    const f = await pickFile();
    if (!f) return;
    const t = await readText(f);
    setText(t); setFileName(f.name); setProblems([]);
    const kind = sniff(t);
    if (kind === 'unknown') { setProblems([`${f.name} is not a ${APP_NAME} backup file.`]); return; }
    if (kind === 'encrypted') { setStage('pass'); return; }
    await open(t);
  };

  const plan: ImportPlan | null = backup ? planImport(app.repo.all(), backup.records, mode, new Date().toISOString(), deviceId()) : null;
  const needsWord = mode === 'replace' && hasData;

  const apply = async () => {
    if (!backup || !plan) return;
    setBusy(true);
    try {
      await safetySnapshot(app.backend, app.repo.all(), 'before-import');
      await app.cmd.importRecords(plan.write);
      toast(`Imported: ${plan.added} added, ${plan.updated} updated${plan.removed ? `, ${plan.removed} removed` : ''}`);
      onDone?.();
      onClose();
    } catch (e) {
      setProblems([e instanceof Error ? e.message : String(e)]);
    } finally { setBusy(false); }
  };

  return (
    <Sheet title="Import a backup" onClose={onClose} footer={stage === 'preview' ? <>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="button" class={`btn ${mode === 'replace' ? 'danger solid' : 'primary'}`} disabled={busy || (needsWord && confirmWord.trim().toUpperCase() !== 'REPLACE')} onClick={apply}>
        {mode === 'replace' ? 'Replace everything' : 'Import'}
      </button>
    </> : stage === 'pass' ? <>
      <button type="button" class="btn" onClick={onClose}>Cancel</button>
      <button type="button" class="btn primary" disabled={busy || !pass} onClick={() => open(text, pass)}>{busy ? 'Decrypting…' : 'Open'}</button>
    </> : undefined}>
      <div class="form">
        <Errors list={problems} />
        {stage === 'pick' && (
          <>
            <p class="muted small">Choose a {APP_NAME} backup file (plain or encrypted). You will see what is inside before anything changes.</p>
            <button type="button" class="btn primary block" onClick={choose}><Icon name="upload" />Choose backup file</button>
          </>
        )}
        {stage === 'pass' && (
          <form class="form" onSubmit={e => { e.preventDefault(); if (pass) void open(text, pass); }}>
            <p class="muted small"><b>{fileName}</b> is encrypted.</p>
            <Text label="Passphrase" type="password" value={pass} set={setPass} autoFocus autoComplete="current-password" maxLength={200} />
          </form>
        )}
        {stage === 'preview' && backup && plan && (
          <>
            <div class="notice">
              <b>{fileName}</b><br />
              Exported {formatDate(backup.exportedAt.slice(0, 10))} at {backup.exportedAt.slice(11, 16)} UTC by app v{backup.appVersion}.<br />
              Contains {describeCounts(backup.counts)}.
            </div>
            {hasData && (
              <Seg label="Import mode" block value={mode} set={setMode} options={[{ value: 'merge', label: 'Merge (safe)' }, { value: 'replace', label: 'Replace everything' }]} />
            )}
            <p class="small">
              {mode === 'merge'
                ? <>Adds what is new and takes items from the file only where they are newer. Nothing on this device is deleted.</>
                : <>This device will hold exactly what is in the file. Items that are not in the file are removed.</>}
            </p>
            <p class="small"><b>{plan.added}</b> to add · <b>{plan.updated}</b> to update · <b>{plan.unchanged}</b> unchanged{plan.removed ? <> · <b>{plan.removed}</b> to remove</> : null}</p>
            {needsWord && <Text label="Type REPLACE to confirm" value={confirmWord} set={setConfirmWord} autoComplete="off" maxLength={20} />}
            <p class="faint xs">A safety copy of your current data is kept under Settings → Local snapshots.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
