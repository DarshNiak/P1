// Browser test for M3: Smartsheet import (.xlsx file with an unknown name and someone from another team),
// grid and Today numbers, a second import by paste (changed %), undo from the history, my plan → manager
// point, workload from a 1:1, phone grid. All names are typed by the test; the app ships no data.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { setup } = require('./smoke.cjs');

const URL = process.env.URL;
const OUT = process.argv[2] || 'test-results';
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const log = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${m}`);
let failed = false;
function check(cond, msg) { if (!cond) { failed = true; console.error(`  ✗ ${msg}`); } else log(`✓ ${msg}`); }
function watchErrors(page, label) {
  const errors = [];
  page.on('pageerror', e => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });
  return errors;
}

// ---- dates relative to today (week starts Monday)
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = new Date(); today.setHours(12, 0, 0, 0);
const monday = plus(today, -((today.getDay() + 6) % 7));
const serial = d => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);

// ---- a real .xlsx like Smartsheet's Excel export (dates as date cells, % as fractions)
function crc32(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; }
function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content), data = zlib.deflateRawSync(raw), nm = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nm, data); central.push(c, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
function xlsx(rows) {
  const shared = [], si = s => { let i = shared.indexOf(s); if (i < 0) { i = shared.length; shared.push(s); } return i; };
  const col = i => String.fromCharCode(65 + i);
  const xmlRows = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = `${col(ci)}${ri + 1}`;
    if (v === null) return '';
    if (v instanceof Date) return `<c r="${ref}" s="1"><v>${serial(v)}</v></c>`;
    if (typeof v === 'number') return `<c r="${ref}" s="2"><v>${v}</v></c>`;
    return `<c r="${ref}" t="s"><v>${si(v)}</v></c>`;
  }).join('')}</row>`).join('');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return zip({
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': '<workbook><sheets><sheet name="Team Allocation" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${shared.map(s => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="mm/dd/yy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="9"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${xmlRows}</sheetData></worksheet>`,
  });
}

(async () => {
  const file = path.join(OUT, 'Team Allocation.xlsx');
  fs.writeFileSync(file, xlsx([
    ['Resource Name', 'Project Name', 'Client', 'Start Date', 'End Date', 'Allocation %', 'Status'],
    ['Test Member A', 'S/4 Upgrade', 'ACME', plus(monday, -14), plus(monday, 60), 1, 'Confirmed'],
    ['B. Member', 'S/4 Upgrade', 'ACME', plus(monday, 14), plus(monday, 90), 0.5, 'Tentative'],
    ['Test Member C', 'CAP Training', null, plus(monday, -7), plus(monday, 18), 0.5, 'Confirmed'],
    ['Other Person', 'Elsewhere', null, monday, plus(monday, 30), 1, 'Confirmed'],
  ]));

  const browser = await chromium.launch();
  // ---------- Desktop: import, grid, second import, undo, plan, workload
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await desk.newPage();
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  check(await d.getByRole('link', { name: "Enter or import your team's allocation" }).isVisible(), 'setup checklist asks for the allocation');
  await d.locator('nav.side').getByRole('link', { name: 'Allocation' }).click();
  await d.getByRole('heading', { name: 'No allocation yet' }).waitFor();
  await d.getByRole('link', { name: 'Import a file or pasted cells' }).click();
  const [fc] = await Promise.all([d.waitForEvent('filechooser'), d.getByRole('button', { name: 'Choose file' }).click()]);
  await fc.setFiles(file);
  await d.getByText('4 allocations read').waitFor();
  check(await d.getByLabel('Person').inputValue() === 'Resource Name' && await d.getByLabel('% allocation').inputValue() === 'Allocation %', 'columns are recognised');
  await d.screenshot({ path: path.join(OUT, 'm3-desktop-1-mapping.png') });
  await d.getByRole('button', { name: 'Next' }).click();
  await d.getByRole('heading', { name: 'Who is who?' }).waitFor();
  await d.getByLabel(/^B\. Member/).selectOption({ label: 'Test Member B' });
  await d.getByLabel(/^Other Person/).selectOption('ignore');
  await d.getByRole('button', { name: 'Next' }).click();
  await d.getByRole('heading', { name: 'What changes' }).waitFor();
  check(await d.getByText('3 new', { exact: true }).isVisible(), 'preview: 3 new allocations');
  check(await d.getByLabel(/^CAP Training/).inputValue() === 'internal', 'a training project is guessed as internal');
  await d.screenshot({ path: path.join(OUT, 'm3-desktop-2-preview.png') });
  await d.getByRole('button', { name: 'Apply import' }).click();
  await d.getByRole('heading', { name: 'Imported' }).waitFor();
  await d.getByRole('link', { name: 'Open the grid' }).click();
  await d.getByText('This week').first().waitFor();
  const cellA = d.getByRole('button', { name: /^Test Member A, week of .*: 100% allocated/ }).first();
  check(await cellA.count() > 0, 'grid shows A at 100%');
  check(await d.getByRole('button', { name: /^Test Member B, week of .*: 0% allocated, 50% tentative/ }).count() > 0, 'B shows tentative 50% later');
  check(await d.locator('.stats .n').first().innerText() === '33%', 'billable utilization this week is 33%');
  await d.screenshot({ path: path.join(OUT, 'm3-desktop-3-grid.png') });
  await cellA.click();
  await d.locator('.sheet').getByText('S/4 Upgrade').waitFor();
  check(true, 'cell opens the week breakdown');
  await d.locator('.sheet').getByRole('button', { name: 'Close' }).first().click();

  // Today
  await d.locator('nav.side').getByRole('link', { name: 'Today' }).click();
  await d.getByText('Allocation this week').waitFor();
  check(await d.getByText(/Plan the next project for Test/).isVisible(), 'Today nudges a roll-off (R12)');

  // second import by paste: weeks layout, A goes to 50% from this week
  await d.goto(URL + '#/allocation/import/new');
  const weeks = [0, 7, 14, 21].map(n => dmy(plus(monday, n)));
  await d.getByLabel(/Copy the cells/).fill(['Resource\tProject\t' + weeks.join('\t'), 'Test Member A\tS/4 Upgrade\t50%\t50%\t50%\t50%'].join('\n'));
  await d.getByRole('button', { name: 'Use pasted cells' }).click();
  await d.getByText('1 allocation read').waitFor();
  check(await d.getByRole('radio', { name: 'A column per week or month' }).getAttribute('aria-checked') === 'true', 'week columns are recognised');
  await d.getByRole('button', { name: 'Next' }).click();
  await d.getByRole('heading', { name: 'What changes' }).waitFor();
  check(await d.getByText('1 changed', { exact: true }).isVisible(), 'preview: 1 changed');
  await d.getByRole('button', { name: 'Apply import' }).click();
  await d.getByRole('heading', { name: 'Imported' }).waitFor();
  await d.goto(URL + '#/allocation');
  check(await d.getByRole('button', { name: /^Test Member A, week of .*: 50% allocated/ }).count() > 0, 'second import changes A to 50%');
  check(await d.getByRole('button', { name: /^Test Member A, week of .*: 100% allocated/ }).count() > 0, 'weeks before the second file keep 100%');
  await d.goto(URL + '#/allocation/import');
  await d.locator('#content').getByRole('button', { name: 'Undo' }).click();
  await d.getByRole('alertdialog').getByRole('button', { name: 'Undo import' }).click();
  await d.getByText('Import undone').waitFor();
  await d.goto(URL + '#/allocation');
  check(await d.getByRole('button', { name: /^Test Member A, week of .*: 50% allocated/ }).count() === 0, 'undo brings back the first import');

  // my plan → ask my manager; hours worked
  await d.goto(URL + '#/allocation');
  await d.locator('.agrid').getByRole('link', { name: 'Test' }).nth(1).click(); // B
  await d.getByRole('heading', { name: 'Test Member B' }).waitFor();
  await d.getByRole('button', { name: 'My plan' }).click();
  await d.locator('.sheet').getByLabel('Project').selectOption('__new');
  await d.locator('.sheet').getByLabel('New project name').fill('RAP Pilot');
  await d.locator('.sheet').getByLabel('% of their time').fill('50');
  await d.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added to my plan').waitFor();
  await d.getByRole('button', { name: 'Ask my manager' }).click();
  await d.getByText('Added to the points for your manager').waitFor();
  await d.goto(URL + '#/points');
  await d.getByRole('radio', { name: 'Manager' }).click();
  check(await d.getByText(/Propose Test for RAP Pilot/).isVisible(), 'plan becomes a point for my manager');

  // workload from a 1:1
  await d.goto(URL + '#/one-on-one');
  await d.getByRole('link', { name: /Test Member A/ }).click();
  await d.getByRole('heading', { name: /^1:1 with / }).waitFor();
  await d.getByRole('radio', { name: 'Workload: 5' }).click();
  await d.getByLabel('Hours worked last week (optional)').fill('52');
  await d.getByLabel('Hours worked last week (optional)').blur();
  await d.waitForTimeout(300);
  await d.getByRole('button', { name: 'Finish 1:1' }).click();
  await d.locator('.sheet').getByRole('button', { name: 'Done' }).click();
  await d.getByRole('heading', { name: 'Test Member A' }).waitFor();
  await d.getByRole('link', { name: 'Details' }).click();
  await d.getByText('52 h').waitFor();
  check(true, 'hours from the 1:1 show as worked last week');
  await d.screenshot({ path: path.join(OUT, 'm3-desktop-4-member.png'), fullPage: true });

  // ---------- Phone: grid
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await phone.newPage();
  const errs2 = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/allocation/import/new');
  const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose file' }).click()]);
  await fc2.setFiles(file);
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByLabel(/^B\. Member/).selectOption({ label: 'Test Member B' });
  await p.getByLabel(/^Other Person/).selectOption('ignore');
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Apply import' }).click();
  await p.getByRole('link', { name: 'Open the grid' }).click();
  await p.locator('.agrid').waitFor();
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, 'phone page does not scroll sideways (only the grid does)');
  await p.screenshot({ path: path.join(OUT, 'm3-phone-1-grid.png') });
  await p.goto(URL + '#/today');
  await p.getByText('Allocation this week').waitFor();
  await p.screenshot({ path: path.join(OUT, 'm3-phone-2-today.png'), fullPage: true });

  const all = [...errs, ...errs2];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'M3 E2E FAILED' : `m3 passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
