import type { ModuleManifest } from '../types';
import { AgendaCard, HabitsToday, NudgesCard } from './Nudges';
import { SetupChecklist, TeamGlance, Today } from './Today';

export const todayModule: ModuleManifest = {
  id: 'today',
  title: 'Today',
  routes: [{ path: '/today', view: Today, title: 'Today' }],
  nav: [{ label: 'Today', icon: 'home', path: '/today', phone: 'tab', order: 10, group: 'main' }],
  todayCards: [
    { id: 'setup', order: 5, view: SetupChecklist },
    { id: 'nudges', order: 10, view: NudgesCard },
    { id: 'agenda', order: 20, view: AgendaCard },
    { id: 'habits', order: 30, view: HabitsToday },
    { id: 'team', order: 40, view: TeamGlance },
  ],
};
