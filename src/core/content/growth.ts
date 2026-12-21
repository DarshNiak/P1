// Optional content packs (PRD Appendix C), loaded only when you ask: an SAP skill catalog, learning-path templates
// and goal templates. Nothing here is written to your data until you pick it.
import { addDays, type ISODate } from '../dates';
import type { AutoMetric, GoalCategory, KrUnit, LearningKind } from '../model/types';

export const SAP_PACK = 'pack:sap';

/** C.1 SAP skill catalog (starter). */
export const SAP_SKILLS: { category: string; names: string[] }[] = [
  { category: 'ABAP', names: ['ABAP (classic)', 'ABAP OO', 'ABAP CDS', 'AMDP', 'ABAP RESTful Application Programming Model (RAP)', 'ABAP Cloud / clean core', 'ABAP unit testing', 'abapGit / gCTS'] },
  { category: 'BTP & CAP', names: ['SAP BTP fundamentals', 'CAP (Node.js)', 'CAP (Java)', 'CDS modelling', 'CAP security (XSUAA/IAS, roles)', 'SAP HANA Cloud', 'MTA build & deploy (Cloud Foundry)', 'Kyma basics', 'Destinations & connectivity', 'SAP Event Mesh / eventing', 'SAP Integration Suite basics', 'CI/CD service'] },
  { category: 'UI', names: ['SAPUI5', 'Fiori elements & annotations', 'Fiori launchpad / Work Zone'] },
  { category: 'Foundations', names: ['JavaScript / TypeScript', 'Node.js', 'SQL', 'Git', 'REST / OData', 'Testing'] },
  { category: 'Domain', names: ['S/4HANA business processes (overview)'] },
  { category: 'Professional', names: ['Client communication', 'Estimation', 'Demo / presentation', 'Documentation'] },
];
export const skillPackSize = () => SAP_SKILLS.reduce((n, c) => n + c.names.length, 0);

export interface PathStep { title: string; kind: LearningKind; hours?: number; quarter: 1 | 2 | 3 | 4; skills?: string[] }
export interface PathTemplate { id: string; name: string; forWhom: string; steps: PathStep[] }

const cert = 'check the current exam name on SAP Learning';

