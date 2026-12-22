// Browser test for M8 (AI Exchange & path ahead): the 2027 team objectives with computed key results, roadmap and
// forecasts; exporting an AI pack (names replaced by codes), importing an answer made from it (pasted), accepting,
// editing, dismissing, "keep all tips & reminders", a reminder on Today, tips on the Lead page, and undoing the whole
// answer as a batch. Phone layout too.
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
const NOW = new Date('2027-02-17T10:00:00'); // Wednesday
const seen = loc => loc.first().waitFor({ timeout: 4000 }).then(() => true, () => false);
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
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

  // ---------- data: skills, B on a project
  await nav('Skills');
  await d.getByRole('button', { name: /^Load the SAP starter list/ }).click();
  await d.getByText(/^Added \d+ SAP skills$/).waitFor();
  await d.goto(URL + '#/allocation/manual');
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  await sheet.getByRole('group', { name: 'Who (one or more)' }).getByRole('button').nth(1).click();
  await sheet.getByLabel('New project name').fill('Client Run');
  await sheet.getByLabel('From').fill('2026-11-02');
  await sheet.getByLabel('To').fill('2027-04-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added allocation').waitFor();

  // ---------- year plan
  await nav('Path ahead');
  await d.getByRole('heading', { name: 'No team objectives yet' }).waitFor();
  await d.getByRole('button', { name: 'Load the 2027 team objectives' }).click();
  await d.getByText('Added 8 team objectives').waitFor();
  const o1 = d.locator('section.card').filter({ hasText: 'Every member on a project' });
  check(/People on the bench[\s\S]*2[\s\S]*target ≤ 0/.test(await o1.innerText()), 'O1 reads the bench from the data (2, target ≤ 0)');
  check(await d.locator('section.card').filter({ hasText: 'Team becomes BTP CAP capable' }).count() === 1, 'O2 uses the CAP skill');
  await d.getByRole('button', { name: 'Edit Leadership stays informed' }).click();
  await sheet.getByLabel('Target').fill('50');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Saved objective').waitFor();
  check(/target ≥ 50/.test(await d.locator('section.card').filter({ hasText: 'Leadership stays informed' }).innerText()), 'objective edited');

  await d.getByRole('radio', { name: 'Roadmap' }).click();
  await d.locator('table.road-table').waitFor();
  check(/Client Run ends/.test(await d.locator('table.road-table').innerText()), 'roadmap shows the roll-off in Q2');
  await d.getByRole('radio', { name: 'Forecasts' }).click();
  await d.locator('.bench-bars .bb').first().waitFor();
  check(await d.locator('.bench-bars .bb').count() === 12, 'bench forecast for 12 weeks');

  // ---------- export the AI pack
  await d.goto(URL + '#/ai');
  await d.getByLabel('Purpose').selectOption('staffing plan');
  const [dl] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Export AI pack' }).click()]);
  check(dl.suggestedFilename() === 'team-compass-ai-pack-2027-02-17.json', 'pack file name');
  const packText = fs.readFileSync(await dl.path(), 'utf8');
  const pack = JSON.parse(packText);
  check(!/Test Member|Test Lead|Test Team|Client Run/.test(packText), 'no names in the pack');
  check(pack.people.length === 3 && pack.people[0].ref === 'P1' && pack.options.purpose === 'staffing plan', 'pack lists P1–P3 with the purpose');
  check(pack.instructions.includes('basedOnExportId') && pack.responseSchema && pack.yearObjectives.length === 8, 'pack has instructions, schema and objectives');
  await d.getByRole('button', { name: 'Copy prompt' }).click();
  check((await d.evaluate(() => navigator.clipboard.readText())).includes('follow the instructions inside the attached file'), 'prompt copied');

  // ---------- import an answer (as an AI would write it)
  const answer = {
    format: 'team-compass.ai-insights', version: 1, basedOnExportId: pack.exportId, generatedAt: '2027-02-17T11:00:00Z',
    summary: 'P1 and P3 are on the bench; P2 rolls off at the end of April.',
    suggestions: [
      { kind: 'learning.create', personRef: 'P1', priority: 'high', title: 'CAP demo for P1', rationale: 'P1 on bench', payload: { title: 'Build a CAP bookshop demo', kind: 'hands-on project', plannedHours: 20, due: '2027-03-12', skills: ['CAP (Node.js)'] } },
      { kind: 'nudge.create', personRef: 'P3', title: 'Ask the manager about P3', payload: { title: 'Ask the manager about P3\'s next project', on: '2027-02-17' } },
      { kind: 'lead.tip', title: 'Ask before you solve', rationale: 'You answer most questions yourself', payload: { tryThisWeek: 'Let P2 lead the stand-up' } },
      { kind: 'openPoint.create', personRef: 'P2', title: 'Plan P2 after April', payload: { title: 'Plan P2 after April', kind: 'manager' } },
      { kind: 'member.delete', personRef: 'P2', title: 'Remove P2', payload: {} },
    ],
    forecasts: [{ kind: 'staffing', items: [{ personRef: 'P1', expected: '2027-04', confidence: 'medium', why: 'two CAP openings' }] }],
    leadCoaching: [{ title: 'Delegate the demo review to P2', tryThisWeek: 'Ask on Monday' }],
  };
  await d.getByLabel('Or paste the answer').fill('Here is the file:\n```json\n' + JSON.stringify(answer) + '\n```');
  await d.getByRole('button', { name: 'Import pasted answer' }).click();
  await d.getByRole('heading', { name: 'AI Inbox' }).waitFor();
  check(await d.getByText('Test and Test are on the bench; Test rolls off at the end of April.').isVisible(), 'summary with names mapped back');
  check(await d.getByText(/Refused "Remove Test": "member.delete" is not an allowed kind/).isVisible(), 'unknown kind refused');
  check(await d.locator('.ai-card').count() === 4, 'four suggestions to review');

  const card = t => d.locator('.ai-card').filter({ has: d.getByRole('heading', { name: t }) });
  await card('CAP demo for Test').getByRole('button', { name: 'Edit & accept' }).click();
  await card('CAP demo for Test').getByLabel('Planned hours').fill('12');
  await card('CAP demo for Test').getByRole('button', { name: 'Save and keep' }).click();
  await d.getByText('AI: CAP demo for Test').waitFor();
  await card('Plan Test after April').getByRole('button', { name: 'Dismiss' }).click();
  await d.getByText('Dismissed', { exact: true }).waitFor();
  await d.getByRole('button', { name: /Keep all tips & reminders \(2\)/ }).click();
  await d.getByText('Kept 2 tips and reminders').waitFor();
  check(await d.getByText('All reviewed.').isVisible(), 'inbox empty after review');

  const aId = await d.goto(URL + '#/allocation').then(() => d.locator('table.agrid a[title="Test Member A"]').getAttribute('href')).then(h => h.split('/').pop());
  await d.goto(URL + '#/learning/member/' + aId);
  check(await seen(d.getByText('Build a CAP bookshop demo')), 'accepted learning item exists');
  await nav('Today');
  check(await seen(d.getByText("Ask the manager about Test's next project")), 'AI reminder on Today (R26)');
  await nav('Lead');
  check(await seen(d.getByText('Ask before you solve')) && await seen(d.getByText('Delegate the demo review to Test')), 'AI tips on the Lead page');
  await d.goto(URL + '#/plan/forecasts');
  check(await d.locator('.ai-forecast').getByText(/AI suggestion/).first().isVisible(), 'AI forecast shown next to the computed one');

  // ---------- batch undo
  await d.goto(URL + '#/ai');
  await d.getByRole('link', { name: /Answer imported/ }).click();
  await d.getByRole('button', { name: 'Undo all kept from this answer' }).click();
  await d.getByText('Undid 3 AI changes').waitFor();
  await d.goto(URL + '#/learning/member/' + aId);
  await d.getByRole('heading').first().waitFor();
  await d.waitForTimeout(300);
  check(await d.getByText('Build a CAP bookshop demo').count() === 0, 'batch undo removed the learning item');
  await nav('Today');
  check(await d.getByText("Ask the manager about Test's next project").count() === 0, 'batch undo removed the reminder');
  await d.screenshot({ path: path.join(OUT, 'm8-today.png') });

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await p.goto(URL + '#/plan');
  await p.getByRole('button', { name: 'Load the 2027 team objectives' }).click();
  await p.getByText(/Added \d+ team objectives/).waitFor();
  check(await noSideScroll(p), 'phone: year plan has no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm8-phone-plan.png'), fullPage: true });
  await p.goto(URL + '#/plan/roadmap');
  await p.getByLabel('Person').waitFor();
  check(await noSideScroll(p), 'phone: roadmap one person at a time');
  await p.goto(URL + '#/plan/forecasts');
  check(await noSideScroll(p), 'phone: forecasts have no sideways scroll');
  await p.goto(URL + '#/ai');
  await p.getByRole('button', { name: 'Export AI pack' }).waitFor();
  check(await noSideScroll(p), 'phone: AI Exchange has no sideways scroll');
  await p.screenshot({ path: path.join(OUT, 'm8-phone-ai.png'), fullPage: true });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) process.exit(1);
  console.log('  all M8 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
