// Module manifest (PRD §9.4). A feature is a folder under src/modules/<id>/ that exports one manifest;
// the shell builds navigation, routes and Today cards from the registered modules.
// Later milestones extend this with quick capture, 1:1 chips, nudge rules, report sections, AI pack sections, …
import type { JSX } from 'preact';
import type { IconName } from '../ui/icons';

export interface RouteDef {
  path: string;                                     // '/member/:id'
  view: (p: { params: Record<string, string> }) => JSX.Element | null;
  title: string | ((params: Record<string, string>) => string);
  /** Where the top bar's back arrow goes (detail screens) */
  back?: string | ((params: Record<string, string>) => string);
}

export interface NavDef {
  label: string;
  icon: IconName;
  path: string;
  /** 'tab' = in the phone bottom bar; 'more' = under More on phones. On PC every item is in the sidebar. */
  phone: 'tab' | 'more';
  order: number;
  /** Other path prefixes that highlight this item */
  match?: string[];
  /** Where it sits in the sidebar and on the phone's More page (main = always shown) */
  group: NavGroup;
}
export type NavGroup = 'main' | 'people' | 'work' | 'lead' | 'setup';

export interface TodayCardDef {
  id: string;
  order: number;
  view: () => JSX.Element | null;
}

export interface ModuleManifest {
  id: string;
  title: string;
  routes: RouteDef[];
  nav?: NavDef[];
  todayCards?: TodayCardDef[];
}
