import { app } from '../../app/state';
import type { ModuleManifest } from '../types';
import { AllocationPage, AllocationToday } from './Grid';
import { lazyView } from '../../ui/lazy';

const ImportHistory = lazyView(() => import('./Import').then(m => m.ImportHistory));
const ImportWizard = lazyView(() => import('./Import').then(m => m.ImportWizard));
import { MemberAllocation } from './MemberAlloc';
import { ProjectsPage } from './Projects';
import { ManualPage } from './Manual';
import { ScenarioPage, ScenariosPage } from './Scenarios';

export const allocationModule: ModuleManifest = {
  id: 'allocation',
  title: 'Allocation',
  routes: [
    { path: '/allocation', view: AllocationPage, title: 'Allocation' },
    { path: '/allocation/import', view: ImportHistory, title: 'Imports', back: '/allocation' },
    { path: '/allocation/import/new', view: ImportWizard, title: 'Import Smartsheet', back: '/allocation' },
    { path: '/allocation/member/:id', view: MemberAllocation, title: p => app.repo.find('member', p.id)?.name ?? 'Allocation', back: '/allocation' },
    { path: '/allocation/manual', view: ManualPage, title: 'Enter allocation', back: '/allocation' },
    { path: '/projects', view: ProjectsPage, title: 'Projects', back: '/allocation' },
    { path: '/allocation/scenarios', view: ScenariosPage, title: 'Scenarios', back: '/allocation' },
    { path: '/allocation/scenarios/new', view: ScenariosPage, title: 'Scenarios', back: '/allocation' },
    { path: '/allocation/scenarios/:id', view: ScenarioPage, title: p => app.repo.find('scenario', p.id)?.name ?? 'Scenario', back: '/allocation/scenarios' },
  ],
  nav: [{ label: 'Allocation', icon: 'grid', path: '/allocation', phone: 'more', order: 35, match: ['/projects'], group: 'main' }],
  todayCards: [{ id: 'allocation', order: 25, view: AllocationToday }],
};
