import type { ModuleManifest } from '../types';
import { AssistantPage } from './Assistant';

export const assistantModule: ModuleManifest = {
  id: 'assistant',
  title: 'Assistant',
  routes: [{ path: '/assistant', view: AssistantPage, title: 'Assistant' }],
  nav: [{ label: 'Assistant', icon: 'sparkle', path: '/assistant', phone: 'more', order: 12, group: 'main' }],
};
