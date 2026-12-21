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
  status: 'draft' | 'done';
  pulse: Pulse;
  notes: string;
  /** Records created during the session (points, wins, notes) */
  createdIds: string[];
  /** Open points ticked off during the session */
  closedIds: string[];
  nextDate?: ISODate;
  summary?: string;
}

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
}
export type RecordType = keyof RecordMap;
export type AnyRecord = RecordMap[RecordType];
export type RecordOf<T extends RecordType> = RecordMap[T];

/** The fields a caller provides; the base fields are filled in by the command layer. */
export type Draft<T extends RecordType> = Omit<RecordOf<T>, keyof BaseRecord> & { id?: string };

export const SETTINGS_ID = 'settings';
