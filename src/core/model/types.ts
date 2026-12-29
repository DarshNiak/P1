// Record types (PRD §10). Every stored item is a record with the same base fields.
// New modules add their own record types by extending RecordMap (declaration merging), e.g.
//   declare module '../../core/model/types' { interface RecordMap { win: Win } }
import type { ISODate } from '../dates';

export interface BaseRecord {
  /** ULID made on the device */
  id: string;
  type: RecordType;
  createdAt: string;
  updatedAt: string;
  /** +1 on every change (sync uses it to spot conflicts) */
  rev: number;
  /** Set when deleted: the record stays as a tombstone so every device learns of the delete */
  deletedAt?: string;
  /** Device of the last change */
  dev: string;
  /** Where the last change came from: 'ui' | 'import:<batch>' | 'ai:<exchange>' | 'undo' | 'restore' */
  src?: string;
}

export interface Settings extends BaseRecord {
  type: 'settings';
  teamName: string;
  /** 0 = Sunday … 6 = Saturday */
  workingDays: number[];
  hoursPerDay: number;
  weekStart: 0 | 1 | 6;
  defaultCalendarId?: string;
  setupDone: boolean;
  /** Count the lead (Me) in team metrics */
  countMeInMetrics: boolean;
  // M4 (optional: older data has none; the calculations use the defaults in src/config.ts)
  /** Minimum share of the team at work on a working day (LEV-04) */
  coverageMinPct?: number;
  /** Month-end timesheet date: the last working day (default) or the last calendar day (TSC-01) */
  monthEndRule?: 'last-working' | 'last-calendar';
  /** Hour (0–23) from which the timesheet nudge shows on a due day, also the time of .ics reminders */
  timesheetHour?: number;
  /** Deadline text used in the reminder message, e.g. "6 pm" */
  timesheetDeadline?: string;
  // M5
  /** Weekly learning-hours target per member (LRN-06, default 4) */
  learningHoursTarget?: number;
  /** Weekly learning-hours target for a member on bench (default 10) */
  benchLearningHours?: number;
  // M9
  /** Knowledge-share rota: each member presents every N weeks (TBD-02, default 4) */
  rotaWeeks?: number;
  /** First-90-days checklist (LEAD-09): items you ticked by hand, and whether the card is hidden */
  first90?: Record<string, boolean>;
  first90Hidden?: boolean;
}

export type Track = 'sap-experienced' | 'new-to-sap' | (string & {});
export const TRACK_LABELS: Record<string, string> = { 'sap-experienced': 'SAP experienced', 'new-to-sap': 'New to SAP' };
export const trackLabel = (t: Track) => TRACK_LABELS[t] ?? t;

export interface PersonalItem {
  id: string;
  text: string;
  lastAskedOn?: ISODate;
  updates: { on: ISODate; text: string }[];
}

export type RecognitionStyle = 'public' | 'private' | 'written';

export interface Member extends BaseRecord {
  type: 'member';
  name: string;
  shortName: string;
  /** Other spellings (Smartsheet, timesheets) used to match imported rows */
  aliases: string[];
  role?: string;
  level?: string;
  track: Track;
  location?: string;
  holidayCalendarId?: string;
  /** Overrides the team's hours per day */
  hoursPerDay?: number;
  /** Usual work-from-home weekdays (0 = Sunday … 6 = Saturday), any number */
  wfhDays?: number[];
  /** Useful links for this person (their project wiki, timesheet, CV, …) */
  links?: LinkItem[];
  joinedCompanyOn?: ISODate;
  joinedTeamOn?: ISODate;
  sapSince?: ISODate;
  employeeId?: string;
  email?: string;
  oneOnOneCadenceDays: number;
  colour: string;
  tags: string[];
  /** The lead's own profile */
  isMe?: boolean;
  status: 'active' | 'archived';
  archivedOn?: ISODate;
  /** Staffing readiness checklist (PRD §6.12), filled from M6 */
  readiness: Record<string, { done: boolean; on?: ISODate }>;
  personal: {
    hobbies: PersonalItem[];
    goals: PersonalItem[];
    /** "MM-DD" only, and only if the member shared it */
    birthdayMMDD?: string;
    recognition?: RecognitionStyle;
    notes?: string;
  };
  notes?: string;
}

export type StakeholderRelation = 'manager' | 'leadership' | 'pm' | 'staffing' | 'client' | 'other';
export const RELATION_LABELS: Record<StakeholderRelation, string> = {
  manager: 'Manager', leadership: 'Leadership', pm: 'Project manager', staffing: 'Staffing / resourcing', client: 'Client', other: 'Other',
};

