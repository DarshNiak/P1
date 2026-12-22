import type { ModuleManifest } from '../types';
import { FridayCheck, WinsPage } from './Wins';

export const winsModule: ModuleManifest = {
  id: 'wins',
  title: 'Wins',
  routes: [
    { path: '/wins', view: WinsPage, title: 'Wins' },
    { path: '/wins/new/:memberId', view: WinsPage, title: 'Wins', back: '/wins' },
    { path: '/wins/friday', view: FridayCheck, title: 'Friday win check', back: '/wins' },
  ],
  nav: [{ label: 'Wins', icon: 'star', path: '/wins', phone: 'more', order: 40, group: 'people' }],
};
