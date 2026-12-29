// npm run e2e → build, serve dist/ on a local port, run the browser tests (smoke = M0, m1 = 1:1s, wins, points,
// lead), phone + desktop. Pass --no-build to reuse dist/, --only=m1 to run one script. Pass --sync for the cloud sync test: it builds against the local Firebase
// emulators (start them first: npx firebase emulators:start --only auth,firestore --project demo-tc). Uses the Playwright that is installed on the machine (require('playwright')).
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const sync = process.argv.includes('--sync');
if (!process.argv.includes('--no-build')) {
  const env = sync ? { ...process.env, VITE_EMULATOR: '1' } : process.env;
  const b = spawnSync('npx', ['vite', 'build', '--logLevel', 'warn', ...(sync ? ['--outDir', 'dist-emulator'] : [])], { cwd: root, stdio: 'inherit', env });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
const dist = path.join(root, sync ? 'dist-emulator' : 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let f = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(dist)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(data);
  });
});
server.listen(0, '127.0.0.1', () => {
  const env = { ...process.env, URL: `http://127.0.0.1:${server.address().port}/` };
  const only = process.argv.find(a => a.startsWith('--only='))?.slice(7);
  const scripts = sync ? ['sync'] : only ? [only] : ['smoke', 'm1', 'm3', 'manual', 'm4', 'm5', 'lock', 'faceid', 'm6', 'm7', 'm8', 'm9', 'm10', 'assistant', 'library', 'missed', 'a11y'];
  const next = code => {
    const s = scripts.shift();
    if (code !== 0 || !s) { server.close(); process.exit(code ?? 1); }
    spawn('node', [path.join(__dirname, s + '.cjs'), path.join(root, 'test-results')], { cwd: root, stdio: 'inherit', env }).on('exit', next);
  };
  next(0);
});
