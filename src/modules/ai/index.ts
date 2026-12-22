import type { ModuleManifest } from '../types';
import { AiInbox, AiPage } from './Ai';
import { AiToday } from './Today';

export const aiModule: ModuleManifest = {
  id: 'ai',
  title: 'AI Exchange',
  routes: [
    { path: '/ai', view: AiPage, title: 'AI Exchange' },
    { path: '/ai/inbox/:id', view: AiInbox, title: 'AI Inbox', back: '/ai' },
  ],
  nav: [{ label: 'AI Exchange', icon: 'bulb', path: '/ai', phone: 'more', order: 39, group: 'lead' }],
  todayCards: [{ id: 'ai', order: 27, view: AiToday }],
};
