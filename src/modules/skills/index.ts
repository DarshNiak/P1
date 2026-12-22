import type { ModuleManifest } from '../types';
import { CatalogPage, SkillsPage } from './Skills';

export const skillsModule: ModuleManifest = {
  id: 'skills',
  title: 'Skills',
  routes: [
    { path: '/skills', view: SkillsPage, title: 'Skills' },
    { path: '/skills/catalog', view: CatalogPage, title: 'Skill list', back: '/skills' },
    { path: '/skills/member/:member', view: SkillsPage, title: 'Skills', back: p => `/member/${p.member}` },
  ],
  nav: [{ label: 'Skills', icon: 'chart', path: '/skills', phone: 'more', order: 34, group: 'people' }],
};
