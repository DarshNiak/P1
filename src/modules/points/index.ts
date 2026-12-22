import type { ModuleManifest } from '../types';
import { PointsPage } from './Points';

export const pointsModule: ModuleManifest = {
  id: 'points',
  title: 'Open points',
  routes: [
    { path: '/points', view: PointsPage, title: 'Open points' },
    { path: '/points/:id', view: PointsPage, title: 'Open points', back: '/points' },
  ],
  nav: [{ label: 'Points', icon: 'target', path: '/points', phone: 'more', order: 45, group: 'people' }],
};
