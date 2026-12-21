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

export interface RecordMap {
  settings: Settings;
  member: Member;
  stakeholder: Stakeholder;
  holidayCalendar: HolidayCalendar;
}
export type RecordType = keyof RecordMap;
export type AnyRecord = RecordMap[RecordType];
export type RecordOf<T extends RecordType> = RecordMap[T];

/** The fields a caller provides; the base fields are filled in by the command layer. */
export type Draft<T extends RecordType> = Omit<RecordOf<T>, keyof BaseRecord> & { id?: string };

export const SETTINGS_ID = 'settings';
