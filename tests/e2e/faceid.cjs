// Browser test: Face ID for the app lock. On an iPhone (emulated, with a virtual Face ID authenticator) it can be
// turned on and opens the lock; a failed face leaves the PIN working. On a PC, Face ID is not offered at all.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

process.env.URL = process.env.URL.replace('127.0.0.1', 'localhost'); // WebAuthn refuses IP addresses
const URL = process.env.URL;
const { setup } = require('./smoke.cjs');
const OUT = process.argv[2] || 'test-results';
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const log = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${m}`);
let failed = false;
function check(cond, msg) { if (!cond) { failed = true; console.error(`  ✗ ${msg}`); } else log(`✓ ${msg}`); }

async function setPin(p) {
  await p.goto(URL + '#/settings/sync');
  await p.getByRole('button', { name: 'Set a PIN' }).click();
  await p.getByLabel('New PIN').fill('2468');
  await p.getByLabel('PIN again').fill('2468');
  await p.getByRole('button', { name: 'Save PIN' }).click();
  await p.getByText('App lock is on').waitFor();
}

(async () => {
  const browser = await chromium.launch();

  // ---------- PC: not offered
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
    const d = await ctx.newPage();
    await setup(d);
    await setPin(d);
    await d.waitForTimeout(300);
    check(await d.getByRole('button', { name: 'Use Face ID' }).count() === 0, 'PC: no Face ID in Settings');
    await d.reload();
    await d.getByLabel('Enter your PIN').waitFor();
    check(await d.getByRole('button', { name: 'Use Face ID' }).count() === 0, 'PC: lock screen has the PIN only');
    await ctx.close();
  }

  // ---------- iPhone
  const ctx = await browser.newContext({ ...devices['iPhone 15'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await setup(p);
  await setPin(p);
  const use = p.getByRole('button', { name: 'Use Face ID' });
  await use.waitFor();
  check(true, 'iPhone: Settings offers Face ID once a PIN is set');
  await use.click();
  await p.getByText('Face ID is on').waitFor();
  check(await p.getByRole('button', { name: 'Turn off Face ID' }).isVisible(), 'Face ID turned on');
  await p.screenshot({ path: path.join(OUT, 'faceid-1-settings.png') });

  // reload: Face ID is asked straight away and opens the app
  await p.reload();
  await p.locator('nav.side').waitFor({ state: 'attached', timeout: 8000 });
  await p.waitForTimeout(1200);
  check(await p.getByLabel('Enter your PIN').count() === 0, 'lock opened by Face ID without typing the PIN');
  await p.screenshot({ path: path.join(OUT, 'faceid-1b-opened.png') });

  // a face that is not recognised: stays locked, the PIN still works
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await p.reload();
  const pin = p.getByLabel('Enter your PIN');
  await pin.waitFor();
  await p.waitForTimeout(800);
  check(await pin.isVisible(), 'unverified face: still locked');
  check(await p.getByRole('button', { name: 'Use Face ID' }).isVisible(), 'lock screen offers Face ID again');
  await p.screenshot({ path: path.join(OUT, 'faceid-2-lock.png') });
  await pin.pressSequentially('2468');
  await pin.waitFor({ state: 'detached', timeout: 5000 });
  check(true, 'PIN still opens the app');

  // the button works once the face is recognised
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await p.goto(URL + '#/settings/sync');
  await p.getByRole('button', { name: 'Lock now' }).click();
  await p.getByRole('button', { name: 'Use Face ID' }).waitFor();
  await p.waitForTimeout(500);
  if (await p.getByLabel('Enter your PIN').count()) await p.getByRole('button', { name: 'Use Face ID' }).click();
  await p.getByLabel('Enter your PIN').waitFor({ state: 'detached', timeout: 5000 });
  check(true, 'Face ID opens after Lock now');

  // turn off: lock screen is PIN-only
  await p.getByRole('button', { name: 'Turn off Face ID' }).click();
  await p.getByText('Face ID is off').waitFor();
  await p.reload();
  await p.getByLabel('Enter your PIN').waitFor();
  check(await p.getByRole('button', { name: 'Use Face ID' }).count() === 0, 'Face ID off: PIN only');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  if (failed) process.exit(1);
  console.log('  all Face ID checks passed');
})().catch(e => { console.error(e); process.exit(1); });
