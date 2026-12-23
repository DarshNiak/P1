// App-wide constants. Everything tunable lives here or in Settings, never inside logic.
export const APP_NAME = 'Team Compass';
export const VERSION = '1.12.1';
/** Version of the stored record format. Bump it together with a migration in src/core/model/migrate.ts. */
export const SCHEMA_VERSION = 1;
export const DB_NAME = 'team-compass';

export const DEFAULTS = {
  hoursPerDay: 8,
  /** 0 = Sunday … 6 = Saturday */
  workingDays: [1, 2, 3, 4, 5],
  weekStart: 1 as 0 | 1 | 6,
  oneOnOneCadenceDays: 14,
  /** Daily local snapshots kept on the device. */
  snapshotsKept: 14,
  /** How long the "Undo" toast stays. */
  undoMs: 6000,
  /** Backup encryption: PBKDF2-SHA-256 iterations (OWASP 2023 guidance for PBKDF2-HMAC-SHA256). */
  kdfIterations: 600_000,
  /** Days without an export before Today reminds you. */
  exportReminderDays: 7,
  /** M4: minimum share of the team at work on a working day (%) */
  coverageMinPct: 60,
  monthEndRule: 'last-working' as 'last-working' | 'last-calendar',
  /** Timesheet nudge from this hour on a due day; also the time of the .ics reminders */
  timesheetHour: 15,
  timesheetDeadline: '6 pm',
  /** M5: weekly learning hours per member, and for a member on bench */
  learningHoursTarget: 4,
  benchLearningHours: 10,
  /** M9: knowledge-share rota, weeks between a member's sessions */
  rotaWeeks: 4,
};

/** Member colours (initials avatars). Readable with white text in light and dark themes. */
export const MEMBER_COLOURS = [
  '#4F46E5', '#0E7490', '#B45309', '#BE185D', '#15803D',
  '#7C3AED', '#B91C1C', '#0369A1', '#A16207', '#4D7C0F',
];
