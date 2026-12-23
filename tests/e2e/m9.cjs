// Browser test for M9 (team & polish): a shared birthday (R15) and the "ask about" update in a 1:1, team events
// (plan, log with pulse), knowledge-share rota, buddy pairs (suggested), ideas, R14, the self-assessment radar and O7,
// delegation from the point form, the first-90-days checklist, the readable Excel/CSV export, the command palette.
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

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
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
  const hash = h => d.evaluate(x => { location.hash = x; }, h);

  // ---------- profile: tracks, birthday, a personal goal
  await hash('#/team');
  const idOf = async n => { await hash('#/team'); await d.locator('main .name').filter({ hasText: new RegExp(n + '$') }).first().click(); await d.waitForFunction(() => location.hash.startsWith('#/member/')); return d.evaluate(() => location.hash.split('/').pop()); };
  const ids = { A: await idOf('Test Member A'), B: await idOf('Test Member B'), C: await idOf('Test Member C') };
  const editMember = async (id, fn) => {
    await hash(`#/member/${id}`);
    await d.getByRole('link', { name: 'Edit', exact: true }).click();
    await d.locator('#member-edit-form').waitFor();
    await fn();
    await d.getByRole('button', { name: 'Save', exact: true }).click();
    await d.waitForURL(/#\/member\/[0-9A-Z]+$/);
  };

  await editMember(ids.A, async () => {
    await d.locator('#member-edit-form').getByLabel('Background (track)').selectOption('sap-experienced');
    await d.locator('#member-edit-form').getByLabel('Birthday: month').selectOption('02');
    await d.locator('#member-edit-form').getByLabel('Birthday: day').selectOption('19');
    await d.locator('#member-edit-form').getByLabel('Personal goals').fill('Run a half marathon');
  });
  await editMember(ids.B, async () => { await d.locator('#member-edit-form').getByLabel('Background (track)').selectOption('new-to-sap'); });
  await editMember(ids.C, async () => { await d.locator('#member-edit-form').getByLabel('Background (track)').selectOption('new-to-sap'); });

  await nav('Today');
  check(await seen(d.getByText(/birthday on Fri/)), 'R15: the shared birthday in 2 days is on Today');

  // ---------- 1:1: ask about the personal goal, with a one-line update
  await hash(`#/one-on-one/start/${ids.A}`);
  await d.getByText('Ask about:').waitFor();
  await d.getByLabel('Update on Run a half marathon (optional)').fill('Signed up for April');
  await d.locator('.ask').getByRole('button', { name: 'Asked' }).click();
  check(await seen(d.getByText('Noted the update')), 'personal goal update noted from the 1:1');
  await hash(`#/member/${ids.A}`);
  check(await seen(d.getByText('Signed up for April')), 'the update shows on the profile');

  // ---------- team events
  await nav('Events');
  await d.getByRole('heading', { name: 'Team events', level: 1 }).waitFor();
  check(await seen(d.getByText('Next presenter:')), 'rota proposes the next presenter');
  await d.getByRole('button', { name: 'Plan this session' }).click();
  await sheet.getByLabel('Topic').fill('RAP basics');
  await sheet.getByLabel('What', { exact: true }).fill('Knowledge share: RAP basics');
  await sheet.getByRole('button', { name: 'Save' }).click();
  check(await seen(d.getByText('Planned event')), 'knowledge-share session planned from the rota');
  check(await seen(d.locator('.card').filter({ hasText: 'Coming up' }).getByText('Knowledge share: RAP basics')), 'it is under Coming up');

  // log a past event with a pulse
  await d.getByRole('button', { name: 'Event', exact: true }).click();
  await sheet.getByLabel('What', { exact: true }).fill('Team lunch');
  await sheet.getByLabel('Date').fill('2027-02-12');
  await sheet.getByRole('radio', { name: 'How did the team like it?: 5' }).click();
  await sheet.getByLabel('What worked (optional)').fill('Everyone came');
  await sheet.getByRole('button', { name: 'Save' }).click();
  check(await seen(d.getByText('Logged event')), 'past event logged (held)');
  check(await seen(d.getByText(/What the team enjoys: team building 5\/5/)), 'pulse summary per kind');

  // buddy pairs (suggested from tracks)
  check(await seen(d.getByText(/Suggested: Test → Test, Test → Test/)), 'buddy pairs suggested from the tracks');
  await d.getByRole('button', { name: 'Use these pairs' }).click();
  check(await seen(d.getByText('Paired 2 buddies')), 'two pairs created');
  await d.getByRole('button', { name: /^Log buddy session Test and Test/ }).first().click();
  check(await seen(d.getByText(/Logged 1 h buddy session/)), 'buddy session logged as learning');

  // idea → plan it
  await d.getByRole('button', { name: 'Idea', exact: true }).click();
  await sheet.getByLabel('Idea').fill('Bookshop hackathon');
  await sheet.getByLabel('Cost').selectOption('free');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByRole('button', { name: 'Plan: Bookshop hackathon' }).click();
  check(await sheet.getByLabel('What', { exact: true }).inputValue() === 'Bookshop hackathon', 'Plan it fills the event form from the idea');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await d.screenshot({ path: path.join(OUT, 'm9-events.png'), fullPage: true });

  await hash(`#/member/${ids.B}`);
  check(await seen(d.getByText('Learns with Test')), 'profile shows the buddy');

  // ---------- self-assessment, O7
  await nav('Lead');
  check(await seen(d.getByText(/Your first 90 days \(\d+\/11\)/)), 'first-90-days checklist on the Lead page');
  check(await d.locator('.check-list li.done').filter({ hasText: 'First team event' }).count() === 1, 'first team event ticked itself');
  await d.getByRole('checkbox', { name: 'Agreed 1:1 cadence' }).check();
  check(await seen(d.locator('.check-list li.done').filter({ hasText: 'Agreed 1:1 cadence' })), 'a manual item can be ticked');
  await d.getByRole('link', { name: 'Do this month' }).click();
  for (const [k, v] of [['Coaching & 1:1s', 3], ['Recognition', 4], ['Feedback', 2], ['Delegation', 2], ['Planning & allocation', 3], ['Upward communication', 3], ['Protecting the team', 4], ['Own growth & example', 3]]) {
    await d.getByRole('radio', { name: `${k}: ${v}` }).click();
  }
  await d.getByRole('button', { name: 'Save this month' }).click();
  check(await seen(d.getByText('Saved self-assessment')), 'self-assessment saved');
  check(await d.locator('svg.radar .radar-now').count() === 1, 'radar chart drawn');
  check(await seen(d.getByText(/Try this month \(Feedback\)/)), 'a tip for the weakest competency');
  await nav('Lead');
  check(await seen(d.locator('.check-list li.done').filter({ hasText: 'First self-assessment' })), 'first self-assessment ticked itself');

  // ---------- delegation from the point form
  await nav('Points');
  await d.getByRole('button', { name: /^Point$|^New point$|^Add point$/ }).first().click();
  await sheet.getByLabel('What', { exact: true }).fill('Prepare the RAP demo');
  await sheet.getByRole('button', { name: 'Could someone in the team do this?' }).click();
  check(await seen(sheet.getByText('Could someone in the team do this as a growth opportunity?')), 'delegation prompt with candidates');
  await sheet.getByRole('button', { name: /^Give to / }).first().click();
  check(await sheet.getByLabel('Delegated? (level)').inputValue() === '3', 'giving it sets delegation level 3');
  await sheet.getByLabel('Delegated? (level)').selectOption('4');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await nav('Lead');
  check(await seen(d.locator('.card').filter({ hasText: 'Delegation' }).getByText(/4 · Decide, tell me after/)), 'Lead page lists the delegated point with its level');

  // ---------- readable export
  await nav('Settings');
  const [xl] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Excel workbook' }).click()]);
  const xb = fs.readFileSync(await xl.path());
  check(xl.suggestedFilename() === 'team-compass-2027-02-17.xlsx' && xb.slice(0, 2).toString() === 'PK' && xb.includes('Team events'), 'Excel workbook exported');
  await d.getByLabel('Table for CSV').selectOption('Team events');
  const [cv] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'CSV', exact: true }).click()]);
  const csv = fs.readFileSync(await cv.path(), 'utf8');
  check(cv.suggestedFilename() === 'team-compass-team-events-2027-02-17.csv' && csv.includes('Team lunch') && csv.includes('Knowledge share: RAP basics'), 'CSV of one table exported');

  // ---------- palette
  await d.keyboard.press('Control+k');
  await d.locator('.palette-q:focus').waitFor();
  await d.keyboard.type('self');
  await d.keyboard.press('Enter');
  check(await seen(d.getByRole('heading', { name: 'Self-assessment', level: 1 })), 'palette: "self" + Enter opens the self-assessment');

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.evaluate(() => { location.hash = '#/events'; });
  await p.getByRole('heading', { name: 'Team events', level: 1 }).waitFor();
  check(await noSideScroll(p), 'phone: events page without sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm9-phone-events.png'), fullPage: true });
  await p.evaluate(() => { location.hash = '#/lead'; });
  await p.getByRole('heading', { name: /Your first 90 days/ }).waitFor();
  check(await noSideScroll(p), 'phone: lead page without sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm9-phone-lead.png'), fullPage: true });
  await p.evaluate(() => { location.hash = '#/lead/assessment'; });
  await p.getByRole('heading', { name: 'Self-assessment', level: 1 }).waitFor();
  check(await noSideScroll(p), 'phone: self-assessment without sideways scroll');

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('M9 checks failed'); process.exit(1); }
  console.log('  all M9 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
