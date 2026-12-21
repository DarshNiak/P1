// CSV and pasted cells (tab-separated, as copied from Smartsheet or Excel in the browser).
import type { Cell } from './xlsx';

export function parseDelimited(text: string): Cell[][] {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = t.slice(0, t.indexOf('\n') >= 0 ? t.indexOf('\n') : t.length);
  const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows: Cell[][] = [];
  let row: Cell[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"' && cur === '') q = true;
    else if (ch === sep) { row.push(cell(cur)); cur = ''; }
    else if (ch === '\n') { row.push(cell(cur)); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cell(cur)); rows.push(row); }
  // keep empty rows inside (line numbers in messages match the file), drop them at the end
  while (rows.length && !rows[rows.length - 1].some(c => c !== null)) rows.pop();
  return rows.map(r => (r.some(c => c !== null) ? r : []));
}
const cell = (s: string): Cell => { const v = s.trim(); return v === '' ? null : v; };
