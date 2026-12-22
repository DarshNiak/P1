# Team Compass — Product Requirements Document (PRD)

> **Working title:** *Team Compass*. Rename freely: the name lives only in `src/config.ts` (`APP_NAME`) and `public/manifest.webmanifest`.
> **One-line pitch:** A private, phone-and-PC team-lead cockpit that helps one lead get every team member onto a project, make each person's growth visible and measurable, and grow into a good lead, with 1:1s, allocation, workload, leave, learning, goals, open points and leadership reports in one place.
> **Owner / only user:** the team lead (an ABAP developer moving to SAP BTP CAP, leading a team of 5: 2 experienced ABAP developers and 3 people new to SAP who have been in the company about a year without a project).
> **Hosting:** the same model as *Rooftop Acres* and *AOE*: a static site built with Vite + TypeScript, published by GitHub Actions to the `gh-pages` branch, installable as a PWA, with no server of our own.
> **Document purpose:** this file must be enough to build the whole app (data, logic, UI, sync, connectors, reports, AI exchange, tests, deploy) without any other source. When something is unclear, follow the **design pillars** (§3) in order.
> **Version:** v0.1 (draft) · 2026-12-21 · planning year **2027**.

---

## Table of contents

0. How to use this document
1. Problem, vision and goals
2. User, team and stakeholders
3. Design pillars
4. Your asks → where they are covered (traceability)
5. Scope: modules map and priorities
6. Functional requirements by module
   - 6.1 First run & setup (no dummy data)
   - 6.2 Members master & profiles
   - 6.3 1:1 mode
   - 6.4 Wins (small achievements)
   - 6.5 Open points & actions (team / manager / me)
   - 6.6 Goals (custom, measurable)
   - 6.7 Skills matrix & learning
   - 6.8 Allocation (Smartsheet) & capacity
   - 6.9 Actual workload & wellbeing
   - 6.10 Leave, holidays & coverage
   - 6.11 Timesheet compliance (every Friday + month end)
   - 6.12 Project pipeline & staffing (getting people on projects)
   - 6.13 Personal goals & hobbies (encouragement)
   - 6.14 Team building & knowledge sharing
   - 6.15 Today, nudges & next best actions (rule engine)
   - 6.16 Path ahead: forecasting & year plan
   - 6.17 Lead Coach (growing into a good lead)
   - 6.18 Reports: weekly & monthly one-pager
   - 6.19 AI Exchange (export → Claude → import)
   - 6.20 Export, import & backups
   - 6.21 Search, quick capture, reminders
   - 6.22 Settings
7. UX & UI specification
8. Data storage & sync (free solution)
9. Technical architecture
10. Data model (TypeScript)
11. Calculations & metric definitions
12. Security, privacy & compliance
13. Non-functional requirements
14. Testing plan
15. Build, deploy, repository layout
16. Milestones / build order
17. Open questions & decisions needed
18. Appendices (1:1 question bank, lead playbook, learning-path templates, AI prompt, glossary)

---

## 0. How to use this document

- **Build order:** follow §16 milestones. Each milestone ends deployed, usable on a phone and a PC, and tested.
- **Priorities:** every requirement has a priority: **M** = Must (in the milestone that builds it), **S** = Should, **C** = Could, **L** = Later.
- **Requirement IDs** (`MEM-01`, `ONE-03`, …) are stable; reference them in commits and tests.
- **Numbers** (thresholds, cadences, limits) are starting values. All of them live in `src/config.ts` or in Settings so they can be tuned without touching logic.
- **No dummy data, ever.** The app starts empty. Content that ships with the app (1:1 question bank, lead playbook, learning-path templates, skill catalog) is reference content: you load it only if you choose to (§6.1).
- **Words:** "member" = a person in your team. "Me" = you, the lead (you also have a profile for your own goals and learning). "Stakeholder" = a manager, leadership, PM or anyone outside the team. "Record" = one stored item (a win, a leave, a 1:1, …).

---

## 1. Problem, vision and goals

### 1.1 Problem
- Three people have been on the bench for about a year. Getting them (and keeping everyone) on projects is the top priority for 2027, but you have no direct view of upcoming projects; that only comes through your managers.
- Team information is spread across Smartsheet (allocation), timesheets, chats, your memory and notes. Small achievements are forgotten before anyone in leadership hears of them.
- Allocation (what is planned) and actual workload (what people really do) differ, and neither shows whether someone is overloaded or idle.
- You are moving from developer to lead. There is no structure that reminds you to do the lead's work (1:1s, recognition, unblocking, advocating upward, planning) or helps you build the lead mindset.

### 1.2 Vision
One private app you open on your phone before a 1:1 and on your PC for planning, that:
1. turns every 1:1 into captured, followed-up points in under a minute;
2. shows at a glance who is on a project, who is free, who is overloaded and who needs attention;
3. keeps each person's growth measurable (goals, skills, learning, wins) and visible to leadership in a one-page report;
4. tells you each day what a good lead would do next, and helps you get better at it;
5. works with AI by file exchange (you export, an AI such as Claude analyses, you import the suggestions back) without any AI built in.

### 1.3 Goals for 2027 (what the tool must help you achieve)
These targets are pre-filled as **team objectives** in the year plan (§6.16) only if you choose them; edit freely.

| # | Objective | Measurable key result (computed by the app, §11) | Target by 31 Dec 2027 |
|---|---|---|---|
| O1 | Every member on a project | Bench headcount (members with allocation < 20% in the week) | 0 for 12 consecutive weeks |
| O2 | Team becomes BTP CAP capable | Members at skill level ≥ 3 (Independent) in "CAP (Node.js)" | ≥ 4 of 5 |
| O3 | Growth is visible | Wins logged per member per month | ≥ 2 for every member, every month |
| O4 | Certified team | Members with ≥ 1 relevant SAP certification | ≥ 4 of 5 |
| O5 | Reliable hygiene | Timesheet compliance (on time) | ≥ 98% |
| O6 | Healthy team | Member-weeks with actual load > 110% | < 5% of member-weeks |
| O7 | I grow as a lead | Lead self-assessment average (§6.17) | +1.0 vs January baseline |
| O8 | Leadership stays informed | Weekly reports sent | ≥ 48 of 52 weeks |

### 1.4 Success metrics for the tool itself
- Capturing a 1:1 point takes **≤ 2 taps + typing**; starting a 1:1 takes **≤ 2 taps** from anywhere.
- Opened on ≥ 4 working days a week (self-observed via local usage counter, never sent anywhere).
- Zero data loss: every change is stored on the device before the UI confirms it, synced to the cloud within seconds when online, and covered by a weekly export reminder.
- A change made on the PC is visible on the phone within **≤ 60 s** of opening or focusing the app.

### 1.5 Non-goals
- Not a multi-user HR system: one user (you). Members never log in. (Architecture allows multi-user later, §9.6.)
- Not a replacement for official HR, leave-approval, timesheet or staffing systems. It mirrors what you need and points back to them.
- No AI model inside the app, no paid services, no server of our own.
- No performance ratings or salary data (see §12.3).

---

## 2. User, team and stakeholders

### 2.1 The user: you, the lead
- Several years of ABAP; now learning BTP CAP alongside the team. Technical credibility is strong; lead habits are new.
- Uses a phone during the day (1:1s, quick notes, checking who is on leave) and a PC for planning, imports and reports.
- Needs the tool to be quick in the moment (Focus mode) and deep when planning (Full mode).

### 2.2 The team (today)
| Group | Count | Situation | What they need from you in 2027 |
|---|---|---|---|
| Experienced ABAP developers | 2 | Same experience level as you | Move to ABAP Cloud / RAP / CAP; become buddies and mentors; visible wins; project placement or stretch roles |
| New to SAP | 3 | About a year in the company, not yet assigned to a project | SAP fundamentals → CAP developer path, a demo portfolio, certification, shadowing, then project placement; motivation and visible small wins |

The app must work for any team size (designed and tested for up to 50 members), because teams grow.

### 2.3 Stakeholders (kept in a small master list, §6.2)
- **Your manager(s):** source of project visibility; audience of the weekly/monthly report; owner of many open points.
- **Leadership:** reads the one-pager.
- **Project managers / staffing (resource management) team:** decide allocations; publish Smartsheet allocation.

---

## 3. Design pillars
In order of priority when they conflict:

1. **P1 — Capture in the moment.** Anything said in a 1:1 or a hallway goes into the app in seconds, on the phone, even offline.
2. **P2 — Act like a lead.** The app does not only store data; it tells you the next right lead action (nudges, prompts, the playbook) and helps you reflect.
3. **P3 — Measurable, visible growth.** Every goal has numbers; every small win can reach leadership; every person's path ahead is visible.
4. **P4 — Minimal but powerful.** Focus mode shows only what matters now; Full mode shows everything. Same data, two densities.
5. **P5 — Private and yours.** Your team's data is encrypted on your devices before it goes to the cloud; you can export everything at any time.
6. **P6 — Built to grow.** New modules and connectors (Smartsheet, calendar, AI files) plug in without rewriting the core.

---

## 4. Your asks → where they are covered (traceability)

| Your ask | Covered by |
|---|---|
| Get people on projects | §6.12 Pipeline & staffing (readiness score, matching, bench tracking), nudges R03/R11/R12, report "Staffing" section |
| Highlight their smallest achievement | §6.4 Wins (2-tap capture, Friday win check, report highlights, member year-in-review) |
| Forecast path ahead (me + team) for learning | §6.16 Path ahead, §6.7 learning ETA, §6.19 AI forecasts, Appendix C templates |
| Keep all open points handy (team or manager) | §6.5 Open points with audiences, manager 1:1 prep |
| Custom, measurable goal plan per member | §6.6 Goals with key results, check-ins and on-track status |
| Track allocation from Smartsheet | §6.8 Smartsheet import (Excel/CSV/paste) with mapping, diff and history; API connector later |
| Track learning | §6.7 learning items, hours log, certifications, pace |
| Leave + enough workforce on public holidays | §6.10 leave, holiday calendars, coverage heatmap and minimum-coverage rules |
| Maximum allocation management | §6.8 allocation grid, capacity, utilization, roll-off and bench detection, scenarios |
| Upcoming projects come from managers: track that | §6.12 pipeline + "what I learned from manager" log + follow-ups |
| Smartsheet submitted every Friday and last day of month | §6.11 timesheet compliance checklist, reminders (.ics), compliance % |
| Personal goals and hobbies to encourage them | §6.13 personal profile, "ask about" prompts in 1:1 |
| Workload: balance it, ask them to rest | §6.9 workload & wellbeing, rest nudges R04/R05, balancing suggestions R21 |
| Actual workload vs allocation, both | §6.8 + §6.9, gap metric (§11.6) |
| Suggest what to do next (learning, skills, team building) | §6.15 rule engine, §6.14 team building, §6.19 AI suggestions |
| Help me grow as a good lead (most important) | §6.17 Lead Coach: habits, playbook, reflection, self-assessment, manager prep, nudges |
| Phone + PC | §7 responsive layouts, PWA install |
| Export button for the whole thing | §6.20 full export (JSON, encrypted or plain) + readable Excel/CSV + PDF reports |
| Sync between phone and PC (free) | §8 Firebase Firestore (Spark, free) with end-to-end encryption |
| Minimal but powerful UI | §3 P4, §7.3 Focus/Full switch |
| 1:1: pick a member and start adding points | §6.3 1:1 mode |
| No dummy data; member master | §6.1, §6.2 |
| Room for new features and connectors | §9.4 module registry, §9.5 connector interface |
| Switch: very minimal ↔ most details | §7.3 Focus/Full switch |
| Weekly and monthly one-page report for leadership | §6.18 |
| AI by file exchange with Claude | §6.19 AI Exchange (AI pack out, insights file in, review inbox) |

---

## 5. Scope: modules map and priorities

```
                         ┌──────────────── App shell ────────────────┐
                         │ nav · Focus/Full · quick capture · search │
                         └───────────────────────────────────────────┘
  People                Work                    Growth                Lead
  ─────────             ─────────               ─────────             ─────────
  Members master        Allocation (Smartsheet) Goals (KRs)           Today & nudges
  Stakeholders          Actual workload         Skills matrix         Lead Coach
  1:1 mode              Leave & coverage        Learning & certs      Reports
  Wins                  Timesheet compliance    Path ahead / forecast AI Exchange
  Personal & hobbies    Pipeline & staffing     Team building
  Open points
                         ┌──────────────── Core ─────────────────────┐
                         │ records · commands · calc · rules · crypto│
                         │ local DB · sync · import/export · connect │
                         └───────────────────────────────────────────┘
```

**MVP (usable from the first week of January 2027):** M0–M2 in §16: members, 1:1 mode, wins, open points, Today with first nudges, Lead Coach core, export/import, cloud sync.

---

## 6. Functional requirements by module

### 6.1 First run & setup (no dummy data)

| ID | Pri | Requirement |
|---|---|---|
| SET-01 | M | On first open the app is empty and shows a 4-step setup: **(1) About me** (name, role, team name); **(2) Work week** (working days, default Mon–Fri; hours per day, default 8; week starts Monday); **(3) Holiday calendar** (create one: name + location; add holidays by hand, paste a list, or import `.ics`); **(4) Add members** (one at a time or paste a list of names). Every step can be skipped and done later in Settings. |
| SET-02 | M | No sample members, projects, wins or any other records are ever created by the app. Empty screens show a short explanation and one clear action ("Add your first member"). |
| SET-03 | S | Optional content packs, each loaded only by an explicit tap, each removable: **SAP skill catalog** (Appendix C.1), **learning-path templates** (Appendix C.2–C.4), **2027 team objectives** (§1.3), **1:1 question bank** and **lead playbook** (these two are read-only app content and are always available, never stored as your records). |
| SET-04 | M | Step 5 (shown after members exist): **Sync** — "Use on phone and PC" → create or sign in to the cloud account (§8); or "Only this device for now". |
| SET-05 | S | A "Restore from backup" link on the first screen imports a full export (§6.20) instead of the setup. |

### 6.2 Members master & profiles

| ID | Pri | Requirement |
|---|---|---|
| MEM-01 | M | Create, edit and archive members. Fields: name, short name (shown in tight spaces), role/designation, level/band (free text), **track** (`SAP experienced`, `New to SAP`, or custom), location, holiday calendar, hours per day (overrides team default), company join date, team join date, SAP experience since (optional), employee ID (optional), email (optional), **aliases** (other spellings used in Smartsheet/timesheets, used for import matching), 1:1 cadence (days, default 14), colour (auto-assigned, editable), tags. |
| MEM-02 | M | Archive instead of delete: archived members disappear from lists, metrics and nudges, keep their history, and can be restored. Hard delete is available in Settings → Data with a typed confirmation (for privacy/retention, §12.4). |
| MEM-03 | M | **Me** profile: the lead also has a member profile flagged `isMe` for own goals, skills, learning and leave. Excluded from team metrics by default (Settings toggle "count me in team metrics"). |
| MEM-04 | M | **Stakeholders** master: name, role, relation (`manager`, `leadership`, `project manager`, `staffing`, `client`, `other`), notes. Used as owners of open points, pipeline sources and report audience. |
| MEM-05 | M | **Member profile** page with tabs (Full mode) or stacked cards (Focus mode): Overview · 1:1s · Goals · Skills & Learning · Allocation & Workload · Leave · Wins · Personal · Notes. Overview shows: current allocation and project, load indicator, days since last 1:1, days since last win, active goals with status, next leave, readiness score (if on bench), "ask about" item. |
| MEM-06 | S | **Member timeline:** every record about the member in date order (1:1s, wins, goal check-ins, learning done, allocation changes, leave), filterable. |
| MEM-07 | S | **Year in review** per member: a one-page summary for any date range (wins, goals achieved, skills grown, learning hours, certifications, projects). Printable/PDF. Useful at appraisal time. |

