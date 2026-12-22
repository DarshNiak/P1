// Browser test for M10 (scenarios): a real plan entered by hand, then a scenario that takes A off, changes B and puts
// C on a new project; compared with today's plan (tiles, per person, week by week), the real plan untouched until
// "Apply to plan", then applied (and undone). Phone layout too.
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
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function realPlan(d) {
  const sheet = d.locator('.sheet');
  await d.evaluate(() => { location.hash = '#/allocation/manual'; });
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  const who = sheet.getByRole('group', { name: 'Who (one or more)' });
  await who.getByRole('button').nth(0).click(); // A
  await who.getByRole('button').nth(1).click(); // B
  await sheet.getByLabel('New project name').fill('Client Run');
  await sheet.getByLabel('% of their time').fill('100');
  await sheet.getByLabel('From').fill('2027-01-04');
  await sheet.getByLabel('To').fill('2027-06-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added 2 allocations').waitFor();
}

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  const sheet = d.locator('.sheet');
  await realPlan(d);

  await d.evaluate(() => { location.hash = '#/allocation'; });
  await d.getByRole('link', { name: 'Scenarios' }).click();
  await d.getByRole('heading', { name: 'Scenarios', level: 1 }).waitFor();
  await d.getByRole('button', { name: 'Start a scenario' }).click();
  await sheet.getByLabel('Name').fill('If C takes over in March');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByRole('heading', { name: 'If C takes over in March', level: 1 }).waitFor();
  check(await d.getByRole('button', { name: 'Apply to plan' }).isDisabled(), 'nothing to apply before a change');
  const tile = label => d.locator('.scen-stats > div').filter({ hasText: label });
  check((await tile('on bench').innerText()).includes('now 1'), 'today: one person on the bench (C)');

  // take A away, change B to 50 %, add C on a new project from March
  await d.getByRole('button', { name: 'Take away Test on Client Run' }).first().click();
  await d.getByText('Taken away in the scenario').waitFor();
  await d.getByRole('button', { name: 'Change Test on Client Run' }).first().click();
  check(await sheet.getByText('Only in this scenario').isVisible(), 'the form says it is only in the scenario');
  await sheet.getByLabel('% of their time').fill('50');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Changed in the scenario').waitFor();
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  const who = sheet.getByRole('group', { name: 'Who (one or more)' });
  await who.getByRole('button').nth(2).click(); // C
  await sheet.getByLabel('Project', { exact: true }).selectOption('__new');
  await sheet.getByLabel('New project name').fill('Contoso CAP');
  await sheet.getByLabel('From').fill('2027-03-01');
  await sheet.getByLabel('To').fill('2027-08-31');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added to the scenario').waitFor();

  const changes = d.locator('.card').filter({ hasText: 'Changes in this scenario' });
  check(await changes.locator('.chip', { hasText: 'added' }).count() === 2 && await changes.locator('.chip', { hasText: 'taken away' }).count() === 2, 'changes list: 2 added, 2 taken away (A removed, B replaced)');
  const bt = await tile('on bench').innerText();
  check(/^1\.2 \+0\.2/.test(bt) && bt.includes('now 1'), `bench per week: A off for 12 weeks, C on from March → 1.2 (+0.2) vs 1 (${JSON.stringify(bt)})`);
  const people = d.locator('table.scen-people tbody tr');
  check(await people.count() === 3, 'per person table has the 3 members');
  check((await d.locator('table.scen-weeks tbody tr').count()) === 4 && (await d.locator('table.scen-weeks thead th').count()) === 13, 'week-by-week table: 12 weeks, 4 rows');
  await d.screenshot({ path: path.join(OUT, 'm10-scenario.png'), fullPage: true });

  // the real plan is untouched
  await d.evaluate(() => { location.hash = '#/allocation'; });
  await d.locator('.card').filter({ hasText: 'This week' }).waitFor();
  check((await d.locator('.card').filter({ hasText: 'This week' }).innerText()).includes('1\non bench'), 'real plan unchanged: still 1 on the bench');
  await d.evaluate(() => { location.hash = '#/projects'; });
  check(!(await seen(d.getByText('Contoso CAP · '))), 'scenario assignments are not counted on the projects page');

  // bring back A, then apply
  await d.evaluate(() => { location.hash = '#/allocation/scenarios'; });
  await d.getByRole('link', { name: /If C takes over in March/ }).click();
  await changes.getByRole('button', { name: /^Bring back/ }).first().click();
  await d.getByText('Brought back').waitFor();
  check(await changes.locator('.chip', { hasText: 'taken away' }).count() === 1, 'bring back removes one take-away');
  await d.getByRole('button', { name: 'Apply to plan' }).click();
  await d.getByRole('alertdialog').getByRole('button', { name: 'Apply' }).click();
  await d.getByRole('heading', { name: 'Allocation', level: 1 }).waitFor();
  check(await seen(d.getByText('Scenario applied')), 'scenario applied');
  await d.evaluate(() => { location.hash = '#/allocation/manual'; });
  check(await seen(d.getByText('Contoso CAP · 100%')), 'the added assignment is now a real allocation');
  await d.evaluate(() => { location.hash = '#/allocation/scenarios'; });
  check(await seen(d.locator('.chip', { hasText: 'applied' })), 'the scenario shows as applied');
  // undo brings the scenario back
  await d.keyboard.press('Control+z');
  await d.getByText(/Undone/).waitFor().catch(() => {});
  check(!(await seen(d.locator('.chip', { hasText: 'applied' }))), 'undo reverts the apply');

  // ---------- coverage plan: a backup per project (here someone from another team)
  for (const [who, from, to] of [['Test Member A', '2027-03-01', '2027-03-02'], ['Test Member B', '2027-03-01', '2027-03-02']]) {
    await d.evaluate(() => { location.hash = '#/leave'; });
    await d.getByRole('button', { name: 'Add leave', exact: true }).click();
    await sheet.getByLabel('Who').selectOption({ label: who });
    await sheet.getByLabel('First day').fill(from);
    await sheet.getByLabel('Last day').fill(to);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await d.getByText('Added leave for Test').waitFor();
  }
  await d.evaluate(() => { location.hash = '#/leave/plan/2027-03-01'; });
  await d.locator('li.card-pad').first().waitFor();
  const mon = d.locator('li.card-pad').filter({ hasText: 'Mon 1 Mar' });
  const tue = d.locator('li.card-pad').filter({ hasText: 'Tue 2 Mar' });
  check(await mon.locator('.proj-backups').getByText('Client Run').isVisible() && await mon.getByText('Nobody left on it').isVisible(), 'Mon: Client Run listed, nobody left on it');
  check(await tue.getByText('Nobody left on it').isVisible(), 'Tue: the same gap');
  await d.getByRole('button', { name: 'Backup for Client Run, Mon 1 Mar' }).click();
  const grp = d.getByRole('group', { name: 'Backup for Client Run Mon 1 Mar' });
  await grp.getByRole('button', { name: 'Someone else' }).click();
  await d.getByLabel('Name of someone from another team, Backup for Client Run Mon 1 Mar').fill('Ravi (Basis team)');
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  await mon.getByText('Backup: Ravi (Basis team)').waitFor();
  check(!(await mon.locator('.chip').innerText()).includes('project gap'), 'a named backup closes the project gap');
  check(!(await seen(d.getByRole('group', { name: 'On duty Mon 1 Mar' }).getByRole('button', { name: 'Ravi (Basis team)', pressed: true }))), 'project backup is separate from the general on-duty list');
  await mon.getByRole('button', { name: 'Same backup on the other 1 day' }).click();
  await d.getByText('Backup for Client Run on 2 days').waitFor();
  check(await tue.getByText('Backup: Ravi (Basis team)').isVisible(), 'same backup copied to Tue');
  await d.getByRole('button', { name: 'Copy plan' }).click();
  const planTxt = await d.evaluate(() => navigator.clipboard.readText());
  check(planTxt.includes('Mon 1 Mar: ') && planTxt.includes('  - Client Run: backup Ravi (Basis team)'), `copied plan lists the backup per project (${JSON.stringify(planTxt.split('\n').slice(0, 4))})`);
  await d.screenshot({ path: path.join(OUT, 'm10-coverage-backups.png'), fullPage: true });

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await realPlan(p);
  await p.evaluate(() => { location.hash = '#/allocation/scenarios/new'; });
  await p.locator('.sheet').getByLabel('Name').fill('Phone what-if');
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByRole('heading', { name: 'Phone what-if', level: 1 }).waitFor();
  await p.getByRole('button', { name: 'Take away Test on Client Run' }).first().click();
  await p.getByText('Taken away in the scenario').waitFor();
  check(await noSideScroll(p), 'phone: scenario page without sideways scroll (week table scrolls inside its card)');
  await p.screenshot({ path: path.join(OUT, 'm10-phone-scenario.png'), fullPage: true });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('M10 checks failed'); process.exit(1); }
  console.log('  all M10 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
