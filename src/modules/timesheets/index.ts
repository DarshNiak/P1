import type { ModuleManifest } from '../types';
import { ChecklistPage, TimesheetToday, TimesheetsPage } from './Timesheets';

export const timesheetsModule: ModuleManifest = {
  id: 'timesheets',
  title: 'Timesheets',
  routes: [
    { path: '/timesheets', view: TimesheetsPage, title: 'Timesheets' },
    { path: '/timesheets/:due', view: ChecklistPage, title: 'Timesheet check', back: '/timesheets' },
  ],
  nav: [{ label: 'Timesheets', icon: 'checklist', path: '/timesheets', phone: 'more', order: 38, group: 'work' }],
  todayCards: [{ id: 'timesheets', order: 21, view: TimesheetToday }],
};
