import { describe, expect, it } from 'vitest';
import { parse } from '../../src/core/assistant/parse';

const people = [
  { id: 'r', name: 'Ravi Kumar', shortName: 'Ravi', aliases: ['R. Kumar'] },
  { id: 'a', name: 'Anna Schmidt', shortName: 'Anna' },
  { id: 'me', name: 'Lead Person', shortName: 'Lead', isMe: true },
];
const today = '2027-02-17'; // Wednesday
const p = (s: string) => parse(s, people, { today });

describe('assistant: understanding', () => {
  it('a win in plain words', () => {
    const x = p('Ravi did a great demo to the client today');
    expect([x.intent, x.people, x.start, x.question]).toEqual(['win', ['r'], today, false]);
    expect(x.text).toBe('Did a great demo to the client');
    expect(p('log a win for @Anna: cleared the S/4 certification').text).toBe('Cleared the S/4 certification');
  });
  it('a to-do with a due day', () => {
    const x = p('remind me to send Anna the RAP course link by friday');
    expect([x.intent, x.people, x.start]).toEqual(['point', ['a'], '2027-02-19']);
    expect(x.text).toBe('Send the RAP course link');
  });
  it('leave: ranges, "for N days", sick, next week', () => {
    expect(p('Ravi is on leave from 1 Mar to 5 Mar')).toMatchObject({ intent: 'leave', people: ['r'], start: '2027-03-01', end: '2027-03-05' });
    expect(p('anna off next monday for 3 days')).toMatchObject({ intent: 'leave', start: '2027-02-22', end: '2027-02-24', days: 3 });
    expect(p('Ravi is sick today')).toMatchObject({ intent: 'leave', start: today, flags: { sick: true } });
    expect(p('who is on leave next week?')).toMatchObject({ intent: 'leave', question: true, start: '2027-02-22', end: '2027-02-26' });
    expect(p("I'm off tomorrow")).toMatchObject({ intent: 'leave', people: ['me'], start: '2027-02-18' });
  });
  it('wfh: a day, a swap, in the office, a question', () => {
    expect(p('Anna wfh tomorrow')).toMatchObject({ intent: 'wfh', people: ['a'], start: '2027-02-18' });
    expect(p('swap my wfh thursday to tuesday')).toMatchObject({ intent: 'wfh', people: ['me'], swap: { from: '2027-02-18', to: '2027-02-23' } });
    expect(p('Ravi in office on friday')).toMatchObject({ intent: 'wfh', flags: { office: true }, start: '2027-02-19' });
    expect(p('who is working from home today?')).toMatchObject({ intent: 'wfh', question: true, start: today });
  });
  it('questions and summaries', () => {
    expect(p('@Ravi')).toMatchObject({ intent: 'summary', people: ['r'] });
    expect(p("how is Anna doing?")).toMatchObject({ intent: 'summary', people: ['a'], question: true });
    expect(p('what is Ravi working on')).toMatchObject({ intent: 'allocation', people: ['r'] });
    expect(p('who is on the bench')).toMatchObject({ intent: 'bench', question: true });
    expect(p("show Anna's open points")).toMatchObject({ intent: 'points', people: ['a'] });
    expect(p('any overdue 1:1s?')).toMatchObject({ intent: 'oneOnOne', question: true, flags: { overdue: true } });
    expect(p('start 1:1 with ravi')).toMatchObject({ intent: 'oneOnOne', people: ['r'] });
    expect(p('upcoming birthdays')).toMatchObject({ intent: 'birthday' });
    expect(p('projects at risk')).toMatchObject({ intent: 'risk' });
  });
  it('dates: month names roll to next year; next <day> on that day is a week later; aliases', () => {
    expect(parse('leave 5 jan', people, { today: '2027-12-20' }).start).toBe('2028-01-05');
    expect(p('next wednesday').start).toBe('2027-02-24');
    expect(p('wednesday').start).toBe(today);
    expect(p('R. Kumar logged 3h learning')).toMatchObject({ people: ['r'], hours: 3, intent: 'learning' });
  });
});
