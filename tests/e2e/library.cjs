// Browser test for the learning library: add topics (area, type, source, links, notes), search and filter by area,
// tick topics and export them to Excel (clickable links, notes), assign them to people (learning items, no double
// assignment), edit and delete. Phone layout too.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { setup } = require('./smoke.cjs');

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
// picker buttons show the short name (all "Test" here) with the initials of the full name
const pick = (sheet, initials) => sheet.locator('.member-pick button').filter({ hasText: initials });
const seen = loc => loc.first().waitFor({ timeout: 4000 }).then(() => true, () => false);

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const d = await desk.newPage();
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  await d.evaluate(() => { location.hash = '#/learning'; });
  await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Learning library' }) }).getByRole('link', { name: 'Open' }).click();
  await d.getByRole('heading', { name: 'Learning library', level: 1 }).waitFor();
  const sheet = d.locator('.sheet');

  async function addTopic(t) {
    await d.getByRole('button', { name: /^Add (the first )?topic$/ }).first().click();
    await sheet.getByLabel('Name', { exact: true }).fill(t.name);
    await sheet.getByLabel('Area').fill(t.area);
    if (t.kind) await sheet.getByLabel('Type').selectOption({ label: t.kind });
    if (t.source) await sheet.getByLabel('Source (optional)').fill(t.source);
    if (t.hours) await sheet.getByLabel('Est. hours (optional)').fill(String(t.hours));
    for (const [i, l] of (t.links ?? []).entries()) {
      if (i > 0) await sheet.getByRole('button', { name: 'Add link' }).click();
      await sheet.getByLabel(`Name of link ${i + 1}`).fill(l[0]);
      await sheet.getByLabel(`Address of link ${i + 1}`).fill(l[1]);
    }
    if (t.note) await sheet.getByLabel('Notes (optional)').fill(t.note);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await sheet.waitFor({ state: 'detached' });
  }
  await addTopic({ name: 'CAP Node.js basics', area: 'CAP', source: 'SAP Learning', hours: 8, note: 'Start with the bookshop sample.\nSkip chapter 4.',
    links: [['Course', 'learning.sap.com/cap-basics'], ['Capire', 'https://cap.cloud.sap/docs/']] });
  await addTopic({ name: 'ABAP Cloud developer', area: 'ABAP Cloud', kind: 'Certification', source: 'SAP Learning', hours: 40, links: [['Exam page', 'https://learning.sap.com/certifications/abap-cloud']] });
  await addTopic({ name: 'CDS views deep dive', area: 'CAP', kind: 'Reading', source: 'SAP Community blog', links: [['Blog', 'https://community.sap.com/cds']] });
  check(await seen(d.locator('.lib-no').filter({ hasText: '3.' })), 'new topics get the next order number (1, 2, 3)');
  const cap = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'CAP', exact: true }) });
  check(await cap.locator('.lib-row').count() === 2, 'topics are grouped by area (CAP has 2)');
  check(await seen(cap.getByText('Course · SAP Learning · 8 h')) && await seen(cap.getByText(/Start with the bookshop sample/)), 'row shows type, source, hours and notes');
  check(await cap.getByRole('link', { name: 'Course (opens in a new tab)' }).getAttribute('href') === 'https://learning.sap.com/cap-basics', 'links open in a new tab, https added');

  // search and area filter
  await d.getByLabel('Search topics').fill('bookshop');
  check(await d.locator('.lib-row').count() === 1, 'search finds text in notes');
  await d.getByLabel('Search topics').fill('');
  await d.getByLabel('Area').selectOption('ABAP Cloud');
  check(await d.locator('.lib-row').count() === 1, 'filter by area');
  await d.getByLabel('Area').selectOption('');

  // select and export
  check(await d.getByRole('button', { name: 'Export to Excel' }).isDisabled(), 'export needs a selection');
  await d.getByLabel('Select CAP Node.js basics').check();
  await d.getByLabel('Select ABAP Cloud developer').check();
  check(await seen(d.getByText('2 selected')), 'selection counted');
  const [dl] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Export to Excel' }).click()]);
  check(/^learning-library-\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), `Excel file name (${dl.suggestedFilename()})`);
  const file = path.join(OUT, 'library.xlsx');
  await dl.saveAs(file);
  const raw = fs.readFileSync(file).toString('latin1'); // stored (uncompressed) zip: the XML is readable as is
  check(raw.includes('CAP Node.js basics') && raw.includes('ABAP Cloud developer') && !raw.includes('CDS views deep dive'), 'only the selected topics are exported');
  check(raw.includes('Target="https://learning.sap.com/cap-basics" TargetMode="External"') && raw.includes('Target="https://cap.cloud.sap/docs/"'), 'links are clickable hyperlinks in Excel');
  check(raw.includes('Skip chapter 4.') && raw.includes('wrapText="1"'), 'notes exported and wrapped');
  check(raw.includes('>Link 1<') && raw.includes('>Link 2<'), 'one column per link');
  check(raw.includes('>No.<') && raw.indexOf('CAP Node.js basics') < raw.indexOf('ABAP Cloud developer'), 'Excel has a No. column and follows the order numbers (1 CAP, 2 ABAP)');
  // renumber: CDS views first in its area
  await d.getByRole('button', { name: 'CDS views deep dive', exact: true }).click();
  await sheet.getByLabel('Order no.').fill('0');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  check((await cap.locator('.lib-row .t').first().innerText()).includes('CDS views'), 'changing the order number re-sorts within the area');

  // assign
  await d.getByRole('button', { name: 'Assign to people' }).click();
  await pick(sheet, 'TA').click();
  await pick(sheet, 'TB').click();
  await sheet.getByRole('button', { name: 'Assign (4)' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await seen(d.getByText(/assigned to Test, Test/)), 'rows show who has the topic');
  check(await d.locator('.lib-row.on').count() === 0, 'selection cleared after assigning');
  await d.getByLabel('Select CAP Node.js basics').check();
  await d.getByRole('button', { name: 'Assign to people' }).click();
  await pick(sheet, 'TA').click();
  check(await seen(sheet.getByText('1 already assigned; it is skipped.')), 'assigning twice is skipped');
  await pick(sheet, 'TC').click();
  await sheet.getByRole('button', { name: 'Assign (1)' }).click();
  await sheet.waitFor({ state: 'detached' });
  await d.screenshot({ path: path.join(OUT, 'library.png'), fullPage: true });

  // the member's learning has the item, with type, source, link and notes
  await d.evaluate(() => { location.hash = '#/learning'; });
  await d.locator('a.row').filter({ hasText: 'Test Member C' }).click();
  await d.getByRole('button', { name: 'CAP Node.js basics', exact: true }).click();
  check(await sheet.getByLabel('Provider (optional)').inputValue() === 'SAP Learning' && await sheet.getByLabel('Link (optional)', { exact: true }).inputValue() === 'https://learning.sap.com/cap-basics', 'assigned item has source and first link');
  check((await sheet.getByLabel('Note (optional)').inputValue()).includes('Capire: https://cap.cloud.sap/docs/'), 'other links go into its note');
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // edit and delete
  await d.evaluate(() => { location.hash = '#/learning/library'; });
  await d.getByRole('button', { name: 'CDS views deep dive', exact: true }).click();
  await sheet.getByLabel('Area').fill('Fiori');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await seen(d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Fiori', exact: true }) })), 'editing the area moves the topic');
  await d.getByRole('button', { name: 'CDS views deep dive', exact: true }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await d.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await d.waitForTimeout(300);
  check(!(await d.getByRole('button', { name: 'CDS views deep dive', exact: true }).count()), 'topic deleted');
  await d.reload();
  check(await d.locator('.lib-row').count() === 2, 'library kept after reload');

  // phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.evaluate(() => { location.hash = '#/learning/library'; });
  await p.getByRole('button', { name: 'Add the first topic' }).click();
  await p.locator('.sheet').getByLabel('Name', { exact: true }).fill('A topic with a rather long name to see wrapping on a phone');
  await p.locator('.sheet').getByLabel('Name of link 1').fill('Docs');
  await p.locator('.sheet').getByLabel('Address of link 1').fill('https://help.sap.com/docs/a/very/long/path/that/keeps/going/and/going');
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.locator('.sheet').waitFor({ state: 'detached' });
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'library-phone.png'), fullPage: true });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('library checks failed'); process.exit(1); }
  console.log('  all library checks passed');
})().catch(e => { console.error(e); process.exit(1); });
