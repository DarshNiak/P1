import type { ModuleManifest } from '../types';
import { CalendarDetail, Calendars, calendarTitle } from './Holidays';

export const holidaysModule: ModuleManifest = {
  id: 'holidays',
  title: 'Holidays',
  routes: [
    { path: '/holidays', view: Calendars, title: 'Holidays' },
    { path: '/holidays/:id', view: CalendarDetail, title: calendarTitle, back: '/holidays' },
  ],
  nav: [{ label: 'Holidays', icon: 'calendar', path: '/holidays', phone: 'more', order: 70, group: 'setup' }],
};