### 6.3 1:1 mode

The heart of the daily use. Optimised for a phone held in one hand during a call.

| ID | Pri | Requirement |
|---|---|---|
| ONE-01 | M | **Start a 1:1 in ≤ 2 taps** from anywhere: the 1:1 tab (phone) / sidebar item (PC) shows the member picker (initials avatars, sorted by "most overdue 1:1" first); tap a member → session starts. Also from a member profile and from a nudge. |
| ONE-02 | M | Session header: member name, a timer, days since last 1:1, and the Focus/Full switch. |
| ONE-03 | M | **Carried over:** open points involving this member (from previous 1:1s or elsewhere) shown at the top as a checklist; tick = done (with optional one-line resolution); swipe/long-press = snooze to next 1:1 or change due date. |
| ONE-04 | M | **Pulse (10 seconds):** three one-tap scales: *How are things* (1–5 faces), *Workload feeling* (1 = too little … 3 = right … 5 = too much), *Stress* (1–5). Optional: actual hours last week. These feed §6.9. |
| ONE-05 | M | **Quick-add chips** that open a small sheet pre-filled with this member and today: `+ Point` (open point; owner me/member/manager), `+ Win`, `+ Allocation` (project, %, from–to, tentative/confirmed), `+ Learning` (item or hours), `+ Goal update` (pick goal → update a key result value + confidence), `+ Leave`, `+ Personal` (hobby/personal goal/update), `+ Note`. Each sheet saves with one tap and returns to the session. |
| ONE-06 | M | **Notes** field (plain text with simple bullets; autosaves every 2 s). |
| ONE-07 | M | **Context panel** (below the chips in Focus mode, collapsed; a right column in Full mode on PC): current allocation and trend (8 weeks), active goals with progress, learning in progress, next leave, last 3 1:1 summaries, recent wins, readiness score, "ask about" personal item (§6.13). |
| ONE-08 | M | **Prompts:** one suggested question from the 1:1 question bank (Appendix A) chosen by situation (bench → career/readiness questions; high load → workload questions; no recent win → "what are you proud of this fortnight?"); tap for another. |
| ONE-09 | M | **Finish 1:1** → summary sheet: points created (with owners and due dates), pulse, wins, next 1:1 date (suggested from cadence; editable). Buttons: **Copy follow-up message** (a short, friendly recap to paste into Teams/email for the member: agreed actions + appreciation of any win) and **Done**. |
| ONE-10 | M | A 1:1 can be saved as draft and resumed; if the app is closed mid-session nothing is lost. |
| ONE-11 | S | **Agenda before the 1:1:** the member's "to discuss" list. Anything can be "parked for next 1:1 with X" from anywhere (e.g., a note during the week). |
| ONE-12 | S | **Manager 1:1 mode:** same screen for a stakeholder (your manager). The context panel becomes the **manager prep pack** (§6.17 LEAD-07). |
| ONE-13 | C | Voice notes are out of scope (no storage); dictation via the phone keyboard works in all text fields. |

### 6.4 Wins (small achievements)

| ID | Pri | Requirement |
|---|---|---|
| WIN-01 | M | Log a win in 2 taps (+ typing): member(s), title, date (default today), size (`small` default, `medium`, `big`), category (`learning`, `delivery`, `helping others`, `initiative`, `client/feedback`, `certification`, `behaviour`, `other`), optional detail and link. |
| WIN-02 | M | Flags: **include in report** (default on for medium/big, off for small) and **shared with member** (you told them / thanked them). |
| WIN-03 | M | Wins wall: all wins, filter by member/category/period; member profile shows their wins. |
| WIN-04 | M | **Friday win check** (nudge R02/R22): on Fridays, a checklist of members with no win logged this week: "Look for one small win for each person". Tapping a name opens `+ Win`. |
| WIN-05 | S | **Say thanks:** generate a short appreciation message for a win (to the member, or a team-channel shout-out) to copy/share. Marks "shared with member". |
| WIN-06 | S | Weekly report auto-selects up to 3 highlights (largest size, most recent, spread across members); you can swap them. |
| WIN-07 | C | Wins linked to goals count as evidence on the goal. |

### 6.5 Open points & actions (team / manager / me)

| ID | Pri | Requirement |
|---|---|---|
| OPN-01 | M | Open point fields: title, detail, **owner** (me / a member / a stakeholder), **audience** (`team`, `manager`, `member`, `private`), related members, due date (optional), priority (`normal`, `high`), status (`open`, `waiting`, `done`, `dropped`), source (`1:1`, `manager 1:1`, `meeting`, `self`, `AI`), resolution note, created/closed dates. |
| OPN-02 | M | Board with three saved views: **For my manager** (audience = manager, or owner = manager), **Team** (audience team/member), **My promises** (owner = me and related to a member: commitments you made to someone; keeping them builds trust). Plus "All", filters and search. |
| OPN-03 | M | Ageing: each point shows its age; points older than 14 days (configurable) get an amber marker; past due get red. Nudge R10 for manager points not followed up. |
| OPN-04 | M | Quick-add from anywhere (§6.21) and from 1:1 (§6.3). |
| OPN-05 | S | "Waiting on" points remind you after N days (default 5) to follow up. |
| OPN-06 | S | **Copy as agenda:** any view → a clean bullet list for email/Teams. |

### 6.6 Goals (custom, measurable)

| ID | Pri | Requirement |
|---|---|---|
| GOL-01 | M | Goal fields: member, title, **why** (link to project readiness/career), category (`project readiness`, `skill`, `certification`, `visibility`, `delivery`, `personal`, `lead`), start and due date, status (`draft`, `active`, `achieved`, `missed`, `dropped`), linked skills. |
| GOL-02 | M | Each goal has 1–4 **key results**: metric name, unit (`%`, `hours`, `count`, `level`, `yes/no`), baseline, target, current value, direction (up/down). A goal without at least one key result cannot be activated (enforces "measurable"). |
| GOL-03 | M | **Check-ins:** date, new values for key results, confidence (1–5), note. Added from the goal page or from 1:1 (`+ Goal update`). |
| GOL-04 | M | **Progress & status** computed (§11.8): progress % (average of key results), expected % (time elapsed), **on track / at risk / off track**. |
| GOL-05 | M | **Goal builder** helps write SMART goals: a short guided form (What exactly? How measured? By when? Why does it matter for getting on a project?) and validation hints ("add a number", "add a date"). |
| GOL-06 | S | **Auto-tracked key results:** a key result can be bound to a computed metric instead of manual entry, e.g. "learning hours logged in Q1" (from learning logs), "skill level in CAP" (from skills matrix), "certification passed" (from learning items), "wins logged" (from wins). |
| GOL-07 | S | **Team objectives** (year plan, §6.16): same structure at team level; key results may use team metrics (§11). |
| GOL-08 | S | Create goals from templates (Appendix C) and from accepted AI suggestions (§6.19). |

### 6.7 Skills matrix & learning

| ID | Pri | Requirement |
|---|---|---|
| SKL-01 | M | **Skill catalog** master (yours; optional starter pack Appendix C.1): name, category, description. |
| SKL-02 | M | **Levels** 0–4 for every skill: 0 None · 1 Aware (knows the concepts) · 2 Guided (can do it with help) · 3 Independent (delivers alone on a project) · 4 Expert (can teach and review). |
| SKL-03 | M | **Skills matrix:** members × skills, each cell = current level, target level and target date; source of the assessment (`self`, `lead`, `evidence`). Heatmap view in Full mode; per-member list in Focus mode. |
| SKL-04 | M | **Gap view:** for each member, skills where target > current, sorted by nearest target date and by demand from the pipeline (§6.12). |
| LRN-01 | M | **Learning items:** member, title, kind (`course`, `certification`, `hands-on project`, `reading`, `session given`, `session attended`, `mentoring`), provider, link, linked skills and goal, planned hours, status (`planned`, `in progress`, `done`, `dropped`), start, due and completion date, evidence link (certificate URL, repo URL). |
| LRN-02 | M | **Learning log:** date, hours, optional item, note. Quick-add from 1:1 and from the member page. |
| LRN-03 | M | **Pace & ETA** (§11.9): average learning hours per week over the last 4 weeks; estimated completion date for each in-progress item and for the path; **stalled** flag when 0 hours in 3 weeks (nudge R09). |
| LRN-04 | M | **Certifications** list: planned exam date, status, result date, credential link. |
| LRN-05 | S | **Learning paths:** an ordered list of learning items per member, created from a template (Appendix C.2–C.4) or by hand; shown on the path-ahead roadmap (§6.16). |
| LRN-06 | S | Weekly learning-hours target per member (default 4 h; higher for bench members, e.g. 10 h). |

### 6.8 Allocation (Smartsheet) & capacity

| ID | Pri | Requirement |
|---|---|---|
| ALC-01 | M | **Projects** master: name, code, client, type (`billable`, `internal`, `pre-sales`, `bench activity`), start, end, status. Created by hand or by import. |
| ALC-02 | M | **Allocation records:** member, project, period (week or month), percent of FTE and/or hours, source (`smartsheet`, `manual`, `plan`), confidence (`confirmed`, `tentative`), import batch. |
| ALC-03 | M | **Allocation grid:** members (rows) × weeks (columns, 4 past + 12 future by default); cell = total allocation % with colour band (bench < 20%, partial 20–79%, full 80–100%, over > 100%); tap a cell for the breakdown by project. Phone: one member at a time, swipe weeks. |
| ALC-04 | M | **Smartsheet import (file):** accepts `.xlsx` (Smartsheet "Export to Microsoft Excel"), `.csv`, or **paste** (copy cells from Smartsheet in the browser and paste; tab-separated). Steps: choose file → pick sheet → **column mapping** (member, project, period/start date, end date, percent or hours; optional: client, project code, role, status, timesheet submitted) → **name matching** (each name resolved to a member by name or alias; unknown names: map to a member, add as alias, or ignore) → **preview diff** vs current data (added / changed / removed allocations, per member) → **Apply**. The mapping is saved and reused for the next import. |
| ALC-05 | M | Each import is an **import batch** with file name, date, row count and diff summary. Batches can be undone (restores the previous allocation state for the affected periods). |
| ALC-06 | M | **Capacity** per member per week = working days (minus public holidays of their calendar and approved/planned leave) × hours per day (§11.2). |
| ALC-07 | M | **Bench detection:** a member-week with total confirmed allocation < 20% (configurable) is "bench". The app keeps **consecutive bench weeks** per member (shown on profile, grid and reports). |
| ALC-08 | M | **Roll-off detection:** allocations that end within the next 4 weeks with nothing confirmed after → nudge R12 ("plan the next project for X"). |
| ALC-09 | S | **Manual plan layer:** add `plan` allocations (your proposals, e.g. "X on project Y from 1 Feb, 50%") that show as hatched cells and never overwrite Smartsheet data; one tap converts a plan into a request in the manager open points. |
| ALC-10 | S | **Scenarios:** duplicate the plan layer into a named scenario ("If Y starts in March"), compare utilization and bench headcount with the current state. |
| ALC-11 | S | **Stale import warning:** nudge R18 when the last Smartsheet import is older than 7 days. |
| ALC-12 | L | **Smartsheet API connector** via a small proxy (§9.5): scheduled pull without exporting files. |

### 6.9 Actual workload & wellbeing

| ID | Pri | Requirement |
|---|---|---|
| WRK-01 | M | **Workload entry** per member per week: actual hours (optional), overtime hours (optional), perceived load (1–5), stress (1–5), source (`1:1`, `timesheet import`, `self-report via you`), note. Created automatically from the 1:1 pulse (ONE-04) or entered directly. |
| WRK-02 | M | **Allocation vs actual** per member per week (§11.6): allocated hours, actual hours, **gap** (actual − allocated), load % (actual / capacity). Shown as a small paired bar chart on the profile and in the grid (Full mode). |
| WRK-03 | M | **Signals:** overloaded (load ≥ 110% for 2 consecutive weeks or stress ≥ 4 twice in a row) → nudge R04 "Talk about workload; suggest rest or rebalance"; **hidden work** (gap ≥ 8 h/week for 2 weeks: they work much more than allocated) → nudge R20 "Get this effort allocated or recognised"; **idle while allocated** (gap ≤ −8 h) → nudge R23 "Check whether they have enough tasks". |
| WRK-04 | M | **Rest nudge:** no leave taken in the last 90 days (configurable) → nudge R05 "Encourage X to plan a break". |
| WRK-05 | S | **Team load view:** all members' load % for the last 8 weeks as a heatmap, with the team average. |
| WRK-06 | S | **Balancing suggestion** (R21): when one member is overloaded and another with a matching skill (≥ 2) is on bench or under 50%, suggest pairing/handing over a task (and raising it with the PM). |

### 6.10 Leave, holidays & coverage

| ID | Pri | Requirement |
|---|---|---|
| LEV-01 | M | **Leave:** member, type (`planned`, `sick`, `comp-off`, `other`), start, end, half day (start/end), status (`planned`, `approved`, `taken`, `cancelled`), note (never the medical reason, §12.3). |
| LEV-02 | M | **Holiday calendars:** one per location; name, year, holidays (date, name, optional/restricted flag). Add by hand, paste a list (`date, name` per line), or import `.ics`. Members are linked to a calendar. |
| LEV-03 | M | **Team calendar:** month view (PC) / week list (phone) showing leaves, public holidays and **coverage %** per working day (§11.4). |
| LEV-04 | M | **Coverage rule:** minimum coverage per working day (default 60% of active members, and at least 1 member per active billable project if set). Days below the rule are red; days at the rule are amber. |
| LEV-05 | M | **Conflict warning** when adding leave that would break the coverage rule (shows who else is out); you can still save. |
| LEV-06 | M | **Holiday-season planner:** for periods you mark as peak (e.g. year-end, major festival weeks) and for **bridge days** (a working day between a holiday and a weekend), show expected coverage early and nudge (R06) 4 weeks ahead: "Agree a coverage plan for 24 Dec – 2 Jan". |
| LEV-07 | S | **Coverage roster** for peak periods: assign who is "on duty" per day; included in the monthly report. |
| LEV-08 | S | Leave taken per member this year (days) and days since last leave (feeds R05). Leave balance is optional manual info (official balance stays in the HR system). |

### 6.11 Timesheet compliance (every Friday + month end)

