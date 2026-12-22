import { describe, expect, it } from 'vitest';
import type { TeamData } from '../../src/core/calc/people';
import { activeNudges } from '../../src/core/calc/nudges';
import { assessmentChange, delegateCandidates, first90, nextShareDue, pulseByKind, rota, suggestPairs, upcomingDates } from '../../src/core/calc/team';
import { teamMetric } from '../../src/core/calc/plan';
import { readableSheets, toCsv } from '../../src/core/io/readable';
import { toXlsx, crc32 } from '../../src/core/io/xlsxWrite';
import { readXlsx } from '../../src/core/import/xlsx';
import { checkRecord } from '../../src/core/model/validate';
import { rank } from '../../src/app/Palette';

const base = (id: string, created = '2026-10-01') => ({ id, createdAt: `${created}T09:00:00.000Z`, updatedAt: `${created}T09:00:00.000Z`, rev: 1, dev: 'D' });
const rec = (r: any, created?: string) => { const { record, errors } = checkRecord({ ...base(r.id, created), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const settings = rec({ id: 'settings', type: 'settings', setupDone: true, teamName: 'Falcon' });
const A = rec({ id: 'm1', type: 'member', name: 'Asha Rao', track: 'sap-experienced', joinedCompanyOn: '2024-12-24', personal: { hobbies: [], goals: [], birthdayMMDD: '12-28', recognition: 'public' } });
const B = rec({ id: 'm2', type: 'member', name: 'Ben Thomas', track: 'new-to-sap', joinedCompanyOn: '2026-12-25' });
const C = rec({ id: 'm3', type: 'member', name: 'Chen Li', track: 'new-to-sap' });
const D = rec({ id: 'm4', type: 'member', name: 'Dana Kurz', track: 'sap-experienced' });
const me = rec({ id: 'me', type: 'member', name: 'Lead Person', isMe: true });
const TODAY = '2026-12-22';
const td = (over: Partial<TeamData> = {}): TeamData => ({
  today: TODAY, hour: 10, settings, members: [A, B, C, D], me, stakeholders: [], oneOnOnes: [], wins: [], points: [], notes: [], reflections: [],
  nudgeStates: [], lastExportAt: '2026-12-21T10:00:00Z', syncOn: true, events: [], pairs: [], assessments: [], ...over,
});
const ev = (id: string, date: string, extra: any = {}) => rec({ id, type: 'teamEvent', title: `Event ${id}`, kind: 'team building', date, status: date <= TODAY ? 'held' : 'planned', ...extra });

describe('personal dates (PER-01, R15)', () => {
  it('birthdays and work anniversaries in the next 7 days; a first anniversary needs a full year', () => {
    const list = upcomingDates([A, B, C], TODAY);
    expect(list).toEqual([
      { memberId: 'm1', kind: 'anniversary', on: '2026-12-24', years: 2 },
      { memberId: 'm1', kind: 'birthday', on: '2026-12-28' },
    ]);
    const leap = rec({ id: 'x', type: 'member', name: 'Leap Day', personal: { hobbies: [], goals: [], birthdayMMDD: '02-29' } });
    expect(upcomingDates([leap], '2027-02-25')[0].on).toBe('2027-02-28');
    expect(upcomingDates([A], '2026-12-30', 7)).toEqual([]);
  });
  it('R15 nudges with the recognition style; R14 when no event in 30 days', () => {
    const n = activeNudges(td());
    const r15 = n.filter(x => x.rule === 'R15');
    expect(r15.length).toBe(2);
    expect(r15[0].title).toMatch(/^Asha's work anniversary on .*24 Dec.*: 2 years$/);
    expect(r15[1].title).toMatch(/^Asha's birthday on .*28 Dec/);
    expect(r15[0].why).toContain('in public');
    expect(n.some(x => x.rule === 'R14')).toBe(true);
    expect(activeNudges(td({ events: [ev('e1', '2026-12-01')] })).some(x => x.rule === 'R14')).toBe(false);
    // an event planned within 2 weeks also quiets it
    expect(activeNudges(td({ events: [ev('e1', '2026-10-01'), ev('e2', '2027-01-02')] })).some(x => x.rule === 'R14')).toBe(false);
    expect(activeNudges(td({ events: [ev('e1', '2026-10-01')] })).find(x => x.rule === 'R14')!.why).toContain('82 days');
  });
});

describe('team events, rota and buddies (TBD-01…05)', () => {
  it('rota: never presented first, then longest ago; topic from current learning; next due N weeks later', () => {
    const events = [ev('k1', '2026-11-03', { kind: 'knowledge share', presenterId: 'm1' }), ev('k2', '2026-12-01', { kind: 'knowledge share', presenterId: 'm2' })];
    const rows = rota([A, B, C, D, me], events, new Map([['m3', 'RAP basics']]));
    expect(rows.map(r => r.member.id)).toEqual(['m3', 'm4', 'm1', 'm2']);
    expect(rows[0].topic).toBe('RAP basics');
    expect(nextShareDue(events, settings, TODAY)).toBe('2026-12-29');
    expect(nextShareDue([], settings, TODAY)).toBe(TODAY);
    expect(pulseByKind([ev('a', '2026-11-01', { pulse: 5 }), ev('b', '2026-11-02', { pulse: 4 }), ev('c', '2026-11-03', { kind: 'offsite', pulse: 3 })]))
      .toEqual([{ kind: 'team building', avg: 4.5, n: 2 }, { kind: 'offsite', avg: 3, n: 1 }]);
  });
  it('buddy suggestions spread mentees over experienced members, new mentor when re-pairing', () => {
    expect(suggestPairs([A, B, C, D], [], TODAY)).toEqual([{ mentorId: 'm1', menteeId: 'm2' }, { mentorId: 'm4', menteeId: 'm3' }]);
    const old = rec({ id: 'bp1', type: 'buddyPair', mentorId: 'm1', menteeId: 'm2', start: '2026-06-01', end: '2026-09-30' });
    expect(suggestPairs([A, B, D], [old], TODAY)).toEqual([{ mentorId: 'm4', menteeId: 'm2' }]);
    expect(checkRecord({ ...base('x'), type: 'buddyPair', mentorId: 'm1', menteeId: 'm1', start: TODAY } as any).errors).toContain('Pick two different people.');
  });
});

describe('lead (LEAD-05/06/09)', () => {
  const as = (on: string, v: number) => rec({ id: `assess-${on.slice(0, 7)}`, type: 'leadAssessment', on, scores: { coaching: v, feedback: v, delegation: v - 1 } });
  it('self-assessment change feeds O7', () => {
    const list = [as('2027-01-10', 3), as('2027-02-10', 4), as('2026-12-10', 1)];
    expect(assessmentChange(list, 2027, '2027-02-17')).toBe(1);
    expect(assessmentChange([as('2027-01-10', 3)], 2027, '2027-02-17')).toBe(0);
    expect(assessmentChange([], 2027, '2027-02-17')).toBeUndefined();
    const kr = { id: 'k', metric: 'lead-assessment', label: 'x', target: 1, direction: 'up' } as any;
    expect(teamMetric(kr, 2027, td({ assessments: list }), '2027-02-17')).toBe(1);
    expect(checkRecord({ ...base('x'), type: 'leadAssessment', on: TODAY, scores: { coaching: 9 } } as any).errors).toContain('Score at least one competency.');
  });
  it('delegation candidates: skill named in the point first, then the least loaded', () => {
    const skill = rec({ id: 's1', type: 'skill', name: 'RAP', category: 'ABAP' });
    const assess = [rec({ id: 'sa1', type: 'skillAssessment', memberId: 'm3', skillId: 's1', level: 3, assessedOn: TODAY, source: 'lead' })];
    const pts = [rec({ id: 'p1', type: 'openPoint', title: 'x', owner: { kind: 'member', id: 'm1' }, audience: 'team', memberIds: [], priority: 'normal', status: 'open', source: 'self' })];
    const c = delegateCandidates([A, B, C, D, me], pts, '2026-12-21', undefined, { text: 'Review the RAP service', skills: [skill], assessments: assess });
    expect(c[0].member.id).toBe('m3');
    expect(c[0].skill).toEqual({ name: 'RAP', level: 3 });
    expect(c.at(-1)!.member.id).toBe('m1'); // owns an open point already
    const p = rec({ id: 'p2', type: 'openPoint', title: 'y', owner: { kind: 'member', id: 'm2' }, audience: 'team', memberIds: [], priority: 'normal', status: 'open', source: 'self', delegation: { level: 4, to: 'm2', on: TODAY } });
    expect(p.delegation).toEqual({ level: 4, to: 'm2', on: TODAY });
  });
  it('first 90 days ticks itself from the data', () => {
    const items = first90(td({ events: [ev('e', '2026-12-01')], assessments: [as('2026-12-10', 3)] }), { cadence: true });
    const done = Object.fromEntries(items.map(i => [i.id, i.done]));
    expect(done).toMatchObject({ event: true, assessment: true, cadence: true, share: false, report: false, 'first-1on1': false });
    expect(items.find(i => i.id === 'cadence')!.auto).toBe(false);
  });
});

describe('readable export', () => {
  it('tables with names, CSV safe for spreadsheets, xlsx readable by the importer', async () => {
    const win = rec({ id: 'w1', type: 'win', memberIds: ['m1'], date: '2026-12-01', title: '=SUM(A1) "quoted", ok', size: 'big', category: 'delivery' });
    const priv = rec({ id: 'p9', type: 'openPoint', title: 'Private thing', owner: { kind: 'me' }, audience: 'private', memberIds: [], priority: 'normal', status: 'open', source: 'self' });
    const sheets = readableSheets(td({ wins: [win], points: [priv], events: [ev('e1', '2026-12-01', { pulse: 4 })] }));
    expect(sheets.map(s => s.name)).toEqual(['Team', 'Wins', 'Open points', 'Team events']);
    expect(sheets[1].rows[1]).toEqual(['2026-12-01', 'Asha Rao', '=SUM(A1) "quoted", ok', 'big', 'delivery', 'yes']);
    expect(sheets[2].rows.length).toBe(1); // private left out
    const csv = toCsv(sheets[1]);
    expect(csv.startsWith('\uFEFFDate,Who,Win')).toBe(true);
    expect(csv).toContain(`"'=SUM(A1) ""quoted"", ok"`);
    const back = await readXlsx(toXlsx(sheets));
    expect(back.map(s => s.name)).toEqual(sheets.map(s => s.name));
    expect(back[1].rows[1]).toEqual(['2026-12-01', 'Asha Rao', '=SUM(A1) "quoted", ok', 'big', 'delivery', 'yes']);
    expect(back[3].rows[1][7]).toBe(4);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926);
  });
});

describe('command palette ranking', () => {
  it('matches words in any order, best first', () => {
    const cmds = [
      { id: 'a', label: 'Plan a team event', icon: 'users', group: 'Do', run: () => {} },
      { id: 'b', label: 'Team events', icon: 'users', group: 'Go to', run: () => {} },
      { id: 'c', label: 'Team', icon: 'users', group: 'Go to', run: () => {} },
    ] as any;
    expect(rank(cmds, 'team ev').map(c => c.id)).toEqual(['b', 'a']);
    expect(rank(cmds, 'event plan').map(c => c.id)).toEqual(['a']);
  });
});
