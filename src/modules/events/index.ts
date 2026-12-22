import type { ModuleManifest } from '../types';
import { EventsPage } from './Events';

export const eventsModule: ModuleManifest = {
  id: 'events',
  title: 'Team events',
  routes: [
    { path: '/events', view: EventsPage, title: 'Team events' },
    { path: '/events/new', view: EventsPage, title: 'Team events' },
  ],
  nav: [{ label: 'Events', icon: 'users', path: '/events', phone: 'more', order: 36, group: 'people' }],
};
