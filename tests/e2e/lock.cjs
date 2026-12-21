// Browser test: the app lock opens as soon as the right PIN is typed (no Unlock press), a wrong PIN is refused,
// a lock set before the PIN length was stored learns it; and Today's "Get set up" card folds and stays folded.
const { chromium } = require('playwright');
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

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await ctx.newPage();
  const errors = [];
  d.on('pageerror', e => errors.push(e.message));
  await setup(d);

  // ---------- Get set up folds, and stays folded after a reload
  const toggle = d.getByRole('button', { name: 'Get set up' });
  check(await toggle.getAttribute('aria-expanded') === 'true', 'setup card starts open');
  check(await d.locator('#setup-list').isVisible(), 'checklist visible');
  await toggle.click();
  check(await toggle.getAttribute('aria-expanded') === 'false' && await d.locator('#setup-list').count() === 0, 'folds on a tap');
  check(await d.getByText(/^Next: /).isVisible(), 'folded card shows the next step');
  await d.screenshot({ path: path.join(OUT, 'lock-1-setup-folded.png') });
  await d.reload();
  await d.getByRole('button', { name: 'Get set up' }).waitFor();
  check(await d.getByRole('button', { name: 'Get set up' }).getAttribute('aria-expanded') === 'false', 'stays folded after a reload');
  await d.getByRole('button', { name: 'Get set up' }).click();
  check(await d.locator('#setup-list').isVisible(), 'opens again');

  // ---------- PIN: opens when the last digit is typed
  await d.goto(URL + '#/settings/sync');
  await d.getByRole('button', { name: 'Set a PIN' }).click();
  await d.getByLabel('New PIN').fill('135790');
  await d.getByLabel('PIN again').fill('135790');
  await d.getByRole('button', { name: 'Save PIN' }).click();
  await d.getByText('App lock is on').waitFor();
  await d.reload();
  const pin = d.getByLabel('Enter your PIN');
  await pin.waitFor();
  await pin.pressSequentially('1357');
  check(await d.locator('nav.side').count() === 0 && await d.getByText('Wrong PIN.').count() === 0, '4 of 6 digits: nothing happens yet');
  await pin.pressSequentially('11');
  await d.getByText('Wrong PIN.').waitFor();
  check(await pin.inputValue() === '', 'wrong 6 digits: refused and cleared');
  await pin.pressSequentially('135790');
  await d.locator('nav.side').waitFor({ timeout: 5000 });
  check(true, 'right PIN opens without pressing Unlock');

  // a lock saved before the length was stored: Unlock once, then it opens by itself
  await d.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('team-compass'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = db.transaction('meta', 'readwrite');
    const os = tx.objectStore('meta');
    const cur = await new Promise(res => { const r = os.get('lock'); r.onsuccess = () => res(r.result); });
    const { len, ...old } = cur;
    os.put(old, 'lock');
    await new Promise(res => { tx.oncomplete = res; });
  });
  await d.reload();
  await pin.waitFor();
  await pin.pressSequentially('135790');
  check(await d.locator('nav.side').count() === 0, 'old lock (no length): waits for Unlock');
  await d.getByRole('button', { name: 'Unlock' }).click();
  await d.locator('nav.side').waitFor();
  await d.reload();
  await pin.waitFor();
  await pin.pressSequentially('135790');
  await d.locator('nav.side').waitFor({ timeout: 5000 });
  check(true, 'after one Unlock it learns the length and opens by itself');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  await browser.close();
  console.log(failed ? 'LOCK E2E FAILED' : `lock passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
