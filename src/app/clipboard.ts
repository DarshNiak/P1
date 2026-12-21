// Copy text for Teams / email; on phones offer the share sheet when copying is not possible.
import { toast } from '../ui/toast';

export async function copyText(text: string, what = 'Copied'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what}. Paste it into Teams or email.`);
    return;
  } catch { /* fall through */ }
  try {
    if (typeof navigator.share === 'function') { await navigator.share({ text }); return; }
  } catch { return; }
  // last resort: a hidden textarea
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  toast(ok ? `${what}. Paste it into Teams or email.` : 'Could not copy. Select the text and copy it by hand.', ok ? {} : { kind: 'error' });
}