export interface Stakeholder extends BaseRecord {
  type: 'stakeholder';
  name: string;
  role?: string;
  relation: StakeholderRelation;
  email?: string;
  notes?: string;
  status: 'active' | 'archived';
}

export interface Holiday { date: ISODate; name: string; optional?: boolean }
export interface PeakPeriod { name: string; start: ISODate; end: ISODate }

export interface HolidayCalendar extends BaseRecord {
  type: 'holidayCalendar';
  name: string;
  location?: string;
  holidays: Holiday[];
  peaks: PeakPeriod[];
}

// ---- M1: 1:1s, wins, open points, notes, lead coach, nudge state

export type Scale5 = 1 | 2 | 3 | 4 | 5;
export interface Pulse { mood?: Scale5; workload?: Scale5; stress?: Scale5; actualHours?: number }

export interface OneOnOne extends BaseRecord {
  type: 'oneOnOne';
  withMemberId?: string;
  withStakeholderId?: string;
  date: ISODate;
  /** When the session was started (ISO time), for the timer */
  startedAt?: string;
  minutes?: number;
  /** missed: it did not happen (someone was unavailable); `nextDate` is the new date, `summary` a short note */
  status: 'draft' | 'done' | 'missed';
  /** For a missed 1:1: who was unavailable */
  missedBy?: MissedBy;
  pulse: Pulse;
  notes: string;
  /** Records created during the session (points, wins, notes) */
  createdIds: string[];
  /** Open points ticked off during the session */
  closedIds: string[];
  nextDate?: ISODate;
  summary?: string;
  /** Per allocated project: how it is going for them and what was said */
  projects?: ProjectCheck[];
}

export type MissedBy = 'member' | 'me' | 'both' | 'other';
export const MISSED_BY_LABELS: Record<MissedBy, string> = { member: 'They were unavailable', me: 'I was unavailable', both: 'Both of us', other: 'Other reason' };
export const MISSED_BY_SHORT: Record<MissedBy, string> = { member: 'they were unavailable', me: 'I was unavailable', both: 'both unavailable', other: 'cancelled' };

export type ProjectHealth = 'good' | 'concern' | 'risk';
export const PROJECT_HEALTH_LABELS: Record<ProjectHealth, string> = { good: 'On track', concern: 'Some concerns', risk: 'At risk' };
export interface ProjectCheck { projectId: string; health?: ProjectHealth; note?: string }

export type WinSize = 'small' | 'medium' | 'big';
export type WinCategory = 'learning' | 'delivery' | 'helping' | 'initiative' | 'feedback' | 'certification' | 'behaviour' | 'other';
export const WIN_CATEGORY_LABELS: Record<WinCategory, string> = {
  learning: 'Learning', delivery: 'Delivery', helping: 'Helping others', initiative: 'Initiative',
  feedback: 'Client / feedback', certification: 'Certification', behaviour: 'Behaviour', other: 'Other',
};
export const WIN_SIZE_LABELS: Record<WinSize, string> = { small: 'Small', medium: 'Medium', big: 'Big' };

export interface Win extends BaseRecord {
  type: 'win';
  memberIds: string[];
  date: ISODate;
  title: string;
  detail?: string;
  link?: string;
  size: WinSize;
  category: WinCategory;
  inReport: boolean;
  sharedWithMember: boolean;
  goalId?: string;
}

export type PointOwner = { kind: 'me' } | { kind: 'member'; id: string } | { kind: 'stakeholder'; id: string };
export type PointAudience = 'team' | 'manager' | 'member' | 'private';
export type PointStatus = 'open' | 'waiting' | 'done' | 'dropped';
export const AUDIENCE_LABELS: Record<PointAudience, string> = { team: 'Team', manager: 'For my manager', member: 'With a member', private: 'Private' };
export const POINT_STATUS_LABELS: Record<PointStatus, string> = { open: 'Open', waiting: 'Waiting', done: 'Done', dropped: 'Dropped' };

export interface OpenPoint extends BaseRecord {
  type: 'openPoint';
  title: string;
  detail?: string;
  owner: PointOwner;
  audience: PointAudience;
  memberIds: string[];
  due?: ISODate;
  priority: 'normal' | 'high';
  status: PointStatus;
  source: 'oneOnOne' | 'managerOneOnOne' | 'meeting' | 'self' | 'ai';
  sourceId?: string;
  /** Last time it was followed up (manager points: R10) */
  followedUpOn?: ISODate;
  closedOn?: ISODate;
  resolution?: string;
  /** Show under "Risks & asks" in the weekly/monthly report (REP-03) */
  inReport?: boolean;
  /** LEAD-06: handed to a member as a growth opportunity; 1 = do as I say … 5 = fully own it */
  delegation?: { level: 1 | 2 | 3 | 4 | 5; to: string; on: ISODate };
}

