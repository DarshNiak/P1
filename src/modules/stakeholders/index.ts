import type { ModuleManifest } from '../types';
import { Stakeholders } from './Stakeholders';

export const stakeholdersModule: ModuleManifest = {
  id: 'stakeholders',
  title: 'Stakeholders',
  routes: [{ path: '/stakeholders', view: Stakeholders, title: 'Stakeholders' }],
  nav: [{ label: 'Stakeholders', icon: 'briefcase', path: '/stakeholders', phone: 'more', order: 60, group: 'setup' }],
};
