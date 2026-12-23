// Two-column card grids (.grid2, the member edit page) without holes: a card sits right under the card above it in its column, instead
// of every row being as tall as its tallest card. Each card spans as many small grid rows as its height needs
// (grid-auto-rows in CSS), so order stays left-to-right, top-to-bottom. Applies to every .grid2 in the app, and
// only while the grid really has two columns (phones and Focus mode keep one column).
const SEL = '.grid2, .edit-grid';
const ROW = 4; // px, matches grid-auto-rows in base.css
const GAP = 16; // px, space under each card

const sized = new ResizeObserver(entries => {
  const grids = new Set<HTMLElement>();
  for (const e of entries) {
    const el = e.target as HTMLElement;
    if (el.matches(SEL)) grids.add(el); else if (el.parentElement) grids.add(el.parentElement);
  }
  grids.forEach(layout);
});

function layout(g: HTMLElement) {
  const two = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length > 1;
  g.classList.toggle('masonry', two);
  for (const c of Array.from(g.children) as HTMLElement[]) {
    if (!two) { c.style.gridRowEnd = ''; continue; }
    const h = c.getBoundingClientRect().height;
    c.style.gridRowEnd = h ? `span ${Math.ceil((h + GAP) / ROW)}` : 'span 1';
  }
}

function watch(g: HTMLElement) {
  if ((g as HTMLElement & { _masonry?: boolean })._masonry) return;
  (g as HTMLElement & { _masonry?: boolean })._masonry = true;
  sized.observe(g);
  for (const c of Array.from(g.children)) sized.observe(c);
  new MutationObserver(() => { for (const c of Array.from(g.children)) sized.observe(c); layout(g); }).observe(g, { childList: true });
  layout(g);
}

export function startMasonry() {
  if (typeof ResizeObserver === 'undefined') return;
  document.querySelectorAll<HTMLElement>(SEL).forEach(watch);
  new MutationObserver(muts => {
    for (const m of muts) for (const n of Array.from(m.addedNodes)) {
      if (!(n instanceof HTMLElement)) continue;
      if (n.matches(SEL)) watch(n);
      n.querySelectorAll<HTMLElement>(SEL).forEach(watch);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
