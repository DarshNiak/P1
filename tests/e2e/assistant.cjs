// Browser test for the assistant: @ suggests people and then actions for them; plain sentences become a confirm
// card that saves (a win, a to-do, leave, a WFH day); questions are answered from the data; / lists actions.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { setup } = require('./smoke.cjs');

const OUT = process.argv[2] || 'test-results';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL;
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
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  await d.locator('nav.side').getByRole('link', { name: 'Assistant' }).click();
  await d.getByRole('heading', { name: 'How can I help?' }).waitFor();
  const box = d.getByLabel('Message the assistant');
  const lastBot = () => d.locator('.bubble.bot').last();
  const say = async t => { await box.fill(t); await box.press('Enter'); await lastBot().waitFor(); };

  // @ → people → pick → actions for that person
  await box.pressSequentially('@test m');
  const sugg = d.getByRole('listbox', { name: 'People' });
  check(await seen(sugg) && await sugg.getByRole('option').count() === 3, '@ suggests the 3 matching people');
  await box.press('ArrowDown');
  await box.press('Enter');
  check(await box.inputValue() === '@Test Member B ', 'Enter picks the person (full name when short names clash)');
  const acts = d.getByLabel('What to do with Test');
  check(await seen(acts.getByRole('button', { name: 'Log a win' })) && await seen(acts.getByRole('button', { name: 'Start 1:1' })), 'after picking, actions for that person are offered');
  await acts.getByRole('button', { name: 'Log a win' }).click();
  check(await box.inputValue() === '@Test Member B win: ', '"Log a win" starts the sentence');
  await box.pressSequentially('led the cutover rehearsal');
  await box.press('Enter');
  let card = lastBot().locator('.confirm-card');
  check(await seen(card.getByText('Led the cutover rehearsal')) && await seen(card.getByText('Test Member B')), 'win confirm card with title and person');
  await card.getByRole('button', { name: 'Log win' }).click();
  check(await seen(card.getByText(/Saved\./)), 'win saved from the card');

  // plain sentence → win
  await say('Test Member A did a great demo to the client today');
  card = lastBot().locator('.confirm-card');
  check(await seen(card.getByText('Did a great demo to the client')), 'plain sentence understood as a win');
  await card.getByRole('button', { name: 'Log win' }).click();
  await card.getByText(/Saved\./).waitFor();

  // to-do with due date
  await say('remind me to send Test Member C the RAP course link by Friday');
  card = lastBot().locator('.confirm-card');
  check(await seen(card.getByText('Send the RAP course link')) && await seen(card.getByText('Fri 19 Feb')), 'to-do with person and due date');
  await card.getByRole('button', { name: 'Add to-do' }).click();
  await card.getByText(/Saved\./).waitFor();

  // leave with a range, then the question
  await say('Test Member A is on leave from 1 Mar to 3 Mar');
  card = lastBot().locator('.confirm-card');
  check(await seen(card.getByText('Test Member A: Mon 1 Mar – Wed 3 Mar')), 'leave range understood');
  await card.getByRole('button', { name: 'Log leave' }).click();
  await card.getByText(/Saved\./).waitFor();
  await say('who is on leave next week?');
  check(await seen(lastBot().getByText('Nobody is on leave')), 'nobody on leave next week');
  await say('who is off from 1 Mar to 5 Mar?');
  check(await seen(lastBot().locator('.answer').getByText('Test Member A')), 'question lists the leave just logged');

  // WFH: a day from home, then who is at home
  await say('Test Member C wfh tomorrow');
  card = lastBot().locator('.confirm-card');
  await card.getByRole('button', { name: 'Save' }).click();
  await card.getByText(/Saved\./).waitFor();
  await say('who is working from home tomorrow?');
  check(await seen(lastBot().locator('.answer').getByText(/Test \(temporary\)/)), 'WFH question answered');

  // summary, edit details, did-you-mean, /
  await say('@Test Member B');
  check(await seen(lastBot().locator('.answer').getByText('Last win')) && await seen(lastBot().getByText('Led the cutover rehearsal')), '@person alone gives a summary');
  await say('Test Member B win: ');
  check(await seen(lastBot().getByRole('button', { name: 'Open the win form' })), 'a win without text offers the form');
  await lastBot().getByRole('button', { name: 'Open the win form' }).click();
  check(await seen(d.locator('.sheet').getByRole('heading', { name: /win/i })), 'the form opens prefilled');
  await d.locator('.sheet').getByRole('button', { name: 'Cancel' }).click();
  await say('blorp the frobnicator');
  check(await seen(lastBot().getByText(/didn't understand/)) && await seen(lastBot().locator('.answer')), 'unknown text says so and lists examples as text');
  check(!(await d.locator('.bubble.bot').getByRole('button', { name: /great demo|who is on leave/ }).count()), 'no suggestion buttons in replies');
  check(!(await d.locator('.assistant .chips.center').count()), 'no suggestion buttons on the start screen');
  await box.fill('/');
  const actsList = d.getByRole('listbox', { name: 'Actions' });
  check(await seen(actsList.getByRole('option', { name: 'Overdue 1:1s' })), '/ lists actions');
  await box.fill('/bench');
  await box.press('Enter');
  check(await seen(lastBot().getByText(/bench this week/)), 'picking an action runs it');
  await d.screenshot({ path: path.join(OUT, 'assistant-desktop.png'), fullPage: false });

  // the wins are real records
  await d.evaluate(() => { location.hash = '#/wins'; });
  check(await seen(d.getByText('Led the cutover rehearsal')) && await seen(d.getByText('Did a great demo to the client')), 'saved wins appear on the Wins page');

  // phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.evaluate(() => { location.hash = '#/assistant'; });
  await p.getByLabel('Message the assistant').fill('any overdue 1:1s?');
  await p.getByLabel('Message the assistant').press('Enter');
  check(await seen(p.locator('.bubble.bot .answer')), 'phone: question answered');
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'assistant-phone.png') });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('assistant checks failed'); process.exit(1); }
  console.log('  all assistant checks passed');
})().catch(e => { console.error(e); process.exit(1); });