| ID | Pri | Requirement |
|---|---|---|
| TSC-01 | M | **Due dates** generated from rules: every **Friday** (weekly), and the **last day of the month** (month end). Rule options: month end = last calendar day / last working day (default: last working day; if the last day is a weekend or holiday, the previous working day); if a Friday is a holiday → the previous working day. When Friday and month end fall on the same day, one entry carries both labels. |
| TSC-02 | M | **Checklist screen** for each due date: all active members (not on full-day leave that day) with a toggle `submitted` / `missing` / `late` / `excused`. Default on open: unknown. |
| TSC-03 | M | **Copy reminder:** a friendly message for the team channel ("Reminder: please submit your timesheet today by 6 pm") or a direct message for the members still missing. |
| TSC-04 | M | **Compliance %** per member and team, per month and year (§11.5); streak of on-time submissions per member (positive reinforcement). Shown on the weekly/monthly report. |
| TSC-05 | M | **Nudge R07** on due days at a set time (default 15:00): "Timesheets due today: 3 of 5 confirmed". |
| TSC-06 | S | **Calendar reminders (.ics):** export recurring events (every Friday 15:00, and month-end dates for the next 12 months) to import into Outlook/phone calendar, so you get native reminders without any server (§6.21). |
| TSC-07 | S | If the Smartsheet export contains a submission/status column, the import (ALC-04) can mark submissions automatically. |

### 6.12 Project pipeline & staffing (getting people on projects)

| ID | Pri | Requirement |
|---|---|---|
| PIP-01 | M | **Pipeline opportunity:** name, client/area, source (stakeholder who told you), what you learned (log of dated notes), expected start, duration, probability (%), status (`heard of`, `likely`, `confirmed`, `staffing`, `started`, `lost`), **needed roles** (skills + level + count), **candidates** (members), next follow-up date. |
| PIP-02 | M | **Manager log:** after each manager conversation, a quick form "What did I learn about upcoming work?" → creates/updates opportunities and open points for the manager. |
| PIP-03 | M | **Readiness score** per member (0–100, §11.10) from a checklist: internal profile/CV updated · skills matrix filled · relevant learning path ≥ 50% · certification done or booked · demo/POC built and shown · shadowing done · raised with manager/staffing in the last 14 days · availability visible in the staffing tool. Shown on profile, 1:1 context and report. |
| PIP-04 | M | **Bench board:** members on bench, consecutive bench weeks, readiness score, top 3 missing readiness items, matching opportunities. One tap: "Ask my manager about X for Y" → creates a manager open point. |
| PIP-05 | S | **Matching:** for each opportunity, members ranked by skill fit (§11.11) and availability (allocation in the expected start weeks); shows skill gaps to close before the start date and proposes learning items. |
| PIP-06 | S | **Demand vs supply:** skills needed by open opportunities (weighted by probability) vs skills the team has at level ≥ 3 → shows where to invest learning (feeds nudge R13). |
| PIP-07 | M | Nudges: R03 (bench ≥ 4 weeks and not raised with manager in 14 days), R11 (opportunity starting within 4 weeks with no candidate), R12 (roll-off). |

### 6.13 Personal goals & hobbies (encouragement)

| ID | Pri | Requirement |
|---|---|---|
| PER-01 | M | Personal section per member: hobbies (list), personal goals (e.g. "run a half marathon", "learn guitar"), important dates the member chose to share (birthday as day + month only; work anniversary computed from the join date), how they like to be recognised (`public`, `private`, `in writing`), notes. All optional. |
| PER-02 | M | Each hobby/personal goal keeps **last asked** date. In 1:1 the context panel shows one "Ask about" item (the one not asked for longest). Updating it from 1:1 sets "last asked". |
| PER-03 | S | Nudge R15: an important date in the next 7 days ("X's work anniversary on Thursday: 2 years"). |
| PER-04 | S | Personal goal progress can be noted with a one-line update; the app never turns personal goals into performance metrics. |

### 6.14 Team building & knowledge sharing

| ID | Pri | Requirement |
|---|---|---|
| TBD-01 | M | **Team events:** title, kind (`team building`, `knowledge share`, `celebration`, `offsite`, `other`), date, attendees, presenter, topic, notes, what worked. |
| TBD-02 | S | **Knowledge-share rota:** each member presents a topic every N weeks (default 4) — good for learning, confidence and visibility. The app proposes the next presenter (longest since last) and a topic from their current learning. |
| TBD-03 | S | **Buddy pairs:** pair an experienced ABAP member with a new-to-SAP member (and change pairs quarterly); shown on profiles; buddy sessions logged as learning (`mentoring`). |
| TBD-04 | S | **Ideas list:** team-building ideas with rough cost/effort; nudge R14 when no team event in 30 days. |
| TBD-05 | C | Simple post-event pulse (1–5) to see what the team enjoys. |

### 6.15 Today, nudges & next best actions (rule engine)

| ID | Pri | Requirement |
|---|---|---|
| TOD-01 | M | **Today** is the home screen. Focus mode: the top 5 nudges and today's agenda (1:1s due, timesheet due, who is on leave today, coverage alert). Full mode adds: **Team radar** (§7.5), this week's numbers (bench, utilization, wins, compliance), open manager points, upcoming leave. |
| TOD-02 | M | **Nudges** come from rules (table below). Each nudge: title, why (one line, with numbers), suggested action button(s), priority (`now`, `this week`, `FYI`), related member(s). Actions: Do it (opens the right screen pre-filled), Snooze (1 day / 1 week / until date), Dismiss (with optional reason). Snoozed/dismissed state is stored so nudges never nag. |
| TOD-03 | M | Rules are pure functions over the data (`(data, today, settings) → Nudge[]`), each with a stable ID, on/off switch and thresholds in Settings. |
| TOD-04 | S | **Weekly plan** (Monday): a generated list "This week as a lead": 1:1s to hold, open points due, timesheet dates, leaves, report due, one lead habit to focus on. |

**Rule set (initial):**

| Rule | Trigger (defaults) | Suggestion |
|---|---|---|
| R01 | Days since last 1:1 > cadence + 3 | Book/hold a 1:1 with X |
| R02 | No win logged for X in 14 days | Look for a small win of X this week |
| R03 | X on bench ≥ 4 weeks and not raised with a manager in 14 days | Raise X's staffing with your manager (creates manager point) |
| R04 | Load ≥ 110% for 2 weeks, or stress ≥ 4 twice | Talk about workload; suggest rest; rebalance |
| R05 | No leave in 90 days | Encourage X to plan a break |
| R06 | Coverage below rule within the next 28 days (incl. peak periods/bridge days) | Agree a coverage plan |
| R07 | Timesheet due today, not all confirmed (from 15:00) | Check and remind |
| R08 | Goal off track (§11.8) | Discuss goal in next 1:1; adjust plan or target |
| R09 | Learning stalled (0 h in 3 weeks) | Ask what blocks learning; protect learning time |
| R10 | Manager open point older than 10 days without update | Follow up with your manager |
| R11 | Opportunity starts within 4 weeks, no candidate | Propose candidates; prepare readiness |
| R12 | Allocation ends within 4 weeks, nothing confirmed after | Plan X's next project |
| R13 | A skill needed by ≥ 2 likely opportunities, fewer than 2 members at level ≥ 3 | Plan learning for that skill |
| R14 | No team event in 30 days | Plan a small team activity |
| R15 | Shared personal date within 7 days | Prepare a wish/recognition |
| R16 | Weekly lead reflection not done by Friday 17:00 | Do your 5-minute reflection |
| R17 | Weekly report not generated by Friday 16:00 / monthly on last working day | Generate and send report |
| R18 | Last Smartsheet import > 7 days | Import the latest allocation |
| R19 | Active member without an active goal | Create a goal with X |
| R20 | Hidden work: actual − allocated ≥ 8 h for 2 weeks | Get the effort allocated or recognised |
| R21 | One member overloaded while another with matching skill is under 50% | Suggest pairing/handover |
| R22 | Friday, members without a win this week | Friday win check |
| R23 | Allocated but idle (gap ≤ −8 h) | Check X has enough tasks |
| R24 | Export not done in 7 days | Download a backup |
| R25 | "My promise" open point past due | Keep your promise or tell X the new date |

### 6.16 Path ahead: forecasting & year plan

| ID | Pri | Requirement |
|---|---|---|
| FWD-01 | M | **Year plan 2027:** team objectives with key results (§1.3 pack optional), each showing current value, target and trend (computed monthly). |
| FWD-02 | S | **Roadmap:** quarters (Q1–Q4) × people (including Me): learning-path milestones, certification dates, goal due dates, expected project start (from pipeline candidates × probability) and expected roll-offs. Phone: one person at a time. |
| FWD-03 | S | **Deterministic forecasts** (no AI): learning ETA from pace (§11.9); goal finish projection from key-result trend; capacity and bench forecast for 12 weeks from confirmed + tentative allocations and leave; expected staffing date from pipeline probability. |
| FWD-04 | S | **AI forecasts** imported via AI Exchange (§6.19) are shown next to the deterministic ones, labelled "AI suggestion, <date>", until replaced by a newer import. |
| FWD-05 | C | Quarter review: snapshot of the roadmap at the start of each quarter, compared with what happened at the end. |

### 6.17 Lead Coach (growing into a good lead)

The most important module for you personally. It turns "lead" into concrete weekly habits and gives you language and structure for hard moments.

| ID | Pri | Requirement |
|---|---|---|
| LEAD-01 | M | **Weekly lead habits scorecard** (auto-checked from data where possible, manual otherwise): ☐ held all due 1:1s · ☐ recognised every member at least once in the last 2 weeks · ☐ followed up all manager points older than 10 days · ☐ raised bench members' staffing with my manager · ☐ sent the weekly report · ☐ checked workload signals and acted · ☐ kept my promises due this week · ☐ 1 hour of my own learning · ☐ weekly reflection done. Score = % checked; trend over 12 weeks. |
| LEAD-02 | M | **Weekly reflection** (5 minutes, Friday): What went well as a lead? · What did I avoid or postpone? · What will I do differently next week? · Energy (1–5). Previous reflections are searchable. |
| LEAD-03 | M | **Lead playbook** (read-only content, Appendix B): short cards for common situations, each with *why it matters*, *steps*, *phrases you can use*, *traps to avoid*. Shown contextually: e.g. R03 links "Asking your manager for project visibility"; R04 links "When someone is overloaded"; writing a corrective note links "Feedback with SBI". |
| LEAD-04 | M | **Mindset card of the week:** one short idea from developer to lead (e.g. "Your output is now the team's output", "Ask before you solve", "Praise in public, correct in private", "Make your manager's job easy"), rotating through Appendix B.2, with a "try this week" action you can tick. |
| LEAD-05 | S | **Monthly self-assessment** on 8 lead competencies (1–5): coaching & 1:1s · recognition · feedback · delegation · planning & allocation · upward communication · protecting the team (workload, wellbeing) · own growth & example. Radar chart over time; your O7 key result. Option to ask a teammate/manager for anonymous-style feedback offline and record it. |
| LEAD-06 | S | **Delegation tracker:** when you take an open point yourself, the app asks "Could someone in the team do this as a growth opportunity?" (shows members with matching skills and capacity). Delegated items are tracked with the delegation level (1 = do as I say … 5 = fully own it). |
| LEAD-07 | M | **Manager 1:1 prep pack** (also printable/copyable): open points for manager · staffing asks (bench members with readiness and suggested opportunities) · pipeline questions ("Any news on Y?") · top wins to mention · risks (overload, coverage, compliance) · what I need (decisions, support). |
| LEAD-08 | S | **Lead goals:** your own goals (GOL module with category `lead`), e.g. "hold 95% of 1:1s on time in Q1". |
| LEAD-09 | C | **First-90-days checklist** for a new lead (Appendix B.3) shown on the Lead page until completed. |

### 6.18 Reports: weekly & monthly one-pager

| ID | Pri | Requirement |
|---|---|---|
| REP-01 | M | **Weekly report** (week Mon–Sun, due Friday) and **monthly report** (calendar month, due on the last working day). Generated from data; the narrative fields are editable before saving. |
| REP-02 | M | **One page.** Fits one A4 page in portrait when printed and one phone screen-scroll of ≤ 3 screens. Hard limits keep it short: max 3 highlights, 3 risks/asks, 3 next-focus bullets. |
| REP-03 | M | **Weekly layout:** header (team, week number + dates, prepared by) · 4 KPI tiles: *Billable utilization %*, *Bench headcount (and longest bench weeks)*, *Timesheet compliance %*, *Wins this week* · **Highlights** (top 3 wins) · **Staffing** (per member: project(s), allocation %, status chip: on project / partial / bench, readiness for bench) · **Learning** (hours this week, items completed, certifications) · **Risks & asks** (from open points marked "in report" and computed risks: coverage, overload, roll-offs) · **Next week focus**. |
| REP-04 | M | **Monthly layout:** same header + 4 KPI tiles with change vs last month and a 6-month sparkline · **Highlights of the month** · **Goals progress** (per member: on track / at risk / off track counts and the key goal) · **Staffing & pipeline** (bench trend, opportunities by status, expected placements) · **Skills & learning** (hours, certifications, skill-level moves) · **People** (leave next month, coverage risks, team events) · **Risks & asks** · **Next month focus**. |
| REP-05 | M | **Save as snapshot:** a saved report freezes its numbers and text (later data edits do not change it). List of past reports; mark as `sent` with date. |
| REP-06 | M | **Output:** Print / Save as PDF (print stylesheet), **Copy for email** (formatted HTML + plain text fallback), **Share** (Web Share API with the PDF/HTML on phones). |
| REP-07 | S | **Privacy toggle per report:** hide personal notes and wellbeing details (always hidden by default; leadership sees workload only as load bands, not stress scores). |
| REP-08 | S | **Member year-in-review** (MEM-07) uses the same report engine. |
| REP-09 | C | Custom report sections registered by modules (§9.4). |

### 6.19 AI Exchange (export → Claude → import)

There is no AI in the app. Instead the app produces a self-explaining file that you give to an AI assistant (such as Claude), and it accepts the AI's answer file back. Nothing from the AI file changes your data until you accept it.

**Flow:**
```
 [App] Export AI pack ──► file: team-compass-ai-pack-<date>.json
                              (data + instructions + answer schema)
 [You] Upload it to Claude, add your question (or use the built-in prompt)
 [AI ] Returns: team-compass-ai-insights-<date>.json
 [App] Import insights ──► validate ──► AI Inbox (review each suggestion)
                                       ├─ Accept / Edit & accept ─► normal commands (tagged source "ai")
                                       └─ Dismiss
       Forecasts & coaching tips ──► shown in Path ahead / Lead Coach
```

| ID | Pri | Requirement |
|---|---|---|
| AIX-01 | M | **Export AI pack** with options: scope (whole team / selected members / me only), horizon (4–52 weeks, default 12), **pseudonymise** (default ON: members become `P1…Pn`, stakeholders `S1…`, projects `J1…`, clients removed; the mapping stays only in the app), **include free text** (default OFF: notes, 1:1 notes, personal details excluded; titles of goals/learning/wins included), **purpose** (`full review`, `learning paths`, `staffing plan`, `goals`, `team building`, `lead coaching`, `report narrative`). |
| AIX-02 | M | The pack contains: `format`, `version`, `exportId`, `createdAt`, `today`, the options, an **`instructions`** text (Appendix D) telling the AI exactly what to analyse and how to answer, the **`responseSchema`** (JSON Schema of the insights file), and the data (team settings, people with skills/goals/learning/allocation/workload summaries/leave/wins, pipeline, open points, year objectives, lead habits/assessments when purpose includes lead coaching). |
| AIX-03 | M | **Copy prompt** button: a short message to paste next to the file ("Please follow the instructions inside the attached file and reply with the JSON file it describes."). |
| AIX-04 | M | **Import insights:** validate `format`, `version` and schema; check `basedOnExportId` exists (warn if the pack is older than 14 days or data changed a lot since); map pseudonyms back; reject unknown suggestion kinds; never apply deletes or edits to master data (names, members, stakeholders). |
| AIX-05 | M | **AI Inbox:** each suggestion as a card: kind, person, title, rationale, what will be created/changed (preview), priority. Actions: Accept · Edit & accept · Dismiss. "Accept all of kind X" for low-risk kinds (tips, nudges). Accepted changes run as normal commands with `source: "ai:<exchangeId>"` and can be undone as a batch. |
| AIX-06 | M | **Allowed suggestion kinds:** `goal.create`, `goal.keyResult.update`, `learning.create`, `learningPath.create`, `skill.target`, `openPoint.create`, `nudge.create` (one-off custom nudge with a date), `pipeline.candidate`, `teamEvent.create`, `report.narrative` (text for the current draft report), `lead.tip` (coaching tip for Lead Coach), `forecast` (stored and displayed, not a record change). |
| AIX-07 | S | **Exchange history:** every export/import with date, options, counts and result; the pseudonym map is kept per export so old insights files can still be imported. |
| AIX-08 | C | Paste the insights JSON as text instead of a file (handy on phone). |