/** A free note about one or more members; "for next 1:1" puts it on that member's 1:1 agenda (ONE-11). */
export interface Note extends BaseRecord {
  type: 'note';
  memberIds: string[];
  date: ISODate;
  text: string;
  forOneOnOne: boolean;
  /** The 1:1 in which it was discussed */
  discussedIn?: string;
}

export interface LeadReflection extends BaseRecord {
  type: 'leadReflection';
  /** One per week: id is "reflection-<weekStart>" so two devices never make two */
  weekStart: ISODate;
  wentWell: string;
  avoided: string;
  nextWeek: string;
  energy?: Scale5;
  /** Habits ticked by hand (the app checks the others from data) */
  habits: Record<string, boolean>;
  /** The week's mindset card "try this" is done */
  mindsetTried: boolean;
  done: boolean;
}

/** Snoozed / dismissed nudges; id is "nudge-<key>" so every device shares one state per nudge. */
export interface NudgeState extends BaseRecord {
  type: 'nudgeState';
  key: string;
  snoozedUntil?: ISODate;
  dismissedOn?: ISODate;
  reason?: string;
}

// ---- M3: projects, allocation (Smartsheet), import batches, workload

export type ProjectKind = 'billable' | 'internal' | 'presales' | 'bench';
export const PROJECT_KIND_LABELS: Record<ProjectKind, string> = { billable: 'Billable', internal: 'Internal', presales: 'Pre-sales', bench: 'Bench activity' };

export interface Project extends BaseRecord {
  type: 'project';
  name: string;
  code?: string;
  client?: string;
  kind: ProjectKind;
  start?: ISODate;
  end?: ISODate;
  status: 'active' | 'closed';
  /** Other spellings seen in imports */
  aliases: string[];
}

export type AllocationLayer = 'smartsheet' | 'manual' | 'plan';
export const LAYER_LABELS: Record<AllocationLayer, string> = { smartsheet: 'Smartsheet', manual: 'Manual', plan: 'My plan' };

/**
 * Someone on a project for a date range (inclusive), at a % of their time or hours per week.
 * (PRD §10 stores one record per week or month; a range is the same information in far fewer records:
 * a weekly or monthly import becomes ranges by joining equal neighbouring periods.)
 */
export interface Allocation extends BaseRecord {
  type: 'allocation';
  memberId: string;
  projectId: string;
  start: ISODate;
  end: ISODate;
  percent?: number;
  hoursPerWeek?: number;
  layer: AllocationLayer;
  confidence: 'confirmed' | 'tentative';
  batchId?: string;
  role?: string;
  note?: string;
  /** M10: belongs to a what-if scenario only; never counted in the real plan */
  scenarioId?: string;
}

/** M10 (ALC-10): a what-if on top of the current plan. Its own assignments are allocations with `scenarioId`;
 *  `hiddenIds` are real allocations it takes away (removed or changed in the scenario). */
export interface Scenario extends BaseRecord {
  type: 'scenario';
  name: string;
  note?: string;
  hiddenIds: string[];
  status: 'open' | 'applied';
  appliedOn?: ISODate;
}

/** A link (opens in a new tab). Only http(s), mailto and tel addresses are kept. */
export interface LinkItem { id: string; label: string; url: string; /** Member links: shown at the top of their 1:1 */ fav?: boolean }

/** The lead's own group of links in the sidebar (and the phone's More page). */
export interface LinkGroup extends BaseRecord {
  type: 'linkGroup';
  name: string;
  order: number;
  links: LinkItem[];
}

/** A change to someone's usual work-from-home days (dates inclusive): `home` = from home (a swapped-in day or a
 *  temporary stretch), `office` = in the office on a usual WFH day. A swap is two records with the same `swapId`. */
export interface WfhChange extends BaseRecord {
  type: 'wfh';
  memberId: string;
  start: ISODate;
  end: ISODate;
  mode: 'home' | 'office';
  kind: 'swap' | 'temporary' | 'office';
  swapId?: string;
  note?: string;
}

export interface ImportBatch extends BaseRecord {
  type: 'importBatch';
  connector: string;
  fileName?: string;
  /** When it was imported (ISO time) */
  at: string;
  rows: number;
  /** The dates the file covers */
  window: { from: ISODate; to: ISODate };
  memberIds: string[];
  diff: { added: number; changed: number; removed: number; unchanged: number };
  /** For undo: allocations this batch created, and the ones it replaced (their fields, to bring back) */
  createdIds: string[];
  replaced: { id: string; fields: Record<string, unknown> }[];
  projectIds: string[];
  undoneAt?: string;
}

