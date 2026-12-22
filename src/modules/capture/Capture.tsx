// Quick capture (PRD CAP-01): one button (phone) or N (PC) → Point · Win · Note · Leave · Learning hours · Pipeline news, prefilled with the member
// whose page is open (the N and / keys are handled by the app shell). Each form is the same one used elsewhere, so the rules are identical.
import { signal } from '@preact/signals';
import { route } from '../../app/router';
import { Icon } from '../../ui/icons';
import { Sheet } from '../../ui/Sheet';
import { PointForm } from '../points/PointForm';
import { WinForm } from '../wins/WinForm';
import { NoteForm } from './NoteForm';
import { LeaveForm } from '../leave/LeaveForm';
import { LogForm } from '../learning/forms';
import { ManagerLogSheet } from '../pipeline/forms';

type Kind = 'pick' | 'point' | 'win' | 'note' | 'leave' | 'learning' | 'pipeline';
export const capture = signal<{ kind: Kind; memberIds: string[] } | null>(null);

/** Member of the page that is open, to prefill the form. */
function contextMember(): string[] {
  const m = /^\/(?:member|one-on-one\/start|learning\/member|skills\/member)\/([^/]+)/.exec(route.value.path);
  return m ? [m[1]] : [];
}

export function openCapture(kind: Kind = 'pick', memberIds = contextMember()) { capture.value = { kind, memberIds }; }

export function CaptureHost() {
  const c = capture.value;
  if (!c) return null;
  const close = () => { capture.value = null; };
  if (c.kind === 'point') return <PointForm defaults={{ memberIds: c.memberIds }} onClose={close} />;
  if (c.kind === 'win') return <WinForm memberIds={c.memberIds} onClose={close} />;
  if (c.kind === 'note') return <NoteForm memberIds={c.memberIds} onClose={close} />;
  if (c.kind === 'leave') return <LeaveForm memberId={c.memberIds[0]} onClose={close} />;
  if (c.kind === 'learning') return <LogForm memberId={c.memberIds[0]} onClose={close} />;
  if (c.kind === 'pipeline') return <ManagerLogSheet onClose={close} />;
  const pick = (kind: Kind) => { capture.value = { ...c, kind }; };
  return (
    <Sheet title="Quick capture" onClose={close}>
      <div class="type-pick">
        <button type="button" data-autofocus onClick={() => pick('point')}><Icon name="target" />Open point</button>
        <button type="button" onClick={() => pick('win')}><Icon name="star" />Win</button>
        <button type="button" onClick={() => pick('note')}><Icon name="note" />Note</button>
        <button type="button" onClick={() => pick('leave')}><Icon name="sun" />Leave</button>
        <button type="button" onClick={() => pick('learning')}><Icon name="cap" />Learning hours</button>
        <button type="button" onClick={() => pick('pipeline')}><Icon name="funnel" />Pipeline news</button>
      </div>
      <p class="faint small">Tip: press N anywhere on a PC, / to search.</p>
    </Sheet>
  );
}

export function CaptureFab() {
  return <button class="fab" aria-label="Quick capture" onClick={() => openCapture()}><Icon name="plus" /></button>;
}