### 6.20 Export, import & backups

| ID | Pri | Requirement |
|---|---|---|
| EXP-01 | M | **Export everything** button (Settings → Data, and in the "More" menu): one file `team-compass-backup-<date>.json` with every record, settings, mappings, report snapshots and AI exchange history, plus `format`, `schemaVersion`, `exportedAt`, `appVersion` and a checksum. |
| EXP-02 | M | Export choice: **Encrypted** (default; AES-GCM with your passphrase, §12.2; file `team-compass-backup-<date>.encrypted.json`) or **Plain JSON** (warning shown). Both end in `.json` because iPhone file pickers grey out unknown extensions. |
| EXP-03 | M | **Import / restore:** validate and migrate to the current schema; preview counts by type; modes **Merge** (by record id; newer `updatedAt` wins; nothing deleted) or **Replace all** (typed confirmation; an automatic local snapshot is taken first). |
| EXP-04 | M | **Automatic local snapshots** on the device: one per day when data changed, keep 14; restore from Settings → Data. |
| EXP-05 | S | **Readable export:** an Excel workbook (`.xlsx`, one sheet per type: Members, Allocation, Workload, Leave, Goals & KRs, Learning, Wins, Open points, Pipeline, Timesheets) and the same as a ZIP of CSV files. |
| EXP-06 | S | Weekly reminder (R24) if no export in 7 days; the date of the last export is shown in Settings. |
| EXP-07 | M | On phones the export uses the Web Share API when available (save to Files/Drive/OneDrive), otherwise a download. |

### 6.21 Search, quick capture, reminders

| ID | Pri | Requirement |
|---|---|---|
| QCK-01 | M | **Quick capture** (`+` button on phone, always visible; `N` on PC): pick type (Point, Win, Note, Leave, Learning hours, Workload, Park for 1:1) → pick member (recent first) → type → save. ≤ 2 taps + typing. |
| QCK-02 | M | **Search** (`/` on PC, search icon on phone): across members, open points, wins, notes, goals, learning, opportunities; results grouped by type. |
| QCK-03 | S | **Command palette** (`Ctrl/Cmd + K` on PC): jump to any screen or member, run actions ("Start 1:1 with…", "Import Smartsheet", "Generate weekly report", "Toggle Focus/Full"). |
| QCK-04 | S | **Keyboard shortcuts** on PC: `1` start 1:1 · `W` win · `N` new · `/` search · `D` Focus/Full · `G T` Today · `G M` members · `?` help. |
| QCK-05 | S | **Reminders via calendar file (.ics):** one export with recurring events you choose: timesheet Friday + month end, weekly report (Fri 16:00), monthly report (last working day), weekly reflection (Fri 17:00), 1:1 series per member (by cadence). Import once into Outlook/phone calendar: native notifications with no server. |
| QCK-06 | C | In-app notifications (Notification API) while the app is open or installed, for nudges marked `now`. (Background push needs a server, so it is out of scope.) |

### 6.22 Settings

| ID | Pri | Requirement |
|---|---|---|
| CFG-01 | M | Team: name, working days, hours/day, week start, default holiday calendar, date format, first month of the year plan. |
| CFG-02 | M | Thresholds: bench %, overload %, hidden-work hours, 1:1 cadence default, recognition window, coverage minimum, timesheet rules, learning-hours targets. |
| CFG-03 | M | Nudges: each rule on/off with its thresholds. |
| CFG-04 | M | Appearance: Focus/Full default per device, theme (system/light/dark), text size. |
| CFG-05 | M | Sync & security: account, sync status, sign out of this device, app lock PIN and timeout, "forget key on this device", change passphrase (S). |
| CFG-06 | M | Data: export, import, local snapshots, last export date, hard delete of an archived member, delete all data on this device / in the cloud. |
| CFG-07 | M | Connectors: saved Smartsheet mappings, holiday calendar imports, `.ics` reminders. |
| CFG-08 | S | About: version, "new version available" (version.json check, like Rooftop Acres), changelog. |

---

## 7. UX & UI specification

### 7.1 Principles
- **Phone-first, PC-powerful.** Every screen works at 360 px wide with one thumb; on PC the same screens gain columns, tables and keyboard shortcuts.
- **One primary action per screen**; secondary actions in a `⋯` menu.
- **Status is never colour alone:** always colour + icon + text (e.g. `● Bench 6 wk`).
- **Calm UI:** neutral surfaces, one accent colour, generous spacing, no decorative graphics. Numbers in tabular figures.
- **Fast:** every tap answers in < 100 ms (local data); no spinners for local actions.

### 7.2 Navigation
| Phone (bottom bar, 5 items) | PC (left sidebar, collapsible) |
|---|---|
| **Today** · **Team** · **1:1** (centre, prominent) · **Plan** · **More** | Today · Team · 1:1 · Open points · Allocation · Workload · Leave & coverage · Timesheets · Goals · Skills & learning · Pipeline · Team events · Path ahead · Lead Coach · Reports · AI Exchange · Settings |
| *Plan* = Allocation, Leave & coverage, Pipeline, Path ahead. *More* = Open points, Goals, Learning, Timesheets, Team events, Lead Coach, Reports, AI Exchange, Settings, Export. | Top bar: search, quick capture, Focus/Full switch, sync status, app lock. |

- Routing uses the URL hash (`#/member/<id>`, `#/one-on-one/<id>`), so deep links and refresh work on GitHub Pages without server rewrites.
- The `+` quick-capture button floats above the bottom bar on phone.

### 7.3 Focus ⇄ Full switch (density)
A switch in the top bar (keyboard `D`), remembered per device (phone defaults to Focus, PC to Full).

| | **Focus** (minimal, for 1:1 and on the go) | **Full** (everything) |
|---|---|---|
| Layout | single column | multi-column, side panels |
| Lists | name + one status chip + next action | tables with sortable columns |
| Charts | hidden or one sparkline | full charts, heatmaps, radar |
| Member card | initials, name, one signal | allocation, load, last 1:1, last win, goals, readiness |
| 1:1 | carried-over, pulse, chips, notes | + context column (trends, goals, learning, leave, history) |
| Today | top 5 nudges + agenda | + team radar, KPIs, upcoming |

The switch changes only presentation, never data or features; every action is reachable in both modes.

### 7.4 Key screens (wireframes)

**Today — phone, Focus**
```
┌──────────────────────────────┐
│ Today · Mon 4 Jan   ⟳✓  ◐ ⇄ │   ⟳✓ synced · ◐ theme · ⇄ Focus/Full
├──────────────────────────────┤
│ NOW                          │
│ ▸ Raise staffing for ‹A›     │   R03: bench 6 wk, not raised 21 d
│   [Add to manager points]    │
│ ▸ 1:1 overdue: ‹B› (19 d)    │
│   [Start 1:1]                │
│ THIS WEEK                    │
│ ▸ Coverage 40% on 31 Dec     │
│ ▸ Timesheets due Fri         │
├──────────────────────────────┤
│ Agenda: 1:1 ‹C› 11:00 · ‹D›  │
│ on leave today               │
├──────────────────────────────┤
│ Today  Team  (1:1)  Plan  ⋯  │
└──────────────────────────────┘
                          ( + )
```

**1:1 — phone, Focus**
```
┌──────────────────────────────┐
│ ← 1:1 · ‹Member›   ⏱ 12:04 ⇄│
│ Last 1:1: 14 days ago        │
├──────────────────────────────┤
│ Carried over (2)             │
│ ☐ Share RAP course link (me) │
│ ☐ Finish CDS exercise (them) │
├──────────────────────────────┤
│ How are things  😞 😕 😐 🙂 😄│
│ Workload        1  2 [3] 4  5│
│ Stress          1 [2] 3  4  5│
├──────────────────────────────┤
│ [+Point] [+Win] [+Alloc]     │
│ [+Learning] [+Goal] [+Leave] │
│ [+Personal] [+Note]          │
├──────────────────────────────┤
│ Notes                        │
│ • …                          │
├──────────────────────────────┤
│ 💬 Ask about: guitar lessons │
│ 💡 "What would make next     │
│    week a great week?"  ↻    │
├──────────────────────────────┤
│ ▾ Context (goals, alloc, …)  │
├──────────────────────────────┤
│        [ Finish 1:1 ]        │
└──────────────────────────────┘
```

**1:1 — PC, Full:** left column = the phone layout above; right column = context: allocation & load (8-week bars), goals with progress bars, learning in progress with ETA, readiness checklist, next leave, last 3 1:1 summaries, recent wins.

**Team — PC, Full (Team radar)**
```
Member   Alloc   Load  Last 1:1  Last win  Goals      Learning   TS   Readiness
‹A›      ● 0%    ◔     6 d       3 d       ✓ on track 6 h/wk ↗  100%  72
‹B›      ● 100%  ◕ ⚠   19 d ⚠    25 d ⚠   △ at risk  0 h ⚠      80%   —
…
```

### 7.5 Components (design system, `src/ui/`)
Button, IconButton, Chip (status), Avatar (initials + colour), Card, Sheet (bottom sheet on phone / side drawer on PC), Dialog, Tabs, SegmentedControl, Scale (1–5 picker), Field (text, number, date, select, multi-select, member picker), Table (sortable, sticky header, becomes a list on phone), EmptyState, Toast (with Undo), Banner, ProgressBar, Charts (hand-made SVG: bar, stacked bar, line/sparkline, heatmap, radar), PrintPage (A4 frame).

### 7.6 Visual tokens
- Font: system font stack; sizes 13/15/17/20/24/32; tabular numerals for numbers.
- Spacing: 4-px base (4, 8, 12, 16, 24, 32).
- Colours: neutral greys for surfaces; one accent (indigo-like); status: OK (green), Watch (amber), Risk (red), Info (blue), Bench (purple). Every pair meets WCAG AA contrast in light and dark themes.
- Touch targets ≥ 44 × 44 px; bottom sheets for forms on phone.
- Motion: ≤ 200 ms, honours `prefers-reduced-motion`.

### 7.7 Accessibility
WCAG 2.2 AA: keyboard reachable everything on PC, visible focus, labels on all inputs, charts have a table/text alternative, colour never the only signal, text scales to 200%.

---

## 8. Data storage & sync (free solution)

### 8.1 Recommendation: Firebase Firestore (Spark, free) + Firebase Auth, with end-to-end encryption
The same provider and the same "plain REST, no SDK" approach as Rooftop Acres (`src/net/cloud.ts` there), which keeps the bundle small and the code familiar.

Free tier (Spark plan, verify current numbers in the Firebase console when creating the project): 1 GiB stored data, 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day. Estimated use: ~10,000 small records per year for a team of 5–20 (≈ 20 MB), tens to hundreds of reads and writes per day. Well inside the free tier.

### 8.2 Options considered
| Option | Cost | For | Against | Verdict |
|---|---|---|---|---|
| **Firebase Firestore + Auth (Spark)** | Free | Same as Rooftop Acres; REST works from a static site; security rules; pick a region; no inactivity pause | Personal Google cloud → must encrypt (we do, §12.2); no real-time listener without the SDK (we poll on focus) | **Chosen** |
| Supabase (free) | Free | Postgres, real-time | Free projects pause after about a week without activity; second vendor to learn | Backup option |
| GitHub private repo / Gist via API | Free | No new vendor | Needs a personal access token in the browser (broad access if leaked); whole-file conflicts; data next to code | Rejected |
| Google Drive / OneDrive file | Free | Data in your own drive | OAuth app registration and consent; corporate tenants often block personal app registrations; whole-file conflicts | Later connector (export target) |
| Own server (PocketBase etc.) / Cloudflare D1 | Free-ish | Full control | Something to host and maintain | Rejected for now; Cloudflare Worker kept only as an optional connector proxy (§9.5) |

### 8.3 Sync design (offline-first)
- **Local first:** all reads and writes go to IndexedDB. The UI never waits for the network.
- **Cloud layout:** `users/{uid}/r/{recordId}` — one Firestore document per record. Fields: `c` (ciphertext, base64), `iv`, `rev` (integer, +1 per change), `del` (tombstone flag), `dev` (device id), `sv` (schema version), `u` (server timestamp set with the REST `REQUEST_TIME` transform, so device clocks do not matter). The record type, member id and all content are inside the ciphertext: the cloud sees only opaque blobs and timestamps.
- `users/{uid}/meta/crypto` holds the key-derivation salt and an encrypted check value (to verify the passphrase).
- **Push:** every command writes the record locally and adds it to an **outbox**. The sync engine pushes the outbox debounced (2 s after the last change) in batches of up to 500 writes using the `:commit` endpoint, each write with a precondition on the last known server `updateTime` (optimistic concurrency).
- **Pull:** on app open, on window focus/visibility, every 60 s while visible, and on pull-to-refresh: `:runQuery` for `u > lastPulledAt`, ordered by `u`, paged by 500. Decrypt and apply.
- **Conflicts** (same record changed on two devices before syncing): MVP = the later server write wins, and the losing local version is kept as a **conflicted copy** listed in **Sync center** with "keep mine / keep theirs / merge text". S = field-level merge using the last common version (no conflict when different fields changed).
- **Deletes** are tombstones (`del: true`), purged from the cloud after 90 days.
- **New device bootstrap:** sign in → enter passphrase → full pull (or, for very large data, "bootstrap from a backup file" then incremental pull, to stay inside the daily read quota).
- **Status indicator** (top bar): ✓ synced · ⟳ syncing · ☁̸ offline (N pending) · ⚠ error (tap → Sync center with details and "retry").
- **Quota guard:** the engine counts its reads/writes per day locally and slows to pulls on focus only if it approaches 50% of the free quota.

### 8.4 Account
- One Firebase project (e.g. `team-compass`), Spark plan, **Email/Password** sign-in only, Firestore in production mode in the region nearest to you (the region cannot be changed later).
- You sign in with your email and **one master passphrase** (≥ 12 characters). From it the app derives two separate secrets (§12.2): the Firebase password and the data encryption key. The passphrase itself never leaves the device.
- Security rules allow only your account's uid (hard-coded allowlist; personal app), and only under `users/{uid}/…`. The rules file lives in the repo (`firestore.rules`) as in Rooftop Acres.

---

## 9. Technical architecture

