import type { ModuleManifest } from '../types';
import { NewReport, ReportView, ReportsPage, reportTitle } from './Reports';

export const reportsModule: ModuleManifest = {
  id: 'reports',
  title: 'Reports',
  routes: [
    { path: '/reports', view: ReportsPage, title: 'Reports' },
    { path: '/reports/new/weekly', view: NewReport, title: 'Weekly report', back: '/reports' },
    { path: '/reports/new/weekly/:date', view: NewReport, title: 'Weekly report', back: '/reports' },
    { path: '/reports/new/monthly', view: NewReport, title: 'Monthly report', back: '/reports' },
    { path: '/reports/new/monthly/:date', view: NewReport, title: 'Monthly report', back: '/reports' },
    { path: '/reports/new/year/:member', view: NewReport, title: 'Year in review', back: '/reports' },
    { path: '/reports/new/year/:member/:from/:to', view: NewReport, title: 'Year in review', back: '/reports' },
    { path: '/reports/:id', view: ReportView, title: reportTitle, back: '/reports' },
  ],
  nav: [{ label: 'Reports', icon: 'file', path: '/reports', phone: 'more', order: 38, group: 'work' }],
};
