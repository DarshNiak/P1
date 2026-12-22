// Browser test for M5 (goals, skills, learning): the SAP skill list, rating a skill with a target, a goal from a
// template with a skill-level key result, a check-in, the "must be measurable" rule, a learning path from a template,
// logging hours (auto key result moves), the profile cards, the 1:1 chips and the phone layout.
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
const NOW = new Date('2027-01-13T10:00:00'); // Wednesday
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  const sheet = d.locator('.sheet');
  // the sidebar folds pages into groups: open the closed groups until the link shows
  const nav = async name => {
    const side = d.locator('nav.side'), link = side.getByRole('link', { name, exact: true });
    for (let i = 0; i < 4 && !(await link.count()); i++) await side.locator('.nav-group:not(.open) .nav-group-h').first().click();
    await link.click();
  };

  // ---------- skills
  await nav('Skills');
  await d.getByRole('heading', { name: 'No skills yet' }).waitFor();
  await d.getByRole('button', { name: /^Load the SAP starter list \(\d+ skills\)$/ }).click();
  await d.getByText(/^Added \d+ SAP skills$/).waitFor();
  const cell = d.getByRole('button', { name: /^Test Member A, CAP \(Node\.js\): / });
  check(/Not assessed$/.test(await cell.getAttribute('aria-label')), 'matrix: A not rated in CAP yet');
  await cell.click();
  await sheet.getByRole('radiogroup', { name: 'Level now' }).getByRole('radio', { name: '1' }).click();
  await sheet.getByRole('radiogroup', { name: 'Target' }).getByRole('radio', { name: '3' }).click();
  await sheet.getByLabel('Target by').fill('2027-04-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Test · CAP (Node.js): Aware').waitFor();
  check(await cell.getAttribute('aria-label') === 'Test Member A, CAP (Node.js): Aware, target Independent', 'matrix cell shows level and target');
  const gapsCard = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Gaps to close' }) });
  check(await gapsCard.getByText('Aware → Independent by 30 Apr').isVisible(), 'gap listed with its date');
  await d.screenshot({ path: path.join(OUT, 'm5-desktop-1-skills.png') });

  // ---------- goals: template with a skill-level key result, activate, check in
  await nav('Goals');
  await d.getByRole('link', { name: 'New goal for Test Member A' }).click();
  await d.getByRole('heading', { name: 'New goal' }).waitFor();
  await d.getByLabel('Start from a template (optional)').selectOption({ label: 'Be project-ready on CAP' });
  check(await d.getByLabel('What exactly?').inputValue() === 'Be project-ready on CAP', 'template fills the title');
  check(await d.getByLabel('Value comes from').first().inputValue() === 'skill-level', 'CAP level is read from the skills matrix');
  check(await d.getByText('Make it SMART').count() === 0, 'a template goal needs no SMART hints');
  await d.screenshot({ path: path.join(OUT, 'm5-desktop-2-builder.png') });
  await d.getByRole('button', { name: /^Save and start/ }).click();
  await d.getByText('Goal set: Be project-ready on CAP').waitFor();
  await d.getByRole('heading', { name: 'Be project-ready on CAP' }).waitFor();
  check(await d.locator('.chip', { hasText: 'On track' }).count() > 0, 'new goal is on track');
  check(await d.getByText('1 of 3 (level)').isVisible(), 'skill key result reads level 1 of 3');
  await d.getByRole('button', { name: 'Check in' }).click();
  await sheet.getByLabel('Demo shown to the managers').check();
  await sheet.getByRole('radio', { name: 'Confidence they will make it: 4' }).click();
  await sheet.getByLabel('Note (optional)').fill('Demo went well');
  await sheet.getByRole('button', { name: 'Save check-in' }).click();
  await d.getByText('Checked in: Be project-ready on CAP').waitFor();
  check(await d.getByText(/^33% done/).isVisible(), 'check-in moves progress to 33%');
  check(await d.getByText('Demo went well').isVisible(), 'check-in note in the history');

  // the measurable rule: no key result → draft only
  await d.goto(URL + '#/goals/new');
  await d.getByRole('radiogroup', { name: 'Whose goal' }).getByRole('radio').nth(2).click(); // Me, A, B …
  await d.getByLabel('What exactly?').fill('Learn RAP');
  await d.getByRole('button', { name: 'Remove key result 1' }).click();
  check(await d.getByText('Add a key result with a number (hours, a level, a count or yes/no).').isVisible(), 'SMART hint: add a key result');
  await d.getByRole('button', { name: /^Save and start/ }).click();
  await d.getByText('Add at least one key result: a goal must be measurable.').waitFor();
  check(true, 'a goal without a key result cannot start');
  await d.getByRole('button', { name: 'Save as draft' }).click();
  await d.getByText('Saved draft: Learn RAP').waitFor();
  check(await d.getByRole('button', { name: 'Start goal' }).isVisible(), 'draft can be started later');

  // ---------- learning: a path from a template, start a step, log hours
  await nav('Learning');
  await d.getByRole('link', { name: /^Test Member A/ }).click();
  await d.getByRole('heading', { name: "Test's learning" }).waitFor();
  await d.getByRole('button', { name: 'Add a path from a template' }).first().click();
  await sheet.getByRole('button', { name: /^Add \d+ items$/ }).click();
  await d.getByText(/^Added path "New to SAP → BTP CAP developer"/).waitFor();
  const pathCard = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'New to SAP → BTP CAP developer' }) });
  check(await pathCard.getByText(/^0 of 17 · 0%$/).isVisible(), 'path card: 0 of 17');
  check(await pathCard.getByText(/due 1[0-9] Jan 2028/).first().isVisible(), 'a path due next year shows the year');
  await pathCard.getByRole('button', { name: /^SAP fundamentals.*: start$/ }).click();
  await d.getByText(/^Started: SAP fundamentals/).waitFor();
  await d.getByRole('button', { name: 'Log hours for Test' }).click();
  await sheet.getByLabel('Hours').fill('6');
  check((await sheet.getByLabel('Learning item').locator('option:checked').textContent()) === 'General learning', 'log defaults to general learning');
  await sheet.getByLabel('Learning item').selectOption({ label: 'SAP fundamentals: what ERP and S/4HANA do, key processes, Fiori launchpad' });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Logged 6 h for Test').waitFor();
  check(await d.locator('.stats').getByText('this week of 4 h').isVisible() && await d.locator('.stats .n').first().textContent() === '6 h', '6 h this week of a 4 h target');
  check(await pathCard.getByText('6 h of 16 h').isVisible(), 'hours count on the step');
  check(await pathCard.getByText(/^\d+ of 17 · 3%$/).isVisible(), 'path progress counts hours (6 of 210)');
  await d.screenshot({ path: path.join(OUT, 'm5-desktop-3-learning.png') });

  // auto key result: learning hours (6 of 48) → (0 + 12.5 + 100) / 3 = 38 %
  await nav('Goals');
  await d.getByRole('link', { name: 'Be project-ready on CAP' }).click();
  await d.getByRole('heading', { name: 'Be project-ready on CAP' }).waitFor();
  check(await d.getByText(/^38% done/).isVisible(), 'logged hours move the goal (38%)');

  // ---------- profile cards
  await d.goto(URL + '#/team');
  await d.getByRole('row', { name: /Test Member A/ }).click();
  await d.getByRole('heading', { name: 'Test Member A' }).waitFor();
  check(await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Goals' }) }).getByText('Be project-ready on CAP').isVisible(), 'profile: goal card');
  check(await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Learning' }) }).getByText(/^6 h of 4 h this week/).isVisible(), 'profile: learning card');
  check(await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Skills', exact: true }) }).getByText('CAP (Node.js)').count() === 1, 'profile: skills card lists CAP once (as a gap)');
  await d.screenshot({ path: path.join(OUT, 'm5-desktop-4-profile.png'), fullPage: true });

  // ---------- 1:1 chips
  await d.getByRole('link', { name: 'Start 1:1' }).click();
  await d.getByRole('heading', { name: '1:1 with Test' }).waitFor();
  await d.getByRole('button', { name: 'Goal update: Be project-ready on CAP' }).click();
  check(await sheet.getByText('(from the data)').count() === 2, '1:1 check-in shows the computed key results');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await d.getByRole('button', { name: 'Learning hours' }).click();
  await sheet.getByRole('button', { name: '1 h', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Logged 1 h for Test').waitFor();
  check(await d.getByText('1 h learning').isVisible(), '1:1 lists the logged hours');

  // ---------- settings and Today
  await nav('Settings');
  await d.getByLabel('Learning hours a week').waitFor();
  check(await d.getByLabel('Learning hours a week').inputValue() === '4', 'settings: weekly learning target');
  await nav('Today');
  await d.getByRole('heading', { name: 'Get set up' }).waitFor();
  check(await d.locator('.done-text', { hasText: 'Agree a measurable goal with each person' }).count() === 1, 'setup checklist: goal done');

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const errs2 = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/skills');
  await p.getByRole('button', { name: /^Load the SAP starter list/ }).click();
  await p.getByText(/^Added \d+ SAP skills$/).waitFor();
  check(await p.getByLabel('Person').count() === 1, 'phone skills: one person at a time');
  await p.getByRole('button', { name: /^RAP|^ABAP RESTful Application Programming Model \(RAP\): / }).click();
  await p.locator('.sheet').getByRole('radiogroup', { name: 'Level now' }).getByRole('radio', { name: '2' }).click();
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByText(/· ABAP RESTful Application Programming Model \(RAP\): Guided$/).waitFor();
  check(await noSideScroll(p), 'phone skills page does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'm5-phone-1-skills.png') });
  await p.goto(URL + '#/goals/new');
  check(await noSideScroll(p), 'phone goal builder does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'm5-phone-2-builder.png'), fullPage: true });
  await p.goto(URL + '#/learning');
  await p.getByRole('link', { name: /^Test Member B/ }).click();
  await p.getByRole('button', { name: 'Add a path from a template' }).first().click();
  await p.locator('.sheet').getByRole('button', { name: /^Add \d+ items$/ }).click();
  await p.getByText(/^Added path/).waitFor();
  check(await noSideScroll(p), 'phone learning page does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'm5-phone-3-learning.png'), fullPage: true });

  const all = [...errs, ...errs2];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'M5 E2E FAILED' : `m5 passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
