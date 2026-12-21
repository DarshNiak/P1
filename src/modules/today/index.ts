import type { ModuleManifest } from '../types';
import { BackupReminder, SetupChecklist, TeamGlance, Today } from './Today';

export const todayModule: ModuleManifest = {
  id: 'today',
  title: 'Today',
  routes: [{ path: '/today', view: Today, title: 'Today' }],
  nav: [{ label: 'Today', icon: 'home', path: '/today', phone: 'tab', order: 10 }],
  todayCards: [
    { id: 'setup', order: 10, view: SetupChecklist },
    { id: 'backup', order: 20, view: BackupReminder },
    { id: 'team', order: 30, view: TeamGlance },
  ],
};