### 9.1 Stack (same base as Rooftop Acres / AOE)
- **TypeScript** (strict), **Vite** (`base: './'`), **Vitest** (unit), **Playwright** (browser tests, phone + desktop viewports).
- **Preact + @preact/signals** for the UI (~10 KB). The one deliberate difference from the games: this app is forms, lists and tables, where a tiny component library saves a lot of code. Everything else (no heavy frameworks, hand-written service worker, plain-REST Firebase) follows the games.
- **IndexedDB** via a tiny in-house wrapper (no library); `localStorage` only for per-device UI preferences.
- **WebCrypto** (PBKDF2, AES-GCM) for encryption. No crypto library.
- **fflate** (small zip library, lazy-loaded) for reading/writing `.xlsx` and ZIP; an in-house minimal sheet XML reader/writer. CSV/TSV parser in-house.
- **Charts:** hand-written SVG components. No chart library.
- **PWA:** `manifest.webmanifest` + hand-written service worker (page network-first, hashed assets cache-first), `version.json` "new version available" check, exactly like Rooftop Acres.
- No analytics, no third-party scripts, no external fonts or images.

### 9.2 Layers
```
 UI (modules' views, design system)            ← reads signals, dispatches commands
   │
 Commands (validate → apply → outbox → undo)   ← the ONLY way data changes
   │
 Repository (typed records in IndexedDB)       ← indexes by type, member, date
   │                         │
 Calc & rules (pure)       Sync engine ⇄ Firestore REST (encrypted)
   │
 IO: export/import, connectors (Smartsheet file, ICS, AI exchange)
```

### 9.3 Commands
- Every change is a command: `{ type: 'win.create', payload, source: 'ui' | 'import:<batch>' | 'ai:<exchange>' | 'sync' }`.
- A command is validated (schema + business rules), applied to the repository in one IndexedDB transaction, queued to the outbox, and pushed onto the **undo stack** (Toast "Undo" for 6 s; `Ctrl+Z` on PC; batch undo for imports and AI accepts).
- Imports (Smartsheet, backups) and AI suggestions use the same commands, so validation and history are identical everywhere.

### 9.4 Module registry (room to grow)
Each feature is a folder under `src/modules/<id>/` exporting one manifest:
```ts
export interface ModuleManifest {
  id: string;                         // 'wins'
  title: string; icon: string;
  routes: Route[];                    // screens
  nav?: { phone?: 'more' | 'plan' | 'tab'; pc?: number /* order */ };
  entities?: EntityDef[];             // record types + schema + migrations
  commands?: CommandDef[];
  nudgeRules?: NudgeRule[];           // §6.15
  quickCapture?: QuickCaptureDef[];   // types in the + menu
  oneOnOne?: { chips?: ChipDef[]; context?: ContextPanelDef[] };
  reportSections?: ReportSectionDef[];// §6.18
  exportSheets?: ExportSheetDef[];    // readable Excel export
  aiPack?: AiPackSectionDef;          // what this module adds to the AI pack
  aiSuggestionKinds?: AiKindDef[];    // what it accepts back
  settings?: SettingsPanelDef;
  searchProviders?: SearchProvider[];
}
```
The shell builds navigation, quick capture, 1:1 chips, Today nudges, reports, exports, AI pack and settings from the registered modules. **Adding a feature = add a folder + one line in `src/modules/index.ts`.** Feature flags in `src/config.ts` can hide unfinished modules.

### 9.5 Connector interface
```ts
export interface Connector {
  id: string;                               // 'smartsheet-file'
  title: string;
  direction: 'import' | 'export' | 'both';
  inputs: ('file' | 'paste' | 'api')[];
  accepts?: string[];                       // ['.xlsx', '.csv']
  read(input: ConnectorInput): Promise<RawTable[]>;           // raw rows
  defaultMapping?(table: RawTable): Mapping;                  // guess columns
  toCommands(table: RawTable, mapping: Mapping, ctx: Ctx): Promise<CommandPreview>; // diff + commands
}
```
- **Built in:** `smartsheet-file` (xlsx/csv/paste → allocation, optional timesheet status), `holiday-ics` and `holiday-paste`, `ics-reminders` (export), `ai-exchange` (pack out, insights in), `backup` (full export/import), `excel-export`.
- **Later:** `smartsheet-api`: Smartsheet's API needs a token and is not meant to be called directly from a web page (no cross-origin support; re-check when building M10), so it needs a tiny proxy, e.g. a free Cloudflare Worker that holds the token and returns sheet rows; the connector then reads from the Worker URL. Check company policy before creating API tokens on a corporate Smartsheet. Other candidates: Outlook/Google calendar files, Microsoft Teams (copy-ready messages first; webhooks only if allowed), SAP Learning (CSV of course progress), OneDrive/Google Drive backup target.

### 9.6 Ready for more users later (not built now)
Records carry `ownerId`; the cloud path is per user; commands carry `actor`. A future "share read-only report with manager" or "member self-check-in" would add a second Firestore path and rules, without changing the record model.

### 9.7 Folder layout
```
src/
  main.tsx                 boot, device detection (body.touch / body.narrow), router, SW registration
  config.ts                APP_NAME, VERSION, feature flags, default thresholds
  app/                     shell: layout, nav, Focus/Full, quick capture, search, command palette, lock screen
  core/
    model/                 entity types (§10), schema versions, migrations
    db/                    IndexedDB wrapper: records, outbox, meta, snapshots, conflicts
    commands/              dispatcher, validation, undo stack
    calc/                  pure: calendar, capacity, utilization, coverage, compliance, goals, pace, readiness, matching
    rules/                 nudge engine + rule registry
    crypto/                key derivation, encrypt/decrypt, passphrase check
    sync/                  firestore REST client, sync engine, conflict handling, quota guard
    io/                    backup export/import, csv, xlsx (lazy), ics, print
  modules/
    members/ stakeholders/ oneonone/ wins/ openpoints/ goals/ skills/ learning/
    allocation/ workload/ leave/ timesheets/ pipeline/ personal/ teamevents/
    today/ pathahead/ lead/ reports/ ai/ settings/
    index.ts               the module registry
  connectors/              smartsheet-file/ holiday/ ics-reminders/ ai-exchange/ backup/ excel-export/
  content/                 question bank, lead playbook, mindset cards, optional packs (skills, learning paths, objectives)
  ui/                      design-system components + svg charts
  styles/                  tokens.css, base.css, print.css
public/                    manifest.webmanifest, sw.js, icon.svg
tests/                     unit/ (vitest), e2e/ (playwright)
docs/PRD.md
firestore.rules
.github/workflows/deploy.yml
```

---

## 10. Data model (TypeScript)

All records share a base. Dates are local calendar dates `YYYY-MM-DD`; timestamps are ISO strings (UTC). IDs are ULIDs (sortable, generated on the device).

```ts
interface BaseRecord {
  id: string;              // ULID
  type: RecordType;        // 'member' | 'win' | ...
  createdAt: string; updatedAt: string;
  rev: number;             // +1 per change
  deletedAt?: string;      // soft delete (tombstone)
  dev: string;             // device id of last change
  src?: string;            // 'ui' | 'import:<batchId>' | 'ai:<exchangeId>'
}

// ---- People
interface Member extends BaseRecord { type: 'member';
  name: string; shortName: string; aliases: string[];
  role?: string; level?: string; track: 'sap-experienced' | 'new-to-sap' | string;
  location?: string; holidayCalendarId?: string; hoursPerDay?: number;
  joinedCompanyOn?: string; joinedTeamOn?: string; sapSince?: string;
  employeeId?: string; email?: string;
  oneOnOneCadenceDays: number; colour: string; tags: string[];
  isMe?: boolean; status: 'active' | 'archived';
  readiness: Record<ReadinessItemId, { done: boolean; on?: string }>;
  personal: { hobbies: PersonalItem[]; goals: PersonalItem[]; birthdayMMDD?: string;
              recognition?: 'public' | 'private' | 'written'; notes?: string };
}
interface PersonalItem { id: string; text: string; lastAskedOn?: string; updates: { on: string; text: string }[] }
interface Stakeholder extends BaseRecord { type: 'stakeholder'; name: string; role?: string;
  relation: 'manager' | 'leadership' | 'pm' | 'staffing' | 'client' | 'other'; notes?: string }

// ---- 1:1, wins, open points
interface OneOnOne extends BaseRecord { type: 'oneOnOne';
  withMemberId?: string; withStakeholderId?: string; date: string; minutes?: number;
  status: 'draft' | 'done'; pulse?: { mood?: 1|2|3|4|5; workload?: 1|2|3|4|5; stress?: 1|2|3|4|5; actualHours?: number };
  notes: string; createdIds: string[]; nextDate?: string; summary?: string }
interface Win extends BaseRecord { type: 'win';
  memberIds: string[]; date: string; title: string; detail?: string; link?: string;
  size: 'small' | 'medium' | 'big'; category: WinCategory;
  inReport: boolean; sharedWithMember: boolean; goalId?: string }
interface OpenPoint extends BaseRecord { type: 'openPoint';
  title: string; detail?: string;
  owner: { kind: 'me' } | { kind: 'member'; id: string } | { kind: 'stakeholder'; id: string };
  audience: 'team' | 'manager' | 'member' | 'private'; memberIds: string[];
  due?: string; priority: 'normal' | 'high'; status: 'open' | 'waiting' | 'done' | 'dropped';
  source: 'oneOnOne' | 'managerOneOnOne' | 'meeting' | 'self' | 'ai'; sourceId?: string;
  parkedForOneOnOne?: string; inReport?: boolean; closedOn?: string; resolution?: string;
  delegation?: { level: 1|2|3|4|5; to: string } }

// ---- Goals, skills, learning
interface Goal extends BaseRecord { type: 'goal';
  memberId: string; title: string; why?: string; category: GoalCategory;
  start: string; due: string; status: 'draft' | 'active' | 'achieved' | 'missed' | 'dropped';
  keyResults: KeyResult[]; checkIns: CheckIn[]; skillIds: string[]; teamObjective?: boolean }
interface KeyResult { id: string; metric: string; unit: '%' | 'hours' | 'count' | 'level' | 'bool';
  baseline: number; target: number; current: number; direction: 'up' | 'down';
  auto?: { metricId: MetricId; params?: Record<string, string> } }
interface CheckIn { on: string; values: Record<string, number>; confidence: 1|2|3|4|5; note?: string }
interface Skill extends BaseRecord { type: 'skill'; name: string; category: string; description?: string }
interface SkillAssessment extends BaseRecord { type: 'skillAssessment';
  memberId: string; skillId: string; level: 0|1|2|3|4; target?: 0|1|2|3|4; targetBy?: string;
  assessedOn: string; source: 'self' | 'lead' | 'evidence' }
interface LearningItem extends BaseRecord { type: 'learningItem';
  memberId: string; title: string; kind: LearningKind; provider?: string; url?: string;
  skillIds: string[]; goalId?: string; pathId?: string; order?: number; plannedHours?: number;
  status: 'planned' | 'in-progress' | 'done' | 'dropped';
  start?: string; due?: string; doneOn?: string; evidenceUrl?: string;
  cert?: { examDate?: string; result?: 'pass' | 'fail'; credentialUrl?: string } }
interface LearningLog extends BaseRecord { type: 'learningLog'; memberId: string; on: string; hours: number; itemId?: string; note?: string }

// ---- Work
interface Project extends BaseRecord { type: 'project'; name: string; code?: string; client?: string;
  kind: 'billable' | 'internal' | 'presales' | 'bench'; start?: string; end?: string; status: 'active' | 'closed' }
interface Allocation extends BaseRecord { type: 'allocation';
  memberId: string; projectId: string; period: 'week' | 'month'; periodStart: string;
  percent?: number; hours?: number; layer: 'smartsheet' | 'manual' | 'plan';
  confidence: 'confirmed' | 'tentative'; batchId?: string; scenarioId?: string }
interface ImportBatch extends BaseRecord { type: 'importBatch'; connector: string; fileName?: string;
  rows: number; mappingId?: string; diff: { added: number; changed: number; removed: number }; undone?: boolean }
interface Workload extends BaseRecord { type: 'workload'; memberId: string; weekStart: string;
  actualHours?: number; overtimeHours?: number; load?: 1|2|3|4|5; stress?: 1|2|3|4|5;
  source: 'oneOnOne' | 'timesheet' | 'manual'; note?: string }
interface Leave extends BaseRecord { type: 'leave'; memberId: string; kind: 'planned' | 'sick' | 'comp-off' | 'other';
  start: string; end: string; halfStart?: boolean; halfEnd?: boolean;
  status: 'planned' | 'approved' | 'taken' | 'cancelled'; note?: string }
interface HolidayCalendar extends BaseRecord { type: 'holidayCalendar'; name: string; location?: string;
  holidays: { date: string; name: string; optional?: boolean }[]; peaks: { start: string; end: string; name: string }[] }
interface TimesheetCheck extends BaseRecord { type: 'timesheetCheck'; memberId: string; due: string;
  kinds: ('weekly' | 'month-end')[]; status: 'submitted' | 'late' | 'missing' | 'excused'; checkedAt: string }
interface Opportunity extends BaseRecord { type: 'opportunity'; name: string; client?: string; sourceStakeholderId?: string;
  log: { on: string; text: string }[]; expectedStart?: string; weeks?: number; probability: number;
  status: 'heard' | 'likely' | 'confirmed' | 'staffing' | 'started' | 'lost';
  roles: { skillIds: string[]; level: 1|2|3|4; count: number }[]; candidateIds: string[]; followUpOn?: string }

// ---- Team, lead, reports, AI
interface TeamEvent extends BaseRecord { type: 'teamEvent'; title: string; kind: TeamEventKind; date: string;
  attendeeIds: string[]; presenterId?: string; topic?: string; notes?: string; worked?: string; pulse?: number }
interface LeadReflection extends BaseRecord { type: 'leadReflection'; weekStart: string;
  wentWell: string; avoided: string; nextWeek: string; energy: 1|2|3|4|5; habits: Record<HabitId, boolean> }
interface LeadAssessment extends BaseRecord { type: 'leadAssessment'; on: string; scores: Record<CompetencyId, 1|2|3|4|5>; notes?: string; fromOthers?: string }
interface NudgeState extends BaseRecord { type: 'nudgeState'; key: string /* ruleId:subject */; snoozedUntil?: string; dismissedOn?: string; reason?: string }
interface Report extends BaseRecord { type: 'report'; kind: 'weekly' | 'monthly' | 'yearInReview';
  periodStart: string; periodEnd: string; memberId?: string; snapshot: ReportSnapshot;
  narrative: { headline?: string; highlights: string[]; risks: string[]; asks: string[]; nextFocus: string[] };
  status: 'draft' | 'final'; sentOn?: string }
interface AiExchange extends BaseRecord { type: 'aiExchange'; direction: 'export' | 'import'; exportId: string;
  options: AiPackOptions; pseudonyms?: Record<string, string>; counts: Record<string, number> }
interface AiSuggestion extends BaseRecord { type: 'aiSuggestion'; exchangeId: string; kind: AiKind;
  subjectRef?: string; title: string; rationale: string; payload: unknown; priority: 'high' | 'medium' | 'low';
  status: 'new' | 'accepted' | 'edited' | 'dismissed' }
interface Settings extends BaseRecord { type: 'settings'; /* §6.22 */ }
interface ConnectorConfig extends BaseRecord { type: 'connectorConfig'; connector: string; mappings: Mapping[] }
```