export interface Workload extends BaseRecord {
  type: 'workload';
  /** One per member and week: id is "workload-<memberId>-<weekStart>" */
  memberId: string;
  weekStart: ISODate;
  actualHours?: number;
  overtimeHours?: number;
  load?: Scale5;
  stress?: Scale5;
  source: 'oneOnOne' | 'timesheet' | 'manual';
  note?: string;
}

export interface ImportMapping {
  layout: 'range' | 'weeks';
  member: string;
  project: string;
  start?: string;
  end?: string;
  percent?: string;
  hours?: string;
  client?: string;
  code?: string;
  status?: string;
  role?: string;
  /** Wide layout: what the numbers under the date columns are */
  weekValue?: 'percent' | 'hours';
  dateOrder: 'DMY' | 'MDY';
}

/** Saved settings of a connector (the Smartsheet column mapping): id "connector-<connector>". */
export interface ConnectorConfig extends BaseRecord {
  type: 'connectorConfig';
  connector: string;
  mapping?: ImportMapping;
  /** Names in the file that are not in the team (other teams' people) */
  ignoredNames: string[];
}

// ---- M4: leave, coverage roster, timesheet checks

export type LeaveKind = 'planned' | 'sick' | 'comp-off' | 'other';
export const LEAVE_KIND_LABELS: Record<LeaveKind, string> = { planned: 'Planned leave', sick: 'Sick', 'comp-off': 'Comp-off', other: 'Other' };
export type LeaveStatus = 'planned' | 'approved' | 'taken' | 'cancelled';
export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = { planned: 'Planned', approved: 'Approved', taken: 'Taken', cancelled: 'Cancelled' };

/** Time off (LEV-01). Never store a medical reason in the note (PRD §12.3). */
export interface Leave extends BaseRecord {
  type: 'leave';
  memberId: string;
  kind: LeaveKind;
  start: ISODate;
  end: ISODate;
  /** Only the afternoon of the first day is off */
  halfStart?: boolean;
  /** Only the morning of the last day is off */
  halfEnd?: boolean;
  status: LeaveStatus;
  note?: string;
}

/** Who is on duty on a day of a peak period or bridge day (LEV-07): id "duty-<date>". */
export interface DutyDay extends BaseRecord {
  type: 'dutyDay';
  date: ISODate;
  memberIds: string[];
  /** People on duty who are not in your team (e.g. from another team): names only */
  others?: string[];
  /** Backups per project for that day: team members and/or names from outside the team */
  byProject?: ProjectBackup[];
  note?: string;
}
/** `tentative`: suggested from another day of the plan, not confirmed yet (does not close a gap) */
export interface ProjectBackup { projectId: string; memberIds: string[]; others: string[]; tentative?: boolean }

export type TimesheetStatus = 'submitted' | 'late' | 'missing' | 'excused';
export const TIMESHEET_STATUS_LABELS: Record<TimesheetStatus, string> = { submitted: 'Submitted', late: 'Late', missing: 'Missing', excused: 'Excused' };
export type DueKind = 'weekly' | 'month-end';

/** One member's timesheet for one due date (TSC-02): id "ts-<due>-<memberId>". */
export interface TimesheetCheck extends BaseRecord {
  type: 'timesheetCheck';
  memberId: string;
  due: ISODate;
  kinds: DueKind[];
  status: TimesheetStatus;
  checkedAt: string;
}

// ---- M5: goals, skills, learning

export type GoalCategory = 'project-readiness' | 'skill' | 'certification' | 'visibility' | 'delivery' | 'personal' | 'lead';
export const GOAL_CATEGORY_LABELS: Record<GoalCategory, string> = {
  'project-readiness': 'Project readiness', skill: 'Skill', certification: 'Certification', visibility: 'Visibility',
  delivery: 'Delivery', personal: 'Personal', lead: 'Lead',
};
export type GoalStatus = 'draft' | 'active' | 'achieved' | 'missed' | 'dropped';
export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = { draft: 'Draft', active: 'Active', achieved: 'Achieved', missed: 'Missed', dropped: 'Dropped' };
export type KrUnit = '%' | 'hours' | 'count' | 'level' | 'bool';
export const KR_UNIT_LABELS: Record<KrUnit, string> = { '%': '%', hours: 'hours', count: 'count', level: 'skill level (0–4)', bool: 'yes / no' };
/** Computed key results (GOL-06): the value comes from the data instead of a check-in */
export type AutoMetric = 'learning-hours' | 'skill-level' | 'cert-passed' | 'items-done' | 'wins';
export const AUTO_METRIC_LABELS: Record<AutoMetric, string> = {
  'learning-hours': 'Learning hours logged since the goal started', 'skill-level': 'Level in a skill (skills matrix)',
  'cert-passed': 'A certification passed', 'items-done': 'Learning items done since the goal started', wins: 'Wins logged since the goal started',
};

