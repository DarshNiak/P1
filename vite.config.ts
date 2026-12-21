import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// version.json beside the page: the app checks it to offer "a new version is ready" (src/app/update.ts)
const VERSION = /VERSION = '([^']+)'/.exec(readFileSync('src/config.ts', 'utf8'))![1];
const versionFile: Plugin = {
  name: 'version-json',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION }) }); },
};

// Content Security Policy for the built site only (the dev server needs its own websocket and inline helpers).
// connect-src allows only the three Firebase endpoints sync uses (plus the local emulators in test builds).
const FIREBASE = 'https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com';
const EMULATORS = process.env.VITE_EMULATOR ? ' http://127.0.0.1:9099 http://127.0.0.1:8080' : '';
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  `connect-src 'self' ${FIREBASE}${EMULATORS}`, "manifest-src 'self'", "worker-src 'self'", "base-uri 'self'", "form-action 'none'", "object-src 'none'",
].join('; ');
const csp: Plugin = {
  name: 'csp', apply: 'build',
  transformIndexHtml: html => html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}">`),
};

// base './' so the build works from any GitHub Pages sub-path (https://<user>.github.io/<repo>/)
export default defineConfig({
  base: './',
  plugins: [versionFile, csp],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2020' },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
} as any);
