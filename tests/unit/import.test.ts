import { describe, expect, it } from 'vitest';
import { MemoryBackend } from '../../src/core/db/backend';
import { Repo } from '../../src/core/db/repo';
import { Commands } from '../../src/core/commands/commands';
import { parseDelimited } from '../../src/core/import/delimited';
import {
  detectDateOrder, guessMapping, importChanges, matchMember, normName, parseDate, parseRows, planImport, toTable, undoImportChanges,
} from '../../src/core/import/smartsheet';
import { readXlsx } from '../../src/core/import/xlsx';
import { ulid } from '../../src/core/ids';

// ---------- a tiny .xlsx writer for the tests (real zip, deflated entries)
function crc32(b: Uint8Array) {
  let c = ~0;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
  return ~c >>> 0;
}
async function deflateRaw(b: Uint8Array) {
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}
async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = enc.encode(content), data = await deflateRaw(raw), nm = enc.encode(name);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 8, true);
    h.setUint32(14, crc32(raw), true); h.setUint32(18, data.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, nm.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(10, 8, true);
    c.setUint32(16, crc32(raw), true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    central.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true); e.setUint16(10, Object.keys(files).length, true);
  e.setUint32(12, size, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}
const xlsx = (sheetXml: string, shared: string[]) => zip({
  '[Content_Types].xml': '<Types/>',
  'xl/workbook.xml': '<workbook><sheets><sheet name="Allocation &amp; plan" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': `<sst>${shared.map(s => `<si><t>${s}</t></si>`).join('')}</sst>`,
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheetXml}</sheetData></worksheet>`,
});

describe('readers', () => {
  it('reads an .xlsx: shared and inline strings, dates, percentages', async () => {
    const sheets = await readXlsx(await xlsx(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="E1" t="s"><v>3</v></c></row>'
      + '<row r="3"><c r="A3" t="inlineStr"><is><t>Asha Rao</t></is></c><c r="B3" t="s"><v>4</v></c><c r="C3" s="1"><v>46391</v></c><c r="E3" s="2"><v>0.5</v></c></row>',
      ['Resource Name', 'Project', 'Start Date', 'Allocation %', 'S/4 Upgrade &amp; Co'],
    ));
    expect(sheets[0].name).toBe('Allocation & plan');
    expect(sheets[0].rows).toEqual([['Resource Name', 'Project', 'Start Date', null, 'Allocation %'], [], ['Asha Rao', 'S/4 Upgrade & Co', '2027-01-04', null, 0.5]]);
  });
  it('reads CSV with quotes and semicolons, and pasted tab-separated cells', () => {
    expect(parseDelimited('Name;Project;%\n"Rao; Asha";"Big ""S/4""";50%\n')).toEqual([['Name', 'Project', '%'], ['Rao; Asha', 'Big "S/4"', '50%']]);
    expect(parseDelimited('Name\tWeek 1\r\nAsha\t\t\r\n')).toEqual([['Name', 'Week 1'], ['Asha', null, null]]);
  });
  it('parses dates in many shapes', () => {
    expect(['04/01/2027', '4-Jan-27', 'Jan 4, 2027', '2027-01-04T00:00:00', 46391].map(d => parseDate(d, 'DMY'))).toEqual(Array(5).fill('2027-01-04'));
    expect(parseDate('01/04/2027', 'MDY')).toBe('2027-01-04');
    expect(detectDateOrder(['01/02/2027', '13/02/2027'])).toBe('DMY');
    expect(detectDateOrder(['01/02/2027', '02/13/2027'])).toBe('MDY');
  });
});

describe('mapping and rows', () => {
  it('guesses a range layout and reads it (fractions, tentative, dropped, problems)', () => {
    const t = toTable('Sheet', parseDelimited([
      'Team allocation export', '',
      'Resource Name,Project Name,Client,Start Date,End Date,Allocation %,Status',
      'Asha Rao,S/4 Upgrade,ACME,04/01/2027,31/03/2027,1,Confirmed',
      'Ben Thomas,RAP Pilot,,15/02/2027,30/04/2027,0.5,Tentative',
      'Ben Thomas,Old thing,,01/01/2027,31/01/2027,0.5,Cancelled',
      'Cara,No dates,,,,0.2,',
      ',,,,,,',
    ].join('\n')))!;
    expect(t.headerRow).toBe(3);
    const m = guessMapping(t, 1);
    expect(m).toMatchObject({ layout: 'range', member: 'Resource Name', project: 'Project Name', client: 'Client', start: 'Start Date', end: 'End Date', percent: 'Allocation %', status: 'Status', dateOrder: 'DMY' });
    const r = parseRows(t, m, 1);
    expect(r.rows).toEqual([
      { line: 4, name: 'Asha Rao', project: 'S/4 Upgrade', client: 'ACME', start: '2027-01-04', end: '2027-03-31', percent: 100, tentative: false },
      { line: 5, name: 'Ben Thomas', project: 'RAP Pilot', start: '2027-02-15', end: '2027-04-30', percent: 50, tentative: true },
    ]);
    expect(r.problems).toEqual([{ line: 7, text: 'Cara · No dates: start date missing or not readable ("")' }]);
  });
  it('reads a weeks layout and joins equal neighbouring weeks', () => {
    const t = toTable('Sheet', parseDelimited([
      'Name\tProject\t04/01/2027\t11/01/2027\t18/01/2027\t25/01/2027',
      'Asha Rao\tS/4 Upgrade\t100%\t100%\t50%\t',
      'Ben Thomas\tBench\t\t\t\t',
    ].join('\n')))!;
    const m = guessMapping(t, 1);
    expect(m.layout).toBe('weeks');
    const r = parseRows(t, m, 1);
    expect(r.rows.map(x => [x.start, x.end, x.percent])).toEqual([['2027-01-04', '2027-01-17', 100], ['2027-01-18', '2027-01-24', 50]]);
    expect(r.skipped).toBe(1);
  });
  it('treats week numbers like 16 or 36 as hours', () => {
    const t = toTable('S', parseDelimited('Resource\tProject\tJan 2027\tFeb 2027\nAsha\tX\t36\t16'))!;
    const m = guessMapping(t, 1);
    expect(m).toMatchObject({ layout: 'weeks', weekValue: 'hours' });
    expect(parseRows(t, m, 1).rows.map(x => [x.start, x.end, x.hours])).toEqual([['2027-01-01', '2027-01-31', 36], ['2027-02-01', '2027-02-28', 16]]);
  });
});

const member = (id: string, name: string, extra: any = {}) => ({ id, type: 'member', name, shortName: name.split(' ')[0], aliases: [], ...extra }) as any;
describe('names', () => {
  const team = [member('m1', 'Asha Rao', { email: 'asha.rao@corp.com' }), member('m2', 'Ben Thomas', { aliases: ['B. Thomas'] }), member('m3', 'Ben Kumar')];
  it('matches full names, "Last, First", other spellings, email and unique first names', () => {
    expect(normName('Rao, Asha (Contractor)')).toBe('asha rao');
    expect(['Asha Rao', 'RAO, ASHA', 'asha.rao@corp.com', 'Asha', 'B. Thomas'].map(n => matchMember(n, team)?.id)).toEqual(['m1', 'm1', 'm1', 'm1', 'm2']);
    expect(matchMember('Ben', team)).toBeUndefined(); // two Bens
    expect(matchMember('Dev Patel', team)).toBeUndefined();
  });
});

describe('plan, apply, re-import and undo', () => {
  async function setup() {
    const repo = new Repo(new MemoryBackend());
    await repo.load();
    let t = Date.UTC(2027, 0, 6, 9);
    const cmd = new Commands(repo, () => 'D', () => new Date(t += 1000));
    const asha = await cmd.create('member', { name: 'Asha Rao' } as any);
    const ben = await cmd.create('member', { name: 'Ben Thomas' } as any);
    const run = async (csv: string, names: Record<string, string> = {}) => {
      const tb = toTable('S', parseDelimited(csv))!;
      const rows = parseRows(tb, guessMapping(tb, 1), 1).rows;
      return planImport({ rows, members: repo.list('member'), projects: repo.list('project'), allocations: repo.list('allocation'), names, ignoredNames: [] });
    };
    const apply = async (plan: any, aliases: any[] = []) => {
      const batchId = ulid();
      const { changes } = importChanges({ plan, batchId, newId: () => ulid(), rows: 1, now: new Date(t).toISOString(), aliases });
      await cmd.apply('Import', changes, { src: `import:${batchId}` });
      return repo.find('importBatch', batchId)!;
    };
    return { repo, cmd, asha, ben, run, apply };
  }
  const CSV1 = 'Resource,Project,Start,End,%\nAsha Rao,S/4 Upgrade,04/01/2027,31/03/2027,100%\nB Thomas,RAP Pilot,04/01/2027,28/02/2027,50%\nZed Other,Other team,04/01/2027,28/02/2027,100%';

  it('lists unknown names, creates projects, remembers a spelling, and a second identical import changes nothing', async () => {
    const { repo, run, apply, ben } = await setup();
    const p1 = await run(CSV1);
    expect(p1.unknown.map(u => u.name)).toEqual(['B Thomas', 'Zed Other']);
    const p2 = await run(CSV1, { 'b thomas': ben.id, 'zed other': 'ignore' });
    expect(p2.totals).toEqual({ added: 2, changed: 0, removed: 0, unchanged: 0 });
    expect(p2.newProjects.map(p => [p.name, p.kind])).toEqual([['S/4 Upgrade', 'billable'], ['RAP Pilot', 'billable']]);
    const b1 = await apply(p2, [{ member: ben, alias: 'B Thomas' }]);
    expect(repo.list('allocation')).toHaveLength(2);
    expect(repo.find('member', ben.id)!.aliases).toEqual(['B Thomas']);
    expect(b1.diff.added).toBe(2);
    const p3 = await run(CSV1, { 'zed other': 'ignore' });
    expect(p3.unknown).toEqual([]);
    expect(p3.totals).toEqual({ added: 0, changed: 0, removed: 0, unchanged: 2 });
  });

  it('replaces only the window of the file, keeping history before it, and undo brings it all back', async () => {
    const { repo, run, apply, ben } = await setup();
    const b1 = await apply(await run(CSV1, { 'b thomas': ben.id, 'zed other': 'ignore' }));
    // the next export starts in February and Asha's % changes
    const csv2 = 'Resource,Project,Start,End,%\nAsha Rao,S/4 Upgrade,01/02/2027,30/06/2027,50%\nBen Thomas,RAP Pilot,01/02/2027,28/02/2027,50%';
    const p = await run(csv2);
    expect(p.totals).toEqual({ added: 0, changed: 1, removed: 0, unchanged: 1 });
    const b2 = await apply(p);
    const asha = repo.list('allocation').filter(a => a.memberId !== ben.id).map(a => [a.start, a.end, a.percent]).sort();
    expect(asha).toEqual([['2027-01-04', '2027-01-31', 100], ['2027-02-01', '2027-06-30', 50]]);
    const benA = repo.list('allocation').filter(a => a.memberId === ben.id).map(a => [a.start, a.end]);
    expect(benA).toEqual([['2027-01-04', '2027-02-28']]); // kept as it was (identical inside the window)

    expect(() => undoImportChanges(b1, { batches: repo.list('importBatch'), allocations: repo.list('allocation') }, 'now')).toThrow('Undo the newer imports first.');
    const changes = undoImportChanges(b2, { batches: repo.list('importBatch'), allocations: repo.list('allocation') }, '2027-01-07T00:00:00Z');
    await (await setupCmd(repo)).apply('Undo import', changes);
    expect(repo.list('allocation').filter(a => a.memberId !== ben.id).map(a => [a.start, a.end, a.percent])).toEqual([['2027-01-04', '2027-03-31', 100]]);
    expect(repo.find('importBatch', b2.id)!.undoneAt).toBe('2027-01-07T00:00:00Z');
    // now the first import can be undone: allocations and the projects it made are gone
    const c1 = undoImportChanges(b1, { batches: repo.list('importBatch'), allocations: repo.list('allocation') }, '2027-01-07T01:00:00Z');
    await (await setupCmd(repo)).apply('Undo import', c1);
    expect(repo.list('allocation')).toEqual([]);
    expect(repo.list('project')).toEqual([]);
  });
});

async function setupCmd(repo: Repo) { return new Commands(repo, () => 'D'); }
