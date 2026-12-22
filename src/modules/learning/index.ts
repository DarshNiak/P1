import type { ModuleManifest } from '../types';
import { LearningPage, MemberLearningPage } from './Learning';

export const learningModule: ModuleManifest = {
  id: 'learning',
  title: 'Learning',
  routes: [
    { path: '/learning', view: LearningPage, title: 'Learning' },
    { path: '/learning/member/:member', view: MemberLearningPage, title: 'Learning', back: '/learning' },
  ],
  nav: [{ label: 'Learning', icon: 'cap', path: '/learning', phone: 'more', order: 33, group: 'people' }],
};
