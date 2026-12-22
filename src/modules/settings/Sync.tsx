// Sync & security (PRD §8, §12, CFG-05): connect this device to the encrypted cloud copy, status and
// conflicts (Sync center), app lock PIN, recovery sheet.
import { useEffect, useState } from 'preact/hooks';
import { APP_NAME } from '../../config';
import { formatDate } from '../../core/dates';
import type { Conflict, Usage } from '../../core/sync/engine';
import { clashLabel } from '../../core/sync/merge';
import { CloudError } from '../../core/sync/firestore';
import { MIN_PASSPHRASE, passphraseProblems } from '../../core/sync/keys';
import { defaultIdleMin, lockConfig, lockNow, removePin, setIdle, setPin, turnOffBio, turnOnBio, validPin } from '../../app/lock';
import { bioAvailable } from '../../app/bio';
import { go } from '../../app/router';
import {
  cloudAvailable, conflicts, connect, forgetKey, resolveConflict, signOutDevice, syncNow, syncView, unlock, usageToday, type Pending, type SyncPhase,
} from '../../app/sync';
import { Card, Chip } from '../../ui/bits';
import { confirmDialog } from '../../ui/dialog';
import { Errors, Seg, Select, Text } from '../../ui/form';
import { Icon, type IconName } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast';

const PHASE: Record<SyncPhase, { icon: IconName; label: string; kind: 'ok' | 'warn' | 'bad' | 'muted' }> = {
  unavailable: { icon: 'cloud-off', label: 'Not set up', kind: 'muted' },
  off: { icon: 'cloud-off', label: 'Off on this device', kind: 'muted' },
  locked: { icon: 'lock', label: 'Locked: passphrase needed', kind: 'warn' },
  'signed-out': { icon: 'cloud-off', label: 'Signed out', kind: 'warn' },
  synced: { icon: 'cloud-check', label: 'Synced', kind: 'ok' },
  syncing: { icon: 'cloud-sync', label: 'Syncing…', kind: 'muted' },
  offline: { icon: 'cloud-off', label: 'Offline', kind: 'warn' },
  error: { icon: 'alert', label: 'Sync problem', kind: 'bad' },
  paused: { icon: 'alert', label: 'Paused (daily quota)', kind: 'warn' },
};

