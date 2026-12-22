import type { ModuleManifest } from '../types';
import { PlanPage, ReminderDone } from './Plan';

export const planModule: ModuleManifest = {
  id: 'plan',
  title: 'Path ahead',
  routes: [
    { path: '/plan', view: PlanPage, title: 'Path ahead' },
    { path: '/plan/roadmap', view: PlanPage, title: 'Roadmap' },
    { path: '/plan/forecasts', view: PlanPage, title: 'Forecasts' },
    { path: '/plan/reminder/:id/done', view: ReminderDone, title: 'Reminder' },
  ],
  nav: [{ label: 'Path ahead', icon: 'compass', path: '/plan', phone: 'more', order: 31, group: 'lead' }],
};
