import type { ModuleManifest } from '../types';
import { SearchPage } from './Search';

export const captureModule: ModuleManifest = {
  id: 'capture',
  title: 'Search',
  routes: [{ path: '/search', view: SearchPage, title: 'Search' }],
  nav: [{ label: 'Search', icon: 'search', path: '/search', phone: 'more', order: 85, group: 'setup' }],
};
