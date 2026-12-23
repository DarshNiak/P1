// Accessibility pass (M9): axe-core over the main pages, light and dark theme, desktop and phone, with a little data.
// Fails on serious or critical problems. Also checks every page has one h1 and that the palette works by keyboard.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { setup } = require('./smoke.cjs');

const URL = process.env.URL;
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const t0 = Date.now();
const log = m => console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${m}`);
let failed = false;
function check(cond, msg) { if (!cond) { failed = true; console.error(`  ✗ ${msg}`); } else log(`✓ ${msg}`); }

const PAGES = ['/today', '/assistant', '/team', '/one-on-one', '/lead', '/lead/assessment', '/allocation', '/leave', '/goals', '/skills', '/learning',
  '/pipeline', '/plan', '/plan/roadmap', '/plan/forecasts', '/events', '/reports', '/ai', '/wins', '/points', '/stakeholders', '/timesheets', '/settings', '/search', '/more'];

async function audit(page, label) {
  const bad = [];
  for (const p of PAGES) {
    await page.evaluate(h => { location.hash = h; }, '#' + p);
    await page.waitForTimeout(250);
    const r = await page.evaluate(async () => {
      // eslint-disable-next-line no-undef
      const res = await axe.run(document, { resultTypes: ['violations'], rules: { region: { enabled: false } } });
      return { v: res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => ({ id: v.id, help: v.help, n: v.nodes.length, t: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' ' + (n.failureSummary || '').split('\n')[1]) })),
        h1: document.querySelectorAll('main h1').length };
    });
    if (r.h1 !== 1 && p !== '/more') bad.push(`${p}: ${r.h1} h1 headings`);
    for (const v of r.v) bad.push(`${p}: ${v.id} (${v.n}) ${v.help}\n      ${v.t.join('\n      ')}`);
  }
  if (bad.length) console.error(bad.map(b => `    ${label} ${b}`).join('\n'));
  check(bad.length === 0, `${label}: no serious accessibility problems on ${PAGES.length} pages`);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const d = await ctx.newPage();
  await d.addInitScript(AXE);
  await setup(d);
  // a little data so lists and charts render
  await d.evaluate(() => { location.hash = '#/events'; });
  await d.getByRole('button', { name: 'Event', exact: true }).click();
  await d.locator('.sheet').getByLabel('What').fill('Team lunch');
  await d.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await d.evaluate(() => { location.hash = '#/lead/assessment'; });
  await d.getByRole('radio', { name: 'Coaching & 1:1s: 3' }).click();
  await d.getByRole('button', { name: 'Save this month' }).click();

  await audit(d, 'desktop light');
  await d.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await audit(d, 'desktop dark');
  await d.evaluate(() => { delete document.documentElement.dataset.theme; });

  // palette by keyboard
  await d.evaluate(() => { location.hash = '#/today'; });
  await d.keyboard.press('Control+k');
  await d.locator('.palette-q:focus').waitFor({ timeout: 3000 });
  check(await d.getByRole('dialog', { name: 'Command palette' }).isVisible(), 'Ctrl+K opens the command palette, focus in the box');
  await d.keyboard.type('events');
  await d.keyboard.press('Enter');
  await d.waitForTimeout(200);
  check((await d.evaluate(() => location.hash)) === '#/events', 'typing and Enter goes to Events');
  await d.keyboard.press('g'); await d.keyboard.press('l');
  await d.waitForTimeout(150);
  check((await d.evaluate(() => location.hash)) === '#/lead', 'G then L goes to Lead');
  await d.keyboard.press('?');
  check(await d.getByRole('dialog', { name: 'Keyboard shortcuts' }).isVisible(), '? shows the shortcut list');
  await d.getByRole('dialog', { name: 'Keyboard shortcuts' }).getByRole('button', { name: 'Close' }).click();

  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.addInitScript(AXE);
  await setup(p);
  await audit(p, 'phone light');

  await browser.close();
  if (failed) { console.error('a11y checks failed'); process.exit(1); }
  console.log('  all accessibility checks passed');
})().catch(e => { console.error(e); process.exit(1); });
