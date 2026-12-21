// Read the sheets of an .xlsx file (Smartsheet "Export to Microsoft Excel") into plain rows.
// Cells become strings or numbers; cells formatted as dates become ISO dates ("2027-01-04").
import { readText, zipEntries } from './zip';

export type Cell = string | number | null;
export interface Sheet { name: string; rows: Cell[][] }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unxml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()]);
const attr = (tag: string, name: string) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag); return m ? unxml(m[1]) : undefined; };
/** Text of all <t> elements inside (rich text has several runs). */
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map(m => unxml(m[1] ?? '')).join('');

export function excelSerialToISO(n: number): string | null {
  if (!(n > 0 && n < 2_958_466)) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const DATE_BUILTIN = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
function isDateFormat(code: string): boolean {
  const c = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').toLowerCase();
  return /[dy]/.test(c) || (/m/.test(c) && !/[h0#]/.test(c));
}

function dateStyles(styles: string | null): Set<number> {
  const out = new Set<number>();
  if (!styles) return out;
  const custom = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt\b[^>]*>/g)) custom.set(Number(attr(m[0], 'numFmtId')), attr(m[0], 'formatCode') ?? '');
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? '';
  let i = 0;
  for (const m of xfs.matchAll(/<xf\b[^>]*?(?:\/>|>)/g)) {
    const id = Number(attr(m[0], 'numFmtId') ?? 0);
    if (DATE_BUILTIN.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!))) out.add(i);
    i++;
  }
  return out;
}

const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

export async function readXlsx(data: ArrayBuffer | Uint8Array): Promise<Sheet[]> {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  const entries = zipEntries(b);
  const workbook = await readText(b, entries, 'xl/workbook.xml');
  if (!workbook) throw new Error('This is not an Excel (.xlsx) file.');
  const rels = (await readText(b, entries, 'xl/_rels/workbook.xml.rels')) ?? '';
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const t = attr(m[0], 'Target') ?? '';
    target.set(attr(m[0], 'Id') ?? '', t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''));
  }
  const shared: string[] = [];
  const sst = await readText(b, entries, 'xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(texts(m[1]));
  const dates = dateStyles(await readText(b, entries, 'xl/styles.xml'));

  const sheets: Sheet[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name') ?? `Sheet ${sheets.length + 1}`;
    const path = target.get(attr(m[0], 'r:id') ?? '') ?? '';
    const xml = await readText(b, entries, path);
    if (!xml) continue;
    const rows: Cell[][] = [];
    for (const r of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
      const rowNo = Number(attr(r[1] ?? r[3] ?? '', 'r') ?? rows.length + 1) - 1;
      const row: Cell[] = [];
      for (const c of (r[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = c[1], inner = c[2] ?? '';
        const ref = attr(a, 'r');
        const idx = ref ? colIndex(ref) : row.length;
        const t = attr(a, 't'), s = Number(attr(a, 's') ?? 0);
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let val: Cell = null;
        if (t === 's') val = v !== undefined ? shared[Number(v)] ?? '' : null;
        else if (t === 'inlineStr') val = texts(inner);
        else if (t === 'str' || t === 'e') val = v !== undefined ? unxml(v) : null;
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else if (v !== undefined) {
          const n = Number(v);
          val = dates.has(s) ? excelSerialToISO(n) ?? n : n;
        }
        row[idx] = val;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
      rows[rowNo] = row;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name, rows });
  }
  return sheets;
}
