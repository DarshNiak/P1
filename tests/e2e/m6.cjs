// Browser test for M6 (pipeline & staffing): an opportunity with a role, ranked matches with fit and availability,
// proposing a candidate (R11 goes away), planning learning for a gap, the bench board with readiness, "Ask my manager"
// (manager point, R03 goes away), the manager log creating an opportunity and a manager point, demand vs supply,
// the readiness checklist on a profile, search and the phone layout.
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

  // ---------- data: a manager, skills, B allocated since November (A and C on the bench)
  await nav('Stakeholders');
  await d.getByRole('button', { name: 'Add stakeholder' }).first().click();
  await sheet.getByLabel('Name').fill('Mona Manager');
  await sheet.getByLabel('Relation to you').selectOption('manager');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await d.getByText('Mona Manager').first().waitFor();

  await nav('Skills');
  await d.getByRole('button', { name: /^Load the SAP starter list/ }).click();
  await d.getByText(/^Added \d+ SAP skills$/).waitFor();
  const rate = async (who, lv) => {
    await d.getByRole('button', { name: new RegExp(`^${who}, CAP \\(Node\\.js\\): `) }).click();
    await sheet.getByRole('radiogroup', { name: 'Level now' }).getByRole('radio', { name: String(lv) }).click();
    await sheet.getByRole('button', { name: 'Save' }).click();
    await sheet.waitFor({ state: 'detached' });
  };
  await rate('Test Member A', 3);
  await rate('Test Member C', 1);

  await d.goto(URL + '#/allocation/manual');
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  await sheet.getByRole('group', { name: 'Who (one or more)' }).getByRole('button').nth(1).click();
  await sheet.getByLabel('New project name').fill('Client Run');
  await sheet.getByLabel('From').fill('2026-11-02');
  await sheet.getByLabel('To').fill('2027-06-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added allocation').waitFor();

  // R03 for A and C (bench since November, never raised)
  await nav('Today');
  await d.getByText(/Raise Test's staffing with your manager/).first().waitFor();
  check(await d.getByText(/Raise Test's staffing with your manager/).count() === 2, "R03: raise A's and C's staffing");

  // ---------- an opportunity with a role
  await nav('Pipeline');
  await d.getByRole('heading', { name: 'No opportunities yet' }).waitFor();
  await d.getByRole('button', { name: 'Opportunity', exact: true }).first().click();
  await sheet.getByLabel('Name').fill('ACME CAP extension');
  await sheet.getByLabel('Status').selectOption('likely');
  check(await sheet.getByLabel('Probability (%)').inputValue() === '50', 'probability follows the status');
  await sheet.getByLabel('Expected start').fill('2027-02-01');
  await sheet.getByLabel('Duration (weeks)').fill('12');
  check(await sheet.getByLabel('Heard from').locator('option:checked').textContent() === 'Mona Manager', 'heard from defaults to the manager');
  await sheet.getByRole('button', { name: 'Role', exact: true }).click();
  await sheet.getByLabel('Role 1 (optional name)').fill('CAP developer');
  await sheet.getByRole('group', { name: 'Skills for role 1' }).getByRole('button', { name: 'CAP (Node.js)' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByRole('heading', { name: 'ACME CAP extension' }).waitFor();
  check(await d.getByText('Added ACME CAP extension to the pipeline').count() > 0, 'opportunity saved, its page opens');
  const rows = d.locator('table.match-table tbody tr');
  const firstRow = await rows.nth(0).innerText();
  check(/Test Member A/.test(firstRow) && /100%/.test(firstRow) && /free/.test(firstRow), 'A ranks first: fit 100%, free');
  check(/Test Member B[\s\S]*100%/.test(await rows.nth(2).innerText()) && !/free/.test(await rows.nth(2).innerText()), 'B is fully allocated, so last');
  check(/33%/.test(await rows.nth(1).innerText()) && /CAP \(Node\.js\) 1→3/.test(await rows.nth(1).innerText()), 'C: fit 33% with the gap shown');
  await d.screenshot({ path: path.join(OUT, 'm6-desktop-1-opportunity.png') });

  // R11 before a candidate
  await nav('Today');
  await d.getByText('Propose candidates for ACME CAP extension').first().waitFor();
  check(true, 'R11: starts within 4 weeks with no candidate');
  await d.goBack();
  await d.getByRole('heading', { name: 'ACME CAP extension' }).waitFor();
  await rows.nth(0).getByRole('button', { name: 'Propose' }).click();
  await d.getByText('Test is a candidate for ACME CAP extension').waitFor();
  check(await rows.nth(0).getByRole('button', { name: 'Candidate' }).getAttribute('aria-pressed') === 'true', 'A is a candidate');
  await rows.nth(1).getByRole('button', { name: 'Plan learning' }).click();
  await d.getByText('Planned 1 learning item for Test').waitFor();
  check(true, "plan learning for C's gap");
  await d.getByLabel('Add a note').fill('Mona: decision by end of January');
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  await d.getByText('Added to the log').waitFor();
  check(await d.locator('.opp-log').getByText('Mona: decision by end of January').isVisible(), 'note in the log');
  await nav('Today');
  await d.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor();
  check(await d.getByText('Propose candidates for ACME CAP extension').count() === 0, 'R11 gone once A is proposed');

  // ---------- bench board and "Ask my manager"
  await d.goto(URL + '#/pipeline/bench');
  const benchA = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Test Member A' }) });
  await benchA.waitFor();
  check(await d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Test Member B' }) }).count() === 0, 'B (allocated) is not on the bench board');
  check(/bench \d+ wk/.test(await benchA.innerText()) && /not raised yet/.test(await benchA.innerText()), 'A: bench weeks and not raised');
  check(await benchA.getByRole('link', { name: 'ACME CAP extension' }).isVisible(), 'A: matching opportunity listed');
  await d.screenshot({ path: path.join(OUT, 'm6-desktop-2-bench.png') });
  await benchA.getByRole('button', { name: 'Ask my manager', exact: true }).click();
  check(await sheet.getByLabel('For').locator('option:checked').textContent() === 'ACME CAP extension · fit 100%', 'ask: the candidate opportunity is picked');
  check(/^Propose Test for ACME CAP extension from 1 Feb \(readiness \d+\/100\)$/.test(await sheet.getByLabel('The ask').inputValue()), 'ask text is concrete');
  await sheet.getByRole('button', { name: 'Add to manager points' }).click();
  await d.getByText('Asked your manager about Test').waitFor();
  await benchA.getByText(/raised today/).waitFor();
  check(true, 'A now shows "raised today"');
  await nav('Today');
  await d.getByText(/Raise Test's staffing with your manager/).first().waitFor();
  check(await d.getByText(/Raise Test's staffing with your manager/).count() === 1, 'R03 only for C now');

  // ---------- manager log: a new opportunity and a manager point
  await nav('Pipeline');
  await d.getByRole('button', { name: 'Manager log' }).click();
  await sheet.getByLabel('About').selectOption('__new');
  await sheet.getByLabel('New opportunity name').fill('Fiori rollout');
  await sheet.getByLabel('What I learned').fill('Fiori rollout in March, 2 people, decision in February');
  await sheet.getByLabel('Status now').selectOption('likely');
  await sheet.getByLabel('Expected start').fill('2027-03-01');
  await sheet.getByLabel('Point for my manager (optional)').fill('Confirm Fiori scope');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await d.getByText('Added Fiori rollout to the pipeline').waitFor();
  check(await d.getByRole('link', { name: /Fiori rollout/ }).isVisible(), 'manager log adds the opportunity');
  await d.goto(URL + '#/points');
  await d.getByRole('radio', { name: 'Manager', exact: true }).click();
  await d.getByText('Confirm Fiori scope').first().waitFor({ timeout: 5000 }).catch(() => {});
  check(await d.getByText('Confirm Fiori scope').count() > 0, 'and the point for the manager');

  // ---------- demand vs supply
  await d.goto(URL + '#/pipeline/demand');
  const capLine = d.locator('table.match-table tr').filter({ hasText: 'CAP (Node.js)' });
  await capLine.waitFor();
  check(/0\.5[\s\S]*1/.test(await capLine.innerText()), 'CAP: demand 0.5 (1 × 50%), supply 1');

  // ---------- readiness on a profile
  const href = await d.goto(URL + '#/allocation').then(() => d.locator('table.agrid a[title="Test Member C"]').getAttribute('href'));
  await d.goto(URL + '#/member/' + href.split('/').pop());
  const card = d.locator('section.card').filter({ has: d.getByRole('heading', { name: /^Readiness/ }) });
  await card.getByRole('button', { name: 'Checklist' }).click();
  await card.getByLabel('Internal profile / CV updated').check();
  await d.getByText('Test: ticked readiness item').waitFor();
  check(/Readiness 10/.test(await card.innerText()), 'ticking CV updated gives 10/100');
  check(await card.getByLabel('Skills matrix filled').isDisabled() === false, 'skills item not auto-ticked with 1 skill');
  await d.screenshot({ path: path.join(OUT, 'm6-desktop-3-readiness.png') });

  // ---------- search
  await d.goto(URL + '#/search');
  await d.getByRole('searchbox').fill('fiori rollout');
  check(await d.getByRole('link', { name: /Fiori rollout/ }).first().isVisible(), 'search finds the opportunity');

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/pipeline');
  await p.getByRole('heading', { name: 'No opportunities yet' }).waitFor();
  await p.getByRole('button', { name: 'Opportunity', exact: true }).first().click();
  await p.locator('.sheet').getByLabel('Name').fill('Phone opp');
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByRole('heading', { name: 'Phone opp' }).waitFor();
  check(await noSideScroll(p), 'phone: opportunity page has no sideways scroll');
  await p.goto(URL + '#/pipeline/bench');
  await p.getByRole('heading', { name: 'Test Member A' }).waitFor();
  check(await noSideScroll(p), 'phone: bench board has no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm6-phone-bench.png') });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) process.exit(1);
  console.log('  all M6 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
