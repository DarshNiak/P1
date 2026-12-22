# Team Compass (working title)

A private team-lead cockpit for phone and PC: 1:1s, wins, open points, goals, skills and learning,
Smartsheet allocation vs actual workload, leave and holiday coverage, timesheet compliance, project pipeline,
weekly/monthly one-page reports for leadership, an AI exchange by file, and a Lead Coach to grow as a lead.

The full design is in [`docs/PRD.md`](docs/PRD.md).

## Status
**M0 (skeleton & masters) built, v0.1.0.** First-run setup with no dummy data (you, work week, holidays, team),
members (and your own profile), stakeholders, holiday calendars (paste a list or import `.ics`), Focus ⇄ Full switch,
undo for every change, full export / import (plain or encrypted with a passphrase), daily local snapshots,
installable PWA that opens offline. Everything is stored on the device (IndexedDB).

**M2 (cloud sync & security) built, v0.2.0.** Optional sync between your devices through your own free Firebase
project, **end-to-end encrypted** (the cloud stores only ciphertext), offline-first with an outbox, conflict review,
status icon in the top bar, printable recovery sheet, and an app lock PIN. It switches on once
`src/firebase-config.ts` is filled in (see *Cloud sync set-up* below).

**Face ID unlock (iPhone and iPad), v0.6.2.** With a PIN set, Settings → Sync & security → App lock → *Use Face ID*.
It uses a passkey on the device (WebAuthn, user verification required): the app checks the signature locally against
the key saved when Face ID was turned on. Like the PIN it is a privacy screen, not encryption; the PIN always works as
the fallback. Other devices keep the PIN only.

**M1 (daily driver: 1:1s + Lead Coach core) built, v0.3.0.** 1:1 mode (start or resume from the 1:1 tab, a
profile or Today: timer, carried-over points to tick off, notes parked for the 1:1, pulse, a question prompt,
"ask about" their hobbies and goals, +Point/+Win/+Note, notes that save themselves, Finish with the next date
and a follow-up message to copy), wins (thank-them / team shout-out text, Friday win check), open points
(Manager · Team · My promises · All, ageing flags, copy as agenda), quick capture (＋ button on the phone, `N` on a
PC), search (`/`), member profile with 1:1 history, wins, points and notes, **Today** with nudges (snooze or
dismiss, shared across devices) and what is coming up, and **Lead**: weekly habits score, mindset card of the
week, 5-minute weekly reflection, playbook cards and a manager 1:1 prep pack to copy.

**M3 (allocation & workload) built, v0.4.0.** Import your Smartsheet allocation as `.xlsx`, `.csv` or pasted cells
(columns guessed and remembered, names matched or mapped once, a preview of what changes, undo from Import history);
an allocation grid by week with bench, partial, full and over bands, this week's utilization, bench and roll-offs;
per member: weeks, allocations, *my plan* (hatched, never counted, one tap to ask your manager) and allocated vs
worked hours, which the 1:1 pulse fills in; projects; nudges for overload, roll-offs, bench, a stale import and a
gap between allocated and worked hours. Allocations are date ranges, so an import only replaces the period the file covers.
**Manual entry (v0.5.2).** Allocation → *Enter by hand*: one card per person with what they are on now, *+4 wk* to extend, *End* to stop it today, and *Add* for one or several people at once. Tapping an empty grid cell also adds an allocation from that week. Import stays as it was.

**M4 (leave, coverage & timesheets) built, v0.5.0.** Leave with half days and a warning when it would drop
coverage below your rule (who else is out); a team calendar (month grid on a PC, two-week list on the phone) with
the share of the team at work each day; peak periods on the holiday calendar and bridge days found automatically,
planned 4 weeks ahead with who is on duty; leave lowers capacity in the allocation numbers; timesheet due dates
(every Friday and month end, moved before holidays), a checklist per date with friendly reminder texts to copy,
compliance and on-time streaks; calendar reminders as an `.ics` file for Outlook or the phone; nudges for a break
after 90 days, coverage plans and timesheets due.

**M5 (goals, skills & learning) built, v0.6.0.** Goals with 1–4 key results (a goal cannot start without one),
a guided builder with SMART hints and templates, key results typed in at check-ins or read from the data (learning
hours, a skill level, a certification passed, items done, wins), progress against the time gone (on track, at risk,
off track), check-ins from the goal or the 1:1. Your own skill list (the SAP starter list is one tap, never automatic),
levels 0–4 with a target and date, a matrix on a PC and one person at a time on the phone, gaps. Learning items and
paths (three templates: ABAP → ABAP Cloud & CAP, new to SAP → CAP, the lead), hours logged from the page, quick
capture or the 1:1, pace over 4 weeks, ETA, stalled learning, certifications, a weekly target (higher on bench).
Nudges: goal off track, learning stalled, no active goal.

