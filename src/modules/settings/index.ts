import type { ModuleManifest } from '../types';
import { More } from './More';
import { SettingsPage } from './SettingsPage';

export const settingsModule: ModuleManifest = {
  id: 'settings',
  title: 'Settings',
  routes: [
    { path: '/settings', view: SettingsPage, title: 'Settings' },
    { path: '/more', view: More, title: 'More' },
  ],
  nav: [{ label: 'Settings', icon: 'sliders', path: '/settings', phone: 'more', order: 90 }],
};
