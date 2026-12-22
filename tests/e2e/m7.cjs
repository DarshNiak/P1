// Browser test for M7 (reports): R17 on Friday afternoon, a weekly report with numbers filled in, a win and a flagged
// point suggested, saved as final (R17 goes away, numbers frozen), one A4 page as PDF, copy for email (HTML + text),
// mark as sent, the monthly report with change vs last month, a year in review from the profile, and the phone layout.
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
const NOW = new Date('2027-02-19T16:30:00'); // Friday afternoon
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const pdfPages = buf => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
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

  // ---------- data: B on a project, a win, a point flagged for the report
  await d.goto(URL + '#/allocation/manual');
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  await sheet.getByRole('group', { name: 'Who (one or more)' }).getByRole('button').nth(1).click();
  await sheet.getByLabel('New project name').fill('Client Run');
  await sheet.getByLabel('From').fill('2026-11-02');
  await sheet.getByLabel('To').fill('2027-06-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added allocation').waitFor();

  await d.keyboard.press('n');
  await sheet.getByRole('button', { name: 'Win' }).click();
  await sheet.locator('.member-pick button').nth(1).click();
  await sheet.getByLabel('What happened').fill('Go-live of the CAP service');
  await sheet.getByRole('radiogroup', { name: 'Size' }).getByRole('radio', { name: /big/i }).click();
  await sheet.getByRole('button', { name: 'Save win' }).click();
  await d.getByText('Win: Go-live of the CAP service').waitFor();

  await d.goto(URL + '#/points');
  await d.getByRole('button', { name: 'Add point' }).first().click();
  await sheet.getByLabel('What').fill('Need a second CAP reviewer');
  await sheet.getByLabel('Kind').selectOption('manager');
  await sheet.getByText('Show under "Risks & asks" in the report').click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added point').waitFor();

  // ---------- R17 and the weekly report
  await nav('Today');
  await d.getByText('Generate and send the weekly report').waitFor();
  check(true, 'R17: weekly report due on Friday afternoon');
  await d.getByRole('link', { name: 'Weekly report' }).first().click();
  const pageEl = d.locator('.report-page');
  await pageEl.waitFor();
  const t0r = Date.now();
  const kpis = await pageEl.locator('.rp-kpi').allInnerTexts();
  check(/On bench\s*2/.test(kpis[1]) && /Wins this week\s*1/.test(kpis[3]), `KPIs filled in (${kpis.map(k => k.replace(/\s+/g, ' ')).join(' | ')})`);
  check(/Week 7/.test(await pageEl.locator('.rp-period').innerText()), 'header shows the week number');
  check((await d.getByRole('textbox', { name: 'Highlights 1' }).inputValue()).includes('Go-live of the CAP service'), 'the win is a highlight');
  check((await d.getByRole('textbox', { name: 'Asks 1' }).inputValue()) === 'Need a second CAP reviewer', 'the flagged manager point is an ask');
  const staff = await pageEl.locator('.rp-table tbody tr').allInnerTexts();
  check(staff.length === 3 && /Client Run/.test(staff[1]) && /bench/.test(staff[0]), 'staffing per person with status');
  await d.getByLabel('Headline (optional)').fill('CAP service live; two people need a project');
  await d.getByRole('button', { name: 'Save as final' }).click();
  await d.getByText('Saved as final').waitFor();
  await d.waitForURL(/#\/reports\/[^n]/);
  check(Date.now() - t0r < 180000, 'weekly report done in under 3 minutes');
  check(await d.getByText(/^Final, saved/).isVisible(), 'final report is read-only');

  // one A4 page
  await d.emulateMedia({ media: 'print' });
  const pdf = await d.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  await d.emulateMedia({ media: 'screen' });
  fs.writeFileSync(path.join(OUT, 'm7-weekly.pdf'), pdf);
  check(pdfPages(pdf) === 1, `weekly report prints on one A4 page (${pdfPages(pdf)})`);

  // copy for email
  await d.getByRole('button', { name: 'Copy for email' }).click();
  await d.getByText(/^Copied/).first().waitFor();
  const html = await d.evaluate(async () => { const items = await navigator.clipboard.read(); const b = await items[0].getType('text/html'); return b.text(); });
  const text = await d.evaluate(() => navigator.clipboard.readText());
  check(html.includes('style=') && html.includes('Go-live of the CAP service') && !html.includes('<svg'), 'email copy is HTML with inline styles');
  check(text.includes('Weekly report') && text.includes('Ask: Need a second CAP reviewer'), 'plain text fallback');

  await d.getByRole('button', { name: 'Mark as sent' }).click();
  await d.getByText('Marked as sent').waitFor();
  check(await d.locator('.report-actions').getByText(/^sent /).isVisible(), 'marked as sent');

  // frozen: a new win does not change the saved report
  await d.keyboard.press('n');
  await sheet.getByRole('button', { name: 'Win' }).click();
  await sheet.locator('.member-pick button').first().click();
  await sheet.getByLabel('What happened').fill('Another win after the report');
  await sheet.getByRole('button', { name: 'Save win' }).click();
  await d.getByText('Win: Another win after the report').waitFor();
  check(/Wins this week\s*1/.test(await pageEl.locator('.rp-kpi').nth(3).innerText()), 'saved report keeps its numbers');

  await nav('Today');
  await d.locator('.nudge').first().waitFor().catch(() => {});
  check(await d.getByText('Generate and send the weekly report').count() === 0, 'R17 goes away once the report exists');

  // ---------- monthly report
  await d.goto(URL + '#/reports');
  await d.getByRole('link', { name: /Generate monthly report/ }).click();
  await pageEl.waitFor();
  check(/February 2027/.test(await pageEl.locator('.rp-period').innerText()), 'monthly report for February');
  check(await pageEl.getByText(/vs last month|same as last month/).count() >= 3, 'change vs last month on the KPI tiles');
  check(await pageEl.locator('.rp-kpi svg.spark').count() === 4, 'a 6-month line on each tile');
  await d.getByRole('button', { name: 'Save draft' }).click();
  await d.getByText('Saved report as draft').waitFor();
  await d.emulateMedia({ media: 'print' });
  const mpdf = await d.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  await d.emulateMedia({ media: 'screen' });
  check(pdfPages(mpdf) === 1, `monthly report prints on one A4 page (${pdfPages(mpdf)})`);
  await d.screenshot({ path: path.join(OUT, 'm7-monthly.png'), fullPage: true });

  // ---------- year in review from the profile
  const href = await d.goto(URL + '#/allocation').then(() => d.locator('table.agrid a[title="Test Member B"]').getAttribute('href'));
  await d.goto(URL + '#/member/' + href.split('/').pop());
  await d.getByRole('link', { name: 'Year in review' }).click();
  await pageEl.waitFor();
  check(await pageEl.getByText('Go-live of the CAP service').count() > 0 && await pageEl.getByText(/Client Run/).count() > 0, 'year in review lists wins and projects');
  await d.getByRole('button', { name: 'Save as final' }).click();
  await d.getByText('Saved as final').waitFor();

  await d.goto(URL + '#/reports');
  const listed = await d.locator('.list .row').allInnerTexts();
  check(listed.length === 3, `three saved reports (${listed.length})`);

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/reports/new/weekly');
  await p.locator('.report-page').waitFor();
  check(await noSideScroll(p), 'phone: report has no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm7-phone-weekly.png'), fullPage: true });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) process.exit(1);
  console.log('  all M7 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
