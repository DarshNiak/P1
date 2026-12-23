// The module registry (PRD §9.4). Adding a feature = add a folder under src/modules/ and one line here.
import { match } from '../app/router';
import { allocationModule } from './allocation';
import { captureModule } from './capture';
import { holidaysModule } from './holidays';
import { leadModule } from './lead';
import { goalsModule } from './goals';
import { learningModule } from './learning';
import { skillsModule } from './skills';
import { pipelineModule } from './pipeline';
import { reportsModule } from './reports';
import { planModule } from './plan';
import { aiModule } from './ai';
import { eventsModule } from './events';
import { leadAssessModule } from './lead/assessIndex';
import { leaveModule } from './leave';
import { timesheetsModule } from './timesheets';
import { oneOnOneModule } from './oneonone';
import { pointsModule } from './points';
import { winsModule } from './wins';
import { membersModule } from './members';
import { settingsModule } from './settings';
import { stakeholdersModule } from './stakeholders';
import { todayModule } from './today';
import { assistantModule } from './assistant';
import type { ModuleManifest, NavDef, RouteDef, TodayCardDef } from './types';

export const MODULES: ModuleManifest[] = [
  todayModule,
  assistantModule,
  membersModule,
  oneOnOneModule,
  leadModule,
  goalsModule,
  learningModule,
  skillsModule,
  allocationModule,
  pipelineModule, reportsModule, planModule, aiModule, eventsModule, leadAssessModule,
  leaveModule,
  timesheetsModule,
  winsModule,
  pointsModule,
  stakeholdersModule,
  captureModule,
  holidaysModule,
  settingsModule,
];

export function navItems(): NavDef[] {
  return MODULES.flatMap(m => m.nav ?? []).sort((a, b) => a.order - b.order);
}

export function todayCards(): TodayCardDef[] {
  return MODULES.flatMap(m => m.todayCards ?? []).sort((a, b) => a.order - b.order);
}

export function resolveRoute(path: string): { route: RouteDef; params: Record<string, string> } | null {
  for (const m of MODULES) for (const r of m.routes) {
    const params = match(r.path, path);
    if (params) return { route: r, params };
  }
  return null;
}
