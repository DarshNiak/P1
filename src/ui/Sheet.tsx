// Sheet: a bottom sheet on phones and a right-hand drawer on PC. Esc and the backdrop close it.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './icons';

let open = 0;
function lockScroll(on: boolean) {
  open += on ? 1 : -1;
  document.body.style.overflow = open > 0 ? 'hidden' : '';
}

export function Sheet({ title, onClose, children, footer, id }: {
  title: string; onClose: () => void; children: ComponentChildren; footer?: ComponentChildren; id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    lockScroll(true);
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=hidden]), select, textarea');
    // on phones the keyboard would cover half the sheet at once; focus only on PC
    if (first && matchMedia('(pointer: fine)').matches) first.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => { lockScroll(false); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);
  return (
    <div class="backdrop drawer" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} id={id}>
        <div class="sheet-h">
          <h2>{title}</h2>
          <button type="button" class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div class="sheet-b">{children}</div>
        {footer && <div class="sheet-f">{footer}</div>}
      </div>
    </div>
  );
}
