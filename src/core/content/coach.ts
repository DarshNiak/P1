// Lead Coach and 1:1 content (PRD Appendix A, B). Plain data: the app picks from it by situation.

export type QuestionTopic = 'checkin' | 'wins' | 'workload' | 'bench' | 'learning' | 'feedback' | 'career' | 'team';

export const QUESTIONS: Record<QuestionTopic, string[]> = {
  checkin: ['How are you, really, this week?', "What's on your mind?", 'What would make next week a great week?'],
  wins: ['What are you proud of from the last two weeks, even something small?', 'What did you learn that surprised you?'],
  workload: ['How full does your plate feel, 1 to 5?', 'What is taking more time than it should?', 'Is there anything I can take off your plate or unblock?'],
  bench: ['What kind of project would you love to be on?', 'What would make you feel ready for a client project?', "What's one thing we can show managers this month that you built?"],
  learning: ['What did you learn this week?', 'Where are you stuck in your learning path?', 'Would pairing with someone help?'],
  feedback: ['What could I do differently to support you?', "Is there anything I said or did that didn't land well?"],
  career: ['Where do you want to be in a year?', 'Which skill would change the most for you if you mastered it?'],
  team: ['How is the team working together?', 'Who helped you recently?'],
};
export const TOPIC_LABELS: Record<QuestionTopic, string> = {
  checkin: 'Check-in', wins: 'Wins & pride', workload: 'Workload', bench: 'Readiness', learning: 'Learning',
  feedback: 'Feedback for me', career: 'Career', team: 'Team',
};

export const FIRST_90 = [
  'First 1:1 with everyone (career goals, how they like to work)', 'Skills matrix baseline', 'A goal for each person',
  'Agreed 1:1 cadence', 'Manager expectations written down', 'First weekly report sent', 'First team event',
  'First knowledge-share session', 'Buddy pairs set', 'Readiness plan for each bench member', 'First self-assessment',
];

export interface PlaybookCard { id: string; title: string; why: string; steps: string[]; phrases: string[]; traps: string[] }

export const PLAYBOOK: PlaybookCard[] = [
  {
    id: 'great-1on1', title: 'Running a great 1:1',
    why: 'The 1:1 is their meeting. It is where trust, early warnings and growth happen; it is the most valuable half hour of your week as a lead.',
    steps: ['Start with them: how are you, really?', 'Go through the carried-over points.', 'Their topics first, then yours.', 'Agree actions with an owner and a date.', 'Send the recap the same day.'],
    phrases: ['"What would you like to talk about today?"', '"What would make next week a great week for you?"', '"What can I do to help with that?"'],
    traps: ['Turning it into a status meeting.', 'Cancelling it when you are busy: it tells them they come last.', 'Doing all the talking.'],
  },
  {
    id: 'manager-visibility', title: 'Asking your manager for project visibility',
    why: 'People on the bench depend on you to be visible to those who staff projects. Concrete asks get answers; vague ones get "nothing yet".',
    steps: ['Bring one line per person: what they can do and from when.', 'Ask which projects are coming and who decides.', 'Offer help: a pre-sales demo or a small POC.', 'Agree a date to follow up, and write it down.'],
    phrases: ['"What would make you confident to propose A for the next CAP opportunity?"', '"Who decides staffing for that project, and can I talk to them?"', '"Can we check again on the 15th?"'],
    traps: ['Asking only "any projects?" without a concrete ask.', 'Asking once and waiting.'],
  },
  {
    id: 'small-win', title: 'Turning a small win into visibility',
    why: 'Small wins compound. Noticing them keeps people motivated, especially when they are not on a project yet.',
    steps: ['Log it the same day.', 'Thank the person specifically: what they did and why it mattered.', 'Put it in the weekly report.', 'Mention it to your manager with the impact.'],
    phrases: ['"I noticed you … That helped … Thank you."', '"Can I mention this in the team update?"'],
    traps: ['Waiting for something "big enough".', 'Generic praise ("good job") that says nothing.'],
  },
  {
    id: 'sbi', title: 'Feedback with SBI (Situation, Behaviour, Impact)',
    why: 'Specific feedback is useful and fair. SBI keeps it about what happened, not about the person.',
    steps: ['Situation: when and where.', 'Behaviour: what they did, as a camera would see it.', 'Impact: what it caused.', 'Ask: "What do you think?" and listen.', 'Corrective feedback: in private, soon after.'],
    phrases: ['"In yesterday\'s demo (S), you explained the CDS model step by step (B); the PM understood the design in five minutes (I)."', '"In the stand-up today (S) the estimate was given without checking with the team (B); we committed to a date we may miss (I). What do you think?"'],
    traps: ['Feedback sandwiches that hide the message.', 'Waiting for the appraisal.', 'Correcting in public.'],
  },
  {
    id: 'overloaded', title: 'When someone is overloaded',
    why: 'Overload quietly turns into mistakes, sick days and people leaving. Protecting the team is part of the job.',
    steps: ['Notice the signals (hours, stress, mood).', 'Ask, and do not judge.', 'Make the work visible: list what is on their plate.', 'Remove, delay or hand over tasks.', 'Suggest rest.', 'Follow up in a week.'],
    phrases: ['"What can we stop or delay?"', '"What would you drop if you could?"', '"Take Friday afternoon off; I will cover the call."'],
    traps: ['"Just push a bit more this week" every week.', 'Solving it for them without asking.'],
  },
  {
    id: 'bench', title: 'Motivating someone long on the bench',
    why: 'A long time without a project hurts confidence. A clear plan and visible progress keep people growing and get them staffed sooner.',
    steps: ['Acknowledge it honestly.', 'Give a concrete 4-week plan: learning, a demo, shadowing.', 'Make progress visible every week.', 'Involve them in internal work with real users.', 'Keep asking your manager, with evidence.'],
    phrases: ['"I know this has been long. Here is what we will do in the next four weeks."', '"Let\'s build something we can show the managers by the end of the month."'],
    traps: ['Telling them to "just keep learning" without a goal.', 'Going quiet because there is no news.'],
  },
  {
    id: 'delegating', title: 'Delegating',
    why: 'If you keep doing the work yourself, the team does not grow and you become the bottleneck.',
    steps: ['Pick tasks that grow the person.', 'Agree the level: 1 do as I say … 5 fully own it.', 'Define what "done" looks like.', 'Check in at agreed points.', 'Do not take it back at the first problem.'],
    phrases: ['"I would like you to own this. Done means … Let\'s check in on Thursday."', '"How would you approach it?"'],
    traps: ['Delegating only boring tasks.', 'Taking it back when it gets hard.'],
  },
  {
    id: 'saying-no', title: 'Saying no and protecting the team',
    why: 'Saying yes to everything means the team pays for it. Numbers and options make "no" easier to hear.',
    steps: ['Show the capacity numbers.', 'Offer options: later, less, or someone else.', 'Escalate early, with data.'],
    phrases: ['"We can do it from the 20th, or do a smaller version now. Which helps you more?"', '"If we take this, X moves. Is that OK?"'],
    traps: ['Silent yes, then overtime.', 'A flat "no" without options.'],
  },
  {
    id: 'conflict', title: 'Handling a conflict',
    why: 'Conflicts left alone grow. Early, calm conversations keep the team working together.',
    steps: ['Talk to each person separately first.', 'Focus on behaviour and impact, not character.', 'Then talk together about the shared goal.', 'Write down what was agreed.'],
    phrases: ['"Help me understand what happened from your side."', '"What do we both want here?"'],
    traps: ['Taking sides before hearing both.', 'Hoping it goes away.'],
  },
  {
    id: 'first-90', title: 'Your first 90 days as a lead',
    why: 'The first months set the habits the team will expect from you. A short checklist keeps you on track.',
    steps: FIRST_90,
    phrases: ['"I am new in this role and I want to get it right. Tell me what works for you."'],
    traps: ['Trying to change everything at once.', 'Staying a developer who also has meetings.'],
  },
];


