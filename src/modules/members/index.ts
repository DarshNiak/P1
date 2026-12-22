import type { ModuleManifest } from '../types';
import { MemberList } from './MemberList';
import { MemberProfile, memberTitle } from './MemberProfile';

export const membersModule: ModuleManifest = {
  id: 'members',
  title: 'Team',
  routes: [
    { path: '/team', view: MemberList, title: 'Team' },
    { path: '/member/:id', view: MemberProfile, title: memberTitle, back: '/team' },
  ],
  nav: [{ label: 'Team', icon: 'users', path: '/team', phone: 'tab', order: 20, match: ['/member/'], group: 'main' }],
};
