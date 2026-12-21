// Browser test for M2 cloud sync, against the local Firebase emulators (npm run e2e:sync).
// A PC and a phone (separate browser profiles) share one cloud account. All names are typed by the test.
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

const EMAIL = `lead${Date.now().toString(36)}@example.test`;
const PASS = 'a quiet river at dawn 42';

function watchErrors(page, label) {
  const errors = [];
  page.on('pageerror', e => errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(t)) return; // expected while offline
    errors.push(`${label} console: ${t}`);
  });
  return errors;
}

async function quickSetup(page) {
  await page.goto(URL);
  await page.getByRole('button', { name: 'Start setup' }).click();
  await page.getByLabel('Your name').fill('Test Lead');
  await page.getByLabel('Team name').fill('Sync Team');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Work week' }).waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Public holidays' }).waitFor();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('heading', { name: 'Your team' }).waitFor();
  await page.getByLabel('Full name').fill('Test Member A');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Test Member A').waitFor();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Open Team Compass' }).click();
  await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ }).waitFor();
}

const indicator = page => page.locator('.sync-ind');
async function waitSynced(page, ms = 20000) {
  await page.waitForTimeout(300); // let a change that was just saved show up as waiting first
  await page.locator('.sync-ind.ok[aria-label="Sync: Synced"]').waitFor({ timeout: ms });
}

async function addMember(page, name) {
  await page.goto(URL + '#/team');
  await page.getByRole('button', { name: 'Add member' }).first().click();
  await page.getByLabel('Full name').fill(name);
  await page.locator('.sheet').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(name).first().waitFor();
}

