import type { ModuleManifest } from '../types';
import { GoalBuilder } from './Builder';
import { GoalDetail, GoalsPage, goalTitle } from './Goals';

export const goalsModule: ModuleManifest = {
  id: 'goals',
  title: 'Goals',
  routes: [
    { path: '/goals', view: GoalsPage, title: 'Goals' },
    { path: '/goals/new', view: GoalBuilder, title: 'New goal', back: '/goals' },
    { path: '/goals/new/:member', view: GoalBuilder, title: 'New goal', back: p => `/member/${p.member}` },
    { path: '/goals/:id', view: GoalDetail, title: goalTitle, back: '/goals' },
    { path: '/goals/:id/edit', view: GoalBuilder, title: 'Edit goal', back: p => `/goals/${p.id}` },
  ],
  nav: [{ label: 'Goals', icon: 'flag', path: '/goals', phone: 'more', order: 32, group: 'people' }],
};
