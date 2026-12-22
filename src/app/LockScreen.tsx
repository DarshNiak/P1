// The app lock screen: shown instead of the app (nothing of the app is in the page while locked).
import { useEffect, useRef, useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { Icon } from '../ui/icons';
import { confirmDialog } from '../ui/dialog';
import { bioOn, failures, lockConfig, removePin, tryUnlock, unlockWithBio } from './lock';
import { app } from './state';
import { checkPassphrase, hasPassphraseOnDevice } from './sync';

const WAIT_S = 30;

export function LockScreen() {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [forgot, setForgot] = useState<null | 'pass' | 'erase'>(null);
  const [pass, setPass] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, [forgot]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const attempt = async (value: string) => {
    if (busy || wait > 0 || value.length < 4) return;
    setBusy(true);
    const ok = await tryUnlock(value);
    setBusy(false);
    if (!ok) {
      setPin('');
      if (failures.value >= 5 && failures.value % 5 === 0) { setWait(WAIT_S); setErr(`Too many tries. Wait ${WAIT_S} seconds.`); }
      else setErr('Wrong PIN.');
    }
  };
  const submit = (e: Event) => { e.preventDefault(); void attempt(pin); };
  // the PIN's length is known: open as soon as that many digits are typed, no need to press Unlock
  const len = lockConfig.value?.len;

  // Face ID (iPhone/iPad, when turned on): asked once when the lock shows, and on the button
  const bio = bioOn();
  const face = async () => { if (busy) return; setBusy(true); const ok = await unlockWithBio(); setBusy(false); if (!ok) { setErr(''); ref.current?.focus(); } };
  useEffect(() => { if (bio) void face(); }, []);

  const startForgot = async () => setForgot((await hasPassphraseOnDevice()) ? 'pass' : 'erase');

  const withPass = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    const ok = await checkPassphrase(pass);
    setBusy(false);
    if (ok) { await removePin(); }
    else setErr('That passphrase is not right.');
  };

  const erase = async () => {
    if (!await confirmDialog({ title: 'Erase all data on this device?', danger: true, confirm: 'Erase everything', typeToConfirm: 'ERASE',
      body: <p>Without cloud sync, the PIN cannot be recovered. Erasing deletes everything stored on this device; you can then restore a backup file.</p> })) return;
    await app.backend.destroy();
    try { Object.keys(localStorage).filter(k => k.startsWith('tc.')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
    location.hash = '';
    location.reload();
  };

  return (
    <div class="lock">
      <form class="lock-box" onSubmit={forgot === 'pass' ? withPass : submit}>
        <div class="brand"><img src="./icon.svg" alt="" />{APP_NAME}</div>
        <Icon name="lock" class="lock-icon" />
        {!forgot && (
          <>
            <label for="pin" class="label">Enter your PIN</label>
            <input id="pin" ref={ref} class="input pin" type="password" inputMode="numeric" autocomplete="off" maxLength={len ?? 6} value={pin} disabled={wait > 0}
              onInput={e => { const v = (e.target as HTMLInputElement).value.replace(/\D/g, ''); setPin(v); setErr(''); if (len && v.length === len) void attempt(v); }} />
            <button type="submit" class="btn primary block" disabled={busy || wait > 0 || pin.length < 4}>{wait > 0 ? `Wait ${wait}s` : 'Unlock'}</button>
            {bio && <button type="button" class="btn block" onClick={face} disabled={busy}><Icon name="face" />Use Face ID</button>}
            <button type="button" class="btn ghost sm" onClick={startForgot}>Forgot PIN?</button>
          </>
        )}
        {forgot === 'pass' && (
          <>
            <label for="pass" class="label">Your master passphrase (cloud sync) opens the app and turns the PIN off.</label>
            <input id="pass" ref={ref} class="input" type="password" autocomplete="current-password" value={pass} onInput={e => { setPass((e.target as HTMLInputElement).value); setErr(''); }} />
            <button type="submit" class="btn primary block" disabled={busy || !pass}>{busy ? 'Checking…' : 'Open'}</button>
            <button type="button" class="btn ghost sm" onClick={() => { setForgot(null); setErr(''); }}>Back</button>
          </>
        )}
        {forgot === 'erase' && (
          <>
            <p class="muted small">Cloud sync is not on for this device, so there is no other key. The only way in is to erase this device's data, then restore from a backup file or sync from the cloud.</p>
            <button type="button" class="btn danger block" onClick={erase}>Erase this device…</button>
            <button type="button" class="btn ghost sm" onClick={() => setForgot(null)}>Back</button>
          </>
        )}
        <p class="err small" role="alert">{err}</p>
      </form>
    </div>
  );
}
