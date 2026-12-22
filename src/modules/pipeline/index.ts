import type { ModuleManifest } from '../types';
import { OpportunityDetail } from './Detail';
import { PipelinePage, oppTitle } from './Pipeline';
import { PipelineToday } from './Today';

export const pipelineModule: ModuleManifest = {
  id: 'pipeline',
  title: 'Pipeline',
  routes: [
    { path: '/pipeline', view: PipelinePage, title: 'Pipeline' },
    { path: '/pipeline/new', view: PipelinePage, title: 'Pipeline' },
    { path: '/pipeline/log', view: PipelinePage, title: 'Pipeline' },
    { path: '/pipeline/bench', view: PipelinePage, title: 'Bench' },
    { path: '/pipeline/demand', view: PipelinePage, title: 'Demand vs supply' },
    { path: '/pipeline/ask/:member', view: PipelinePage, title: 'Bench', back: '/pipeline/bench' },
    { path: '/pipeline/:id', view: OpportunityDetail, title: oppTitle, back: '/pipeline' },
  ],
  nav: [{ label: 'Pipeline', icon: 'funnel', path: '/pipeline', phone: 'more', order: 36, group: 'work' }],
  todayCards: [{ id: 'pipeline', order: 26, view: PipelineToday }],
};