**M6 (pipeline & staffing) built, v0.7.0.** Pipeline of opportunities (status, probability that follows the status,
expected start and duration, who told you, needed roles with skills, level and head count, candidates, a dated log of
what you learned, next follow-up). The manager log ("what did I learn about upcoming work?", also in quick capture as
*Pipeline news*) adds a line to an opportunity or creates one, and can add a point for your manager. Each role ranks
your people by skill fit (§11.11) and availability (at most 50 % allocated in the start weeks), shows skill gaps and
plans learning for them in one tap. A readiness score per person (0–100, the §11.10 checklist; skills, a learning path
at 50 %+, a certification and a recent manager point tick themselves) on the profile and in the 1:1. The bench board
shows who is on the bench, for how long, their readiness, what is missing and matching opportunities, with *Ask my
manager* (a concrete manager point; the person becomes a candidate). Demand vs supply shows which skills open
opportunities need against people at level 3+. Nudges: raise bench staffing (R03), opportunity without a candidate
(R11), skill in demand with few people ready (R13). The manager prep pack lists staffing asks and pipeline questions.

**M7 (reports) built, v0.8.0.** Weekly report (week number and dates, prepared by) and monthly report, generated from
your data: four number tiles (billable utilization, on bench with the longest bench, timesheets on time, wins; the
monthly one with the change vs last month and a 6-month line), staffing per person (projects, allocation, on project /
partial / bench with weeks and readiness), learning, goals progress, pipeline, leave and coverage next month. You add
the story: a headline and at most 3 highlights, risks, asks and focus lines, started from wins marked for the report,
open points ticked "Show under Risks & asks in the report" (manager points become asks), computed risks (coverage,
overload, roll-offs, opportunities without a candidate) and your nudges. Save as draft, or as final to freeze numbers
and text; mark as sent. Print / Save as PDF fits one A4 page; *Copy for email* pastes formatted into Outlook or Gmail
(plain text as fallback); *Share* on the phone. Workload only as load bands if you tick it; stress scores and personal
notes are never in a report. Year in review per person for any dates (wins, goals, skills grown, learning,
certifications, projects), from the profile. Nudge: report due Friday 16:00 / last working day (R17).

**M8 (AI Exchange & path ahead) built, v0.9.0.** *Path ahead*: the year plan with team objectives whose key results
are read from your data (bench, billable utilization, people at level 3+ in a skill, wins per person per month,
certified people, timesheets on time, overloaded weeks, weekly reports sent, learning hours, or typed in), with a
monthly trend; the 2027 set from the PRD loads with one tap and is yours to edit. The roadmap shows Q1–Q4 per person
(learning-path ETAs, certification dates, goal due dates, possible project starts by probability, roll-offs; one person
at a time on the phone). Forecasts without AI: bench and free hours for 12 weeks (confirmed and counting tentative
work), expected staffing from the pipeline, learning-path finish dates and goal finish at the current pace.
*AI Exchange*: export a pack for an AI assistant such as Claude (purpose, who, horizon; names replaced by codes and
clients left out by default, free text off by default), copy the prompt, then import the AI's answer as a file or
pasted text. The answer is checked (format, version, which export it belongs to, allowed kinds, known people, skills,
goals and opportunities), codes are turned back into names, and each suggestion waits in the AI Inbox: Accept, Edit &
accept, Dismiss, keep all tips and reminders, and undo everything kept from one answer. Accepted suggestions become
normal goals, learning items and paths, skill targets, open points, reminders on Today, candidates, check-ins or
draft-report text. AI forecasts appear next to the computed ones and coaching tips on the Lead page, labelled
"AI suggestion" with the date. History of exports and imports.