export interface MindsetCard { title: string; idea: string; tryThis: string }
export const MINDSET: MindsetCard[] = [
  { title: "Your output is now the team's output", idea: 'Your best day is no longer the day you wrote the most code, but the day the team moved forward.', tryThis: 'Unblock one person before you start your own task each morning.' },
  { title: 'Ask before you solve', idea: 'When someone brings a problem, a question helps them grow more than your answer.', tryThis: 'Answer the next three questions you get with "What would you try?" first.' },
  { title: 'Praise in public, correct in private', idea: 'Recognition in front of others multiplies; correction in front of others hurts.', tryThis: 'Thank one person by name in a team channel this week.' },
  { title: 'Small wins compound', idea: 'Noticing small progress keeps people going while the big results are still far away.', tryThis: 'Log one small win for every member by Friday.' },
  { title: "Make your manager's job easy", idea: 'Bring options, not only problems. Managers act faster on a clear proposal.', tryThis: 'Take one problem to your manager with two options and your recommendation.' },
  { title: 'Clarity is kindness', idea: 'Vague expectations cause stress and rework. Saying exactly what "done" means is a gift.', tryThis: 'For one task you hand out, write down what done looks like.' },
  { title: 'Protect focus time for others', idea: 'Every interruption costs someone 20 minutes of focus. Batch your questions.', tryThis: 'Collect your non-urgent questions and ask them in one go.' },
  { title: 'Consistency builds trust: keep your promises', idea: 'People judge you less by what you say than by whether you follow up.', tryThis: 'Close or re-date every promise you made that is due this week.' },
  { title: 'Learn in public with your team', idea: 'When the lead learns openly, learning becomes normal for everyone.', tryThis: 'Share one thing you learned about CAP or ABAP Cloud with the team.' },
  { title: 'Rest is part of performance', idea: 'Tired teams make expensive mistakes. Modelling rest gives others permission.', tryThis: 'Log off on time two days this week, and say so.' },
  { title: 'Feedback is a gift, also upward', idea: 'Asking for feedback on yourself shows the behaviour you want from others.', tryThis: 'Ask one person: "What could I do differently to support you?"' },
  { title: 'Be the example of the habits you ask for', idea: 'Your team copies what you do, not what you say.', tryThis: 'Do the thing you asked the team to do this week (timesheet, learning hour, notes) first.' },
];

/** The card of the week: rotates by ISO week number so it changes every Monday. */
export function mindsetOfWeek(weekStart: string): { card: MindsetCard; index: number } {
  const d = new Date(Date.UTC(+weekStart.slice(0, 4), +weekStart.slice(5, 7) - 1, +weekStart.slice(8, 10)));
  const week = Math.floor(d.getTime() / (7 * 86_400_000));
  const index = ((week % MINDSET.length) + MINDSET.length) % MINDSET.length;
  return { card: MINDSET[index], index };
}

export const PULSE_FACES = ['😞', '😕', '😐', '🙂', '😄'];
