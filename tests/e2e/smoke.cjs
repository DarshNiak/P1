// Browser smoke test for M0. All names below are typed by the test itself; the app ships no data.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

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

async function setup(page) {
  await page.goto(URL);
  await page.getByRole('heading', { name: 'Your team, in one place' }).waitFor();
  await page.screenshot({ path: path.join(OUT, 'phone-1-welcome.png') });
  await page.getByRole('button', { name: 'Start setup' }).click();
  await page.getByLabel('Your name').fill('Test Lead');
  await page.getByLabel('Your role').fill('Team Lead');
  await page.getByLabel('Team name').fill('Test Team');
  await page.getByLabel('Your manager (optional)').fill('Test Manager');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Work week' }).waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Public holidays' }).waitFor();
  await page.getByLabel('Calendar name').fill('Test Office');
  await page.getByLabel('Holiday list').fill('26/01/2027  Republic Day\n2027-08-15, Independence Day\nnot a date');
  await page.getByText('2 holidays found').waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Your team' }).waitFor();
  await page.getByLabel('Full name').fill('Test Member A');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Test Member A').waitFor();
  await page.getByRole('button', { name: 'Paste several names' }).click();
  await page.getByLabel('One person per line').fill('Test Member B, Developer\nTest Member C\nTest Member A');
  await page.getByRole('button', { name: 'Add 2' }).click();
  await page.getByText('Test Member C').waitFor();
  await page.screenshot({ path: path.join(OUT, 'phone-2-setup-team.png') });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'All set' }).waitFor();
  check(await page.getByText('3 team members and your profile').isVisible(), 'setup summary counts 3 members + me');
  check(await page.getByText('2 public holidays').isVisible(), 'setup summary counts 2 holidays');
  await page.getByRole('button', { name: 'Open Team Compass' }).click();
  await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ }).waitFor();
}

module.exports = { setup };
if (require.main !== module) return;

