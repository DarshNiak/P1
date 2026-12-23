import type { ModuleManifest } from '../types';
import { LearningPage, MemberLearningPage } from './Learning';
import { LibraryPage } from './Library';

export const learningModule: ModuleManifest = {
  id: 'learning',
  title: 'Learning',
  routes: [
    { path: '/learning', view: LearningPage, title: 'Learning' },
    { path: '/learning/library', view: LibraryPage, title: 'Learning library', back: '/learning' },
    { path: '/learning/member/:member', view: MemberLearningPage, title: 'Learning', back: '/learning' },
  ],
  nav: [{ label: 'Learning', icon: 'cap', path: '/learning', phone: 'more', order: 33, group: 'people' }],
};