**Schema versioning:** `schemaVersion` starts at 1. Every change adds a migration `vN → vN+1` (pure function on records), run on load, on import and on sync pull. Tests cover each migration.

---

## 11. Calculations & metric definitions
All in `src/core/calc/` as pure, unit-tested functions. Every number on a report links to one of these.

| # | Metric (id) | Definition |
|---|---|---|
| 11.1 | Working day | A day in the team's working days that is not a public holiday in the member's calendar (optional holidays count as working unless the member has leave). |
| 11.2 | Capacity hours (member, week) `capacity` | Working days in the week × hours per day − leave hours (half day = hours/2). |
| 11.3 | Allocation % (member, week) `allocPct` | Σ confirmed allocation % across projects (monthly allocations apply to each week of that month; hours are converted as hours ÷ (5 × hours/day)). Tentative shown separately. |
| — | Allocated hours | allocPct × capacity (a week with leave has fewer allocated hours). |
| — | Billable utilization (team, period) `utilBillable` | Σ allocated hours on `billable` projects ÷ Σ capacity hours, active members (excluding Me by default). |
| — | Bench (member, week) | allocPct (confirmed) < bench threshold (default 20%). **Bench headcount** = members on bench this week. **Bench weeks** = consecutive bench weeks up to now. |
| 11.4 | Coverage % (day) `coverage` | Members working that day (not on leave/holiday) ÷ active members. Risk if below the minimum (default 60%) or a billable project with ≥ 1 allocated member has none available. |
| 11.5 | Timesheet compliance (member/team, period) `tsCompliance` | due checks with status `submitted` ÷ (all due checks − `excused`). `late` counts as not on time. |
| 11.6 | Load % `load` and gap `gap` | load = actual hours ÷ capacity; if actual hours unknown, load band from perceived load (1→50%, 2→75%, 3→100%, 4→115%, 5→130%). gap = actual hours − allocated hours. |
| 11.7 | Days since last 1:1 / last win | today − date of the last `done` 1:1 / last win for the member. |
| 11.8 | Goal progress & status | KR progress = clamp((current − baseline) ÷ (target − baseline), 0, 1) (reversed for `down`); goal progress = mean of KRs. Expected = elapsed time ÷ (due − start). **On track** if progress ≥ expected − 10 pts; **at risk** if within −10…−25 pts or last confidence ≤ 2; **off track** below −25 pts or past due. |
| 11.9 | Learning pace & ETA | pace = learning hours over the last 28 days ÷ 4 (h/week). ETA (item) = today + remaining planned hours ÷ pace (weeks); no pace → "no ETA". **Stalled** = 0 h in the last 21 days with an item in progress. |
| 11.10 | Readiness score | Weighted checklist (default weights): profile/CV 10 · skills matrix filled 10 · path ≥ 50% 20 · certification done 15 (booked 8) · demo/POC shown 15 · shadowing 10 · raised with manager in 14 days 10 · availability visible 10. Sum 0–100. |
| 11.11 | Skill fit (member, opportunity role) | For each required skill: min(level ÷ required level, 1); fit = mean × 100. Available = allocPct ≤ 50% in the expected start weeks. |
| 11.12 | Wins per member per month | Count of wins with the member in the calendar month. |
| 11.13 | 1:1 adherence | 1:1s held within cadence + 3 days ÷ 1:1s due, per period. |
| 11.14 | Lead habits score | Checked habits ÷ 9 per week (§6.17). |

---

## 12. Security, privacy & compliance

### 12.1 Threats considered
Lost/unlocked phone · someone at your PC · a leaked Firebase config (public by design) · a compromised cloud account · an AI file containing names · a lost passphrase.

### 12.2 Measures
- **End-to-end encryption:** master passphrase → PBKDF2-SHA-256 (600,000 iterations) with a random per-account salt → AES-GCM-256 data key; every record encrypted with a fresh 96-bit IV before leaving the device. The Firebase password is derived separately (PBKDF2 with a different, fixed salt from the email), so the cloud never sees the passphrase or the data key.
- **Trusted device:** the data key is stored as a **non-extractable** CryptoKey in IndexedDB. "High-security mode" (option) keeps it in memory only, asking for the passphrase each session.
- **App lock:** 4–6-digit PIN after idle time (default 5 min phone, 30 min PC) and on start. It is a privacy screen against casual access, not encryption (documented honestly in Settings).
- **Firestore rules:** only your uid, only `users/{uid}/…`; no other collections readable or writable.
- **Lost passphrase = cloud data unreadable.** Mitigations: printable **recovery sheet** at setup (write it down, keep it safe), and regular backups (encrypted with the same passphrase, or plain if you choose).
- **Content Security Policy** meta tag: scripts and styles from self only; `connect-src` limited to the Firebase/Google APIs used.
- **No analytics, no third-party code at runtime.**

### 12.3 Data minimisation (people data)
- Do not store: medical reasons for sick leave, salary, performance ratings, family or health details, anything a member would not be comfortable reading.
- Guideline shown in notes fields: **"Write it as if they will read it."** Keep notes factual and kind (this is also a lead habit).
- Wellbeing scores stay in the app; reports show only load bands, never stress scores (REP-07).
- Birthdays as day + month only, and only if the member shared it.

