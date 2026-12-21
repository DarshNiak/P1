# Team Compass (working title)

A private team-lead cockpit for phone and PC: 1:1s, wins, open points, goals, skills and learning,
Smartsheet allocation vs actual workload, leave and holiday coverage, timesheet compliance, project pipeline,
weekly/monthly one-page reports for leadership, an AI exchange by file, and a Lead Coach to grow as a lead.

The full design is in [`docs/PRD.md`](docs/PRD.md).

## Status
**M0 (skeleton & masters) built, v0.1.0.** First-run setup with no dummy data (you, work week, holidays, team),
members (and your own profile), stakeholders, holiday calendars (paste a list or import `.ics`), Focus ⇄ Full switch,
undo for every change, full export / import (plain or encrypted with a passphrase), daily local snapshots,
installable PWA that opens offline. Everything is stored on the device (IndexedDB); cloud sync arrives in M2.
Next: M1 (1:1 mode, wins, open points, Today nudges, Lead Coach core).

## Use
- **Phone:** open the site, then Share → Add to Home Screen (iPhone) or menu → Install (Android).
  It opens full screen and the browser keeps your data.
- **PC:** open the site; `D` switches Focus/Full, `Ctrl+Z` undoes the last change.
- **Move data between devices** (until cloud sync): Settings → Export everything, then Import a backup on the other device.

## Develop
```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (vitest)
npm run e2e        # build + browser smoke test on phone and desktop sizes (needs Playwright on the machine)
npm run build      # production build into dist/
```
Code map: `src/core` (records, commands + undo, storage, crypto, backups), `src/modules/<feature>` (one folder per
feature, registered in `src/modules/index.ts`), `src/ui` (components), `src/app` (shell, setup, router).

## Deploy
Same as Rooftop Acres and AOE: pushing to `main` runs `.github/workflows/deploy.yml`, which tests and builds the app
and publishes `dist/` to the `gh-pages` branch. Turn Pages on once in **Settings → Pages**: *Deploy from a branch*,
branch `gh-pages`, folder `/ (root)`. GitHub Pages on a private repository needs a paid GitHub plan; on a free plan
the repository must be public (only code is in it; team data never is).
