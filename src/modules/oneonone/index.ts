import { app } from '../../app/state';
import type { ModuleManifest } from '../types';
import { OneOnOnePicker, StartOneOnOne } from './Picker';
import { OneOnOneSession } from './Session';

export const oneOnOneModule: ModuleManifest = {
  id: 'oneonone',
  title: '1:1s',
  routes: [
    { path: '/one-on-one', view: OneOnOnePicker, title: '1:1s' },
    { path: '/one-on-one/start/:memberId', view: StartOneOnOne, title: '1:1', back: '/one-on-one' },
    {
      path: '/one-on-one/:id', view: OneOnOneSession, title: '1:1',
      back: p => { const o = app.repo.find('oneOnOne', p.id); return o && o.status !== 'draft' && o.withMemberId ? `/member/${o.withMemberId}` : '/one-on-one'; },
    },
  ],
  nav: [{ label: '1:1', icon: 'chat', path: '/one-on-one', phone: 'tab', order: 25, group: 'main' }],
};