export interface KeyResult {
  id: string;
  metric: string;
  unit: KrUnit;
  baseline: number;
  target: number;
  current: number;
  direction: 'up' | 'down';
  auto?: { metric: AutoMetric; skillId?: string; itemId?: string };
}
export interface CheckIn {
  on: ISODate;
  /** Key result id → value at this check-in */
  values: Record<string, number>;
  confidence?: Scale5;
  note?: string;
}

export interface Goal extends BaseRecord {
  type: 'goal';
  memberId: string;
  title: string;
  why?: string;
  category: GoalCategory;
  start: ISODate;
  due: ISODate;
  status: GoalStatus;
  keyResults: KeyResult[];
  checkIns: CheckIn[];
  skillIds: string[];
  /** When it was closed (achieved / missed / dropped) */
  closedOn?: ISODate;
}

export interface Skill extends BaseRecord {
  type: 'skill';
  name: string;
  category: string;
  description?: string;
  /** Where it came from: 'pack:sap' for the starter pack */
  pack?: string;
}

export type SkillLevel = 0 | 1 | 2 | 3 | 4;
export const SKILL_LEVEL_LABELS = ['None', 'Aware', 'Guided', 'Independent', 'Expert'] as const;
export const SKILL_LEVEL_HINTS = ['Not started', 'Knows the concepts', 'Can do it with help', 'Delivers alone on a project', 'Can teach and review'] as const;
export type AssessSource = 'self' | 'lead' | 'evidence';
export const ASSESS_SOURCE_LABELS: Record<AssessSource, string> = { self: 'Self', lead: 'Lead', evidence: 'Evidence' };

/** A member's level in one skill (SKL-03): one record per member and skill, id "sk-<memberId>-<skillId>", with its history. */
export interface SkillAssessment extends BaseRecord {
  type: 'skillAssessment';
  memberId: string;
  skillId: string;
  level: SkillLevel;
  target?: SkillLevel;
  targetBy?: ISODate;
  assessedOn: ISODate;
  source: AssessSource;
  history: { on: ISODate; level: SkillLevel; source: AssessSource }[];
}

export type LearningKind = 'course' | 'certification' | 'hands-on' | 'reading' | 'session-given' | 'session-attended' | 'mentoring';
export const LEARNING_KIND_LABELS: Record<LearningKind, string> = {
  course: 'Course', certification: 'Certification', 'hands-on': 'Hands-on project', reading: 'Reading',
  'session-given': 'Session given', 'session-attended': 'Session attended', mentoring: 'Mentoring',
};
export type LearningStatus = 'planned' | 'in-progress' | 'done' | 'dropped';
export const LEARNING_STATUS_LABELS: Record<LearningStatus, string> = { planned: 'Planned', 'in-progress': 'In progress', done: 'Done', dropped: 'Dropped' };

export interface LearningItem extends BaseRecord {
  type: 'learningItem';
  memberId: string;
  title: string;
  /** The library topic it was assigned from, if any */
  topicId?: string;
  kind: LearningKind;
  provider?: string;
  url?: string;
  skillIds: string[];
  goalId?: string;
  /** Name of the learning path it belongs to (LRN-05); items of a path are ordered by `order` */
  path?: string;
  order?: number;
  plannedHours?: number;
  status: LearningStatus;
  start?: ISODate;
  due?: ISODate;
  doneOn?: ISODate;
  evidenceUrl?: string;
  cert?: { examDate?: ISODate; result?: 'pass' | 'fail'; resultOn?: ISODate; credentialUrl?: string };
  note?: string;
}

/** A topic in the lead's learning library: a pool to share (export) and to assign to people as learning items. */
export interface LearningTopic extends BaseRecord {
  type: 'learningTopic';
  title: string;
  /** The lead's own order number (sorts the library and the Excel export) */
  order?: number;
  /** Free text, e.g. "CAP", "ABAP Cloud", "Fiori" (suggested from the ones already used) */
  area?: string;
  kind: LearningKind;
  /** Where it comes from, e.g. "SAP Learning", "openSAP", "internal wiki" */
  source?: string;
  links: LinkItem[];
  hours?: number;
  skillIds: string[];
  note?: string;
}

