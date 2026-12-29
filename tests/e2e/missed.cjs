// Browser test for missed / cancelled 1:1s: from the 1:1 list, from a running 1:1 ("Didn't happen") and from the
// profile; the reason and new date show in the list, the profile and its history; editing and deleting.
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
const NOW = new Date('2027-02-17T10:00:00'); // Wednesday
const seen = loc => loc.first().waitFor({ timeout: 4000 }).then(() => true, () => false);

(async () => {
  const browser = await chromium.launch();
  const d = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })).newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  const sheet = d.locator('.sheet');
  const rowOf = name => d.locator('li.pick-row').filter({ hasText: name });

  // 1) from the 1:1 list
  await d.evaluate(() => { location.hash = '#/one-on-one'; });
  await d.getByRole('heading', { name: '1:1s', level: 1 }).waitFor();
  await d.getByRole('button', { name: '1:1 with Test Member A missed or cancelled' }).click();
  await sheet.getByRole('radio', { name: 'They were unavailable' }).click();
  check(await sheet.getByLabel('Next 1:1 on').inputValue() === '2027-02-24', 'new date defaults to a week later');
  await sheet.getByLabel('Note (optional)').fill('On leave');
  await sheet.getByRole('button', { name: 'Close as missed' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await seen(d.getByText(/marked as missed · next 24 Feb/)), 'toast confirms with the new date (undo available)');
  check(await seen(rowOf('Test Member A').getByText('Missed 17 Feb (they were unavailable) · moved to 24 Feb')), 'the list shows it was missed and the new date');
  check(!(await rowOf('Test Member A').getByText('first 1:1').count()), 'no longer shown as "first 1:1"');

  // 2) from a running 1:1: "Didn't happen"
  await rowOf('Test Member B').locator('a.row').click();
  await d.waitForURL(/#\/one-on-one\/[0-9A-Z]+$/);
  await d.getByRole('button', { name: "Didn't happen" }).click();
  await sheet.getByRole('radio', { name: 'I was unavailable' }).click();
  await sheet.getByLabel('Next 1:1 on').fill('2027-02-19');
  await sheet.getByRole('button', { name: 'Close as missed' }).click();
  await d.waitForURL(/#\/member\/[0-9A-Z]+$/);
  check(await seen(d.getByText('1:1 moved to in 2 days')) && await seen(d.getByText(/Missed 17 Feb \(I was unavailable\)/)), 'profile shows the move and the reason');
  const hist = d.locator('section.card').filter({ has: d.getByRole('heading', { name: '1:1 history' }) });
  check(await seen(hist.getByText('I was unavailable · moved to 19 Feb')) && await seen(hist.getByText('missed')), 'history lists the missed 1:1');
  await d.evaluate(() => { location.hash = '#/one-on-one'; });
  check(!(await rowOf('Test Member B').getByText('resume').count()), 'the draft became the missed record (nothing to resume)');

  // 3) edit and delete from the history
  await d.evaluate(() => { location.hash = '#/team'; });
  await d.locator('main .name').filter({ hasText: /Test Member B$/ }).first().click();
  await hist.getByRole('button', { name: /I was unavailable/ }).click();
  await sheet.getByRole('radio', { name: 'Both of us' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await seen(hist.getByText(/^Both of us/)), 'editing the reason');
  await hist.getByRole('button', { name: /Both of us/ }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await d.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await d.waitForTimeout(300);
  check(!(await hist.getByText('missed', { exact: true }).count()), 'deleting the missed record');

  // 4) from the profile button, and the Today card
  await d.getByRole('button', { name: '1:1 missed / cancelled' }).click();
  await sheet.getByRole('radio', { name: 'Other reason' }).click();
  await sheet.getByLabel('Next 1:1 on').fill('2027-02-20');
  await sheet.getByRole('button', { name: 'Close as missed' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await seen(hist.getByText(/^Other reason/)), 'profile button records it');
  await d.evaluate(() => { location.hash = '#/today'; });
  const coming = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Coming up' }) });
  check(await seen(coming.getByText(/missed, moved to in 3 days/)), 'Today shows missed 1:1s with the new date');
  await d.evaluate(() => { location.hash = '#/one-on-one'; });
  await d.screenshot({ path: path.join(OUT, 'missed-list.png') });

  // phone: the Missed button fits next to each person
  const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.evaluate(() => { location.hash = '#/one-on-one'; });
  await p.getByRole('button', { name: '1:1 with Test Member C missed or cancelled' }).waitFor();
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'missed-phone.png') });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('missed checks failed'); process.exit(1); }
  console.log('  all missed checks passed');
})().catch(e => { console.error(e); process.exit(1); });
