import type { ModuleManifest } from '../types';
import { LeadHome, PlaybookPage, PrepPage, ReflectionPage } from './Lead';
import { PLAYBOOK } from '../../core/content/coach';

export const leadModule: ModuleManifest = {
  id: 'lead',
  title: 'Lead',
  routes: [
    { path: '/lead', view: LeadHome, title: 'Lead' },
    { path: '/lead/reflection', view: ReflectionPage, title: 'Weekly reflection', back: '/lead' },
    { path: '/lead/prep', view: PrepPage, title: 'Manager 1:1 prep', back: '/lead' },
    { path: '/lead/playbook/:id', view: PlaybookPage, title: p => PLAYBOOK.find(x => x.id === p.id)?.title ?? 'Playbook', back: '/lead' },
  ],
  nav: [{ label: 'Lead', icon: 'compass', path: '/lead', phone: 'tab', order: 30, group: 'lead' }],
};