export interface LearningLog extends BaseRecord {
  type: 'learningLog';
  memberId: string;
  on: ISODate;
  hours: number;
  itemId?: string;
  note?: string;
}

// ---- M6: pipeline & staffing (PRD §6.12)
export type OpportunityStatus = 'heard' | 'likely' | 'confirmed' | 'staffing' | 'started' | 'lost';
export const OPPORTUNITY_STATUS_LABELS: Record<OpportunityStatus, string> = {
  heard: 'Heard of', likely: 'Likely', confirmed: 'Confirmed', staffing: 'Staffing', started: 'Started', lost: 'Lost',
};
/** Default probability when the status changes and the probability was not set by hand */
export const STATUS_PROBABILITY: Record<OpportunityStatus, number> = { heard: 20, likely: 50, confirmed: 80, staffing: 90, started: 100, lost: 0 };
export interface OpportunityRole { id: string; title?: string; skillIds: string[]; level: 1 | 2 | 3 | 4; count: number }
export interface Opportunity extends BaseRecord {
  type: 'opportunity';
  name: string;
  client?: string;
  /** The stakeholder who told you */
  sourceStakeholderId?: string;
  /** What you learned, newest last */
  log: { on: ISODate; text: string }[];
  expectedStart?: ISODate;
  weeks?: number;
  /** 0–100 */
  probability: number;
  status: OpportunityStatus;
  roles: OpportunityRole[];
  candidateIds: string[];
  followUpOn?: ISODate;
  /** The project it became (status started) */
  projectId?: string;
}

/** Readiness checklist (PRD §6.12 PIP-03, weights §11.10). `auto` items are also worked out from the data. */
export type ReadinessItemId = 'profile' | 'skills' | 'path' | 'cert' | 'demo' | 'shadowing' | 'raised' | 'availability';
export const READINESS_ITEMS: { id: ReadinessItemId; label: string; weight: number; auto?: string }[] = [
  { id: 'profile', label: 'Internal profile / CV updated', weight: 10 },
  { id: 'skills', label: 'Skills matrix filled', weight: 10, auto: 'at least 3 skills assessed' },
  { id: 'path', label: 'Relevant learning path at 50% or more', weight: 20, auto: 'a learning path at 50%+' },
  { id: 'cert', label: 'Certification done (or booked)', weight: 15, auto: 'a certification passed, or an exam date set' },
  { id: 'demo', label: 'Demo / POC built and shown', weight: 15 },
  { id: 'shadowing', label: 'Shadowing done', weight: 10 },
  { id: 'raised', label: 'Raised with manager / staffing in the last 14 days', weight: 10, auto: 'a manager point about them in 14 days' },
  { id: 'availability', label: 'Availability visible in the staffing tool', weight: 10 },
];

// ---- M7: reports (PRD §6.18)
export type ReportKind = 'weekly' | 'monthly' | 'yearInReview';
export const REPORT_KIND_LABELS: Record<ReportKind, string> = { weekly: 'Weekly report', monthly: 'Monthly report', yearInReview: 'Year in review' };
export interface ReportKpi { label: string; value: string; num?: number; /** change vs the previous period, same unit */ delta?: number; unit?: '%' | ''; spark?: number[]; sub?: string }
export interface ReportStaffRow {
  memberId: string; name: string; projects: { name: string; pct: number }[]; pct: number;
  status: 'on project' | 'partial' | 'bench'; benchWeeks?: number; readiness?: number; load?: 'light' | 'normal' | 'high';
}
/** Everything the one-pager shows, frozen when generated (REP-05): later edits to the data do not change it. */
export interface ReportSnapshot {
  team: string;
  periodLabel: string;
  preparedBy?: string;
  generatedAt: string;
  kpis: ReportKpi[];
  staffing: ReportStaffRow[];
  learning: { hours: number; itemsDone: number; certs: string[]; levelMoves: string[] };
  goals?: { name: string; onTrack: number; atRisk: number; offTrack: number; key?: string }[];
  pipeline?: { byStatus: { status: string; count: number }[]; expected: number; benchTrend: number[]; benchLabels: string[] };
  people?: { leave: string[]; coverage: string[] };
  /** Suggestions the narrative starts from */
  suggest: { highlights: string[]; risks: string[]; asks: string[]; nextFocus: string[] };
  /** Year in review (one member) */
  year?: { name: string; wins: string[]; goalsAchieved: string[]; goalsActive: string[]; skills: string[]; learningHours: number; itemsDone: string[]; certs: string[]; projects: string[] };
}
export interface ReportNarrative { headline?: string; highlights: string[]; risks: string[]; asks: string[]; nextFocus: string[] }
export interface Report extends BaseRecord {
  type: 'report';
  kind: ReportKind;
  periodStart: ISODate;
  periodEnd: ISODate;
  memberId?: string;
  snapshot: ReportSnapshot;
  narrative: ReportNarrative;
  status: 'draft' | 'final';
  sentOn?: ISODate;
  /** Show workload as load bands (never stress scores) */
  showLoad?: boolean;
}

