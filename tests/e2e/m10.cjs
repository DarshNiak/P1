// Browser test for M10 (scenarios): a real plan entered by hand, then a scenario that takes A off, changes B and puts
// C on a new project; compared with today's plan (tiles, per person, week by week), the real plan untouched until
// "Apply to plan", then applied (and undone). Phone layout too.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { setup } = require('./smoke.cjs');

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

async function realPlan(d) {
  const sheet = d.locator('.sheet');
  await d.evaluate(() => { location.hash = '#/allocation/manual'; });
  await d.getByRole('heading', { name: 'Enter allocation' }).waitFor();
  await d.getByRole('button', { name: 'Add allocation', exact: true }).click();
  const who = sheet.getByRole('group', { name: 'Who (one or more)' });
  await who.getByRole('button').nth(0).click(); // A
  await who.getByRole('button').nth(1).click(); // B
  await sheet.getByLabel('New project name').fill('Client Run');
  await sheet.getByLabel('% of their time').fill('100');
  await sheet.getByLabel('From').fill('2027-01-04');
  await sheet.getByLabel('To').fill('2027-06-30');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added 2 allocations').waitFor();
}

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  const d = await desk.newPage();
  await d.clock.setFixedTime(NOW);
  const errs = watchErrors(d, 'desktop');
  await setup(d);
  const sheet = d.locator('.sheet');
  await realPlan(d);

  await d.evaluate(() => { location.hash = '#/allocation'; });
  await d.getByRole('link', { name: 'Scenarios' }).click();
  await d.getByRole('heading', { name: 'Scenarios', level: 1 }).waitFor();
  await d.getByRole('button', { name: 'Start a scenario' }).click();
  await sheet.getByLabel('Name').fill('If C takes over in March');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByRole('heading', { name: 'If C takes over in March', level: 1 }).waitFor();
  check(await d.getByRole('button', { name: 'Apply to plan' }).isDisabled(), 'nothing to apply before a change');
  const tile = label => d.locator('.scen-stats > div').filter({ hasText: label });
  check((await tile('on bench').innerText()).includes('now 1'), 'today: one person on the bench (C)');

  // take A away, change B to 50 %, add C on a new project from March
  await d.getByRole('button', { name: 'Take away Test on Client Run' }).first().click();
  await d.getByText('Taken away in the scenario').waitFor();
  await d.getByRole('button', { name: 'Change Test on Client Run' }).first().click();
  check(await sheet.getByText('Only in this scenario').isVisible(), 'the form says it is only in the scenario');
  await sheet.getByLabel('% of their time').fill('50');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Changed in the scenario').waitFor();
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  const who = sheet.getByRole('group', { name: 'Who (one or more)' });
  await who.getByRole('button').nth(2).click(); // C
  await sheet.getByLabel('Project', { exact: true }).selectOption('__new');
  await sheet.getByLabel('New project name').fill('Contoso CAP');
  await sheet.getByLabel('From').fill('2027-03-01');
  await sheet.getByLabel('To').fill('2027-08-31');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Added to the scenario').waitFor();

  const changes = d.locator('.card').filter({ hasText: 'Changes in this scenario' });
  check(await changes.locator('.chip', { hasText: 'added' }).count() === 2 && await changes.locator('.chip', { hasText: 'taken away' }).count() === 2, 'changes list: 2 added, 2 taken away (A removed, B replaced)');
  const bt = await tile('on bench').innerText();
  check(/^1\.2 \+0\.2/.test(bt) && bt.includes('now 1'), `bench per week: A off for 12 weeks, C on from March → 1.2 (+0.2) vs 1 (${JSON.stringify(bt)})`);
  const people = d.locator('table.scen-people tbody tr');
  check(await people.count() === 3, 'per person table has the 3 members');
  check((await d.locator('table.scen-weeks tbody tr').count()) === 4 && (await d.locator('table.scen-weeks thead th').count()) === 13, 'week-by-week table: 12 weeks, 4 rows');
  await d.screenshot({ path: path.join(OUT, 'm10-scenario.png'), fullPage: true });

  // the real plan is untouched
  await d.evaluate(() => { location.hash = '#/allocation'; });
  await d.locator('.card').filter({ hasText: 'This week' }).waitFor();
  check((await d.locator('.card').filter({ hasText: 'This week' }).innerText()).includes('1\non bench'), 'real plan unchanged: still 1 on the bench');
  await d.evaluate(() => { location.hash = '#/projects'; });
  check(!(await seen(d.getByText('Contoso CAP · '))), 'scenario assignments are not counted on the projects page');

  // bring back A, then apply
  await d.evaluate(() => { location.hash = '#/allocation/scenarios'; });
  await d.getByRole('link', { name: /If C takes over in March/ }).click();
  await changes.getByRole('button', { name: /^Bring back/ }).first().click();
  await d.getByText('Brought back').waitFor();
  check(await changes.locator('.chip', { hasText: 'taken away' }).count() === 1, 'bring back removes one take-away');
  await d.getByRole('button', { name: 'Apply to plan' }).click();
  await d.getByRole('alertdialog').getByRole('button', { name: 'Apply' }).click();
  await d.getByRole('heading', { name: 'Allocation', level: 1 }).waitFor();
  check(await seen(d.getByText('Scenario applied')), 'scenario applied');
  await d.evaluate(() => { location.hash = '#/allocation/manual'; });
  check(await seen(d.getByText('Contoso CAP · 100%')), 'the added assignment is now a real allocation');
  await d.evaluate(() => { location.hash = '#/allocation/scenarios'; });
  check(await seen(d.locator('.chip', { hasText: 'applied' })), 'the scenario shows as applied');
  // undo brings the scenario back
  await d.keyboard.press('Control+z');
  await d.getByText(/Undone/).waitFor().catch(() => {});
  check(!(await seen(d.locator('.chip', { hasText: 'applied' }))), 'undo reverts the apply');

  // ---------- coverage plan from the Leave section: a backup per project, suggested for the other days
  for (const [who, from, to] of [['Test Member A', '2027-03-01', '2027-03-03'], ['Test Member B', '2027-03-01', '2027-03-03']]) {
    await d.evaluate(() => { location.hash = '#/leave'; });
    await d.getByRole('button', { name: 'Add leave', exact: true }).click();
    await sheet.getByLabel('Who').selectOption({ label: who });
    await sheet.getByLabel('First day').fill(from);
    await sheet.getByLabel('Last day').fill(to);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await d.getByText('Added leave for Test').waitFor();
  }
  check(await d.getByRole('link', { name: 'Plan coverage' }).first().isVisible(), 'Leave page has a Plan coverage button');
  await d.getByRole('link', { name: 'Plan cover for Test Member A leave' }).click();
  await d.getByRole('heading', { name: "Cover for Test's leave", level: 1 }).waitFor();
  const day = t => d.locator('li.card-pad').filter({ hasText: t });
  const mon = day('Mon 1 Mar'), tue = day('Tue 2 Mar'), wed = day('Wed 3 Mar');
  check(await d.locator('li.card-pad').count() === 3, 'plan covers the 3 days of the leave');
  check(await mon.getByText('Nobody left on it').isVisible() && await tue.getByText('Nobody left on it').isVisible(), 'Client Run has nobody on Mon and Tue');
  await d.getByRole('button', { name: 'Backup for Client Run, Mon 1 Mar', exact: true }).click();
  await d.getByRole('group', { name: 'Backup for Client Run Mon 1 Mar' }).getByRole('button', { name: 'Someone else' }).click();
  await d.getByLabel('Name of someone from another team, Backup for Client Run Mon 1 Mar').fill('Ravi (Basis team)');
  await d.getByRole('button', { name: 'Add', exact: true }).click();
  await d.getByText('Backup for Client Run · suggested for 2 more days').waitFor();
  check(await mon.getByText('Backup: Ravi (Basis team)').isVisible() && !(await mon.locator('.chip').first().innerText()).includes('project gap'), 'Mon: confirmed backup, gap closed');
  check(await tue.getByText('Suggested: Ravi (Basis team)').isVisible() && await tue.getByText('to confirm').isVisible(), 'Tue: same person suggested, to confirm');
  check((await tue.locator('.chip').first().innerText()).includes('project gap'), 'a suggestion does not close the gap until confirmed');
  check(await mon.getByText('suggested for 2 other days').isVisible(), 'Mon asks to confirm the other days');
  // pick someone else on Wed
  await d.getByRole('button', { name: 'Backup for Client Run, Wed 3 Mar', exact: true }).click();
  await d.getByRole('group', { name: 'Backup for Client Run Wed 3 Mar' }).getByRole('button', { name: 'Test', exact: true }).click();
  await wed.getByText('Backup: Test').waitFor();
  check(await mon.getByText('suggested for 1 other day').isVisible(), 'after a change on Wed, one suggestion is left');
  await mon.getByRole('button', { name: 'Confirm all 1' }).click();
  await d.getByText('Confirmed the backup for Client Run on 1 day').waitFor();
  check(await tue.getByText('Backup: Ravi (Basis team)').isVisible() && !(await seen(d.getByText('to confirm'))), 'Tue confirmed; nothing left to confirm');
  await d.getByRole('button', { name: 'Copy plan' }).click();
  const planTxt = await d.evaluate(() => navigator.clipboard.readText());
  check(planTxt.includes('  - Client Run: backup Ravi (Basis team)') && planTxt.includes('  - Client Run: backup Test'), `copied plan lists the backups (${JSON.stringify(planTxt.split('\n').slice(0, 7))})`);
  await d.screenshot({ path: path.join(OUT, 'm10-coverage-backups.png'), fullPage: true });

  // ---------- 1:1: a Projects card per allocated project, carried to the next 1:1
  const oneOnOne = async () => {
    await d.evaluate(() => { location.hash = '#/one-on-one'; });
    await d.getByRole('link', { name: /Test Member A/ }).first().click();
    await d.getByRole('heading', { name: /^1:1 with / }).waitFor();
    return d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Projects', exact: true }) });
  };
  let projCard = await oneOnOne();
  check(await seen(projCard.getByText('Client Run')) && await seen(projCard.getByText(/100% · until 30 Jun/)), '1:1 lists the allocated project with share and end date');
  await projCard.getByRole('radiogroup', { name: 'How is Client Run going' }).getByRole('radio', { name: 'Some concerns' }).click();
  await projCard.getByLabel('Notes on Client Run').fill('Too many tickets from the client');
  await projCard.screenshot({ path: path.join(OUT, 'm10-1on1-projects.png') });
  await d.getByRole('button', { name: 'Finish 1:1' }).click();
  check(await seen(sheet.getByText(/1 with concerns/)), 'the summary flags the project with concerns');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await d.waitForURL(/#\/member\//);
  projCard = await oneOnOne();
  check(await seen(projCard.getByText(/Last 1:1 .*Some concerns · Too many tickets from the client/)), 'the next 1:1 shows what was said last time');
  await d.getByRole('button', { name: 'Discard' }).click();
  await d.getByRole('button', { name: 'Discard' }).last().click();
  await d.waitForURL(/#\/one-on-one$/);

  // ---------- links: own groups in the side panel; useful links per member
  const side = d.locator('aside.side, nav.side, .side').first();
  await side.getByRole('button', { name: 'Add link group' }).click();
  await sheet.getByLabel('Group name').fill('SAP systems');
  await sheet.getByLabel('Name of link 1').fill('Fiori launchpad');
  await sheet.getByLabel('Address of link 1').fill('javascript:alert(1)');
  await sheet.getByRole('button', { name: 'Save' }).click();
  check(await seen(sheet.getByText(/is not a web address/)), 'unsafe addresses are refused');
  await sheet.getByLabel('Address of link 1').fill('fiori.example.com/launchpad');
  await sheet.getByRole('button', { name: 'Add link' }).click();
  await sheet.getByLabel('Name of link 2').fill('Basis team');
  await sheet.getByLabel('Address of link 2').fill('basis@example.com');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  const grp = side.getByRole('button', { name: /^SAP systems/ });
  check(await seen(grp) && (await grp.innerText()).includes('2'), 'side panel shows the new group, folded, with 2 links');
  await grp.click();
  const fiori = side.getByRole('link', { name: 'Fiori launchpad (opens in a new tab)' });
  check(await fiori.getAttribute('href') === 'https://fiori.example.com/launchpad' && await fiori.getAttribute('target') === '_blank' && (await fiori.getAttribute('rel')).includes('noopener'), 'link gets https:// and opens in a new tab');
  check(await side.getByRole('link', { name: 'Basis team (opens in a new tab)' }).getAttribute('href') === 'mailto:basis@example.com', 'an email address becomes a mail link');
  await d.reload();
  check(await seen(side.getByRole('link', { name: 'Fiori launchpad (opens in a new tab)' })), 'group and its open state stay after reload');
  await d.screenshot({ path: path.join(OUT, 'm10-linkgroup.png') });
  await side.getByRole('button', { name: 'Edit SAP systems' }).click();
  await sheet.getByRole('button', { name: 'Remove link 2' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(!(await side.getByRole('link', { name: /Basis team/ }).count()), 'removing a link');
  // favourite: the star puts the link at the top of the panel (and survives a reload: it is saved)
  await side.getByRole('button', { name: 'Add Fiori launchpad to favourites' }).click();
  await side.getByRole('button', { name: 'Remove Fiori launchpad from favourites' }).first().waitFor();
  await side.getByRole('button', { name: /^SAP systems/ }).click(); // fold the group
  const favTop = side.getByRole('link', { name: 'Fiori launchpad (opens in a new tab)' });
  check(await favTop.count() === 1, 'a favourite link shows at the top of the side panel even with its group folded');
  const ys = await Promise.all([favTop.boundingBox(), side.getByRole('button', { name: /^PEOPLE/i }).boundingBox()]);
  check(ys[0].y < ys[1].y, 'favourites sit above the groups');
  await d.reload();
  check(await seen(side.getByRole('link', { name: 'Fiori launchpad (opens in a new tab)' })), 'favourite kept after reload');
  await side.getByRole('button', { name: 'Remove Fiori launchpad from favourites' }).click();
  await d.waitForTimeout(200);
  check(!(await side.getByRole('link', { name: 'Fiori launchpad (opens in a new tab)' }).count()), 'unstarring takes it off the top');
  await side.getByRole('button', { name: /^SAP systems/ }).click(); // reopen for what follows
  // member links
  await d.evaluate(() => { location.hash = '#/team'; });
  await d.locator('main .name').filter({ hasText: /Test Member B$/ }).first().click();
  const ul = d.locator('section.card').filter({ has: d.getByRole('heading', { name: 'Useful links' }) });
  await ul.getByRole('button', { name: 'Add link' }).click();
  await sheet.getByLabel('Name of link 1').fill('Project wiki');
  await sheet.getByLabel('Address of link 1').fill('https://wiki.example.com/client-run');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.waitFor({ state: 'detached' });
  check(await ul.getByRole('link', { name: 'Project wiki (opens in a new tab)' }).getAttribute('href') === 'https://wiki.example.com/client-run', 'member profile: useful link added');
  await ul.getByRole('button', { name: 'Mark Project wiki as favourite' }).click();
  await ul.getByRole('button', { name: 'Remove Project wiki from favourites' }).waitFor();
  await d.evaluate(() => { location.hash = '#/one-on-one'; });
  await d.getByRole('link', { name: /Test Member B/ }).first().click();
  await d.getByRole('heading', { name: /^1:1 with / }).waitFor();
  const favs = d.getByRole('navigation', { name: 'Favourite links' });
  check(await favs.getByRole('link', { name: 'Project wiki (opens in a new tab)' }).getAttribute('href') === 'https://wiki.example.com/client-run', 'favourite link shows at the top of the 1:1');
  await d.screenshot({ path: path.join(OUT, 'm10-favlinks.png'), clip: { x: 236, y: 0, width: 1130, height: 260 } });
  await d.getByRole('button', { name: 'Discard' }).click();
  await d.getByRole('button', { name: 'Discard' }).last().click();
  await d.waitForURL(/#\/one-on-one$/);
  await side.getByRole('button', { name: 'Edit SAP systems' }).click();
  await sheet.getByRole('button', { name: 'Delete group' }).click();
  await d.getByRole('button', { name: 'Delete' }).last().click();
  await d.getByText('Deleted SAP systems').waitFor();
  check(!(await side.getByRole('button', { name: /^SAP systems/ }).count()), 'deleting the group');

  // ---------- member edit: full page with a field search and section jumps
  await d.evaluate(() => { location.hash = '#/team'; });
  await d.locator('main .name').filter({ hasText: /Test Member C$/ }).first().click();
  await d.getByRole('link', { name: 'Edit', exact: true }).click();
  await d.getByRole('heading', { name: 'Edit Test Member C' }).waitFor();
  check(await d.locator('nav.side').isVisible(), 'edit page keeps the left panel');
  check(await d.locator('.edit-grid > section').count() === 7, 'all 7 sections on the page');
  const find = d.getByLabel('Find a field');
  await find.fill('birth');
  check(await d.locator('.edit-grid > section').count() === 1 && await seen(d.getByLabel('Birthday: month')) && !(await d.getByLabel('Full name').count()), 'search "birth" shows only the birthday field');
  await find.fill('wfh');
  check(await seen(d.getByRole('group', { name: 'Usual work-from-home days' })), 'search "wfh" finds the work-from-home days');
  await find.fill('zzz');
  check(await seen(d.getByText('No field matches “zzz”.')), 'no match says so');
  await find.press('Escape');
  check(await d.locator('.edit-grid > section').count() === 7, 'Escape clears the search');
  await d.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Useful links' }).click();
  await d.getByLabel('Name of link 1').fill('Timesheet');
  await d.getByLabel('Address of link 1').fill('timesheet.example.com');
  await d.getByLabel('Role / designation').fill('Consultant');
  await d.screenshot({ path: path.join(OUT, 'm10-member-edit.png') });
  await d.getByRole('button', { name: 'Cancel' }).click();
  check(await seen(d.getByRole('heading', { name: 'Leave without saving?' })), 'cancel with changes asks first');
  await d.getByRole('button', { name: 'Cancel' }).last().click();
  await d.getByLabel('Role / designation').press('Control+s');
  await d.waitForURL(/#\/member\/[0-9A-Z]+$/);
  check(await seen(d.getByText('Consultant')) && await seen(d.getByRole('link', { name: 'Timesheet (opens in a new tab)' })), 'Ctrl+S saves fields and links, back on the profile');

  // ---------- card grids: no holes (a card sits right under the one above it in its column)
  await d.evaluate(() => { location.hash = '#/today'; });
  await d.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ }).waitFor();
  await d.waitForTimeout(300);
  const gaps = await d.evaluate(() => [...document.querySelectorAll('.grid2')].flatMap(g => {
    const cs = [...g.children].map(c => c.getBoundingClientRect()).filter(r => r.height > 0);
    return cs.map(a => { const below = cs.filter(x => Math.abs(x.left - a.left) < 5 && x.top > a.top).sort((p, q) => p.top - q.top)[0]; return below ? Math.round(below.top - a.bottom) : null; }).filter(x => x !== null);
  }));
  check(gaps.length > 0 && gaps.every(g => g >= 12 && g <= 24), `Today: even gaps between cards (${gaps.join(', ')} px)`);

  // ---------- work from home: usual days, a swap for one week, temporary WFH, in the office instead
  await d.evaluate(() => { location.hash = '#/team'; });
  await d.locator('main .name').filter({ hasText: /Test Member A$/ }).first().click();
  await d.getByRole('link', { name: 'Edit', exact: true }).click();
  await d.getByRole('group', { name: 'Usual work-from-home days' }).getByRole('button', { name: 'Thu' }).click();
  await d.getByRole('button', { name: 'Save', exact: true }).click();
  await d.waitForURL(/#\/member\/[0-9A-Z]+$/);
  check(await seen(d.getByText(/Work from home:.*Thu/)), 'profile shows the usual WFH day');
  await d.evaluate(() => { location.hash = '#/leave'; });
  const wfh = d.locator('section[aria-label="Work from home"]');
  await wfh.waitFor();
  check(await wfh.getByRole('button', { name: /Test Member A from home .*18 Feb 2027 \(usual day\)/ }).count() === 1, 'week view: A from home on Thursday');
  // swap next week's Thursday for Tuesday
  await wfh.getByRole('button', { name: 'Change WFH' }).click();
  await sheet.getByLabel('Who').selectOption({ label: 'Test Member A' });
  await sheet.getByLabel('Instead of (usual WFH day)').fill('2027-02-25');
  await sheet.getByLabel('Work from home on').fill('2027-02-23');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Swapped the WFH day').waitFor();
  await wfh.getByRole('button', { name: 'Next week' }).click();
  check(await wfh.getByRole('button', { name: /Test Member A from home .*23 Feb 2027 \(swapped\)/ }).count() === 1 && await wfh.getByRole('button', { name: /Test Member A in the office .*25 Feb 2027 instead/ }).count() === 1, 'next week: Tue from home (swapped), Thu in the office');
  await wfh.getByRole('button', { name: 'Next week' }).click();
  check(await wfh.getByRole('button', { name: /Test Member A from home .*4 Mar 2027 \(usual day\)/ }).count() === 1, 'the week after: back to Thursday');
  // a swap across weeks is refused
  await wfh.getByRole('button', { name: 'Change WFH' }).click();
  await sheet.getByLabel('Who').selectOption({ label: 'Test Member A' });
  await sheet.getByLabel('Instead of (usual WFH day)').fill('2027-02-18');
  await sheet.getByLabel('Work from home on').fill('2027-02-23');
  await sheet.getByRole('button', { name: 'Save' }).click();
  check(await seen(sheet.getByText('A swap stays in the same week')), 'a swap must stay in its week');
  // temporary WFH for B instead
  await sheet.getByLabel('Who').selectOption({ label: 'Test Member B' });
  await sheet.getByRole('radio', { name: 'Temporary' }).click();
  await sheet.getByLabel('From').fill('2027-02-17');
  await sheet.getByLabel('To').fill('2027-02-19');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await d.getByText('Temporary WFH saved').waitFor();
  await wfh.getByRole('button', { name: 'This week' }).click();
  check(await wfh.getByRole('button', { name: /Test Member B from home .*\(temporary\)/ }).count() === 3, 'B from home Wed–Fri (temporary)');
  check(await seen(wfh.getByText(/From home today: .*Test \(temporary\)/)), 'today line: B from home (temporary)');
  check(await seen(d.locator('table.cal .lv.wfh')), 'team calendar marks WFH days with W');
  // the swap is listed and can be removed (both halves)
  await wfh.locator('.list .row').filter({ hasText: 'swap:' }).click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await d.getByText('WFH change removed').waitFor();
  check(!(await wfh.locator('.list .row').filter({ hasText: 'swap:' }).count()), 'deleting a swap removes it');
  await d.screenshot({ path: path.join(OUT, 'm10-wfh.png'), fullPage: true });

  // ---------- phone
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.clock.setFixedTime(NOW);
  const perrs = watchErrors(p, 'phone');
  await setup(p);
  await realPlan(p);
  await p.evaluate(() => { location.hash = '#/allocation/scenarios/new'; });
  await p.locator('.sheet').getByLabel('Name').fill('Phone what-if');
  await p.locator('.sheet').getByRole('button', { name: 'Save' }).click();
  await p.getByRole('heading', { name: 'Phone what-if', level: 1 }).waitFor();
  await p.getByRole('button', { name: 'Take away Test on Client Run' }).first().click();
  await p.getByText('Taken away in the scenario').waitFor();
  check(await noSideScroll(p), 'phone: scenario page without sideways scroll (week table scrolls inside its card)');
  await p.screenshot({ path: path.join(OUT, 'm10-phone-scenario.png'), fullPage: true });

  const all = [...errs, ...perrs];
  check(all.length === 0, `no console errors${all.length ? ': ' + all.join(' | ') : ''}`);
  await browser.close();
  if (failed) { console.error('M10 checks failed'); process.exit(1); }
  console.log('  all M10 checks passed');
})().catch(e => { console.error(e); process.exit(1); });
