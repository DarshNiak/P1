import { describe, expect, it } from 'vitest';
import { checkRecord } from '../../src/core/model/validate';
import { toCsv, type Sheet } from '../../src/core/io/readable';
import { toXlsx } from '../../src/core/io/xlsxWrite';
import { readText, zipEntries } from '../../src/core/import/zip';
import { readXlsx } from '../../src/core/import/xlsx';

describe('learning library topic', () => {
  it('keeps name, area, type, source, links (no favourites), hours, notes; needs a name', () => {
    const base = { id: 't1', type: 'learningTopic', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', deleted: false, rev: 1 } as const;
    const ok = checkRecord({ ...base, title: ' CAP basics ', area: 'CAP', kind: 'course', source: 'SAP Learning', hours: 6, note: 'Start here',
      links: [{ id: 'l1', label: 'Course', url: 'learning.sap.com/cap', fav: true }, { id: 'l2', label: 'Bad', url: 'javascript:alert(1)' }] } as any);
    expect(ok.errors).toEqual([]);
    expect(ok.record).toMatchObject({ title: 'CAP basics', area: 'CAP', kind: 'course', source: 'SAP Learning', hours: 6, note: 'Start here', skillIds: [] });
    expect((ok.record as any).links).toEqual([{ id: 'l1', label: 'Course', url: 'https://learning.sap.com/cap' }]);
    expect(checkRecord({ ...base, title: '', kind: 'nonsense' } as any).errors).toEqual(['Give the topic a name.']);
    expect((checkRecord({ ...base, title: 'x', kind: 'nonsense' } as any).record as any).kind).toBe('course');
  });
  it('a learning item remembers the topic it came from', () => {
    const r = checkRecord({ id: 'i1', type: 'learningItem', createdAt: 'x', updatedAt: 'x', deleted: false, rev: 1, memberId: 'm1', title: 'CAP', kind: 'course', status: 'planned', skillIds: [], topicId: 't1' } as any);
    expect((r.record as any).topicId).toBe('t1');
  });
});

describe('excel links', () => {
  const sheet: Sheet = { name: 'Learning library', wrap: true, rows: [
    ['Topic', 'Notes', 'Link 1', 'Link 2'],
    ['CAP basics', 'Line one\nline two', { text: 'Course', url: 'https://learning.sap.com/cap?a=1&b=2' }, { text: 'Bad', url: 'javascript:alert(1)' }],
  ] };
  it('writes clickable hyperlinks (http/mailto only) with their text, wrapped notes', async () => {
    const x = toXlsx([sheet]);
    const e = zipEntries(x);
    const ws = (await readText(x, e, 'xl/worksheets/sheet1.xml'))!;
    const rels = (await readText(x, e, 'xl/worksheets/_rels/sheet1.xml.rels'))!;
    expect(ws).toContain('<hyperlink ref="C2" r:id="rIdL1"/>');
    expect(ws).not.toContain('ref="D2" r:id');
    expect(rels).toContain('Target="https://learning.sap.com/cap?a=1&amp;b=2" TargetMode="External"');
    expect(rels).not.toContain('javascript');
    const back = await readXlsx(x);
    expect(back[0].rows[1].slice(0, 3)).toEqual(['CAP basics', 'Line one\nline two', 'Course']);
  });
  it('CSV gets the address of a link', () => {
    expect(toCsv(sheet)).toContain('https://learning.sap.com/cap?a=1&b=2');
  });
});