// ---- M8: year plan (PRD §6.16 FWD-01, GOL-07) and AI Exchange (§6.19)
/** Team metrics a team objective's key result can read from the data (§1.3, §11) */
export type TeamMetric = 'bench-headcount' | 'billable-util' | 'skill-strength' | 'wins-per-member-month' | 'certified-members'
  | 'timesheet-compliance' | 'overload-share' | 'reports-sent' | 'learning-hours' | 'lead-assessment' | 'manual';
export const TEAM_METRIC_LABELS: Record<TeamMetric, string> = {
  'bench-headcount': 'People on the bench (this week)', 'billable-util': 'Billable utilization % (this month)',
  'skill-strength': 'People at level 3+ in a skill', 'wins-per-member-month': 'Wins per person per month (this year)',
  'certified-members': 'People with a certification passed', 'timesheet-compliance': 'Timesheets on time % (this year)',
  'overload-share': 'Weeks over 110 % load, % of person-weeks (this year)', 'reports-sent': 'Weekly reports sent (this year)',
  'learning-hours': 'Team learning hours (this year)', 'lead-assessment': 'Lead self-assessment: change of the average vs the first this year', manual: 'Typed in by hand',
};
export interface TeamKeyResult { id: string; metric: TeamMetric; label: string; target: number; direction: 'up' | 'down'; baseline?: number; current?: number; skillId?: string }
export interface Objective extends BaseRecord {
  type: 'objective';
  /** e.g. "O1" */
  code?: string;
  title: string;
  why?: string;
  year: number;
  keyResults: TeamKeyResult[];
  status: 'active' | 'achieved' | 'dropped';
}

/** A one-off reminder (AI nudge.create / teamEvent.create until team events arrive): shown on Today from its date. */
export interface Reminder extends BaseRecord {
  type: 'reminder';
  title: string;
  why?: string;
  on: ISODate;
  memberIds: string[];
  doneOn?: ISODate;
}

export type AiPurpose = 'full review' | 'learning paths' | 'staffing plan' | 'goals' | 'team building' | 'lead coaching' | 'report narrative';
export const AI_PURPOSES: AiPurpose[] = ['full review', 'learning paths', 'staffing plan', 'goals', 'team building', 'lead coaching', 'report narrative'];
export interface AiPackOptions { scope: 'team' | 'members' | 'me'; memberIds?: string[]; horizonWeeks: number; pseudonymise: boolean; freeText: boolean; purpose: AiPurpose }
export type AiKind = 'goal.create' | 'goal.keyResult.update' | 'learning.create' | 'learningPath.create' | 'skill.target' | 'openPoint.create'
  | 'nudge.create' | 'pipeline.candidate' | 'teamEvent.create' | 'report.narrative' | 'lead.tip' | 'forecast';
export const AI_KINDS: AiKind[] = ['goal.create', 'goal.keyResult.update', 'learning.create', 'learningPath.create', 'skill.target', 'openPoint.create',
  'nudge.create', 'pipeline.candidate', 'teamEvent.create', 'report.narrative', 'lead.tip', 'forecast'];
export const AI_KIND_LABELS: Record<AiKind, string> = {
  'goal.create': 'New goal', 'goal.keyResult.update': 'Key result update', 'learning.create': 'Learning item', 'learningPath.create': 'Learning path',
  'skill.target': 'Skill target', 'openPoint.create': 'Open point', 'nudge.create': 'Reminder', 'pipeline.candidate': 'Candidate for an opportunity',
  'teamEvent.create': 'Team event', 'report.narrative': 'Report text', 'lead.tip': 'Lead tip', forecast: 'Forecast',
};
export interface AiForecast { kind: string; personRef?: string; memberId?: string; horizon?: string; items: { title?: string; eta?: string; expected?: string; confidence?: string; why?: string; memberId?: string }[] }
export interface AiExchange extends BaseRecord {
  type: 'aiExchange';
  direction: 'export' | 'import';
  exportId: string;
  options?: AiPackOptions;
  /** export: code → record id (P1 → member id …); stays in the app */
  pseudonyms?: Record<string, string>;
  counts: Record<string, number>;
  // import
  fileName?: string;
  summary?: string;
  forecasts?: AiForecast[];
  risks?: { title: string; memberId?: string; severity?: string; mitigation?: string }[];
  leadCoaching?: { title: string; why?: string; tryThisWeek?: string }[];
  warnings?: string[];
}
export interface AiApplied { created: { type: RecordType; id: string }[]; before: { type: RecordType; id: string; next: Record<string, unknown> }[] }
export interface AiSuggestion extends BaseRecord {
  type: 'aiSuggestion';
  exchangeId: string;
  kind: AiKind;
  /** member id (mapped back from the P-code) */
  subjectRef?: string;
  title: string;
  rationale: string;
  payload: Record<string, unknown>;
  priority: 'high' | 'medium' | 'low';
  status: 'new' | 'accepted' | 'edited' | 'dismissed';
  applied?: AiApplied;
  decidedOn?: ISODate;
}

