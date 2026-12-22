import type { ModuleManifest } from '../types';
import { More } from './More';
import { SettingsPage } from './SettingsPage';
import { RecoverySheet, SyncPage } from './Sync';

export const settingsModule: ModuleManifest = {
  id: 'settings',
  title: 'Settings',
  routes: [
    { path: '/settings', view: SettingsPage, title: 'Settings' },
    { path: '/settings/sync', view: SyncPage, title: 'Sync & security', back: '/settings' },
    { path: '/settings/recovery', view: RecoverySheet, title: 'Recovery sheet', back: '/settings/sync' },
    { path: '/more', view: More, title: 'More' },
  ],
  nav: [{ label: 'Settings', icon: 'sliders', path: '/settings', phone: 'more', order: 90, group: 'setup' }],
};
