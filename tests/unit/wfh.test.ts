import { describe, expect, it } from 'vitest';
import { homeOn, swapChanges, wfhOn, wfhWeek } from '../../src/core/calc/wfh';
import { checkRecord } from '../../src/core/model/validate';

const base = (id: string, at = '2027-01-01T09:00:00.000Z') => ({ id, createdAt: at, updatedAt: at, rev: 1, dev: 'D' });
const rec = (r: any, at?: string) => { const { record, errors } = checkRecord({ ...base(r.id, at), ...r }); if (errors.length) throw new Error(errors.join(' ')); return record as any; };
const me = rec({ id: 'm1', type: 'member', name: 'Lead', wfhDays: [4] });          // Thursday
const two = rec({ id: 'm2', type: 'member', name: 'Ben', wfhDays: [1, 5, 1] });     // Monday + Friday
const none = rec({ id: 'm3', type: 'member', name: 'Cy' });

describe('work from home', () => {
  it('usual days: any number, cleaned', () => {
    expect([me.wfhDays, two.wfhDays, none.wfhDays]).toEqual([[4], [1, 5], undefined]);
    expect(wfhOn(me, '2027-01-07', [])).toEqual({ home: true, why: 'usual' });  // Thu
    expect(wfhOn(me, '2027-01-05', []).home).toBe(false);
  });
  it('a swap moves Thursday to Tuesday for that week only', () => {
    const ch = swapChanges('m1', '2027-01-07', '2027-01-05', 'sw1').map((c, i) => rec({ ...c, id: 'w' + i, type: 'wfh' }));
    expect(wfhOn(me, '2027-01-05', ch)).toMatchObject({ home: true, why: 'swap' });
    expect(wfhOn(me, '2027-01-07', ch)).toMatchObject({ home: false, why: 'office' });
    expect(wfhOn(me, '2027-01-14', ch)).toEqual({ home: true, why: 'usual' }); // next week as usual
    expect(wfhWeek(me, '2027-01-04', [1, 2, 3, 4, 5], ch).filter(x => x.d.home).map(x => x.date)).toEqual(['2027-01-05']);
  });
  it('temporary stretch; the newest change wins; people on leave are left out', () => {
    const temp = rec({ id: 't', type: 'wfh', memberId: 'm3', start: '2027-01-04', end: '2027-01-15', mode: 'home', kind: 'temporary' });
    const office = rec({ id: 'o', type: 'wfh', memberId: 'm3', start: '2027-01-06', end: '2027-01-06', mode: 'office', kind: 'office' }, '2027-01-02T09:00:00.000Z');
    expect(wfhOn(none, '2027-01-05', [temp, office])).toMatchObject({ home: true, why: 'temporary' });
    expect(wfhOn(none, '2027-01-06', [temp, office])).toMatchObject({ home: false, why: 'office' });
    expect(homeOn([me, two, none], '2027-01-04', [temp], new Set(['m2'])).map(x => x.member.id)).toEqual(['m3']);
    expect(checkRecord({ ...base('x'), type: 'wfh', memberId: 'm1', start: '2027-01-05', end: '2027-01-01' } as any).errors).toEqual(['The last day cannot be before the first.']);
  });
});