// ---- M9: team & lead (PRD §6.14, §6.17)
export type TeamEventKind = 'team building' | 'knowledge share' | 'celebration' | 'offsite' | 'other';
export const TEAM_EVENT_KINDS: TeamEventKind[] = ['team building', 'knowledge share', 'celebration', 'offsite', 'other'];
export interface TeamEvent extends BaseRecord {
  type: 'teamEvent';
  title: string;
  kind: TeamEventKind;
  date: ISODate;
  attendeeIds: string[];
  presenterId?: string;
  topic?: string;
  notes?: string;
  worked?: string;
  /** TBD-05: how the team liked it, 1–5 */
  pulse?: number;
  /** planned (date ahead) or held */
  status: 'planned' | 'held' | 'cancelled';
}
export interface BuddyPair extends BaseRecord {
  type: 'buddyPair';
  mentorId: string;
  menteeId: string;
  start: ISODate;
  end?: ISODate;
  focus?: string;
}
export interface TeamIdea extends BaseRecord {
  type: 'teamIdea';
  title: string;
  kind: TeamEventKind;
  cost: 'free' | 'low' | 'medium' | 'high';
  effort: 'low' | 'medium' | 'high';
  notes?: string;
  usedOn?: ISODate;
}
export type CompetencyId = 'coaching' | 'recognition' | 'feedback' | 'delegation' | 'planning' | 'upward' | 'protecting' | 'growth';
export const COMPETENCIES: { id: CompetencyId; label: string }[] = [
  { id: 'coaching', label: 'Coaching & 1:1s' }, { id: 'recognition', label: 'Recognition' }, { id: 'feedback', label: 'Feedback' },
  { id: 'delegation', label: 'Delegation' }, { id: 'planning', label: 'Planning & allocation' }, { id: 'upward', label: 'Upward communication' },
  { id: 'protecting', label: 'Protecting the team' }, { id: 'growth', label: 'Own growth & example' },
];
export interface LeadAssessment extends BaseRecord {
  type: 'leadAssessment';
  /** One per month: id "assess-YYYY-MM" */
  on: ISODate;
  scores: Partial<Record<CompetencyId, number>>;
  notes?: string;
  fromOthers?: string;
}

export interface RecordMap {
  settings: Settings;
  member: Member;
  stakeholder: Stakeholder;
  holidayCalendar: HolidayCalendar;
  oneOnOne: OneOnOne;
  win: Win;
  openPoint: OpenPoint;
  note: Note;
  leadReflection: LeadReflection;
  nudgeState: NudgeState;
  project: Project;
  allocation: Allocation;
  importBatch: ImportBatch;
  workload: Workload;
  connectorConfig: ConnectorConfig;
  leave: Leave;
  dutyDay: DutyDay;
  timesheetCheck: TimesheetCheck;
  goal: Goal;
  skill: Skill;
  skillAssessment: SkillAssessment;
  learningItem: LearningItem;
  learningLog: LearningLog;
  learningTopic: LearningTopic;
  opportunity: Opportunity;
  report: Report;
  objective: Objective;
  reminder: Reminder;
  aiExchange: AiExchange;
  aiSuggestion: AiSuggestion;
  teamEvent: TeamEvent;
  buddyPair: BuddyPair;
  teamIdea: TeamIdea;
  leadAssessment: LeadAssessment;
  scenario: Scenario;
  wfh: WfhChange;
  linkGroup: LinkGroup;
}
export type RecordType = keyof RecordMap;
export type AnyRecord = RecordMap[RecordType];
export type RecordOf<T extends RecordType> = RecordMap[T];

/** The fields a caller provides; the base fields are filled in by the command layer. */
export type Draft<T extends RecordType> = Omit<RecordOf<T>, keyof BaseRecord> & { id?: string };

export const SETTINGS_ID = 'settings';
