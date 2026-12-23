// Log a win (PRD WIN-01, WIN-02) and "say thanks" (WIN-05).
import { useState } from 'preact/hooks';
import { todayISO } from '../../core/dates';
import { thanksMessage } from '../../core/calc/lead';
import { WIN_CATEGORY_LABELS, WIN_SIZE_LABELS, type Win, type WinCategory, type WinSize } from '../../core/model/types';
import { copyText } from '../../app/clipboard';
import { memberById } from '../../app/data';
import { app, me, members, run } from '../../app/state';
import { Area, Check, DateField, Errors, Seg, Select, Text, useForm } from '../../ui/form';
import { Icon } from '../../ui/icons';
import { MemberPicker } from '../../ui/pickers';
import { Sheet } from '../../ui/Sheet';

export function WinForm({ win, memberIds, onClose, onSaved, sourceLabel, title, date }: {
  win?: Win; memberIds?: string[]; onClose: () => void; onSaved?: (w: Win) => void; sourceLabel?: string; title?: string; date?: string;
}) {
  const [f, set] = useForm({
    memberIds: win?.memberIds ?? memberIds ?? [],
    title: win?.title ?? title ?? '',
    date: win?.date ?? date ?? todayISO(),
    size: (win?.size ?? 'small') as WinSize,
    category: (win?.category ?? 'delivery') as WinCategory,
    detail: win?.detail ?? '',
    link: win?.link ?? '',
    inReport: win?.inReport,
    shared: win?.sharedWithMember ?? false,
  });
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const people = [...members(), ...(me() ? [me()!] : [])];
  const inReport = f.inReport ?? f.size !== 'small';

  const save = async (e?: Event) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const fields = { memberIds: f.memberIds, title: f.title, date: f.date ?? '', size: f.size, category: f.category, detail: f.detail, link: f.link, inReport, sharedWithMember: f.shared };
    const label = `Win: ${f.title.trim() || 'saved'}`;
    const res = win
      ? await run(label, () => app.cmd.update('win', win.id, fields, label))
      : await run(label, () => app.cmd.create('win', fields, label));
    setBusy(false);
    if (res.ok) { onSaved?.(res.value); onClose(); } else setProblems(res.problems);
  };

  const remove = async () => {
    if (!win) return;
    const res = await deleteWin(win);
    if (res.ok) onClose();
  };

  return (
    <Sheet title={win ? 'Edit win' : 'Log a win'} onClose={onClose}
      footer={<>{win && <button type="button" class="btn ghost danger" onClick={remove}><Icon name="trash" />Delete</button>}<span class="spacer" /><button type="button" class="btn" onClick={onClose}>Cancel</button><button type="submit" form="win-form" class="btn primary" disabled={busy}>Save win</button></>}>
      <form id="win-form" class="form" onSubmit={save}>
        {sourceLabel && <p class="faint small">{sourceLabel}</p>}
        <Errors list={problems} />
        <MemberPicker label="Who" multi value={f.memberIds} set={v => set('memberIds', v)} list={people} />
        <Text label="What happened" value={f.title} set={v => set('title', v)} maxLength={160} autoFocus placeholder="e.g. Finished the CAP bookshop exercise" />
        <div class="field"><span class="label">Size</span>
          <Seg label="Size" block value={f.size} set={v => set('size', v)} options={(['small', 'medium', 'big'] as WinSize[]).map(s => ({ value: s, label: WIN_SIZE_LABELS[s] }))} />
          <span class="hint">Small counts. Most wins are small, and noticing them is what matters.</span>
        </div>
        <div class="row2">
          <Select label="Kind" value={f.category} set={v => set('category', v)} options={(Object.keys(WIN_CATEGORY_LABELS) as WinCategory[]).map(c => ({ value: c, label: WIN_CATEGORY_LABELS[c] }))} />
          <DateField label="Date" value={f.date} set={v => set('date', v ?? todayISO())} />
        </div>
        <Area label="Detail (optional)" rows={2} value={f.detail} set={v => set('detail', v)} placeholder="Why it mattered, who noticed" />
        <Text label="Link (optional)" type="url" inputMode="url" value={f.link} set={v => set('link', v)} placeholder="https://…" />
        <Check checked={inReport} set={v => set('inReport', v)}>Include in the weekly report</Check>
        <Check checked={f.shared} set={v => set('shared', v)}>I thanked them for it</Check>
      </form>
    </Sheet>
  );
}

/** Delete a win; the toast offers Undo. */
export function deleteWin(w: Win) {
  const label = `Deleted win: ${w.title}`;
  return run(label, () => app.cmd.remove('win', w.id, label));
}

/** Copy a thanks message and mark the win as shared. */
export async function sayThanks(w: Win, kind: 'member' | 'team') {
  const people = w.memberIds.map(memberById).filter(Boolean) as NonNullable<ReturnType<typeof memberById>>[];
  await copyText(thanksMessage(w, people, kind), kind === 'member' ? 'Thank-you message copied' : 'Shout-out copied');
  if (!w.sharedWithMember) await app.cmd.update('win', w.id, { sharedWithMember: true }, 'Marked as thanked');
}

export function ThanksButtons({ win }: { win: Win }) {
  return (
    <div class="actions">
      <button class="btn sm" onClick={() => sayThanks(win, 'member')}><Icon name="send" />Thank them</button>
      <button class="btn sm ghost" onClick={() => sayThanks(win, 'team')}>Team shout-out</button>
    </div>
  );
}