(async () => {
  const browser = await chromium.launch();

  // ---------- PC: set up, then turn on sync as the first device
  const pc = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const d = await pc.newPage();
  const errD = watchErrors(d, 'pc');
  await quickSetup(d);
  check(await indicator(d).count() === 0, 'no sync icon in the top bar while sync is off');
  await d.goto(URL + '#/settings');
  await d.getByText('Off on this device').waitFor();
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Turn on sync' }).click();
  await d.getByLabel('Email').fill(EMAIL);
  await d.getByLabel('Master passphrase').fill('short');
  await d.getByLabel('Passphrase again').fill('short');
  await d.getByRole('button', { name: 'Create and sync' }).click();
  await d.getByText(/^Use at least 12 characters/).waitFor();
  check(true, 'a short passphrase is refused');
  await d.getByLabel('Master passphrase').fill(PASS);
  await d.getByLabel('Passphrase again').fill(PASS);
  await d.screenshot({ path: path.join(OUT, 'sync-1-connect.png') });
  await d.getByRole('button', { name: 'Create and sync' }).click();
  await d.getByRole('heading', { name: /recovery sheet/ }).waitFor({ timeout: 30000 });
  check(await d.getByText(EMAIL).isVisible(), 'recovery sheet shows the account email');
  await d.screenshot({ path: path.join(OUT, 'sync-2-recovery.png') });
  await waitSynced(d);
  check(true, 'PC shows Synced after the first push');

  // ---------- Phone: fresh device, "Sync from my cloud" on the welcome screen
  const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  const p = await phone.newPage();
  const errP = watchErrors(p, 'phone');
  await p.goto(URL);
  await p.getByRole('button', { name: 'Sync from my cloud' }).click();
  await p.getByLabel('Email').fill(EMAIL);
  await p.getByLabel('Master passphrase').fill('not the passphrase');
  await p.getByRole('button', { name: 'Sign in and sync' }).click();
  await p.getByText('Email or passphrase is not right.').waitFor({ timeout: 30000 });
  check(true, 'phone: wrong passphrase refused');
  await p.getByLabel('Master passphrase').fill(PASS);
  await p.getByRole('button', { name: 'Sign in and sync' }).click();
  await p.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ }).waitFor({ timeout: 30000 });
  check(true, 'phone: setup skipped, data came from the cloud');
  await p.goto(URL + '#/team');
  check(await p.getByText('Test Member A').first().isVisible(), 'phone: member from the PC is there');
  await p.screenshot({ path: path.join(OUT, 'sync-3-phone-team.png') });

  // ---------- phone → PC
  await addMember(p, 'Phone Person');
  await waitSynced(p);
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Sync now' }).click();
  await waitSynced(d);
  await d.goto(URL + '#/team');
  await d.getByText('Phone Person').first().waitFor({ timeout: 10000 });
  check(true, 'a member added on the phone shows on the PC');

  // ---------- offline on the phone, then back online
  await phone.setOffline(true);
  await addMember(p, 'Offline Person');
  await p.locator('.sync-ind.warn').waitFor({ timeout: 15000 });
  check((await indicator(p).getAttribute('aria-label')).includes('Offline'), 'phone shows Offline with the change waiting');
  await p.screenshot({ path: path.join(OUT, 'sync-4-phone-offline.png') });
  await phone.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitSynced(p);
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Sync now' }).click();
  await waitSynced(d);
  await d.goto(URL + '#/team');
  await d.getByText('Offline Person').first().waitFor({ timeout: 10000 });
  check(true, 'an offline change syncs once back online');

  // ---------- conflict: same member changed on both before syncing
  await phone.setOffline(true);
  await d.getByText('Test Member A').first().click();
  await d.getByRole('button', { name: 'Edit' }).click();
  await d.getByLabel('Role / designation').fill('Role from PC');
  await d.getByRole('button', { name: 'Save' }).click();
  await waitSynced(d);
  await p.goto(URL + '#/team');
  await p.getByText('Test Member A').first().click();
  await p.getByRole('button', { name: 'Edit' }).click();
  await p.getByLabel('Role / designation').fill('Role from phone');
  await p.getByRole('button', { name: 'Save' }).click();
  await phone.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.locator('.sync-ind.attention').waitFor({ timeout: 20000 }).catch(async e => {
    console.log('indicator:', await indicator(p).getAttribute('aria-label').catch(() => 'none'), 'url', p.url());
    await p.screenshot({ path: path.join(OUT, 'sync-debug.png') });
    throw e;
  });
  check(true, 'phone flags a conflict in the top bar');
  await indicator(p).click();
  await p.getByText('To review').waitFor();
  await p.screenshot({ path: path.join(OUT, 'sync-5-phone-conflict.png'), fullPage: true });
  await p.getByRole('button', { name: 'Keep mine' }).click();
  await waitSynced(p);
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Sync now' }).click();
  await waitSynced(d);
  await d.goto(URL + '#/team');
  await d.getByText('Test Member A').first().click();
  await d.getByText('Role from phone').first().waitFor({ timeout: 10000 });
  check(true, '"Keep mine" on the phone wins on the PC too');

  // ---------- app lock on the PC
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Set a PIN' }).click();
  await d.getByLabel('New PIN').fill('2468');
  await d.getByLabel('PIN again').fill('2468');
  await d.getByRole('button', { name: 'Save PIN' }).click();
  await d.getByText('App lock is on').waitFor();
  await d.reload();
  await d.getByLabel('Enter your PIN').waitFor();
  check(await d.locator('nav.side').count() === 0, 'locked: nothing of the app is on the page');
  await d.screenshot({ path: path.join(OUT, 'sync-6-lock.png') });
  await d.getByLabel('Enter your PIN').fill('1111');
  await d.getByRole('button', { name: 'Unlock' }).click();
  await d.getByText('Wrong PIN.').waitFor();
  await d.getByLabel('Enter your PIN').fill('2468');
  await d.getByRole('button', { name: 'Unlock' }).click();
  await d.locator('nav.side').waitFor();
  check(true, 'wrong PIN refused, right PIN unlocks');
  await d.reload();
  await d.getByRole('button', { name: 'Forgot PIN?' }).click();
  await d.locator('#pass').fill(PASS);
  await d.getByRole('button', { name: 'Open' }).click();
  await d.locator('nav.side').waitFor({ timeout: 20000 });
  check(true, 'forgot PIN: the master passphrase opens the app');

  // ---------- sign out keeps local data
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Sign out of this device' }).click();
  await d.locator('.backdrop').getByRole('button', { name: 'Sign out' }).click();
  await d.getByRole('button', { name: 'Turn on sync' }).waitFor();
  await d.goto(URL + '#/team');
  check(await d.getByText('Phone Person').first().isVisible(), 'after sign-out the data stays on the PC');

  const errors = [...errD, ...errP];
  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  log(failed ? 'FAILED' : 'all sync checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