**M9 (team & polish) built: release 1.0.0.** *People*: a shared birthday or work anniversary in the next 7 days is
on Today with how the person likes to be recognised (R15); in a 1:1, "Ask about" takes a one-line update on a personal
goal, shown on the profile (never a metric). *Events*: plan or log team events (team building, knowledge share,
celebration, offsite) with who joined, what worked and how the team liked it (1–5, summed up per kind); a knowledge-share
rota that proposes the next presenter and a topic from what they are learning; buddy pairs suggested from the tracks
(an SAP-experienced buddy for each new-to-SAP member, a nudge after a quarter), sessions logged as learning; an ideas list
with cost and effort; "Plan a small team activity" after 30 days without an event (R14). *Lead*: a monthly
self-assessment on the eight competencies with a radar chart (now against the first of the year) and a tip for the
weakest one, feeding the O7 key result; delegation: on a point you own, "Could someone in the team do this?" lists people
with a matching skill and room first, and a delegated point keeps its level (1 = do as I say … 5 = fully own it); the
first-90-days checklist on the Lead page ticks itself where the data shows it. *Polish*: readable export in Settings
(an Excel workbook with one sheet per table, or one table as CSV; names instead of ids, private points left out);
command palette (Ctrl/⌘+K: pages, actions, people and anything found by search); shortcuts (G then a letter to go to a
page, ? for the list); an accessibility pass (automated axe check of 24 pages in light, dark and phone, contrast raised);
a performance pass (the spreadsheet import and the Excel writer load on first use, team data is worked out once per change).

**M10 (scenarios & smarter sync), v1.1.0.** *Scenarios*: Allocation → Scenarios. Start a "what if" from today's
plan ("If C takes over in March"), add assignments, change or take away existing ones, and compare with the real plan
over 12 weeks: billable utilization, allocation, bench and overload per week, per person and week by week. Nothing
real changes until *Apply to plan* (undoable); scenario assignments never count anywhere else. *Smarter sync*: when
the same item was changed on two devices, changes to different fields (even inside lists such as tags or goal key
results) are merged by themselves; only the same field changed on both sides goes to *To review*, which now names it.


**Future (not built yet, see PRD §16.1):** Smartsheet API through a small proxy (needs company OK for an API token),
calendar sync and OneDrive / Google Drive backups (need a Microsoft / Google sign-in), sharing a read-only report or
member self-check-ins, and archiving old years once the data passes ~10 years.

## Use
- **Phone:** open the site, then Share → Add to Home Screen (iPhone) or menu → Install (Android).
  It opens full screen and the browser keeps your data.
- **PC:** open the site; `D` switches Focus/Full, `N` quick capture, `/` search, `Ctrl+Z` undoes the last change.
- **Sync between devices:** on the first device Settings → Sync & security → Turn on sync (email + a master
  passphrase of 12+ characters), print the recovery sheet. On every other device choose **Sync from my cloud** on
  the welcome screen. Without sync: Settings → Export everything, then Import a backup on the other device.

## Develop
```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (vitest)
npm run e2e        # build + browser tests (M0 smoke, M1 1:1 flow) on phone and desktop (needs Playwright on the machine)
npm run test:emulator   # sync tests against the real Firebase emulators (start them first, see below)
npm run e2e:sync        # browser sync test: PC + phone against the emulators
npm run build      # production build into dist/
```
Firebase emulators (need Java 21+): `npx firebase-tools@15 emulators:start --only auth,firestore --project demo-tc`
(uses `firebase.json` and `firestore.rules`).

Code map: `src/core` (records, commands + undo, storage, crypto, backups, `sync/` cloud client and engine), `src/modules/<feature>` (one folder per
feature, registered in `src/modules/index.ts`), `src/ui` (components), `src/app` (shell, setup, router).

## Deploy
Same as Rooftop Acres and AOE: pushing to `main` runs `.github/workflows/deploy.yml`, which tests and builds the app
and publishes `dist/` to the `gh-pages` branch. Turn Pages on once in **Settings → Pages**: *Deploy from a branch*,
branch `gh-pages`, folder `/ (root)`. GitHub Pages on a private repository needs a paid GitHub plan; on a free plan
the repository must be public (only code is in it; team data never is).

## Cloud sync set-up (once, about 10 minutes)
1. <https://console.firebase.google.com> → **Add project** (e.g. `team-compass`), Google Analytics off. It stays on
   the free **Spark** plan.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable** (leave "passwordless" off).
3. **Build → Firestore Database → Create database**, *production mode*, the region nearest to you (cannot be changed later).
4. **Firestore → Rules**: paste [`firestore.rules`](firestore.rules) → **Publish**.
5. **Project settings → General → Your apps → Web (`</>`)**, any nickname, no hosting. Copy `apiKey` and `projectId`
   into `src/firebase-config.ts` (they are public by design; the rules and the encryption protect the data). Deploy.
6. In the app: Settings → Sync & security → Turn on sync. Then, so nobody else can create accounts in your project:
   **Authentication → Settings → User actions → untick "Enable create (sign-up)"**. Your other devices *sign in*,
   which still works.

What the cloud sees: per record an encrypted blob, a revision number, a device id and a server time. Names, notes,
record types: nothing readable. The passphrase never leaves your devices; forget it and the cloud copy is unreadable
(your devices and backup files still have the data).
