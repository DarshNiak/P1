// Load test (not in the default run): a team of 20 with 5 years of history, imported from a backup, then the
// main pages timed. Run: node tests/e2e/run.cjs --only=bench [--no-build]   (SCALE=2 doubles the history)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { setup } = require('./smoke.cjs');

const URL = process.env.URL;
const OUT = process.argv[2] || 'test-results';
const SCALE = Number(process.env.SCALE || 1);
fs.mkdirSync(OUT, { recursive: true });
const NOW = new Date('2026-12-22T10:00:00');

let seq = 0;
const id = () => 'B' + String(++seq).padStart(12, '0');
const day = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return day(d); };
const pick = (a, i) => a[i % a.length];
const lorem = (n) => 'Discussed progress on the CAP service, blockers with the OData mapping, next steps for the BTP deployment and learning plan. '.repeat(n).slice(0, n * 60);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(NOW);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await setup(p);
  await p.goto(URL + '#/settings');
  await p.getByRole('button', { name: 'Export everything' }).click();
  await p.getByRole('radio', { name: 'Plain file' }).click();
  await p.getByRole('button', { name: 'Create backup' }).click();
  await p.getByText('Backup ready').waitFor();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download' }).click()]);
  const basePath = path.join(OUT, 'bench-base.json');
  await dl.saveAs(basePath);
  const file = JSON.parse(fs.readFileSync(basePath, 'utf8'));

  const tmpl = file.records.find(r => r.type === 'member' && !r.isMe);
  const stamp = { createdAt: '2022-01-03T09:00:00.000Z', updatedAt: '2022-01-03T09:00:00.000Z', rev: 1, dev: tmpl.dev };
  const recs = [...file.records];
  const members = file.records.filter(r => r.type === 'member' && !r.isMe).map(r => r.id);
  for (let i = members.length; i < 20; i++) {
    const m = { ...tmpl, ...stamp, id: id(), name: `Bench Person ${i + 1}`, shortName: `BP${i + 1}`, aliases: [] };
    recs.push(m); members.push(m.id);
  }
  const projects = Array.from({ length: 40 }, (_, i) => ({ ...stamp, id: id(), type: 'project', name: `Project ${i + 1}`, kind: i % 5 ? 'billable' : 'internal', status: i < 30 ? 'closed' : 'active', aliases: [] }));
  recs.push(...projects);
  const start = '2022-01-03', end = day(NOW);
  const weeks = Math.floor((Date.parse(end) - Date.parse(start)) / (7 * 864e5)) * SCALE;
  const at = (w) => addDays(start, Math.floor(w / SCALE) * 7);
  members.forEach((mid, mi) => {
    for (let w = 0; w < weeks; w++) {
      const date = addDays(at(w), mi % 5);
      if (w % 2 === 0) recs.push({ ...stamp, id: id(), type: 'oneOnOne', withMemberId: mid, date, status: 'done', minutes: 30, pulse: { mood: 1 + (w % 5), workload: 3, stress: 2 }, notes: lorem(8) });
      recs.push({ ...stamp, id: id(), type: 'note', memberIds: [mid], date, text: lorem(3), forOneOnOne: false });
      if (w % 5 === 0) recs.push({ ...stamp, id: id(), type: 'win', memberIds: [mid], date, title: `Delivered piece ${w}`, size: pick(['small', 'medium', 'big'], w), category: 'other' });
      if (w % 3 === 0) recs.push({ ...stamp, id: id(), type: 'openPoint', title: `Follow up ${w}`, owner: { kind: 'member', id: mid }, audience: 'team', memberIds: [mid], status: w < weeks - 8 ? 'done' : 'open', priority: 'normal', source: 'oneOnOne', closedAt: w < weeks - 8 ? date : undefined });
      recs.push({ ...stamp, id: id(), type: 'timesheetCheck', memberId: mid, due: addDays(at(w), 4), kinds: ['weekly'], status: w % 17 ? 'submitted' : 'late', checkedAt: date + 'T10:00:00.000Z' });
      if (w % 6 === 0) recs.push({ ...stamp, id: id(), type: 'leave', memberId: mid, kind: 'planned', start: addDays(at(w), 7), end: addDays(at(w), 9), status: 'taken' });
    }
    for (let k = 0; k < 10 * SCALE; k++) {
      const s = addDays(start, Math.floor(k * 182 / SCALE));
      recs.push({ ...stamp, id: id(), type: 'allocation', memberId: mid, projectId: projects[(mi + k) % 40].id, start: s, end: addDays(s, Math.floor(180 / SCALE)), percent: 100, layer: 'manual', confidence: 'confirmed' });
    }
  });
  const sorted = recs.sort((a, b) => a.id.localeCompare(b.id));
  const counts = {};
  for (const r of sorted) counts[r.type] = (counts[r.type] || 0) + 1;
  const big = { ...file, counts, records: sorted, checksum: crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex') };
  const bigPath = path.join(OUT, 'bench-big.json');
  fs.writeFileSync(bigPath, JSON.stringify(big));
  console.log(`  records: ${sorted.length} (${JSON.stringify(counts)}), file ${(fs.statSync(bigPath).size / 1e6).toFixed(1)} MB`);

  // import (merge)
  await p.goto(URL + '#/settings');
  let t = Date.now();
  await p.getByRole('button', { name: 'Import a backup' }).click();
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Choose backup file' }).click()]);
  await fc.setFiles(bigPath);
  await p.getByRole('button', { name: 'Import', exact: true }).click({ timeout: 120000 });
  await p.locator('.sheet').waitFor({ state: 'detached', timeout: 300000 });
  console.log(`  import: ${((Date.now() - t) / 1000).toFixed(1)} s`);

  const time = async (label, hash, ready) => {
    const t0 = Date.now();
    await p.evaluate(h => { location.hash = h; }, hash);
    await ready().waitFor({ timeout: 120000 });
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))));
    console.log(`  ${label}: ${Date.now() - t0} ms`);
  };
  if (process.env.THROTTLE) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) }); console.log(`  CPU slowed ${process.env.THROTTLE}x`); }
  // cold start: reload loads everything from IndexedDB
  t = Date.now();
  if (process.env.PROFILE) {
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.start');
    await p.goto(URL + '#/today'); await p.reload();
    await p.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor({ timeout: 120000 });
    await p.evaluate(h => { location.hash = h; }, process.env.PROFILE_PAGE || '#/today');
    await p.waitForTimeout(Number(process.env.PROFILE));
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map();
    const byId = new Map(profile.nodes.map(n => [n.id, n]));
    const dt = profile.timeDeltas; const samples = profile.samples;
    for (let i = 0; i < samples.length; i++) { const n = byId.get(samples[i]); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); }
    console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `    ${(v / 1000).toFixed(0)} ms  ${k}`).join('\n'));
    await p.screenshot({ path: path.join(OUT, 'bench-reload.png') });
    process.exit(0);
  }
  await p.goto(URL + '#/today'); await p.reload();
  await p.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor({ timeout: 120000 });
  console.log(`  reload to Today: ${Date.now() - t} ms`);
  await time('Team', '#/team', () => p.getByRole('heading', { name: 'Team', exact: true }));
  await time('Allocation', '#/allocation', () => p.getByRole('heading', { name: 'Allocation', level: 1 }));
  await time('Leave', '#/leave', () => p.getByRole('heading', { name: 'Leave & coverage' }));
  await time('Member profile', `#/member/${members[0]}`, () => p.locator('main h1').first());
  await time('Wins', '#/wins', () => p.locator('main h1').first());
  await time('Points', '#/points', () => p.locator('main h1').first());
  await time('Reports', '#/reports', () => p.locator('main h1').first());
  await time('Path ahead', '#/plan', () => p.locator('main h1').first());
  await time('1:1 list', '#/one-on-one', () => p.locator('main h1').first());
  await time('Timesheets', '#/timesheets', () => p.locator('main h1').first());
  await time('Lead', '#/lead', () => p.locator('main h1').first());
  await time('Today again', '#/today', () => p.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }));
  // a single change: how long until the UI is back
  t = Date.now();
  await p.evaluate(() => { location.hash = '#/wins'; });
  await p.locator('main h1').first().waitFor();
  // search
  t = Date.now();
  await p.evaluate(() => { location.hash = '#/search'; });
  await p.locator('main input').first().fill('OData');
  await p.waitForTimeout(50);
  await p.locator('main').getByText(/result|OData/).first().waitFor({ timeout: 60000 }).catch(() => {});
  console.log(`  search "OData": ${Date.now() - t} ms`);
  // export
  await p.goto(URL + '#/settings');
  t = Date.now();
  await p.getByRole('button', { name: 'Export everything' }).click();
  await p.getByRole('button', { name: 'Create backup' }).click();
  await p.locator('.sheet').getByLabel(/Passphrase/).first().waitFor({ timeout: 2000 }).catch(() => {});
  const used = await p.evaluate(async () => (await navigator.storage.estimate()).usage);
  console.log(`  storage used on device: ${(used / 1e6).toFixed(0)} MB`);
  const heap = await p.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : 0);
  console.log(`  JS heap: ${(heap / 1e6).toFixed(0)} MB`);
  if (errors.length) console.log('  errors:', errors.join(' | '));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
