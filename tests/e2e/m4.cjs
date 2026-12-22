// Browser test for M4: leave with the coverage warning, team calendar, coverage plan with people on duty,
// peak period on the holiday calendar, timesheet checklist and compliance, settings, calendar reminders,
// phone views. The clock is fixed at Friday 29 Jan 2027 15:30 (a weekly + month-end due day).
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
const NOW = new Date('2027-01-29T15:30:00');

async function addLeave(page, who, from, to) {
  const sheet = page.locator('.sheet');
  if (who) await sheet.getByLabel('Who').selectOption({ label: who });
  await sheet.getByLabel('First day').fill(from);
  await sheet.getByLabel('Last day').fill(to);
}

(async () => {
  const browser = await chromium.launch();
  // ---------- Desktop
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);

  // timesheets due today (R07) on Today
  check(await d.getByText('Timesheets due today: 0 of 3 confirmed').isVisible(), 'Today: R07 timesheets due today, 0 of 3');
  check(await d.locator('.card').filter({ hasText: 'Timesheets due today' }).filter({ hasText: 'Weekly + month end' }).count() > 0, 'Today card: weekly + month end');

  // leave: B for a week, then C overlapping → coverage warning
  await d.locator('nav.side').getByRole('link', { name: 'Leave' }).click();
  await d.getByRole('heading', { name: 'Leave & coverage' }).waitFor();
  await d.getByRole('button', { name: 'Add leave', exact: true }).click();
  await addLeave(d, 'Test Member B', '2027-02-01', '2027-02-05');
  await d.locator('.sheet').getByText('5 working days.').waitFor();
  check(await d.locator('.sheet [role=alert]').count() === 0, 'no warning for one person out');
  await d.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added leave for Test').waitFor();
  await d.getByRole('button', { name: 'Add leave', exact: true }).click();
  await addLeave(d, 'Test Member C', '2027-02-03', '2027-02-04');
  const warn = d.locator('.sheet [role=alert]');
  await warn.waitFor();
  check(/below the rule on 2 days/.test(await warn.innerText()) && /33% at work, out: Test, Test/.test(await warn.innerText()), 'warning: 2 days below the rule, who else is out');
  await d.screenshot({ path: path.join(OUT, 'm4-desktop-1-leave-warning.png') });
  await d.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added leave for Test').waitFor();

  // month grid: February
  await d.getByRole('button', { name: 'Next month' }).click();
  await d.getByText('February 2027').waitFor();
  check(await d.getByRole('button', { name: /^Test Member B: Planned leave .*1 Feb 2027/ }).count() === 1, 'calendar shows B on leave 1 Feb');
  check(await d.locator('tfoot .covpct.red').count() === 2, 'calendar footer: 2 red days');
  check(await d.locator('tfoot .covpct.amber').count() === 3, 'calendar footer: 3 amber days');
  await d.screenshot({ path: path.join(OUT, 'm4-desktop-2-calendar.png') });
  // click an empty day → add leave prefilled
  await d.getByRole('button', { name: 'Add leave for Test Member A on 10 Feb 2027' }).click();
  check(await d.locator('.sheet').getByLabel('First day').inputValue() === '2027-02-10', 'empty cell opens leave form with the date');
  await d.locator('.sheet').getByRole('button', { name: 'Cancel' }).click();

  // peak period on the holiday calendar
  await d.locator('nav.side').getByRole('link', { name: 'Holidays' }).click();
  await d.getByRole('link', { name: /Test Office/ }).click();
  await d.getByLabel('Name', { exact: true }).last().fill('Release week');
  const peak = d.locator('.card').filter({ hasText: 'Add a peak period' });
  await peak.getByLabel('First day').fill('2027-02-15');
  await peak.getByLabel('Last day').fill('2027-02-19');
  await peak.getByRole('button', { name: 'Add period' }).click();
  await d.getByText('Added Release week').waitFor();
  check(await d.getByText('Release week').first().isVisible(), 'peak period added to the calendar');

  // Today: R06 for the red stretch and the peak period
  await d.locator('nav.side').getByRole('link', { name: 'Today' }).click();
  await d.getByText('Agree a coverage plan for 3 Feb – 4 Feb').waitFor();
  check(await d.getByText('Agree a coverage plan for 15 Feb – 19 Feb').isVisible(), 'R06 for the peak period');
  check(await d.getByText(/Only 33% of the team at work on Wed 3 Feb \(Test, Test out\); the rule is 60%/).isVisible(), 'R06 says why, with names');
  check(await d.getByText(/Out today|Everyone is in today/).isVisible(), 'Today: leave & coverage card');
  await d.screenshot({ path: path.join(OUT, 'm4-desktop-3-today.png'), fullPage: true });

  // plan: A on duty both days
  const nud = d.locator('.nudge').filter({ hasText: 'Agree a coverage plan for 3 Feb' });
  await nud.getByRole('link', { name: 'Plan coverage' }).click();
  await d.getByRole('heading', { name: 'Below the coverage rule' }).waitFor();
  await d.getByRole('group', { name: 'On duty Wed 3 Feb' }).getByRole('button', { name: 'Test' }).click();
  await d.getByRole('group', { name: 'On duty Thu 4 Feb' }).getByRole('button', { name: 'Test' }).click();
  await d.getByText('2 of 2 working days with someone on duty').waitFor();
  check(true, 'duty assigned for both days');
  // a backup from another team, by name only
  const wed = d.getByRole('group', { name: 'On duty Wed 3 Feb' });
  await wed.getByRole('button', { name: 'Someone else' }).click();
  await d.getByLabel('Name of someone from another team, On duty Wed 3 Feb').fill('Priya K');
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  await wed.getByRole('button', { name: 'Priya K' }).waitFor();
  check(await wed.getByRole('button', { name: 'Priya K' }).getAttribute('aria-pressed') === 'true', 'outside person added by name on Wed');
  const thuOther = d.getByRole('group', { name: 'On duty Thu 4 Feb' }).getByRole('button', { name: 'Priya K' });
  check(await thuOther.getAttribute('aria-pressed') === 'false', 'the name is offered on the other days to tap');
  await thuOther.click();
  await d.waitForFunction(() => document.querySelector('[aria-label="On duty Thu 4 Feb"] button.other')?.getAttribute('aria-pressed') === 'true');
  await d.getByRole('button', { name: 'Copy plan' }).click();
  const plan = await d.evaluate(() => navigator.clipboard.readText());
  check(plan.startsWith('Coverage plan 3 Feb – 4 Feb') && plan.includes('Wed 3 Feb: on duty Test, Priya K · out: Test, Test'), `copied plan text includes the outside person (${JSON.stringify(plan)})`);
  await d.screenshot({ path: path.join(OUT, 'm4-desktop-4-plan.png') });
  await d.locator('nav.side').getByRole('link', { name: 'Team', exact: true }).click();
  await d.getByRole('heading', { name: 'Team', level: 1 }).waitFor();
  check(!(await d.getByText('Priya K').count()), 'the outside person is not added to the team list');

  // timesheets checklist from the nudge
  await d.locator('nav.side').getByRole('link', { name: 'Today' }).click();
  await d.locator('.nudge').filter({ hasText: 'Timesheets due today' }).getByRole('link', { name: 'Check' }).click();
  await d.getByRole('heading', { name: 'Timesheets Fri 29 Jan' }).waitFor();
  await d.getByRole('radiogroup', { name: 'Timesheet of Test Member B' }).getByRole('radio', { name: 'Late' }).click();
  await d.getByText('1 of 3 confirmed').waitFor();
  check(await d.getByRole('button', { name: /Copy for Test, Test/ }).isVisible(), 'direct message for the two still open');
  await d.getByRole('button', { name: 'Mark the 2 unticked as submitted' }).click();
  await d.getByText('3 of 3 confirmed').waitFor();
  await d.getByRole('button', { name: 'Copy for the team channel' }).click();
  const msg = await d.evaluate(() => navigator.clipboard.readText());
  check(msg === 'Hi team, a friendly reminder: please submit your timesheet for the week and the month today by 6 pm. Thank you!', 'team reminder text');
  await d.screenshot({ path: path.join(OUT, 'm4-desktop-5-checklist.png') });
  await d.goto(URL + '#/timesheets');
  await d.getByRole('heading', { name: 'Timesheets', exact: true }).waitFor();
  check(await d.locator('.stats .n').first().innerText() === '67%', 'compliance this month 67% (late is not on time)');
  await d.locator('nav.side').getByRole('link', { name: 'Today' }).click();
  check(await d.getByText('Timesheets due today: ').count() === 0, 'R07 gone once all confirmed');

  // calendar reminders
  await d.goto(URL + '#/timesheets');
  await d.getByRole('button', { name: 'Calendar reminders' }).click();
  const [dl] = await Promise.all([d.waitForEvent('download'), d.locator('.sheet').getByRole('button', { name: 'Save .ics file' }).click()]);
  const ics = fs.readFileSync(await dl.path(), 'utf8');
  check(dl.suggestedFilename() === 'team-compass-reminders.ics' && ics.startsWith('BEGIN:VCALENDAR') && ics.includes('UID:ts-2027-02-05@team-compass') && ics.includes('RRULE:FREQ=WEEKLY;BYDAY=FR'), 'reminders .ics: timesheets + reflection');

  // settings: coverage rule
  await d.goto(URL + '#/settings');
  await d.getByLabel('Minimum at work on a working day (%)').fill('30');
  await d.locator('.card').filter({ hasText: 'Team rules' }).getByRole('button', { name: 'Save' }).click();
  await d.getByText('Saved the rules').waitFor();
  await d.goto(URL + '#/leave');
  await d.getByRole('button', { name: 'Next month' }).click();
  check(await d.locator('tfoot .covpct.red').count() === 0, 'lower rule: no red days');

  // profile: leave card
  await d.goto(URL + '#/team');
  await d.getByRole('row', { name: /Test Member B/ }).click();
  const lc = d.locator('.card').filter({ has: d.getByRole('heading', { name: 'Leave' }) });
  await lc.waitFor();
  check(/5\s*days planned/.test(await lc.innerText()), 'profile: 5 days planned');

  // ---------- Phone
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const errs2 = watchErrors(p, 'phone');
  await setup(p);
  await p.getByRole('button', { name: 'Quick capture' }).click();
  await p.getByRole('button', { name: 'Leave' }).click();
  await addLeave(p, 'Test Member A', '2027-01-29', '2027-01-29');
  await p.locator('.sheet').getByText('Half day').click();
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByText('Added leave for Test').waitFor();
  check(await p.getByText('Out today: Test (½)').isVisible(), 'phone Today: A out half a day');
  await p.goto(URL + '#/leave');
  await p.getByRole('heading', { name: 'Leave & coverage' }).waitFor();
  check(await p.getByRole('radio', { name: 'Next 2 weeks' }).getAttribute('aria-checked') === 'true', 'phone opens the 2-week list');
  check(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone leave page does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'm4-phone-1-leave.png'), fullPage: true });
  await p.goto(URL + '#/timesheets/2027-01-29');
  await p.getByRole('heading', { name: 'Timesheets Fri 29 Jan' }).waitFor();
  check(await p.getByText('1 of 3 confirmed').count() === 0 && await p.getByText('0 of 3 confirmed').isVisible(), 'half day leave: still expected');
  check(!(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone checklist does not scroll sideways');
  await p.screenshot({ path: path.join(OUT, 'm4-phone-2-checklist.png'), fullPage: true });

  const all = [...errs, ...errs2];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'M4 E2E FAILED' : `m4 passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