/** C.2 – C.4 learning paths. Hours are a planning guess; change them per person. */
export const PATH_TEMPLATES: PathTemplate[] = [
  {
    id: 'abap-to-cap', name: 'ABAP → ABAP Cloud & CAP', forWhom: 'SAP experienced (ABAP)',
    steps: [
      { quarter: 1, kind: 'course', hours: 30, title: 'ABAP Cloud & RAP fundamentals (CDS, behaviour definitions, managed RAP)', skills: ['ABAP Cloud / clean core', 'ABAP RESTful Application Programming Model (RAP)', 'ABAP CDS'] },
      { quarter: 1, kind: 'reading', hours: 6, title: 'Clean-core concepts and released APIs', skills: ['ABAP Cloud / clean core'] },
      { quarter: 1, kind: 'hands-on', hours: 6, title: 'abapGit: put a small package under version control', skills: ['abapGit / gCTS', 'Git'] },
      { quarter: 1, kind: 'hands-on', hours: 8, title: 'BTP basics on a trial account (subaccounts, entitlements, services)', skills: ['SAP BTP fundamentals'] },
      { quarter: 2, kind: 'course', hours: 30, title: 'CAP (Node.js): CDS modelling, services and custom handlers', skills: ['CAP (Node.js)', 'CDS modelling'] },
      { quarter: 2, kind: 'hands-on', hours: 12, title: 'Fiori elements on a CAP service', skills: ['Fiori elements & annotations'] },
      { quarter: 2, kind: 'course', hours: 8, title: 'CAP security: XSUAA / IAS and roles', skills: ['CAP security (XSUAA/IAS, roles)'] },
      { quarter: 2, kind: 'hands-on', hours: 10, title: 'Deploy a CAP app to Cloud Foundry (MTA)', skills: ['MTA build & deploy (Cloud Foundry)'] },
      { quarter: 3, kind: 'hands-on', hours: 16, title: 'Side-by-side extension: CAP calling an S/4HANA API through a destination', skills: ['Destinations & connectivity', 'REST / OData'] },
      { quarter: 3, kind: 'course', hours: 8, title: 'Events with SAP Event Mesh', skills: ['SAP Event Mesh / eventing'] },
      { quarter: 3, kind: 'hands-on', hours: 6, title: 'CI/CD for a CAP app', skills: ['CI/CD service'] },
      { quarter: 3, kind: 'certification', hours: 40, title: `Certification: SAP back-end developer, ABAP Cloud or CAP (${cert})`, skills: ['CAP (Node.js)'] },
      { quarter: 4, kind: 'hands-on', hours: 30, title: 'Lead an internal POC', skills: ['Demo / presentation'] },
      { quarter: 4, kind: 'mentoring', hours: 12, title: 'Mentor a buddy who is new to SAP' },
      { quarter: 4, kind: 'course', hours: 20, title: 'Specialise: Integration Suite or advanced Fiori / UI5', skills: ['SAP Integration Suite basics'] },
    ],
  },
  {
    id: 'new-to-cap', name: 'New to SAP → BTP CAP developer', forWhom: 'New to SAP',
    steps: [
      { quarter: 1, kind: 'course', hours: 16, title: 'SAP fundamentals: what ERP and S/4HANA do, key processes, Fiori launchpad', skills: ['S/4HANA business processes (overview)', 'Fiori launchpad / Work Zone'] },
      { quarter: 1, kind: 'course', hours: 16, title: 'JavaScript / Node.js and SQL refresh', skills: ['JavaScript / TypeScript', 'Node.js', 'SQL'] },
      { quarter: 1, kind: 'hands-on', hours: 4, title: 'Git basics', skills: ['Git'] },
      { quarter: 1, kind: 'hands-on', hours: 16, title: 'CAP getting started: a small bookshop-style app', skills: ['CAP (Node.js)', 'CDS modelling'] },
      { quarter: 2, kind: 'course', hours: 20, title: 'CAP deeper: services, handlers and tests', skills: ['CAP (Node.js)', 'Testing'] },
      { quarter: 2, kind: 'hands-on', hours: 12, title: 'Fiori elements on CAP', skills: ['Fiori elements & annotations'] },
      { quarter: 2, kind: 'course', hours: 8, title: 'SAP HANA Cloud basics', skills: ['SAP HANA Cloud'] },
      { quarter: 2, kind: 'hands-on', hours: 8, title: 'Deploy on the BTP trial', skills: ['SAP BTP fundamentals', 'MTA build & deploy (Cloud Foundry)'] },
      { quarter: 2, kind: 'mentoring', hours: 6, title: 'Buddy sessions with an ABAP colleague' },
      { quarter: 2, kind: 'hands-on', hours: 24, title: 'Build a small internal tool as a demo', skills: ['CAP (Node.js)', 'Demo / presentation'] },
      { quarter: 3, kind: 'certification', hours: 40, title: `Certification: CAP back-end developer (${cert})`, skills: ['CAP (Node.js)'] },
      { quarter: 3, kind: 'hands-on', hours: 10, title: 'Consume S/4HANA sandbox APIs (SAP Business Accelerator Hub)', skills: ['REST / OData', 'Destinations & connectivity'] },
      { quarter: 3, kind: 'session-given', hours: 4, title: 'Demo to the managers', skills: ['Demo / presentation'] },
      { quarter: 3, kind: 'hands-on', hours: 20, title: 'Shadow a project' },
      { quarter: 4, kind: 'hands-on', title: 'Contribute on a client project' },
      { quarter: 4, kind: 'session-given', hours: 4, title: 'Present at a knowledge-share', skills: ['Demo / presentation'] },
      { quarter: 4, kind: 'reading', hours: 2, title: 'Plan the next specialisation' },
    ],
  },
  {
    id: 'lead', name: 'Lead: technical + leadership', forWhom: 'You (the lead)',
    steps: [
      { quarter: 1, kind: 'course', hours: 30, title: 'ABAP Cloud & RAP fundamentals', skills: ['ABAP Cloud / clean core', 'ABAP RESTful Application Programming Model (RAP)'] },
      { quarter: 1, kind: 'reading', hours: 8, title: 'Coaching and 1:1s: one book or course' },
      { quarter: 2, kind: 'course', hours: 30, title: 'CAP (Node.js) fundamentals', skills: ['CAP (Node.js)', 'CDS modelling'] },
      { quarter: 2, kind: 'hands-on', hours: 4, title: 'Feedback with SBI: use it in every 1:1 for a month' },
      { quarter: 3, kind: 'hands-on', hours: 4, title: 'Delegation: hand over one task a month at an agreed level' },
      { quarter: 3, kind: 'course', hours: 6, title: 'Stakeholder communication', skills: ['Client communication'] },
      { quarter: 4, kind: 'course', hours: 8, title: 'Planning & estimation', skills: ['Estimation'] },
      { quarter: 4, kind: 'reading', hours: 3, title: 'Monthly self-assessment as a lead' },
    ],
  },
];

