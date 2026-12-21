// Browser test for M1: a full 1:1 on a phone (pulse, notes, +point, +win, finish, follow-up), carried-over
// points, parked notes, quick capture, nudges (snooze), Lead Coach (habit, reflection), search, and the PC
// shortcuts and context panel. All names are typed by the test; the app ships no data.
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
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });
const sheet = page => page.locator('.sheet');

(async () => {
  const browser = await chromium.launch();

  // ---------- Phone
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await phone.newPage();
  const errs = watchErrors(p, 'phone');
  await setup(p);
  log('setup finished on phone');
  check(await p.getByText('Coming up').isVisible(), 'Today shows the agenda with first 1:1s');
  check(await p.getByText('Lead habits this week').isVisible(), 'Today shows the lead habits card');
  await shot(p, 'm1-phone-1-today.png');

  // 1:1 picker → session
  await p.locator('nav.bottom').getByRole('link', { name: '1:1' }).click();
  await p.getByRole('heading', { name: '1:1s' }).waitFor();
  check(await p.locator('.card .row').count() === 3, '1:1 picker lists 3 members');
  await p.getByRole('link', { name: /Test Member A/ }).click();
  await p.getByRole('heading', { name: /^1:1 with / }).waitFor();
  check(/#\/one-on-one\/[0-9A-Z]{26}$/.test(p.url()), 'start redirects to the session');
  check(await p.locator('.prompt').isVisible(), 'a question prompt is shown');
  const q1 = await p.locator('.prompt').innerText();
  await p.getByRole('button', { name: 'Another question' }).click();
  check(await p.locator('.prompt').innerText() !== q1, '↻ gives another question');

  await p.getByRole('radio', { name: 'Mood: 4' }).click();
  await p.getByRole('radio', { name: 'Workload: 5' }).click();
  await p.getByLabel('Notes', { exact: true }).fill('Wants to learn RAP.\nFeels the bench is long.');
  await p.getByText('saved', { exact: true }).waitFor({ timeout: 5000 });
  check(true, 'notes save themselves');

  // +Point and +Win during the session
  await p.getByRole('button', { name: 'Point', exact: true }).click();
  await sheet(p).getByLabel('What').fill('Share the RAP course link');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await p.locator('.session').getByText('Share the RAP course link').waitFor();
  await p.getByRole('button', { name: 'Win', exact: true }).click();
  await sheet(p).getByLabel('What happened').fill('Finished the CAP bookshop exercise');
  await sheet(p).getByRole('button', { name: 'Save win' }).click();
  await p.locator('.session').getByText('Finished the CAP bookshop exercise').waitFor();
  check(true, '+Point and +Win appear in the session');
  await shot(p, 'm1-phone-2-session.png');

  // Finish
  await p.getByRole('button', { name: 'Finish 1:1' }).click();
  const msg = await sheet(p).locator('.msg').innerText();
  check(msg.includes('Share the RAP course link') && msg.includes('Finished the CAP bookshop exercise') && msg.includes('Next 1:1'), 'follow-up message lists the point, the win and the next date');
  await sheet(p).getByRole('button', { name: 'Copy message' }).click();
  await p.getByText(/Follow-up copied/).waitFor();
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  check(clip.includes('Share the RAP course link'), 'follow-up is on the clipboard');
  await shot(p, 'm1-phone-3-finish.png');
  await sheet(p).getByRole('button', { name: 'Done' }).click();
  await p.getByRole('heading', { name: 'Test Member A' }).waitFor();
  check(await p.getByText(/1 point · 1 win · Wants to learn RAP/).isVisible(), 'profile shows the 1:1 in history with a summary');
  check(await p.locator('.chip', { hasText: 'workload 5' }).isVisible(), 'history flags the high workload');

  // second 1:1: the point is carried over; tick it off; discard
  await p.getByRole('link', { name: 'Start 1:1' }).click();
  await p.getByRole('heading', { name: /^1:1 with / }).waitFor();
  const tick = p.getByRole('checkbox', { name: 'Done: Share the RAP course link' });
  await tick.waitFor();
  check(true, 'open point is carried over to the next 1:1');
  await tick.click();
  await p.getByRole('checkbox', { name: 'Done: Share the RAP course link', checked: true }).waitFor();
  check(true, 'ticking closes the point');
  await p.getByRole('button', { name: 'Discard' }).click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await p.getByRole('heading', { name: '1:1s' }).waitFor();
  check(true, 'discard returns to the picker');

  // Quick capture: park a note for B's next 1:1
  await p.getByRole('button', { name: 'Quick capture' }).click();
  await sheet(p).getByRole('button', { name: 'Note' }).click();
  await sheet(p).locator('.member-pick button').nth(1).click(); // members are sorted: A, B, C
  await sheet(p).getByLabel('Note').fill('Ask about the SAP certification date');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await p.getByText('Parked for the next 1:1').waitFor();
  await p.getByRole('link', { name: /Test Member B/ }).click();
  await p.getByRole('heading', { name: /^1:1 with / }).waitFor();
  check(await p.getByText('Ask about the SAP certification date').isVisible(), 'parked note shows on the 1:1 agenda');
  await p.getByRole('button', { name: 'Discard' }).click();
  await p.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await p.getByRole('heading', { name: '1:1s' }).waitFor();

  // A promise past due → a nudge on Today; snooze it
  await p.goto(URL + '#/points');
  await p.getByRole('heading', { name: 'Open points' }).waitFor();
  await p.getByRole('button', { name: 'Add point' }).first().click();
  await sheet(p).getByLabel('What').fill('Book the CAP training seat');
  await sheet(p).locator('.member-pick button').first().click();
  const y = new Date(); y.setDate(y.getDate() - 1);
  await sheet(p).getByLabel('Due (optional)').fill(iso(y));
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await p.getByRole('checkbox', { name: /Mark done: Book the CAP training seat/ }).waitFor();
  check(await p.locator('.flag-overdue').count() > 0, 'past-due point is flagged');
  await p.locator('nav.bottom').getByRole('link', { name: 'Today' }).click();
  await p.getByText('Keep your promise: Book the CAP training seat').waitFor();
  check(true, 'Today nudges a promise past due');
  await shot(p, 'm1-phone-4-nudges.png');
  await p.locator('.nudge', { hasText: 'Keep your promise' }).getByRole('button', { name: 'Tomorrow' }).click();
  await p.getByText('Snoozed until tomorrow').waitFor();
  check(await p.getByText('Keep your promise: Book the CAP training seat').count() === 0, 'snooze hides the nudge');

  // Lead Coach
  await p.locator('nav.bottom').getByRole('link', { name: 'Lead' }).click();
  await p.getByRole('heading', { name: 'Lead', exact: true }).waitFor();
  const before = await p.locator('.score').first().innerText();
  await p.getByRole('checkbox', { name: 'Sent the weekly report' }).click();
  await p.getByRole('checkbox', { name: 'Sent the weekly report', checked: true }).waitFor();
  check(await p.locator('.score').first().innerText() !== before, `ticking a habit raises the score (${before} → ${await p.locator('.score').first().innerText()})`);
  await p.getByRole('button', { name: 'I tried it' }).click();
  await p.getByRole('button', { name: 'Tried it' }).waitFor();
  await p.getByRole('link', { name: 'Weekly reflection' }).click();
  await p.getByLabel('What went well?').fill('First 1:1 with A went well.');
  await p.getByLabel('One thing I will do differently next week').fill('Send recaps the same day');
  await p.getByRole('button', { name: 'Save reflection' }).click();
  await p.getByRole('link', { name: 'Edit reflection' }).waitFor();
  check(true, 'weekly reflection saved');
  await shot(p, 'm1-phone-5-lead.png');
  await p.getByRole('link', { name: /Running a great 1:1/ }).click();
  await p.getByRole('heading', { name: 'Running a great 1:1' }).waitFor();
  check(await p.getByText('Phrases that work').isVisible(), 'playbook card opens');

  // Search
  await p.goto(URL + '#/search');
  await p.getByLabel('Search everything').fill('rap course');
  await p.getByText('Share the RAP course link').waitFor();
  check(true, 'search finds the point');
  await phone.close();

  // ---------- Desktop: shortcuts and the context panel
  const desk = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const d = await desk.newPage();
  const errs2 = watchErrors(d, 'desktop');
  await setup(d);
  await d.keyboard.press('n');
  await sheet(d).getByRole('heading', { name: 'Quick capture' }).waitFor();
  await sheet(d).getByRole('button', { name: 'Win' }).click();
  await sheet(d).locator('.member-pick button').first().click();
  await sheet(d).getByLabel('What happened').fill('Helped a colleague debug a CDS view');
  await sheet(d).getByRole('button', { name: 'Save win' }).click();
  await d.getByText('Win: Helped a colleague debug a CDS view').waitFor();
  check(true, 'N opens quick capture on PC');
  await d.keyboard.press('/');
  await d.getByLabel('Search everything').waitFor();
  check(true, '/ opens search');
  await d.goto(URL + '#/one-on-one');
  await d.locator('.card .row').first().click();
  await d.getByRole('heading', { name: /^1:1 with / }).waitFor();
  check(await d.getByText('Last 1:1s').isVisible() && await d.getByText('Recent wins').isVisible(), 'Full mode shows the context panel');
  await d.screenshot({ path: path.join(OUT, 'm1-desktop-1-session.png') });
  // wins: delete from the list, undo; delete from the edit sheet
  await d.goto(URL + '#/wins');
  await d.getByRole('button', { name: 'Delete win: Helped a colleague debug a CDS view' }).click();
  await d.getByText('Deleted win: Helped a colleague debug a CDS view').waitFor();
  check(await d.getByText('No wins here yet').isVisible(), 'win deleted from the wins list');
  await d.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await d.getByText('Helped a colleague debug a CDS view', { exact: true }).waitFor();
  check(true, 'undo brings the win back');
  await d.getByRole('button', { name: 'Edit win: Helped a colleague debug a CDS view' }).click();
  await sheet(d).getByRole('button', { name: 'Delete' }).click();
  await d.getByText('No wins here yet').waitFor();
  check(true, 'win deleted from its edit sheet');
  await d.goto(URL + '#/lead');
  await d.getByRole('heading', { name: 'Lead', exact: true }).waitFor();
  await d.screenshot({ path: path.join(OUT, 'm1-desktop-2-lead.png') });
  await d.goto(URL + '#/today');
  await d.getByText('Coming up').waitFor();
  await d.screenshot({ path: path.join(OUT, 'm1-desktop-3-today.png') });

  const all = [...errs, ...errs2];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'M1 E2E FAILED' : `m1 passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
