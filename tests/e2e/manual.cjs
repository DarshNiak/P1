// Browser test for entering allocation by hand (no Smartsheet export): add one project for two people,
// extend and end, add from an empty grid cell and from the week sheet, phone layout.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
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
const NOW = new Date('2027-01-13T10:00:00'); // a Wednesday; week of Mon 11 Jan

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  const sheet = d.locator('.sheet');

  await d.locator('nav.side').getByRole('link', { name: 'Allocation' }).click();
  await d.getByRole('heading', { name: 'No allocation yet' }).waitFor();
  await d.locator('.card').getByRole('link', { name: 'Enter by hand' }).click();
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  const who = sheet.getByRole('group', { name: 'Who (one or more)' });
  await who.getByRole('button').nth(0).click();
  await who.getByRole('button').nth(1).click();
  check(await sheet.getByLabel('Project', { exact: true }).inputValue() === '__new', 'no projects yet: the form starts with a new project');
  await sheet.getByLabel('New project name').fill('CAP Training');
  await sheet.getByLabel('% of their time').fill('50');
  check(await sheet.getByLabel('From').inputValue() === '2027-01-11', 'starts this week');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added 2 allocations').waitFor();
  const blockA = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Test Member A' }) });
  const blockB = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Test Member B' }) });
  check(await blockA.getByText('CAP Training · 50%').isVisible() && await blockB.getByText('CAP Training · 50%').isVisible(), 'one allocation each for A and B');
  check(await blockA.getByText('50% this week').isVisible(), 'A is 50% this week');
  check(await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Test Member C' }) }).getByText('Nothing allocated from today.').isVisible(), 'C has nothing');

  await blockA.getByRole('button', { name: /^Extend CAP Training/ }).click();
  await d.getByText('Extended to 11 May').waitFor();
  check(await blockA.getByText('11 Jan – 11 May').isVisible(), '+4 wk moves the end 28 days');
  await blockB.getByRole('button', { name: /^End CAP Training/ }).click();
  await d.getByText('Ends today').waitFor();
  check(await blockB.getByText('11 Jan – 13 Jan').isVisible(), 'End stops it today');
  await blockA.getByRole('button', { name: /^Edit CAP Training/ }).click();
  await sheet.getByLabel('% of their time').fill('80');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Saved allocation').waitFor();
  check(await blockA.getByText('CAP Training · 80%').isVisible(), 'edit changes the %');
  await d.screenshot({ path: path.join(OUT, 'manual-desktop-1-page.png') });

  // grid: an empty cell opens the form for that person and week
  await d.goto(URL + '#/allocation');
  await d.getByRole('button', { name: /^Test Member C, week of 18 Jan: 0% allocated/ }).click();
  check(await sheet.getByLabel('From').inputValue() === '2027-01-18', 'empty cell: form starts that week');
  check(await sheet.getByRole('group', { name: 'Who (one or more)' }).count() === 0, 'empty cell: the person is set');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added allocation').waitFor();
  check(await d.getByRole('button', { name: /^Test Member C, week of 18 Jan: 100% allocated/ }).count() === 1, 'grid shows C at 100% from 18 Jan');
  // week sheet has Add
  await d.getByRole('button', { name: /^Test Member A, week of 11 Jan: 80% allocated/ }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  check(await sheet.getByLabel('From').inputValue() === '2027-01-11', 'week sheet Add starts that week');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await d.screenshot({ path: path.join(OUT, 'manual-desktop-2-grid.png') });

  // ---------- hours per day: a person's own value, the team setting, and people following a team change
  const editHours = async (name, v) => {
    await d.goto(URL + '#/allocation');
    const href = await d.locator(`table.agrid a[title="${name}"]`).getAttribute('href');
    await d.goto(URL + '#/member/' + href.split('/').pop());
    await d.getByRole('link', { name: 'Edit', exact: true }).click();
    await d.getByLabel('Hours per day').fill(v);
    await d.getByRole('button', { name: 'Save', exact: true }).click();
    await d.waitForURL(/#\/member\/[0-9A-Z]+$/); // back on the profile once the change is stored (an older "Saved" toast may still show)
  };
  await editHours('Test Member C', '7');
  await d.goto(URL + '#/settings');
  const teamCard = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Team', exact: true }) });
  await teamCard.getByLabel('Hours per day').waitFor();
  check(await teamCard.getByText('Own hours per day (these people do not follow the 8 h above): Test 7 h.').waitFor({ timeout: 4000 }).then(() => true, () => false), 'settings lists people with their own hours');
  const setTeamHours = async (v) => {
    await teamCard.getByLabel('Hours per day').fill(v);
    await teamCard.getByRole('button', { name: 'Save' }).click();
    await d.getByText(/^Saved team settings/).first().waitFor();
    await d.waitForTimeout(300);
  };
  await setTeamHours('7');
  check(await teamCard.locator('.own-hours').count() === 0, 'own 7 h = team 7 h: nothing to list');
  await setTeamHours('9');
  check(await d.getByText('Saved team settings · Test now on 9 h').first().waitFor({ timeout: 4000 }).then(() => true, () => false), 'C was on the old team value, so follows the team to 9 h');
  check(await teamCard.locator('.own-hours').count() === 0, 'nobody left with own hours');
  await editHours('Test Member A', '9');
  await editHours('Test Member B', '8');
  await d.goto(URL + '#/settings');
  await teamCard.getByText('Test 8 h.').waitFor({ timeout: 10000 });
  check(!(await teamCard.locator('.own-hours').innerText()).includes('9 h,'), 'typing the team value in a profile stores no own value');
  await d.screenshot({ path: path.join(OUT, 'manual-desktop-4-own-hours.png') });
  await teamCard.getByRole('button', { name: 'Use 9 h for them' }).click();
  await d.getByText('Test now on the team\'s 9 h').waitFor();
  check(await teamCard.locator('.own-hours').count() === 0, 'one tap puts them on the team hours');
  await d.goto(URL + '#/allocation/manual');
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  await sheet.getByRole('group', { name: 'Who (one or more)' }).getByRole('button').nth(1).click();
  await sheet.getByLabel('Project', { exact: true }).selectOption({ label: 'CAP Training' });
  await sheet.getByRole('radio', { name: 'Hours', exact: true }).click();
  await sheet.getByLabel('Hours per week').fill('45');
  await sheet.getByLabel('From').fill('2027-02-01');
  check(await sheet.getByText('45 h = 100% of 5 days × 9 h = 45 h (team setting)').isVisible(), 'form shows 45 h as 100% of a 9 h-day week');
  await d.screenshot({ path: path.join(OUT, 'manual-desktop-3-hours.png') });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added allocation').waitFor();
  await d.goto(URL + '#/allocation');
  await d.getByRole('button', { name: 'Later weeks' }).click();
  check(await d.getByRole('button', { name: /^Test Member B, week of 1 Feb: 100% allocated/ }).count() === 1, 'grid: 45 h/wk with 9 h days is 100%');
  await d.getByRole('button', { name: /^Test Member B, week of 1 Feb/ }).click();
  check(await sheet.getByText('100% = a normal week of 5 days × 9 h = 45 h (team setting).').isVisible(), 'week sheet explains what 100% is');
  await sheet.getByRole('button', { name: 'Close', exact: true }).last().click();
  await d.locator('table.agrid a[title="Test Member B"]').click();
  await d.getByText('100% = 5 days × 9 h = 45 h (team setting).').waitFor();
  check(await d.getByRole('link', { name: 'Settings → Team' }).isVisible(), "person's page says what 100% is and where to change it");

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const errs2 = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/allocation/manual');
  await p.getByRole('button', { name: 'Add allocation for Test Member B' }).click();
  await p.locator('.sheet').getByLabel('New project name').fill('S/4 Upgrade');
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByText('Added allocation').waitFor();
  check(await p.getByText('S/4 Upgrade · 100%').isVisible(), 'phone: added for B');
  check(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone page does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'manual-phone-1-page.png'), fullPage: true });

  const all = [...errs, ...errs2];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'MANUAL E2E FAILED' : `manual passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
