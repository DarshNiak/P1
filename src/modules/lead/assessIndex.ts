import type { ModuleManifest } from '../types';
import { AssessmentPage } from './Assessment';

export const leadAssessModule: ModuleManifest = {
  id: 'lead-assessment',
  title: 'Self-assessment',
  routes: [{ path: '/lead/assessment', view: AssessmentPage, title: 'Self-assessment', back: '/lead' }],
};
