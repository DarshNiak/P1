import type { ModuleManifest } from '../types';
import { LeavePage, LeaveToday } from './Leave';
import { PlanPage } from './Plan';

export const leaveModule: ModuleManifest = {
  id: 'leave',
  title: 'Leave',
  routes: [
    { path: '/leave', view: LeavePage, title: 'Leave & coverage' },
    { path: '/leave/new', view: LeavePage, title: 'Leave & coverage' },
    { path: '/leave/new/:member', view: LeavePage, title: 'Leave & coverage' },
    { path: '/leave/plan/:start', view: PlanPage, title: 'Coverage plan', back: '/leave' },
    { path: '/leave/plan/:start/:end', view: PlanPage, title: 'Coverage plan', back: '/leave' },
    { path: '/leave/plan/:start/:end/:leave', view: PlanPage, title: 'Coverage plan', back: '/leave' },
  ],
  nav: [{ label: 'Leave', icon: 'sun', path: '/leave', phone: 'more', order: 37, group: 'main' }],
  todayCards: [{ id: 'leave', order: 22, view: LeaveToday }],
};