/** Due date of a step: the end of its quarter counted from the path's start (13 weeks a quarter). */
export const stepDue = (start: ISODate, quarter: number): ISODate => addDays(start, quarter * 91 - 1);
export const stepStart = (start: ISODate, quarter: number): ISODate => addDays(start, (quarter - 1) * 91);

export interface KrTemplate { metric: string; unit: KrUnit; baseline: number; target: number; auto?: AutoMetric; skill?: string }
export interface GoalTemplate { id: string; title: string; category: GoalCategory; why: string; months: number; keyResults: KrTemplate[]; skills?: string[] }

/** Goal templates (GOL-08): a start you change, not a finished goal. */
export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    id: 'cap-ready', title: 'Be project-ready on CAP', category: 'project-readiness', months: 3, skills: ['CAP (Node.js)'],
    why: 'Being able to deliver alone on CAP gets them onto the next BTP project.',
    keyResults: [
      { metric: 'Level in CAP (Node.js)', unit: 'level', baseline: 1, target: 3, auto: 'skill-level', skill: 'CAP (Node.js)' },
      { metric: 'Learning hours', unit: 'hours', baseline: 0, target: 48, auto: 'learning-hours' },
      { metric: 'Demo shown to the managers', unit: 'bool', baseline: 0, target: 1 },
    ],
  },
  {
    id: 'certification', title: 'Pass the CAP back-end developer certification', category: 'certification', months: 3,
    why: 'A certification makes their skill visible to staffing and clients.',
    keyResults: [
      { metric: 'Certification passed', unit: 'bool', baseline: 0, target: 1, auto: 'cert-passed' },
      { metric: 'Learning hours', unit: 'hours', baseline: 0, target: 40, auto: 'learning-hours' },
    ],
  },
  {
    id: 'visibility', title: 'Be visible to the managers', category: 'visibility', months: 3,
    why: 'Managers staff people they know: visible work leads to projects.',
    keyResults: [
      { metric: 'Knowledge-share sessions given', unit: 'count', baseline: 0, target: 2 },
      { metric: 'Wins logged', unit: 'count', baseline: 0, target: 6, auto: 'wins' },
    ],
  },
  {
    id: 'habit', title: 'Build a steady learning habit', category: 'skill', months: 3,
    why: 'A few hours every week beats a cram before a project.',
    keyResults: [
      { metric: 'Learning hours', unit: 'hours', baseline: 0, target: 48, auto: 'learning-hours' },
      { metric: 'Learning items finished', unit: 'count', baseline: 0, target: 3, auto: 'items-done' },
    ],
  },
];