### 12.4 Compliance notes (decisions for you, see §17)
- **Company policy:** check your employer's data-classification policy before storing colleague information (allocation, leave, wellbeing) in a personal cloud and before giving it to an AI tool. End-to-end encryption reduces risk but does not replace policy. Prefer the AI tool your company approves; keep pseudonymisation ON in AI packs.
- **Data protection laws** (e.g. GDPR or India's DPDP Act, depending on where you work) give people rights over their data: the app supports export per member (year in review / readable export) and hard delete of archived members.
- **Retention:** archived members are hard-deleted after N months (default: off; you set it).
- **Client data:** do not store client-confidential project details; use project codes/neutral names.

---

## 13. Non-functional requirements

| Area | Requirement |
|---|---|
| Browsers | Latest 2 versions: Chrome/Edge (Windows), Safari (iOS/iPadOS, macOS), Chrome (Android), Firefox (desktop) |
| Layout | 360 px phone portrait → 2560 px desktop; phone landscape usable; installable PWA (Add to Home Screen) |
| Performance | Initial JS+CSS < 150 KB gzipped (xlsx, charts, reports lazy-loaded); interactive < 2 s on a mid-range phone on 4G; any local action < 100 ms; lists of 1,000 rows scroll smoothly |
| Offline | Every feature works offline except sync and sign-in; changes queue in the outbox |
| Scale | Designed and tested for 50 members × 5 years (≈ 100k records) |
| Reliability | A change is written to IndexedDB before the UI confirms it; daily local snapshots (14 kept); weekly export reminder; schema migrations tested |
| Sync latency | Push ≤ 5 s after the last change when online; other device sees it ≤ 60 s while open, immediately on open/focus |
| Accessibility | WCAG 2.2 AA (§7.7) |
| Privacy | E2E encrypted cloud data; no tracking (§12) |
| Maintainability | Strict TypeScript, module registry, pure calc functions with tests, one command path for all changes |
| Cost | Free: GitHub Pages, Firebase Spark, no paid services or libraries |

---

## 14. Testing plan

- **Unit (Vitest):** every function in `core/calc` (capacity with holidays/half days, month-end rules incl. weekends/holidays, coverage, utilization, bench weeks, compliance, goal status, pace/ETA, readiness, skill fit); every nudge rule (fixtures per rule: fires / does not fire / snoozed); command validation and undo; migrations; crypto round trip and wrong-passphrase detection; sync engine against a fake Firestore (push batching, preconditions, pull paging, conflict copies, tombstones, offline outbox); Smartsheet mapping (xlsx, csv, paste; alias matching; diff); backup export → import (merge and replace) round trip; AI pack generation (pseudonymisation, free-text exclusion) and insights validation (good file, wrong version, unknown kind, stale export, attempted delete).
- **Browser (Playwright, `--trace off`):** phone (iPhone-size) and desktop viewports: first-run setup → add members → 1:1 with chips → finish → follow-up copy; Focus/Full switch on key screens; quick capture; Smartsheet import wizard with a sample file *created in the test* (no fixtures with real data); weekly report fits one A4 page (print emulation, page count = 1); export/import round trip; offline (network off) capture then sync.
- **Accessibility:** axe checks in Playwright on main screens.
- **CI:** `npm test` and the Playwright smoke suite run before every deploy (as in Rooftop Acres).
- **No dummy data rule** applies to the app, not to tests: tests build their own synthetic records in memory.

---

## 15. Build, deploy, repository layout

- **Repository:** `DarshNiak/P1` (rename optional). Note: GitHub Pages on a **private** repository needs a paid GitHub plan; on a free plan make the repository public (only code is in the repo; team data never is) or upgrade. Decision in §17.
- **Workflow:** `.github/workflows/deploy.yml` identical in shape to Rooftop Acres/AOE: on push to `main` (and `workflow_dispatch`): `npm ci` → `npm test` → `npm run build` → publish `dist/` with `.nojekyll` to the `gh-pages` branch. Turn on Pages once: Settings → Pages → Deploy from a branch → `gh-pages` / root.
- **Vite:** `base: './'` so it runs from `https://<user>.github.io/<repo>/`; emits `version.json` for the "new version available" banner.
- **Firebase:** `src/net/firebase-config.ts` holds the public web config (safe to publish; the rules protect data); `firestore.rules` in the repo, pasted into the console when changed.
- **Scripts:** `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `typecheck`, `test`, `e2e`.
- **Versioning:** `VERSION` in `src/config.ts` (semver), changelog in the About screen; schema version separate from app version.

---

## 16. Milestones / build order

Each milestone: code + unit tests + Playwright smoke on phone and desktop + deployed.

| # | Milestone | Contents | "Done" means |
|---|---|---|---|
| M0 | Skeleton & masters | Vite/TS/Preact, PWA, deploy workflow, app shell (bottom bar / sidebar), Focus/Full switch, hash router, IndexedDB repository, command dispatcher + undo, module registry, Settings, **first-run setup (no dummy data)**, members + Me + stakeholders master, holiday calendars, **full export/import (plain + encrypted)**, local snapshots | Deployed on GitHub Pages; you add your real team on the phone; export → import on PC round-trips |
| M1 | Daily driver: 1:1 + Lead Coach core | **1:1 mode** (carry-over, pulse, chips, notes, prompts, finish + follow-up message), wins (+ Friday win check), open points (manager / team / my promises, ageing), quick capture, search, member profile, **Today** with nudges R01, R02, R05, R10, R16, R19, R22, R24, R25, **Lead Coach core** (weekly habits, reflection, playbook cards, mindset card, manager 1:1 prep pack) | You run every 1:1 of a week from the phone; Today tells you the lead actions for the week |
| M2 | Cloud sync | Firebase project + rules, sign-in with master passphrase, E2E encryption, outbox, push/pull, Sync center (conflicts), status indicator, recovery sheet, app lock | A change on the phone shows on the PC within 60 s; offline edits sync later; cloud shows only ciphertext |
| M3 | Allocation & workload | Projects, allocation grid, **Smartsheet import (xlsx/csv/paste) with mapping, alias matching, diff, batches, undo**, capacity, bench weeks, roll-offs, workload entries from 1:1, allocation vs actual, nudges R04, R12, R18, R20, R21, R23 | Import your real Smartsheet export in < 2 min; see bench, utilization and gaps per member |
| M4 | Leave, coverage & timesheets | Leave, team calendar, coverage rule + conflict warnings, peak/bridge days, roster, timesheet due rules + checklist + reminders copy + compliance %, **.ics reminders export**, nudges R06, R07 | Friday and month-end checks take < 1 min; year-end coverage visible 4 weeks ahead |
| M5 | Goals, skills & learning | Goals with KRs, builder, check-ins, status; skill catalog + matrix + gaps; learning items, logs, certifications, pace/ETA; optional SAP skill pack and learning-path templates; nudges R08, R09 | Each member has an active measurable goal and a learning path with ETA |
| M6 | Pipeline & staffing | Opportunities, manager log, readiness score, bench board, matching, demand vs supply, nudges R03, R11, R13 | Every bench member has a readiness score and an ask logged with your manager |
| M7 | Reports | Weekly + monthly one-pager, snapshots, print/PDF, copy for email, share; member year-in-review; nudge R17 | A weekly report is ready in < 3 min and fits one A4 page |
| M8 | AI Exchange & path ahead | AI pack export (pseudonymised), copy prompt, insights import + validation, AI Inbox, batch undo, forecasts in Path ahead; roadmap view; deterministic forecasts; year plan objectives | Round trip with Claude: pack → insights → accepted goals/learning items appear correctly |
| M9 | Team & polish | Personal/hobbies "ask about" + R15, team events, knowledge-share rota, buddy pairs, R14, Lead self-assessment radar, delegation tracker, readable Excel/CSV export, command palette, shortcuts, accessibility pass, performance pass | Release 1.0 |
| M10+ | Connectors | ~~field-level sync merge~~, ~~scenario compare~~ (built, v1.1.0); Smartsheet API via Worker proxy, calendar/OneDrive targets: **future, see §16.1** | As needed |

Until M2 is done, move data between phone and PC with export/import.

> **M0 built (v0.1.0, 2026-12-21):** Vite + TypeScript + Preact app shell (sidebar on PC, bottom bar on phone, hash routes), Focus ⇄ Full switch (`D`), module registry (`src/modules/index.ts`), IndexedDB storage with an outbox ready for sync, command layer with validation and undo (`Ctrl+Z`, toast Undo), first-run setup with no dummy data (about you + manager, work week, holiday calendar by paste, team by name or pasted list), members (+ Me, archive/restore, permanent delete with typed confirmation, personal section), stakeholders, holiday calendars (paste list in many date formats, `.ics` import, peak periods stored for M4), Settings (team, appearance, data, about), full export (plain or encrypted: PBKDF2-SHA-256 600k → AES-GCM-256 over gzip) and import (merge or replace with a safety snapshot), daily local snapshots (14) with restore, erase device, PWA (manifest, icons, service worker, `version.json` update banner), CSP on the built page. Tests: 24 unit tests (Vitest) and a browser smoke test on phone and desktop sizes (`npm run e2e`). Not built in M0: app lock (comes with sync in M2), the `.tcbak` extension (replaced by `.encrypted.json`, see EXP-02). CI runs the unit tests before deploying; the browser smoke test runs locally only.

> **M2 built (v0.2.0, 2026-12-21):** Firebase over plain REST (`src/core/sync/`): Email/Password account whose password is derived from the master passphrase (PBKDF2 600k, salt from the email); data key from the same passphrase with a random per-account salt in `users/{uid}/meta/crypto` plus an encrypted check value; every record AES-GCM-256 encrypted with its id as additional data; cloud documents hold only `c, iv, rev, del, dev, sv, u`. Push uses `:commit` (atomic, ≤ 500 writes, `updateTime`/`exists` preconditions; `batchWrite` is admin-only, so not usable from the browser); a refused commit triggers a pull and a retry, the third round commits one by one. Pull pages by `(u, __name__)` from a saved cursor with a 30 s overlap. Conflicts: the cloud version wins, ours is kept for the Sync center (keep mine / keep the other). Joining with data on both sides asks: use the cloud data (safety snapshot kept) or merge (newer change wins). Sync runs 2 s after a change, on open, on focus, when back online and every 60 s while visible (paused past half the daily free read quota). Status icon in the top bar, Sync & security page (status, usage, conflicts, forget key, sign out), recovery sheet (print), app lock PIN (4–6 digits, idle timeout, forgot PIN → master passphrase, offline). `firestore.rules` limits each account to `users/{uid}/…` and checks the document shape. Tests: 10 two-device scenarios run against a fake Firestore (unit) and the real Auth + Firestore emulators with the rules (`npm run test:emulator`); browser test PC + phone (`npm run e2e:sync`). Not in M2: high-security mode (key in memory only), change passphrase, field-level merge, cloud purge of 90-day-old tombstones.

> **M1 built (v0.3.0, 2026-12-21):** New records `oneOnOne`, `win`, `openPoint`, `note`, `leadReflection` (id `reflection-<weekStart>`) and `nudgeState` (id `nudge-<key>`), so two devices never create two of them. Pure calculations in `src/core/calc/` (`people.ts`: 1:1 timing and urgency, wins, point ageing and flags, prompts; `nudges.ts`: rules R01, R02, R10, R16, R22, R24, R25 with cycle keys so a snooze holds for one occurrence; `lead.ts`: habits scorecard, follow-up and thanks messages, agenda text, manager prep pack) and content in `src/core/content/coach.ts` (questions by topic, 10 playbook cards, 12 mindset cards, first-90-days list). UI modules: `oneonone` (picker by urgency, `/one-on-one/start/:member` creates or resumes the draft, session with timer, carried-over points and parked notes to tick, pulse, prompt ↻, "ask about", +Point/+Win/+Note, notes autosave after 2 s, context panel in Full mode, Finish sheet with next date, summary and follow-up message, discard, read-only view with reopen), `wins` (wall with filters, Friday check, thank-them and team shout-out texts), `points` (Manager · Team · My promises · All, tick to close, ageing, copy as agenda), `capture` (quick capture sheet, note form, search), `lead` (habits with auto and manual ticks, 4-week trend, mindset card, reflection, playbook, prep) and Today cards (Needs you, Coming up, habits). Toasts now show one confirmation at a time and stay clear of the 1:1 Finish bar. Tests: 49 unit tests; browser test of a full 1:1 on a phone plus PC shortcuts and context panel (`tests/e2e/m1.cjs`, part of `npm run e2e`). Not in M1: nudges R05 (needs leave, M4) and R19 (needs goals, M5); 1:1s with stakeholders (the record supports it; the UI starts 1:1s with members only); the "ask about" update log (R15, M9).

> **M3 built (v0.4.0, 2026-12-21):** New records `project`, `allocation`, `importBatch`, `workload` (id `workload-<memberId>-<weekStart>`) and `connectorConfig` (saved column mapping and ignored names). **Change from §10:** an allocation is a date range (`start`, `end` inclusive, `percent` or `hoursPerWeek`) with a layer (`smartsheet`, `manual`, `plan`) and a confidence, not one record per week; a weekly or monthly sheet becomes ranges by joining equal neighbouring periods. A range counts in a week by its share of that week's working days (holidays from the member's or the default calendar; leave comes with M4). `plan` is your own planning: hatched in the grid, never counted as allocated, never touched by an import, and one tap turns it into a point for your manager. Import (`src/core/import/`): `.xlsx` read without a library (zip + `DecompressionStream`), `.csv`/`.tsv` and pasted cells; header row and columns are guessed (start/end layout or a column per week/month, % as 0–1 or 0–100, hours, d/m/y order) and the mapping is saved; names match on name, alias, e-mail or a unique first name, the rest are mapped or ignored once and remembered. The import replaces Smartsheet allocations only for the people in the file and only inside the file's date window (ranges sticking out are trimmed or split; identical ones stay unchanged; your manual and plan entries stay). Each import is a batch with the replaced records kept, so it can be undone later from Import history (newest first). Pure calculations in `src/core/calc/alloc.ts`: capacity, week %, bands (bench < 20 %, full ≥ 80 %, over > 110 %), bench weeks (counted from the first data and the join date), roll-offs (28 days), allocated vs worked hours and load, billable utilization; nudges R04 (overload or stress), R12 (roll-off with nothing next), R18 (Smartsheet not imported for 14 days), R20 (bench ≥ 2 weeks), R21 (bench but a tentative project ahead), R23 (worked hours far from allocation). The 1:1 Finish now writes the week's workload from the pulse (hours worked last week go to the previous week). UI: Allocation (this-week numbers, bench and roll-off list, grid of allocation or actual load, 4 weeks back + 16 ahead in Full, week detail), member allocation page (weeks, list, add, my plan, allocated vs actual), Projects, import wizard and history, profile and Today cards. Tests: 70 unit tests; browser test of an `.xlsx` import, a pasted weekly re-import, undo, my plan → manager point, hours from a 1:1 and the phone grid (`tests/e2e/m3.cjs`). Not in M3: R21 matching on skills (M5), leave in capacity (M4), scenarios (M10+), the Smartsheet API (M10+).

> **M4 built (v0.5.0, 2026-12-21):** New records `leave` (LEV-01; half days as "first day afternoon only" / "last day morning only"; one-day half day stored as `halfStart`), `dutyDay` (id `duty-<date>`, who is on duty: LEV-07) and `timesheetCheck` (id `ts-<due>-<memberId>`, so two devices never make two). New optional settings: `coverageMinPct` (default 60), `monthEndRule` (`last-working` default, or `last-calendar`), `timesheetHour` (15) and `timesheetDeadline` ("6 pm"), editable in Settings → Coverage & timesheets. Pure calculations: `src/core/calc/leave.ts` (leave days on working days, leave stats per year, coverage per day §11.4 with half days as 0.5: red below the rule or when a billable project has nobody of its allocated people at work, amber when one more absence would break the rule, off on weekends and on a public holiday for everyone; leave conflicts LEV-05; peak periods from the calendars in use; bridge days = one working day between two days off, one of them a public holiday, from the default calendar; red stretches), `timesheets.ts` (due dates TSC-01: Fridays moved to the previous working day when a holiday, month end by the rule, one entry with both labels; who is expected = in the team, not on full-day leave or a public holiday; compliance §11.5 counting only ticked entries; on-time streaks; reminder texts), `reminders.ts` + `src/core/io/ics.ts` (calendar file with stable UIDs, so importing again updates the same events: timesheets for 12 months, weekly/monthly report, reflection, 1:1 series by cadence; floating local times, 75-octet line folding). Leave now lowers capacity (§11.2), so allocated hours drop in a leave week while the % stays. Nudges R05 (no break in 90 days, only once leave is tracked, not when a break is planned within 60 days), R06 (peak periods and bridge days in the next 28 days without someone on duty, and red stretches outside them), R07 (due today from the set hour, and a due date of the last week not fully ticked). UI: Leave & coverage (today, peak periods & bridge days, team calendar as a month grid on PC with coverage % per day and a two-week list on phones, coming up), leave form with the coverage warning, coverage plan per period with people on duty and "Copy plan", peak periods on the holiday calendar, Timesheets (next due date, compliance per member month/year with streaks, coming up and recent), checklist per due date (Submitted / Late / Missing / Excused, mark the rest submitted, team and direct reminder texts to copy), calendar reminders (.ics), leave on the profile, Leave in quick capture, Today cards. Tests: 89 unit tests; browser test with a fixed clock (`tests/e2e/m4.cjs`). Not in M4: leave balance (optional manual info, LEV-08), timesheet status from the Smartsheet import (TSC-07), the roster in the monthly report (M7).

> **M5 built (v0.6.0, 2026-12-21):** New records `goal` (key results and check-ins inside the goal), `skill`, `skillAssessment` (one per member and skill, id `sk-<memberId>-<skillId>`, with its history, so two devices never make two), `learningItem` (the path is a name plus an order on the item, not a separate record) and `learningLog`; settings `learningHoursTarget` (4) and `benchLearningHours` (10). Pure calculations: `src/core/calc/goals.ts` (key-result values, auto key results GOL-06, progress, expected, health per §11.8, SMART hints) and `src/core/calc/learning.ts` (gaps, strength at level ≥ 3, pace, ETA, paths, stalled per §11.9, certifications); content packs in `src/core/content/growth.ts` (C.1 skill list, C.2–C.4 paths, 4 goal templates), loaded only when chosen. Nudges R08, R09, R19 (R19 waits 14 days after a member joins). UI modules `goals`, `skills`, `learning`; profile cards; 1:1 chips "Goal update" and "Learning hours" plus goals in the context panel; quick capture "Learning hours"; settings "Team rules". Tests: 108 unit tests; browser test `tests/e2e/m5.cjs`. Not in M5: team objectives (GOL-07, M8), AI suggestions (GOL-08, M9), R21 matching on skills and R13 (need the pipeline, M6).

> **M6 built (v0.7.0, 2026-12-22):** New record `opportunity` (§10 fields plus role `id`/`title` and `projectId`); default probability per status (heard 20, likely 50, confirmed 80, staffing 90, started 100, lost 0) unless changed by hand. Readiness stays on the member (`readiness[itemId] = { done, on }`); `src/core/calc/pipeline.ts` adds the §11.10 score with items worked out from the data (skills: 3+ assessed; path: a learning path at 50 %+; certification passed, or booked for 8 points; raised: a manager point naming the person in 14 days; a hand tick of "raised" expires after 14 days), §11.11 skill fit and availability (highest confirmed allocation ≤ 50 % in the first 4 start weeks), ranked matches, demand vs supply (Σ probability × head count against people at level ≥ 3) and the bench board. Nudges R03 (bench ≥ 4 weeks, not raised in 14 days), R11 (start within 28 days, roles but no candidate), R13 (skill needed by ≥ 2 likely opportunities, < 2 people at level ≥ 3). UI module `pipeline` (opportunities, bench, demand vs supply, opportunity page with matches, "Plan learning" for gaps, manager log, Ask my manager), readiness card on the profile and in the 1:1, Today card for follow-ups and starts without a candidate, quick capture "Pipeline news", search, manager prep pack "Staffing asks" and "Pipeline questions". Tests: 123 unit tests; browser test `tests/e2e/m6.cjs`. Not in M6: R21 on skills, roadmap and staffing forecasts (FWD-02/03, M8), AI candidate suggestions (M8).

> **M7 built (v0.8.0, 2026-12-22):** New record `report` (§10: kind, period, memberId for a year in review, `snapshot`, `narrative`, status draft/final, sentOn, plus `showLoad`); narrative lists are cut to 3 lines (highlights 10 for a year in review). `openPoint.inReport` (optional) feeds "Risks & asks": manager points become asks. `src/core/calc/report.ts` builds the frozen snapshots: weekly (REP-03: billable utilization §11.3 for the week, bench headcount and longest bench, timesheet compliance §11.5, wins; staffing per member with status and readiness; learning; computed risks for the next 14 days: red coverage stretches, allocation over 110 %, roll-offs with nothing next, opportunities without a candidate), monthly (REP-04: the same tiles averaged over the month's weeks so far, change vs last month and a 6-month series; goals per member with the key goal; bench trend, opportunities by status, expected placements; skill-level moves; leave and coverage next month) and year in review (REP-08/MEM-07, any range). Without allocation data the staffing tiles show "—" instead of everyone on the bench. Next focus starts from the current nudges minus day-to-day ones (R07, R16, R17, R18, R22, R24, R25). R17: weekly from Friday 16:00 to Sunday; monthly from 16:00 on the last working day (timesheet month-end rule) and for the first 5 days of the next month. UI module `reports` (list, generate with previous/next period, story editor with suggestions, save draft / final, mark sent, delete, refresh numbers on drafts), A4 print stylesheet, copy for email (HTML with inline styles via ClipboardItem, plain text fallback), share (HTML file via the Web Share API where files can be shared, else text), load-band toggle (REP-07), year in review from the profile, search. Tests: 130 unit tests; browser test `tests/e2e/m7.cjs` (includes a PDF page count: weekly and monthly print on one A4 page). Not in M7: custom report sections from modules (REP-09), team events in "People" (M9).

> **M8 built (v0.9.0, 2026-12-22):** New records `objective` (team objective: code, title, why, year, 1–6 team key results with `metric` = bench-headcount | billable-util | skill-strength | wins-per-member-month | certified-members | timesheet-compliance | overload-share | reports-sent | learning-hours | manual, target, direction, optional baseline/skill/current), `reminder` (one-off dated reminder, shown on Today as R26 with a Done action), `aiExchange` (export: options, pseudonym map code → id, counts; import: summary, forecasts, risks, lead coaching, warnings) and `aiSuggestion` (§10, plus `applied` = records created and the previous state of records changed, for undo). `src/core/calc/plan.ts`: team metrics as of any day and a monthly trend (FWD-01), the §1.3 pack (C.5; O2 only when a "CAP (Node.js)" skill exists, O7 typed in until the self-assessment arrives in M9), 12-week bench/capacity forecast, goal finish at the current pace, expected staffing from candidates × probability (FWD-03), roadmap per person and quarter (FWD-02). `src/core/ai/pack.ts`: the pack (AIX-02) with Appendix D instructions, the payload of every allowed kind and the response JSON Schema; codes P1…, ME, S1…, J1…, OP1… (opportunities, so they never clash with objective codes O1…), G1…; names, short names, aliases, first names, stakeholders, projects, clients and the team name are replaced inside every text; free text (notes, point details, win details, reflections, pipeline log) only when chosen; private points only with free text. `src/core/ai/insights.ts`: reads a file or a pasted answer (also from a fenced JSON block), checks format, version and `basedOnExportId` (warns after 14 days), refuses unknown kinds, unknown people, skills, goals and opportunities, maps codes back, and turns an accepted suggestion into ordinary changes (tagged `ai:<exchangeId>`) checked by the normal record rules; no deletes, no changes to members, stakeholders or names; `teamEvent.create` becomes a reminder until team events exist (M9); `report.narrative` fills the latest draft report. Batch undo per import. UI modules `plan` (Path ahead: year plan, roadmap, forecasts with AI forecasts beside them, FWD-04) and `ai` (export with options and Copy prompt, import by file or paste, AI Inbox with preview, Accept / Edit & accept / Dismiss, keep all tips & reminders, undo all, history), Today card for suggestions waiting, AI coaching tips on the Lead page. Tests: 139 unit tests; browser test `tests/e2e/m8.cjs` (round trip with a pack checked for names). Not in M8: quarter review snapshots (FWD-05), year plan objectives in the monthly report.

> **M9 built (v1.0.0, 2026-12-22):** New records `teamEvent` (§ data model, plus `status` planned | held | cancelled; held = in the past, or today with pulse / what worked), `buddyPair` (mentor, mentee, start, end, focus), `teamIdea` (title, kind, cost, effort, used on) and `leadAssessment` (one per month, id `assess-YYYY-MM`, scores 1–5 per competency, notes, what others said). `openPoint.delegation` gains `on`. Settings gain `rotaWeeks` (default 4) and the first-90-days ticks. `src/core/calc/team.ts`: upcoming birthdays and anniversaries (29 Feb → 28 Feb; a first anniversary needs a full year), last/next event, pulse per kind, rota (never presented first, then longest ago; topic = learning in progress, else planned), next session due, buddy suggestions (fewest mentees, a new mentor when re-pairing), pair due after 91 days, assessment average and change vs the first of the year (team metric `lead-assessment` for O7, which is no longer typed in), delegation candidates (a skill named in the point at level 2+, then least allocated, then fewest open points), the B.3 checklist (8 items from the data, 3 by hand). Nudges R14 (30 days without an event, unless one is planned in the next 14 days; not in the first 30 days of the app) and R15. The AI kind `teamEvent.create` now creates a planned event. Readable export (`src/core/io/readable.ts`, `xlsxWrite.ts`): sheets Team, Allocation (12 weeks, confirmed with tentative in brackets), Assignments, Leave, Wins, Open points (no private), Goals, Skills, Learning, Pipeline, Team events; CSV with BOM and formula-injection guard; .xlsx as a stored zip with a bold, frozen header row, readable by the app's own importer. Command palette and shortcuts (`src/app/Palette.tsx`). Accessibility: `tests/e2e/a11y.cjs` runs axe-core on 24 pages (desktop light and dark, phone) and fails on serious or critical problems; `--text-3` darkened in light and lightened in dark for 4.5:1. Performance: lazy route views (`src/ui/lazy.tsx`, the Smartsheet import) warmed when idle so they work offline; `teamData()` memoised per change. Fixed: the birthday picker lost a day or month picked alone. Tests: 148 unit tests; browser tests `m9.cjs` and `a11y.cjs`.

> **M10 built (v1.1.0, 2026-12-22):** Scenarios (ALC-10): new record `scenario` (name, note, `hiddenIds` = real allocations taken away or changed, status open | applied, appliedOn); `allocation.scenarioId` marks an assignment that exists only in a scenario and is left out of every real calculation, import, project and report. `src/core/calc/scenario.ts`: scenario context (real minus hidden plus its own), 12-week comparison (billable %, allocated %, bench < 20 % and over 110 % per week, averages, per person), apply (hidden deleted, own become manual allocations, scenario marked applied; one undoable batch) and delete (with its assignments). UI `/allocation/scenarios` and `/allocation/scenarios/:id`. Field-level sync merge: each device keeps a merge base (the last synced version of a record with a local change waiting; IndexedDB v3 store `base`); when the cloud has a newer version, `src/core/sync/merge.ts` does a three-way merge per field (objects recursively, lists of items with ids by id, other lists as sets); only the same field changed on both sides, or delete vs edit, becomes a conflict, which now lists the fields. Merges are pushed back and noted in meta `sync.merged`. Tests: 157 unit tests, 11 emulator sync tests (including the merge scenario), browser test `m10.cjs`.

> **After 1.1 (v1.1.1 – v1.3.1, 2026-12-22):** Coverage plan: people on duty and project backups can be named people from outside the team (`dutyDay.others`, `byProject[].others`); a backup per project per day (`dutyDay.byProject`), a confirmed backup closes a billable project gap; choosing a backup on one day suggests the same people on the other days of the plan (`tentative`, does not close a gap) with *Confirm all* or per day; a different choice on a day changes only that day. Plans open from the Leave page (*Plan coverage*), its Today card, *Plan cover* on each upcoming leave and the leave form (`/leave/plan/:start/:end/:leave`). Performance: load test `tests/e2e/bench.cjs` (20 people, 5 years, ~17k records; `SCALE=2` ~34k, `THROTTLE=4` slow phone): app open 0.9 s (2.2 s heavy on a slow phone), pages < 0.1 s (0.1–0.3 s heavy); leaves and held 1:1s are grouped per person once per change; the daily snapshot is written when idle.

### 16.1 Future (not planned yet; build when needed)

| # | Item | What it gives | Before building |
|---|---|---|---|
| F1 | **Smartsheet API** (connector `smartsheet-api`) | Allocation refreshes by itself, no export or paste | Smartsheet's API cannot be called from a web page (no cross-origin), so it needs a small proxy (e.g. a free Cloudflare Worker holding the API token and returning sheet rows); the connector reads from the Worker URL and reuses the import mapping, matching, diff and batches. **Check company policy** on personal API tokens for the corporate Smartsheet first. Until then the xlsx/csv/paste import stays. |
| F2 | **Calendar** | Leave, 1:1s and reminders in Outlook / Google calendar | Today: `.ics` export of reminders. Next step: a subscribable calendar or direct sync, which needs a Microsoft / Google sign-in from the app; a company Microsoft account may need IT admin consent for the app. |
| F3 | **OneDrive / Google Drive backups** | Encrypted backup saved to your drive automatically (e.g. weekly) | Same sign-in and consent question as F2; the file stays encrypted with the backup passphrase. |
| F4 | **Sharing with others** (§9.6) | A read-only report link for your manager; members filling their own check-in | A second Firestore path and rules; the record model already carries `ownerId` and `actor`. Only if you want others in the app. |
| F5 | **Archive old years** | Keeps opening fast past ~10 years of data | Move closed years into an archive (kept in backups, loaded on demand). Not needed at 5 years (see the load test above). |

Suggested order: use the app for a few weeks and fix what you notice; then F1 if the policy allows it and the manual import feels slow; F2/F3 together if the company allows the sign-in.


---

## 17. Open questions & decisions needed

| # | Question | Default if not answered |
|---|---|---|
| Q1 | App name? | *Team Compass* |
| Q2 | Repository `P1` is private: make it public (code only) or use a paid GitHub plan for Pages? | Make public; no data ever in the repo |
| Q3 | Does company policy allow team data (encrypted) in a personal Firebase project and pseudonymised data in an AI tool? Which AI tool is approved? | Build as specified; you confirm before entering real data |
| Q4 | Office location(s) and holiday calendar(s) of the team; any members in other locations? | One calendar, entered by you |
| Q5 | Smartsheet layout: weekly or monthly allocation? % or hours? Column names? (an export with names removed is enough to design the default mapping) | Mapping wizard handles any layout |
| Q6 | Is timesheet submission visible anywhere you can export, or always a manual check? | Manual checklist |
| Q7 | Hours per day and working days (e.g. 8 h or 9 h; Mon–Fri)? | 8 h, Mon–Fri |
| Q8 | Month-end rule: last calendar day or last working day? | Last working day |
| Q9 | 1:1 cadence: weekly or every two weeks? | Every 14 days |
| Q10 | Report format your leadership prefers: PDF attachment, email body, or slide? | PDF + email body |
| Q11 | Firebase region (nearest to you)? | Nearest region to your office |

---

## 18. Appendices

### Appendix A — 1:1 question bank (app content)
*Check-in:* How are you, really, this week? · What's on your mind? · What would make next week a great week?
*Wins & pride:* What are you proud of from the last two weeks, even something small? · What did you learn that surprised you?
*Workload:* How full does your plate feel, 1 to 5? · What is taking more time than it should? · Is there anything I can take off your plate or unblock?
*Bench & readiness:* What kind of project would you love to be on? · What would make you feel ready for a client project? · What's one thing we can show managers this month that you built?
*Learning:* What did you learn this week? · Where are you stuck in your learning path? · Would pairing with someone help?
*Feedback for me:* What could I do differently to support you? · Is there anything I said or did that didn't land well?
*Career:* Where do you want to be in a year? · Which skill would change the most for you if you mastered it?
*Team:* How is the team working together? · Who helped you recently?
*Personal (only what they share):* How is ‹hobby/personal goal› going?

### Appendix B — Lead playbook (app content)

**B.1 Situation cards** (each card in the app: why · steps · phrases · traps)

1. **Running a great 1:1** — It is their meeting. Steps: start with them (how are you), review carried-over points, their topics first, then yours, agree actions with owners, send the recap. Trap: turning it into a status meeting.
2. **Asking your manager for project visibility** — Steps: bring a one-line ask per person ("A is ready for a CAP role from February; readiness 72/100; demo shown"), ask which projects are coming and who decides, offer help (pre-sales demo, POC), agree a follow-up date. Phrase: "What would make you confident to propose A for the next CAP opportunity?" Trap: asking only "any projects?" without a concrete ask.
3. **Turning a small win into visibility** — Log it the same day, thank the person specifically, include it in the weekly report, mention it in your manager 1:1 with the impact.
4. **Feedback with SBI (Situation – Behaviour – Impact)** — "In yesterday's demo (S), you explained the CDS model step by step (B); the PM understood the design in 5 minutes (I)." Same for corrective feedback, in private, followed by "What do you think?"
5. **When someone is overloaded** — Notice (signals), ask, do not judge; make the work visible; remove, delay or hand over tasks; suggest rest; follow up in a week. Phrase: "What can we stop or delay?"
6. **Motivating someone long on the bench** — Acknowledge it honestly; give a concrete 4-week plan (learning + demo + shadowing); make progress visible every week; involve them in internal work with real users; keep asking your manager with evidence.
7. **Delegating** — Pick tasks that grow the person, agree the level (1: do as I say … 5: fully own it), define "done", check in, don't take it back at the first problem.
8. **Saying no / protecting the team** — Show capacity numbers, offer options (later, less, someone else), escalate early with data.
9. **Handling a conflict** — Talk to each person separately first, focus on behaviour and impact, then together on the shared goal; write down the agreement.
10. **Your first 90 days as a lead** — see B.3.

**B.2 Mindset cards (one per week)**
Your output is now the team's output · Ask before you solve · Praise in public, correct in private · Small wins compound · Make your manager's job easy: bring options, not only problems · Clarity is kindness · Protect focus time for others · Consistency builds trust: keep your promises · Learn in public with your team · Rest is part of performance · Feedback is a gift, also upward · Be the example of the habits you ask for.

**B.3 First 90 days checklist**
First 1:1 with everyone (career goals, how they like to work) · skills matrix baseline · goal for each person · agreed 1:1 cadence · manager expectations written down · first weekly report sent · first team event · first knowledge-share session · buddy pairs set · readiness plan for each bench member · first self-assessment.

### Appendix C — Optional content packs (loaded only on request)

**C.1 SAP skill catalog (starter)**
*ABAP:* ABAP (classic), ABAP OO, ABAP CDS, AMDP, ABAP RESTful Application Programming Model (RAP), ABAP Cloud / clean core, ABAP unit testing, abapGit/gCTS.
*BTP & CAP:* SAP BTP fundamentals (accounts, entitlements, services), CAP (Node.js), CAP (Java), CDS modelling, CAP security (XSUAA/IAS, roles), SAP HANA Cloud, MTA build & deploy (Cloud Foundry), Kyma basics, Destinations & connectivity, SAP Event Mesh/eventing, SAP Integration Suite basics, CI/CD service.
*UI:* SAPUI5, Fiori elements & annotations, Fiori launchpad / Work Zone.
*Foundations:* JavaScript/TypeScript, Node.js, SQL, Git, REST/OData, testing.
*Domain:* S/4HANA business processes (overview), one module of choice (e.g. SD, MM, FI).
*Professional:* client communication, estimation, demo/presentation, documentation.

**C.2 Learning path — SAP experienced (ABAP → ABAP Cloud & CAP)**
Q1: ABAP Cloud & RAP fundamentals (CDS, behaviour definitions, managed RAP), clean-core concepts, abapGit, BTP basics on a trial account.
Q2: CAP (Node.js): CDS modelling, services, custom handlers, Fiori elements on CAP, security; deploy to Cloud Foundry.
Q3: Side-by-side extensions: CAP consuming S/4HANA APIs (destinations), events, MTA/CI-CD; certification attempt (e.g. an SAP back-end developer certification for ABAP Cloud or CAP; check current exam names on SAP Learning).
Q4: Lead an internal POC; mentor a buddy; specialise (Integration Suite or advanced Fiori/UI5).

**C.3 Learning path — new to SAP (→ BTP CAP developer)**
Q1: SAP fundamentals (what ERP/S/4HANA does, key processes, Fiori launchpad), JavaScript/Node.js and SQL refresh, Git; CAP getting started (sample "bookshop" style app), CDS basics.
Q2: CAP deeper (services, handlers, testing), Fiori elements on CAP, SAP HANA Cloud basics, deploy on BTP trial; buddy sessions with an ABAP colleague; build a small internal tool as a demo.
Q3: Certification (CAP back-end developer, check current name), consume S/4HANA sandbox APIs (SAP Business Accelerator Hub), demo to managers; shadow a project.
Q4: Contribute on a client project; present at knowledge-share; plan next specialisation.

**C.4 Learning path — Me (lead)**
Same technical path as C.2 (lead by example), plus leadership: coaching and 1:1s, feedback (SBI), delegation, stakeholder communication, planning & estimation; one lead book or course per quarter; monthly self-assessment.

**C.5 2027 team objectives** — §1.3 table, created as team goals with auto key results.

### Appendix D — AI pack instructions (embedded in every pack)
```
You are helping a team lead plan their team. This file contains their team data
(pseudonymised: P1..Pn are people, S1.. stakeholders, J1.. projects) and a
"purpose". Today's date is in "today".

Do:
1. Read "options.purpose" and focus on it. For "full review" cover staffing,
   learning paths, goals, workload balance, team building and lead coaching.
2. Base every suggestion on the data. Cite the numbers you used in "rationale".
3. Prefer small, concrete, measurable next steps with dates within the horizon.
4. Give special attention to people on the bench: readiness gaps, learning
   steps, demos, and concrete asks the lead can bring to their manager.
5. For lead coaching, suggest specific behaviours to try this week.

Answer with ONE JSON document that validates against "responseSchema":
  format "team-compass.ai-insights", version 1, basedOnExportId = this exportId,
  generatedAt, summary (≤ 120 words), suggestions[], forecasts[], risks[],
  leadCoaching[]. Use only the allowed suggestion kinds. Refer to people only
  by their P-codes. Never suggest deleting data or changing names.
Return the JSON as a downloadable file named
team-compass-ai-insights-<today>.json (or as a single JSON code block).
```

**Insights file (shape):**
```json
{
  "format": "team-compass.ai-insights",
  "version": 1,
  "basedOnExportId": "01J…",
  "generatedAt": "2027-01-08T10:00:00Z",
  "summary": "…",
  "suggestions": [
    { "id": "s1", "kind": "learning.create", "personRef": "P3", "priority": "high",
      "title": "Build CAP bookshop-style demo and show it to S1",
      "rationale": "P3 on bench 52 wk; readiness 40; CAP level 1 → target 3 by Q2",
      "payload": { "title": "…", "kind": "hands-on project", "plannedHours": 20, "due": "2027-02-12", "skills": ["CAP (Node.js)"] } }
  ],
  "forecasts": [
    { "kind": "learning-path", "personRef": "P3", "horizon": "2027-Q2", "items": [ { "title": "…", "eta": "2027-03-15" } ] },
    { "kind": "staffing", "items": [ { "personRef": "P1", "expected": "2027-03", "confidence": "medium", "why": "…" } ] }
  ],
  "risks": [ { "title": "…", "personRef": "P2", "severity": "medium", "mitigation": "…" } ],
  "leadCoaching": [ { "title": "…", "why": "…", "tryThisWeek": "…" } ]
}
```

### Appendix E — Glossary
**Allocation:** planned share of a person's time on a project (from Smartsheet or your plan). **Actual workload:** what the person really worked/felt. **Bench:** allocation below the bench threshold. **Capacity:** working hours after holidays and leave. **Coverage:** share of the team available on a day. **KR:** key result, the measurable part of a goal. **Nudge:** a suggested next action from a rule. **Readiness:** how prepared a person is to be staffed. **Roll-off:** an allocation ending. **Snapshot:** a frozen copy of a report or of the local database. **Focus/Full:** the two UI densities.