/** Top-bar status: tap opens the Sync center. Hidden while sync is not set up in this build or off. */
export function SyncIndicator() {
  const v = syncView.value;
  if (v.phase === 'unavailable' || v.phase === 'off') return null;
  // a change made seconds ago is not "synced" yet: show it as on its way
  const p = v.phase === 'synced' && v.pending ? PHASE.syncing : PHASE[v.phase];
  const extra = v.conflicts ? ` · ${v.conflicts} to review` : v.pending ? ` · ${v.pending} waiting` : '';
  const label = `${p.label}${extra}`;
  return (
    <button class={`icon-btn sync-ind ${p.kind}${v.conflicts ? ' attention' : ''}`} aria-label={`Sync: ${label}`} title={label} onClick={() => go('/settings/sync')}>
      <Icon name={v.conflicts ? 'alert' : p.icon} />
    </button>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return formatDate(iso.slice(0, 10));
};

export function SyncPage() {
  const v = syncView.value;
  const [sheet, setSheet] = useState<'connect' | 'unlock' | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => { void usageToday().then(setUsage); }, [v.lastSyncAt, v.phase]);
  const p = PHASE[v.phase];
  const on = !['unavailable', 'off'].includes(v.phase);

  const signOut = async () => {
    if (!await confirmDialog({ title: 'Stop syncing on this device?', confirm: 'Sign out', body: <p>Your data stays on this device and in the cloud. To sync again you need your email and passphrase.{v.pending ? <> <b>{v.pending} change{v.pending === 1 ? '' : 's'} not uploaded yet</b> will upload when you sign in again.</> : null}</p> })) return;
    await signOutDevice();
    toast('Signed out of the cloud on this device');
  };
  const forget = async () => {
    if (!await confirmDialog({ title: 'Forget the key on this device?', confirm: 'Forget key', body: <p>Sync pauses until you enter your passphrase again. Use this before lending the device or if you think someone saw it unlocked. Data on this device stays readable in the app.</p> })) return;
    await forgetKey();
  };

  return (
    <div class="page narrow">
      <Card title="Cloud sync">
        {v.phase === 'unavailable' ? <NotConfigured /> : (
          <>
            <div class="sync-head">
              <Icon name={p.icon} class={`sync-big ${p.kind}`} />
              <div class="grow">
                <b>{p.label}</b>
                {on && v.email && <div class="faint small">{v.email}</div>}
                {on && <div class="faint small">Last sync: {ago(v.lastSyncAt)}{v.pending ? ` · ${v.pending} change${v.pending === 1 ? '' : 's'} waiting` : ''}</div>}
              </div>
              {['synced', 'offline', 'error', 'paused', 'syncing'].includes(v.phase) && (
                <button class="btn sm" disabled={v.phase === 'syncing'} onClick={() => syncNow()}><Icon name="refresh" />Sync now</button>
              )}
            </div>
            {v.message && <p class={`small ${v.phase === 'error' ? 'err' : 'muted'}`} role="status">{v.message}</p>}
            {v.phase === 'off' && (
              <>
                <p class="muted small">Keep your phone and PC in step. Everything is <b>encrypted on this device</b> with your passphrase before it goes to your own free Firebase account: the cloud only ever stores scrambled data.</p>
                <div class="actions"><button class="btn primary" onClick={() => setSheet('connect')}><Icon name="cloud" />Turn on sync</button></div>
              </>
            )}
            {v.phase === 'signed-out' && <div class="actions"><button class="btn primary" onClick={() => setSheet('connect')}>Sign in again</button></div>}
            {v.phase === 'locked' && <div class="actions"><button class="btn primary" onClick={() => setSheet('unlock')}><Icon name="key" />Enter passphrase</button></div>}
            {on && v.phase !== 'signed-out' && (
              <>
                {usage && <p class="faint small">Today: {usage.reads.toLocaleString()} reads and {usage.writes.toLocaleString()} writes (free plan: 50,000 reads and 20,000 writes a day).</p>}
                <div class="actions">
                  <button class="btn" onClick={() => go('/settings/recovery')}><Icon name="printer" />Recovery sheet</button>
                  {v.phase !== 'locked' && <button class="btn" onClick={forget}><Icon name="key" />Forget key here</button>}
                  <button class="btn" onClick={signOut}>Sign out of this device</button>
                </div>
              </>
            )}
          </>
        )}
      </Card>
      {on && <ConflictsCard />}
      <LockCard />
      {sheet === 'connect' && <ConnectSheet initialMode={v.phase === 'signed-out' ? 'signin' : undefined} onClose={() => setSheet(null)} />}
      {sheet === 'unlock' && <UnlockSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function NotConfigured() {
  return (
    <>
      <p class="muted small">Cloud sync is not set up in this copy of the app yet, so everything stays on this device. Until it is, move data between devices with <a href="#/settings">Export / Import</a>.</p>
      <p class="faint small">To set it up: create a free Firebase project (Spark plan) with Email/Password sign-in and Firestore, publish <code>firestore.rules</code>, and put the web app config into <code>src/firebase-config.ts</code>. The README has the steps.</p>
    </>
  );
}

// ---------------- connect
export function ConnectSheet({ onClose, initialMode, onDone }: { onClose: () => void; initialMode?: 'create' | 'signin'; onDone?: () => void }) {
  const [mode, setMode] = useState<'create' | 'signin'>(initialMode ?? 'create');
  const [email, setEmail] = useState(syncView.value.email);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);

  const finish = async (p: Pending, choice?: 'cloud' | 'merge') => {
    setBusy(true);
    try {
      await p.finish(choice);
      toast(p.mode === 'create' ? 'Sync is on. Print the recovery sheet next.' : 'Sync is on');
      onClose();
      onDone?.();
      if (p.mode === 'create') go('/settings/recovery');
    } catch (e) { setProblems([msg(e)]); setPending(null); }
    finally { setBusy(false); }
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    const errs: string[] = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.push('Enter your email address.');
    if (mode === 'create') errs.push(...passphraseProblems(pass, pass2));
    else if (!pass) errs.push('Enter your passphrase.');
    setProblems(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      const p = await connect(email, pass, mode);
      if (p.needsChoice) { setPending(p); setBusy(false); return; }
      await finish(p);
    } catch (err) {
      setProblems([msg(err)]);
      setBusy(false);
    }
  };

  if (pending) {
    return (
      <Sheet title="Both have data" onClose={onClose}>
        <div class="form">
          <Errors list={problems} />
          <p>This device has <b>{pending.localCount} item{pending.localCount === 1 ? '' : 's'}</b>, and your cloud account already has data. What should happen?</p>
          <button class="btn primary block" disabled={busy} onClick={() => finish(pending, 'cloud')}>Use the cloud data on this device</button>
          <p class="faint small">Recommended when the other device is the one you have been using. This device's data is replaced; a safety snapshot of it is kept in Settings → Data.</p>
          <button class="btn block" disabled={busy} onClick={() => finish(pending, 'merge')}>Merge both</button>
          <p class="faint small">Keeps everything from both. Where the same item was changed on both, the newer change wins.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={mode === 'create' ? 'Turn on cloud sync' : 'Sign in to your cloud'} onClose={onClose}
      footer={<><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="connect-form" class="btn primary" disabled={busy}>{busy ? 'Working…' : mode === 'create' ? 'Create and sync' : 'Sign in and sync'}</button></>}>
      <form id="connect-form" class="form" onSubmit={submit}>
        <Seg label="Account" block value={mode} set={m => { setMode(m); setProblems([]); }} options={[{ value: 'create', label: 'First device (new account)' }, { value: 'signin', label: 'I already have an account' }]} />
        <Errors list={problems} />
        <Text label="Email" type="email" inputMode="email" autoComplete="username" value={email} set={setEmail} />
        <Text label="Master passphrase" type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={pass} set={setPass}
          hint={mode === 'create' ? `At least ${MIN_PASSPHRASE} characters. A short sentence you will remember, used for nothing else.` : undefined} />
        {mode === 'create' && <Text label="Passphrase again" type="password" autoComplete="new-password" value={pass2} set={setPass2} />}
        {mode === 'create' && (
          <div class="notice warn">
            <Icon name="alert" />
            <span>The passphrase is the only key to your cloud data. <b>Nobody can reset it</b>, not even you through Firebase. If it is lost, the cloud copy cannot be read (your devices and backup files still have the data). Write it on the recovery sheet you print next.</span>
          </div>
        )}
        {busy && <p class="faint small">Deriving keys from your passphrase takes a few seconds on purpose (it makes guessing slow).</p>}
      </form>
    </Sheet>
  );
}

function UnlockSheet({ onClose }: { onClose: () => void }) {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (await unlock(pass)) { toast('Sync unlocked'); onClose(); }
      else setProblems(['That passphrase is not right.']);
    } catch (err) { setProblems([msg(err)]); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title="Unlock sync" onClose={onClose}
      footer={<><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="unlock-form" class="btn primary" disabled={busy || !pass}>{busy ? 'Checking…' : 'Unlock'}</button></>}>
      <form id="unlock-form" class="form" onSubmit={submit}>
        <Errors list={problems} />
        <Text label="Master passphrase" type="password" autoComplete="current-password" value={pass} set={setPass} autoFocus />
      </form>
    </Sheet>
  );
}

const msg = (e: unknown) => e instanceof CloudError || e instanceof Error ? e.message : String(e);

// ---------------- conflicts
function recordName(r: Record<string, unknown>): string {
  return String(r.name ?? r.title ?? r.teamName ?? r.text ?? r.type ?? r.id);
}
const TYPE_LABEL: Record<string, string> = { member: 'Member', stakeholder: 'Stakeholder', holidayCalendar: 'Holiday calendar', settings: 'Team settings' };

function diffFields(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const skip = new Set(['updatedAt', 'rev', 'dev', 'src', 'createdAt']);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !skip.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

function ConflictsCard() {
  const [list, setList] = useState<Conflict[]>([]);
  const count = syncView.value.conflicts;
  useEffect(() => { void conflicts().then(setList); }, [count]);
  if (!list.length) return null;
  const pick = async (c: Conflict, keep: 'mine' | 'theirs') => {
    try { await resolveConflict(c, keep); toast(keep === 'mine' ? 'Kept your version' : 'Kept the other version'); setList(await conflicts()); }
    catch (e) { toast(msg(e), { kind: 'error' }); }
  };
  return (
    <Card title={<>To review <Chip kind="warn">{list.length}</Chip></>}>
      <p class="muted small">The same field of these items was changed on this device and on another one before they could sync (changes to different fields are merged by themselves). The other device's version is in use now; yours is kept here until you choose.</p>
      <ul class="list conflicts">
        {list.map(c => {
          const mine = c.mine as unknown as Record<string, unknown>, theirs = c.theirs as unknown as Record<string, unknown>;
          const fields = c.fields?.length ? [...new Set(c.fields.filter(f => f !== 'deleted').map(clashLabel))] : diffFields(mine, theirs);
          return (
            <li key={c.id}>
              <div><b>{recordName(theirs)}</b> <span class="faint small">{TYPE_LABEL[c.type] ?? c.type}</span></div>
              <div class="faint small">{c.fields ? 'Changed on both devices' : 'Different'}: {fields.length ? fields.join(', ') : 'nothing visible'}{theirs.deletedAt ? ' · deleted on the other device' : ''}{mine.deletedAt ? ' · you deleted it here' : ''}</div>
              <div class="actions">
                <button class="btn sm" onClick={() => pick(c, 'theirs')}>Keep the other version</button>
                <button class="btn sm primary" onClick={() => pick(c, 'mine')}>Keep mine</button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------- app lock
function LockCard() {
  const cfg = lockConfig.value;
  const [editing, setEditing] = useState(false);
  const [pin, setPinText] = useState('');
  const [pin2, setPin2] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const save = async (e: Event) => {
    e.preventDefault();
    const errs: string[] = [];
    if (!validPin(pin)) errs.push('Use 4 to 6 digits.');
    else if (pin !== pin2) errs.push('The two PINs are different.');
    setProblems(errs);
    if (errs.length) return;
    await setPin(pin);
    setEditing(false); setPinText(''); setPin2('');
    toast(cfg ? 'PIN changed' : 'App lock is on');
  };
  const off = async () => {
    if (!await confirmDialog({ title: 'Turn off the app lock?', confirm: 'Turn off', body: <p>Anyone who picks up this device unlocked can open the app.</p> })) return;
    await removePin();
    toast('App lock is off');
  };
  const idle = String(cfg?.idleMin ?? defaultIdleMin());
  // Face ID: iPhone and iPad only
  const [canBio, setCanBio] = useState(false);
  useEffect(() => { void bioAvailable().then(setCanBio); }, []);
  const bioOnNow = async () => {
    try { await turnOnBio(); toast('Face ID is on'); }
    catch (e) { toast(e instanceof DOMException ? (e.name === 'NotAllowedError' ? 'Face ID was not turned on.' : `Face ID could not be turned on here (${e.message})`) : e instanceof Error ? e.message : String(e), { kind: 'error' }); }
  };
  const bioOffNow = async () => { await turnOffBio(); toast('Face ID is off'); };
  return (
    <Card title="App lock (this device)">
      <p class="muted small">A PIN asked when the app opens and after it has been idle. It keeps casual eyes out (someone picking up your phone); it is not encryption.</p>
      {cfg && !editing && (
        <>
          <Select label="Lock after idle" value={idle} set={v => setIdle(Number(v))}
            options={[1, 2, 5, 10, 15, 30, 60].map(m => ({ value: String(m), label: m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : '1 hour' }))} />
          <div class="actions">
            <button class="btn" onClick={() => lockNow()}><Icon name="lock" />Lock now</button>
            <button class="btn" onClick={() => setEditing(true)}>Change PIN</button>
            <button class="btn" onClick={off}>Turn off</button>
          </div>
          {canBio && (
            <div class="actions" style={{ alignItems: 'center' }}>
              <span class="grow small">{cfg.bio ? 'Face ID unlocks the app; the PIN still works.' : 'Unlock with Face ID instead of typing the PIN.'}</span>
              {cfg.bio ? <button class="btn" onClick={bioOffNow}>Turn off Face ID</button> : <button class="btn primary" onClick={bioOnNow}>Use Face ID</button>}
            </div>
          )}
        </>
      )}
      {!cfg && !editing && <div class="actions"><button class="btn primary" onClick={() => setEditing(true)}><Icon name="lock" />Set a PIN</button></div>}
      {editing && (
        <form class="form" onSubmit={save}>
          <Errors list={problems} />
          <div class="row2">
            <Text label="New PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} set={v => setPinText(v.replace(/\D/g, ''))} autoFocus />
            <Text label="PIN again" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin2} set={v => setPin2(v.replace(/\D/g, ''))} />
          </div>
          <p class="faint small">{syncView.value.phase !== 'off' && syncView.value.phase !== 'unavailable' ? 'Forgot the PIN later? Your master passphrase opens the app.' : 'Without cloud sync, a forgotten PIN can only be cleared by erasing this device, so keep a backup export.'}</p>
          <div class="actions end">
            <button type="button" class="btn" onClick={() => { setEditing(false); setProblems([]); }}>Cancel</button>
            <button type="submit" class="btn primary">Save PIN</button>
          </div>
        </form>
      )}
    </Card>
  );
}

// ---------------- recovery sheet (printable)
export function RecoverySheet() {
  const v = syncView.value;
  const url = location.href.split('#')[0];
  return (
    <div class="page narrow recovery">
      <div class="no-print actions">
        <button class="btn primary" onClick={() => window.print()}><Icon name="printer" />Print</button>
        <button class="btn" onClick={() => go('/settings/sync')}>Done</button>
      </div>
      <div class="card"><div class="card-b">
        <h1>{APP_NAME}: recovery sheet</h1>
        <p class="muted">Keep this page somewhere safe at home, not with your phone or laptop. Anyone with it can read your team data.</p>
        <dl class="kv big">
          <dt>App address</dt><dd>{url}</dd>
          <dt>Cloud account email</dt><dd>{v.email || '______________________________'}</dd>
          <dt>Master passphrase</dt><dd class="write">&nbsp;</dd>
          <dt>Made on</dt><dd>{formatDate(new Date().toISOString().slice(0, 10))}</dd>
        </dl>
        <h2>To open your data on a new device</h2>
        <ol>
          <li>Open the app address above in the browser.</li>
          <li>On the welcome screen choose <b>Sync from my cloud</b>.</li>
          <li>Enter the email and the master passphrase. Your data downloads and decrypts on the device.</li>
        </ol>
        <h2>Good to know</h2>
        <ul>
          <li>The passphrase cannot be reset. Without it the cloud copy cannot be read.</li>
          <li>Backups exported from Settings are a second safety net; keep the latest one with this sheet.</li>
          <li>Lost a device? The app lock PIN guards it against casual access. To also cut its cloud access: Firebase console → Authentication → delete your user, then on a device you still have choose Sign out, and Turn on sync as the first device again with the same email and passphrase.</li>
        </ul>
      </div></div>
    </div>
  );
}

/** Small summary for the Settings page. */
export function SyncSummaryCard() {
  const v = syncView.value;
  const p = PHASE[v.phase];
  return (
    <Card title="Sync & security" action={<a class="btn sm" href="#/settings/sync">Open</a>}>
      <div class="sync-head">
        <Icon name={p.icon} class={`sync-big ${p.kind}`} />
        <div class="grow">
          <b>{cloudAvailable() ? p.label : 'Cloud sync not set up'}</b>
          <div class="faint small">{v.email ? `${v.email} · ` : ''}App lock {lockConfig.value ? 'on' : 'off'}{v.conflicts ? ` · ${v.conflicts} to review` : ''}</div>
        </div>
      </div>
    </Card>
  );
}

