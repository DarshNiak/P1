import { describe, expect, it } from 'vitest';
import { oneOnOneProjects, setProjectCheck } from '../../src/core/calc/oneonone-projects';

const at = '2027-01-01T09:00:00.000Z';
const a = (id: string, projectId: string, start: string, end: string, extra: any = {}) => ({ id, type: 'allocation', createdAt: at, updatedAt: at, rev: 1, dev: 'D', memberId: 'm1', projectId, start, end, percent: 50, layer: 'manual', confidence: 'confirmed', ...extra }) as any;
const o = (id: string, date: string, projects: any[], status = 'done') => ({ id, type: 'oneOnOne', createdAt: at, updatedAt: at, rev: 1, dev: 'D', withMemberId: 'm1', date, status, pulse: {}, notes: '', createdIds: [], closedIds: [], projects }) as any;

describe('1:1 projects', () => {
  it('lists current and soon-starting projects, not ended, far-off or scenario ones', () => {
    const list = oneOnOneProjects('m1', '2027-02-17', [
      a('1', 'P1', '2027-01-01', '2027-03-31'), a('2', 'P1', '2027-02-01', '2027-06-30'),
      a('3', 'P2', '2027-02-25', '2027-04-30'), a('4', 'P3', '2027-01-01', '2027-02-10'),
      a('5', 'P4', '2027-04-01', '2027-05-01'), a('6', 'P5', '2027-01-01', '2027-12-31', { scenarioId: 's' }),
      a('7', 'P6', '2027-01-01', '2027-12-31', { memberId: 'm2' }),
    ], []);
    expect(list.map(p => [p.projectId, p.startsLater, p.end, p.current.length])).toEqual([['P1', false, '2027-06-30', 2], ['P2', true, '2027-04-30', 1]]);
  });
  it('the last check comes from the latest finished 1:1, not this one or drafts', () => {
    const past = [o('a', '2027-01-20', [{ projectId: 'P1', health: 'good' }]), o('b', '2027-02-03', [{ projectId: 'P1', health: 'risk', note: 'late' }]),
      o('c', '2027-02-10', [{ projectId: 'P1', health: 'good' }], 'draft'), o('now', '2027-02-17', [{ projectId: 'P1', note: 'x' }])];
    const [p] = oneOnOneProjects('m1', '2027-02-17', [a('1', 'P1', '2027-01-01', '2027-03-31')], past, 'now');
    expect(p.last).toMatchObject({ date: '2027-02-03', check: { health: 'risk', note: 'late' } });
  });
  it('setProjectCheck merges and drops empty entries', () => {
    let l = setProjectCheck(undefined, 'P1', { health: 'concern' });
    l = setProjectCheck(l, 'P1', { note: 'n' });
    expect(l).toEqual([{ projectId: 'P1', health: 'concern', note: 'n' }]);
    expect(setProjectCheck(setProjectCheck(l, 'P1', { health: undefined }), 'P1', { note: '' })).toEqual([]);
  });
});