(async () => {
  const browser = await chromium.launch();

  // ---------- Phone (Focus mode by default)
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  const p = await phone.newPage();
  const errs = watchErrors(p, 'phone');
  await setup(p);
  log('setup finished on phone');
  check(await p.locator('body.focus').count() === 1, 'phone starts in Focus mode');
  check(await p.locator('nav.bottom').isVisible(), 'bottom bar visible on phone');
  check(await p.getByText('Get set up').isVisible(), 'Today shows the setup checklist');
  await p.screenshot({ path: path.join(OUT, 'phone-3-today.png') });

  await p.locator('nav.bottom').getByRole('link', { name: 'Team' }).click();
  await p.getByRole('heading', { name: 'Team', exact: true }).waitFor();
  check(await p.locator('.card .row').count() === 4, 'team list shows 3 members + you');
  await p.getByRole('link', { name: /Test Member B/ }).click();
  await p.getByRole('heading', { name: 'Test Member B' }).waitFor();
  await p.getByRole('link', { name: 'Edit', exact: true }).click();
  await p.getByLabel('Role / designation').fill('Senior Developer');
  await p.getByLabel('Hobbies').fill('Cricket\nGuitar');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText('Senior Developer').first().waitFor();
  check(await p.getByText('Cricket, Guitar').isVisible(), 'profile shows hobbies');
  await p.screenshot({ path: path.join(OUT, 'phone-4-profile.png') });
  await p.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await p.getByText('Undone: Saved Test Member B').waitFor();
  check(await p.getByText('Senior Developer').count() === 0, 'undo restores the previous role');

  // archive + restore
  await p.getByRole('button', { name: 'Archive' }).click();
  await p.getByText(/Archived/).first().waitFor();
  await p.getByRole('button', { name: 'Restore' }).click();
  await p.getByRole('button', { name: 'Archive' }).waitFor();
  check(true, 'archive and restore');

  // export a plain backup
  await p.goto(URL + '#/settings');
  await p.getByRole('button', { name: 'Export everything' }).click();
  await p.getByRole('radio', { name: 'Plain file' }).click();
  await p.getByRole('button', { name: 'Create backup' }).click();
  await p.getByText('Backup ready').waitFor();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download' }).click()]);
  const plainPath = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(plainPath);
  const plain = JSON.parse(fs.readFileSync(plainPath, 'utf8'));
  check(plain.format === 'team-compass.backup' && plain.counts.member === 4 && plain.counts.holidayCalendar === 1 && plain.counts.stakeholder === 1, `plain backup holds 4 members, 1 calendar, 1 stakeholder (${JSON.stringify(plain.counts)})`);

  // erase the device, then restore from the file
  await p.getByRole('button', { name: 'Erase all data on this device' }).click();
  await p.getByLabel(/Type/).fill('ERASE');
  await p.getByRole('button', { name: 'Erase everything' }).click();
  await p.getByRole('heading', { name: 'Your team, in one place' }).waitFor();
  check(true, 'erase returns to the empty first-run screen');
  await p.getByRole('button', { name: 'Restore from a backup' }).click();
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose backup file' }).click()]);
  await fc.setFiles(plainPath);
  await p.getByText('Contains 4 members').waitFor();
  await p.getByRole('button', { name: 'Import', exact: true }).click();
  await p.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ }).waitFor();
  await p.goto(URL + '#/team');
  await p.getByRole('heading', { name: 'Team', exact: true }).waitFor();
  check(await p.locator('.card .row').count() === 4, 'restore brings back all members');
  await phone.close();

  // ---------- Desktop (Full mode by default) + encrypted backup round trip
  const desk = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
  const d = await desk.newPage();
  const errs2 = watchErrors(d, 'desktop');
  await setup(d);
  check(await d.locator('body.full').count() === 1, 'desktop starts in Full mode');
  check(await d.locator('nav.side').isVisible(), 'sidebar visible on desktop');
  await d.locator('nav.side').getByRole('link', { name: 'Team' }).click();
  await d.locator('table.table').waitFor();
  check(await d.locator('table.table tbody tr').count() === 4, 'Full mode shows the team as a table');
  await d.screenshot({ path: path.join(OUT, 'desktop-1-team-full.png') });
  await d.keyboard.press('d');
  await d.locator('body.focus').waitFor();
  check(await d.locator('table.table').count() === 0, 'D switches to Focus (cards instead of table)');
  await d.keyboard.press('d');
  // grouped sidebar: few links, groups fold, a page can be pinned to the top
  const side = d.locator('nav.side');
  check(await side.getByRole('link').count() <= 8, `sidebar starts short (${await side.getByRole('link').count()} links)`);
  check(!(await side.getByRole('link', { name: 'Holidays' }).count()), 'Holidays is folded away in Setup');
  await side.getByRole('button', { name: /^Setup/ }).click();
  await side.getByRole('button', { name: 'Pin Holidays to the top' }).click();
  await side.getByRole('button', { name: /^Setup/ }).click(); // fold it again
  check(await side.locator('.nav-group').getByRole('link', { name: 'Holidays' }).count() === 0 && await side.getByRole('link', { name: 'Holidays' }).isVisible(), 'pinned Holidays sits with the main links');
  await d.reload();
  await d.locator('nav.side').getByRole('link', { name: 'Holidays' }).waitFor();
  check(true, 'the pin is remembered after a reload');
  await d.locator('nav.side').getByRole('link', { name: 'Holidays' }).click();
  await d.getByRole('link', { name: /Test Office/ }).click();
  await d.getByText('Republic Day').waitFor();
  await d.screenshot({ path: path.join(OUT, 'desktop-2-holidays.png') });

  await d.locator('nav.side').getByRole('link', { name: 'Settings' }).click();
  await d.getByRole('button', { name: 'Export everything' }).click();
  await d.getByLabel('Passphrase', { exact: true }).fill('test passphrase 123');
  await d.getByLabel('Repeat passphrase').fill('test passphrase 123');
  await d.getByRole('button', { name: 'Create backup' }).click();
  await d.getByText('Backup ready').waitFor({ timeout: 20000 });
  const [dl2] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Download' }).click()]);
  const encPath = path.join(OUT, dl2.suggestedFilename());
  await dl2.saveAs(encPath);
  const encText = fs.readFileSync(encPath, 'utf8');
  check(JSON.parse(encText).format === 'team-compass.backup.encrypted' && !encText.includes('Test Member'), 'encrypted backup hides names');
  await d.screenshot({ path: path.join(OUT, 'desktop-3-settings.png') });

  // a fresh browser profile restores the encrypted file (wrong passphrase first)
  const fresh = await browser.newContext({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
  const f = await fresh.newPage();
  const errs3 = watchErrors(f, 'fresh');
  await f.goto(URL);
  await f.getByRole('button', { name: 'Restore from a backup' }).click();
  const [fc2] = await Promise.all([f.waitForEvent('filechooser'), f.getByRole('button', { name: 'Choose backup file' }).click()]);
  await fc2.setFiles(encPath);
  await f.getByLabel('Passphrase').fill('wrong passphrase');
  await f.getByRole('button', { name: 'Open' }).click();
  await f.getByText('Wrong passphrase, or the file is damaged.').waitFor({ timeout: 20000 });
  check(true, 'wrong passphrase is refused');
  await f.getByLabel('Passphrase').fill('test passphrase 123');
  await f.getByRole('button', { name: 'Open' }).click();
  await f.getByText('Contains 4 members').waitFor({ timeout: 20000 });
  await f.getByRole('button', { name: 'Import', exact: true }).click();
  await f.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ }).waitFor();
  await f.screenshot({ path: path.join(OUT, 'desktop-4-today-restored.png') });
  check(true, 'encrypted backup restores in a new browser profile');

  const all = [...errs, ...errs2, ...errs3];
  check(all.length === 0, `no page or console errors${all.length ? ':\n    ' + all.join('\n    ') : ''}`);
  await browser.close();
  console.log(failed ? 'SMOKE FAILED' : `smoke passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
