/* Allfold — shared-goal tests.

   A goal two people save toward. Two rules carry the feature, and both are
   structural, so both are pinned here:

   - **A pause belongs to a person, never to the goal.** Pausing your side writes
     `shared.mePausedAt` and leaves `goal.pausedAt` alone, which is why the other
     person's plan, the target and the money already in cannot move.
   - **Money already in stays counted.** A paused or departed person keeps their
     slice and their share; nothing here subtracts.

   The band's arithmetic is tested rather than eyeballed: the segments must sum to the
   progress, and once a goal is over-saved they are renormalised to what is in —
   otherwise the arcs sum past a full turn and the last one is clipped, so the
   bar would misreport the split.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  YOU, bandFractions, committedMonthly, goalSlices, isShared, leaveSentence, leftElsewhere,
  meLeft, myPaused, pausedElsewhere, pauseSentence, peopleCount, peopleOf, stillSaving,
} from '../src/logic/sharedGoal.ts';
import { goalProgress } from '../src/logic/goals.ts';
import {
  addGoal, editGoal, joinGoal, leaveGoal, pauseMySide, rejoinGoal, resumeMySide, setMyMonthly,
} from '../src/logic/mutate.ts';
import { fromStored, parseStored, toStored } from '../src/logic/store.ts';

const TODAY = new Date(2026, 10, 6);

const goal = (over = {}) => ({
  id: 'g1', name: 'Japan 2027', emoji: '🗾', target: 6000, currency: 'GBP',
  due: '2027-06-01', created: '2026-06-01', ...over,
});

const shared = (over = {}) => goal({
  shared: { meMonthly: 180, people: [{ id: 'p-ada', name: 'Ada', monthly: 150 }] },
  ...over,
});

const contribution = (over = {}) => ({ id: 'c1', goalId: 'g1', amount: 100, date: '2026-09-05', ...over });

function data(over = {}) {
  return {
    wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
    transfers: [], trades: [], budgets: [], planned: [], invoices: [],
    goals: [], goalContributions: [],
    displayCurrency: 'GBP', rates: { gbpPerUnit: { GBP: 1 } }, today: TODAY,
    ...over,
  };
}

/* ---------------- what a slice is ---------------- */

test('a personal goal is one slice, and it is yours', () => {
  const slices = goalSlices(goal(), [contribution({ amount: 250 })]);
  assert.equal(slices.length, 1);
  assert.equal(slices[0].id, YOU);
  assert.equal(slices[0].amount, 250);
  assert.equal(slices[0].share, 1);
  assert.equal(isShared(goal()), false);
});

test('a contribution with no `by` is yours; one with a `by` is theirs', () => {
  const slices = goalSlices(shared(), [
    contribution({ id: 'a', amount: 600 }),
    contribution({ id: 'b', amount: 400, by: 'p-ada' }),
  ]);
  assert.deepEqual(slices.map((s) => [s.name, s.amount]), [['You', 600], ['Ada', 400]]);
  assert.equal(slices[0].share, 0.6);
  assert.equal(slices[1].share, 0.4);
});

test('you come first, then the others in the order they joined', () => {
  const g = goal({
    shared: {
      people: [{ id: 'p2', name: 'Bea' }, { id: 'p1', name: 'Ada' }],
    },
  });
  assert.deepEqual(goalSlices(g, []).map((s) => s.name), ['You', 'Bea', 'Ada']);
  assert.deepEqual(peopleOf(g).map((p) => p.name), ['Bea', 'Ada']);
});

test('a paused person keeps every penny and their share', () => {
  const g = goal({
    shared: { people: [{ id: 'p-ada', name: 'Ada', monthly: 150, pausedAt: '2026-11-25' }] },
  });
  const slices = goalSlices(g, [
    contribution({ id: 'a', amount: 600 }),
    contribution({ id: 'b', amount: 400, by: 'p-ada' }),
  ]);
  assert.equal(slices[1].paused, true);
  assert.equal(slices[1].amount, 400);
  assert.equal(slices[1].share, 0.4);
});

test('a person who left keeps their money too, and is not counted as paused', () => {
  const g = goal({
    shared: { people: [{ id: 'p-ada', name: 'Ada', pausedAt: '2026-10-01', leftAt: '2026-11-01' }] },
  });
  const [you, ada] = goalSlices(g, [contribution({ id: 'b', amount: 400, by: 'p-ada' })]);
  assert.equal(ada.left, true);
  assert.equal(ada.amount, 400);
  assert.equal(you.amount, 0);
  assert.deepEqual(pausedElsewhere(g), []);
});

/* ---------------- pausing your side is not pausing the goal ---------------- */

test('your own pause reads from the person, and a personal goal from the goal', () => {
  assert.equal(myPaused(goal({ pausedAt: '2026-10-01' })), true);
  assert.equal(myPaused(shared()), false);
  assert.equal(myPaused(goal({ shared: { people: [], mePausedAt: '2026-11-01' } })), true);
});

test('pausing your side leaves the goal itself untouched', () => {
  const before = data({ goals: [shared()] });
  const result = pauseMySide(before, 'g1', '2026-11-06');
  assert.equal(result.ok, true);
  const after = result.ok ? result.data.goals[0] : null;
  assert.equal(after.pausedAt, undefined, 'the goal must not be paused as a whole');
  assert.equal(after.shared.mePausedAt, '2026-11-06');
  assert.deepEqual(after.pauses, [{ from: '2026-11-06' }]);
});

test('a paused side still reports the goal as shared, with the other person untouched', () => {
  const g = { ...shared(), shared: { meMonthly: 180, mePausedAt: '2026-11-06', people: [{ id: 'p-ada', name: 'Ada', monthly: 150 }] } };
  const p = goalProgress(g, [], TODAY);
  assert.equal(p.paused, true, 'your side is paused');
  assert.equal(g.shared.people[0].pausedAt, undefined, 'hers is not');
});

test('pausing twice is refused, and so is pausing a goal nobody shares', () => {
  const once = pauseMySide(data({ goals: [shared()] }), 'g1', '2026-11-06');
  const twice = pauseMySide(once.ok ? once.data : data(), 'g1', '2026-11-07');
  assert.equal(twice.ok, false);
  assert.match(twice.error, /already paused/i);

  const personal = pauseMySide(data({ goals: [goal()] }), 'g1', '2026-11-06');
  assert.equal(personal.ok, false);
  assert.match(personal.error, /not shared/i);
});

test('resuming closes the pause span and clears only your flag', () => {
  const paused = pauseMySide(data({ goals: [shared()] }), 'g1', '2026-11-01');
  const resumed = resumeMySide(paused.ok ? paused.data : data(), 'g1', '2026-11-06');
  assert.equal(resumed.ok, true);
  const after = resumed.ok ? resumed.data.goals[0] : null;
  assert.equal(after.shared.mePausedAt, undefined);
  assert.deepEqual(after.pauses, [{ from: '2026-11-01', to: '2026-11-06' }]);
  assert.equal(after.shared.people[0].pausedAt, undefined);
});

test('a resume cannot predate the pause it closes', () => {
  const paused = pauseMySide(data({ goals: [shared()] }), 'g1', '2026-11-05');
  const resumed = resumeMySide(paused.ok ? paused.data : data(), 'g1', '2026-11-01');
  const after = resumed.ok ? resumed.data.goals[0] : null;
  assert.deepEqual(after.pauses, [{ from: '2026-11-05', to: '2026-11-05' }]);
});

test('resuming a side that is not paused is refused', () => {
  const result = resumeMySide(data({ goals: [shared()] }), 'g1', '2026-11-06');
  assert.equal(result.ok, false);
  assert.match(result.error, /not paused/i);
});

/* ---------------- each person sets their own monthly amount ---------------- */

test('your monthly amount is yours to set, and clearing it drops the key', () => {
  const set = setMyMonthly(data({ goals: [shared()] }), 'g1', 220);
  assert.equal(set.ok, true);
  assert.equal(set.ok ? set.data.goals[0].shared.meMonthly : null, 220);

  const cleared = setMyMonthly(set.ok ? set.data : data(), 'g1', null);
  assert.equal('meMonthly' in (cleared.ok ? cleared.data.goals[0].shared : {}), false);
});

test('zero means "not said", not a figure of nothing', () => {
  const zeroed = setMyMonthly(data({ goals: [shared()] }), 'g1', 0);
  assert.equal('meMonthly' in (zeroed.ok ? zeroed.data.goals[0].shared : { x: 1 }), false);
});

test('a negative monthly amount is refused, and a personal goal has no such field', () => {
  assert.equal(setMyMonthly(data({ goals: [shared()] }), 'g1', -5).ok, false);
  const personal = setMyMonthly(data({ goals: [goal()] }), 'g1', 100);
  assert.equal(personal.ok, false);
  assert.match(personal.error, /not shared/i);
});

test('setting your amount never touches anybody else\'s', () => {
  const result = setMyMonthly(data({ goals: [shared()] }), 'g1', 300);
  assert.equal(result.ok ? result.data.goals[0].shared.people[0].monthly : null, 150);
});

/* ---------------- the committed total ---------------- */

test('the monthly total adds up only the people still saving', () => {
  const g = goal({
    shared: {
      meMonthly: 180,
      people: [
        { id: 'p1', name: 'Ada', monthly: 150 },
        { id: 'p2', name: 'Bea', monthly: 90, pausedAt: '2026-11-01' },
        { id: 'p3', name: 'Cal', monthly: 60, leftAt: '2026-11-01' },
      ],
    },
  });
  assert.deepEqual(committedMonthly(g), { you: 180, others: 150, total: 330 });
});

test('pausing your side takes your own promise out of the total', () => {
  const g = goal({
    shared: { meMonthly: 180, mePausedAt: '2026-11-01', people: [{ id: 'p1', name: 'Ada', monthly: 150 }] },
  });
  assert.deepEqual(committedMonthly(g), { you: 0, others: 150, total: 150 });
});

/* ---------------- the band ---------------- */

const slicesOf = (you, ada) => goalSlices(shared(), [
  contribution({ id: 'a', amount: you }),
  contribution({ id: 'b', amount: ada, by: 'p-ada' }),
]);

test('the segments are each person\'s share of the target', () => {
  const f = bandFractions(slicesOf(2400, 1500), 6000, 3900);
  assert.deepEqual(f.map((x) => Math.round(x * 1000) / 1000), [0.4, 0.25]);
  assert.equal(f.reduce((a, b) => a + b, 0), 0.65);
});

test('an over-saved goal renormalises, so the segments cannot sum past a full bar', () => {
  const f = bandFractions(slicesOf(3620, 2500), 6000, 6120);
  const sum = f.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `segments must fill the bar exactly once, got ${sum}`);
  assert.ok(Math.abs(f[0] - 3620 / 6120) < 1e-9);
});

test('nothing saved means no segments at all, rather than a bar of NaN', () => {
  assert.deepEqual(bandFractions(slicesOf(0, 0), 6000, 0), [0, 0]);
});

test('the segments run on from each other, so the bar cannot overlap or leave a gap', () => {
  const f = bandFractions(slicesOf(2400, 1500), 6000, 3900);
  let x = 0;
  const edges = f.map((width) => {
    const at = x;
    x += width;
    return at;
  });
  assert.deepEqual(edges.map((v) => Math.round(v * 100)), [0, 40]);
  assert.equal(Math.round(x * 100), 65);
});

test('the chip counts the people on the goal, you included', () => {
  assert.equal(peopleCount(shared()), 2);
  assert.equal(peopleCount(goal()), 1);
  const left = shared();
  left.shared.people[0].leftAt = '2026-11-20';
  assert.equal(peopleCount(left), 1, 'a person who left is not counted');
});

/* ---------------- the sentence the other side reads ---------------- */

test('nobody paused means nothing to say', () => {
  assert.equal(pauseSentence(shared()), null);
});

test('one person paused is named, and told apart from your own part', () => {
  const g = goal({ shared: { people: [{ id: 'p-ada', name: 'Ada', pausedAt: '2026-11-25' }] } });
  assert.equal(pauseSentence(g), 'Ada paused on their side. Your part is unchanged.');
});

test('two people paused are both named', () => {
  const g = goal({
    shared: {
      people: [
        { id: 'p1', name: 'Ada', pausedAt: '2026-11-01' },
        { id: 'p2', name: 'Bea', pausedAt: '2026-11-02' },
      ],
    },
  });
  assert.equal(pauseSentence(g), 'Ada and Bea paused on their side. Your part is unchanged.');
});

/* ---------------- stored, and still readable ---------------- */

test('a shared goal survives the store round trip, in minor units', () => {
  const g = shared({
    shared: {
      meMonthly: 180.5,
      mePausedAt: '2026-11-01',
      people: [{ id: 'p-ada', name: 'Ada', monthly: 150.25, pausedAt: '2026-11-25' }],
    },
  });
  const stored = toStored(data({ goals: [g], goalContributions: [contribution({ amount: 12.34, by: 'p-ada' })] }));
  assert.equal(stored.goals[0].shared.meMonthlyMinor, 18050);
  assert.equal(stored.goals[0].shared.people[0].monthlyMinor, 15025);

  const back = fromStored(parseStored(stored));
  assert.equal(back.goals[0].shared.meMonthly, 180.5);
  assert.equal(back.goals[0].shared.people[0].monthly, 150.25);
  assert.equal(back.goals[0].shared.people[0].pausedAt, '2026-11-25');
  assert.equal(back.goalContributions[0].by, 'p-ada');
});

test('a goal written before sharing existed still loads, and is simply personal', () => {
  const stored = toStored(data({ goals: [goal()] }));
  assert.equal('shared' in stored.goals[0], false);
  const back = fromStored(parseStored(stored));
  assert.equal(back.goals[0].shared, undefined);
  assert.equal(isShared(back.goals[0]), false);
});

test('a person with no name drops the goal rather than becoming a row nothing can label', () => {
  const stored = toStored(data({ goals: [shared()] }));
  stored.goals[0].shared.people = [{ id: 'p-ada' }];
  const back = fromStored(parseStored(stored));
  assert.equal(back.goals.length, 0);
});

/* ---------------- creating one from the editor ---------------- */

test('adding a person makes the goal shared, and gives them an id', () => {
  const result = addGoal(data(), {
    name: 'Japan 2027', emoji: '🗾', target: 6000, currency: 'GBP',
    due: '2027-06-01', created: '2026-06-01',
    shared: { meMonthly: 180, people: [{ name: 'Ada', monthly: 150 }] },
  });
  assert.equal(result.ok, true);
  const goal = result.ok ? result.data.goals[0] : null;
  assert.equal(goal.shared.people.length, 1);
  assert.ok(goal.shared.people[0].id.startsWith('person'));
  assert.equal(goal.shared.meMonthly, 180);
  assert.equal(goal.shared.people[0].monthly, 150);
});

test('a goal added with nobody named is personal, and stores no shared key', () => {
  const result = addGoal(data(), {
    name: 'Holiday', emoji: '🎯', target: 500, currency: 'GBP',
    due: '2027-01-01', created: '2026-06-01',
    shared: { people: [{ name: '   ' }] },
  });
  assert.equal(result.ok, true);
  assert.equal('shared' in (result.ok ? result.data.goals[0] : {}), false);
});

test('two people of the same name on one goal are refused', () => {
  const result = addGoal(data(), {
    name: 'Trip', emoji: '🎯', target: 500, currency: 'GBP',
    due: '2027-01-01', created: '2026-06-01',
    shared: { people: [{ name: 'Ada' }, { name: ' ada ' }] },
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /already on this goal/i);
});

test('editing keeps each person\'s id, so their top-ups keep pointing at them', () => {
  const before = data({ goals: [shared()] });
  const id = before.goals[0].shared.people[0].id;
  const result = editGoal(before, 'g1', {
    shared: { meMonthly: 300, people: [{ id, name: 'Ada', monthly: 175 }] },
  });
  assert.equal(result.ok, true);
  const after = result.ok ? result.data.goals[0] : null;
  assert.equal(after.shared.people[0].id, id);
  assert.equal(after.shared.people[0].monthly, 175);
  assert.equal(after.shared.meMonthly, 300);
});

test('removing everybody makes it a personal goal again', () => {
  const result = editGoal(data({ goals: [shared()] }), 'g1', { shared: { people: [] } });
  assert.equal(result.ok, true);
  assert.equal('shared' in (result.ok ? result.data.goals[0] : {}), false);
});

test('sharing a paused goal moves the pause to your side rather than losing it', () => {
  const result = editGoal(data({ goals: [goal({ pausedAt: '2026-10-01' })] }), 'g1', {
    shared: { people: [{ name: 'Ada' }] },
  });
  assert.equal(result.ok, true);
  const after = result.ok ? result.data.goals[0] : null;
  assert.equal(after.pausedAt, undefined, 'a shared goal is never paused as a whole');
  assert.equal(after.shared.mePausedAt, '2026-10-01');
});

test('editing a goal does not un-pause it or drop its pause history', () => {
  const paused = pauseMySide(data({ goals: [shared()] }), 'g1', '2026-11-01');
  const result = editGoal(paused.ok ? paused.data : data(), 'g1', { target: 7000 });
  const after = result.ok ? result.data.goals[0] : null;
  assert.equal(after.shared.mePausedAt, '2026-11-01');
  assert.deepEqual(after.pauses, [{ from: '2026-11-01' }]);
  assert.equal(after.target, 7000);
});

/* ---------------- leaving is not pausing ----------------

   A pause says "not this month" and is reversible; leaving says "I am out". Both
   keep the money, and both are per person — a leaver must never be reported as
   paused, and the chip must stop counting them. */

test('leaving clears the pause and keeps the money', () => {
  const d = data({ goals: [shared()], goalContributions: [contribution({ amount: 400 })] });
  const paused = pauseMySide(d, 'g1', '2026-10-01');
  assert.ok(paused.ok);
  const left = leaveGoal(paused.data, 'g1', '2026-10-20');
  assert.ok(left.ok);
  const g = left.data.goals[0];
  assert.equal(g.shared.meLeftAt, '2026-10-20');
  assert.equal(g.shared.mePausedAt, undefined, 'a leaver is not also resting');
  assert.equal(g.pausedAt, undefined, 'the goal itself was never paused');
  assert.equal(g.pauses.at(-1).to, '2026-10-20', 'the open span is closed, not removed');
  const slices = goalSlices(g, [contribution({ amount: 400 })]);
  assert.equal(slices[0].amount, 400, 'leaving never subtracts money');
  assert.equal(slices[0].left, true);
  assert.equal(slices[0].paused, false);
  assert.equal(meLeft(g), true);
  assert.equal(myPaused(g), false);
});

test('a leaver stops counting towards the goal, and the chip says so', () => {
  const g = { ...shared(), shared: { ...shared().shared, meLeftAt: '2026-10-20' } };
  assert.equal(peopleCount(g), 1, 'Shared · 1 — Ada is on it, you are not');
  assert.equal(stillSaving(g), 1);
  assert.equal(committedMonthly(g).you, 0, 'a leaver promises nothing');
  assert.equal(committedMonthly(g).total, 150, "Ada's own figure still counts");
});

test('leaving is reversible, and rejoin changes nothing but your place', () => {
  const d = data({ goals: [shared()], goalContributions: [contribution({ amount: 400 })] });
  const left = leaveGoal(d, 'g1', '2026-10-20');
  const back = rejoinGoal(left.data, 'g1');
  assert.ok(back.ok);
  const g = back.data.goals[0];
  assert.equal(g.shared.meLeftAt, undefined);
  assert.equal(g.shared.meMonthly, 180, 'the figure you set is still yours');
  assert.equal(peopleCount(g), 2);
  assert.equal(meLeft(g), false);
});

test('a personal goal cannot be left, and leaving twice is refused', () => {
  assert.equal(leaveGoal(data({ goals: [goal()] }), 'g1', '2026-10-20').ok, false);
  const once = leaveGoal(data({ goals: [shared()] }), 'g1', '2026-10-20');
  assert.equal(leaveGoal(once.data, 'g1', '2026-10-21').ok, false);
  assert.equal(rejoinGoal(data({ goals: [shared()] }), 'g1').ok, false);
});

test('the note names who left, and says whose job it is now', () => {
  const adaGone = {
    ...shared(),
    shared: { meMonthly: 180, people: [{ id: 'p-ada', name: 'Ada', monthly: 150, leftAt: '2026-10-20' }] },
  };
  assert.equal(leftElsewhere(adaGone).length, 1);
  assert.equal(leaveSentence(adaGone), 'Ada left. The goal is yours alone to finish.');
  assert.equal(pauseSentence(adaGone), null, 'leaving is not pausing');

  const twoGone = {
    ...shared(),
    shared: {
      meMonthly: 180,
      people: [
        { id: 'p-ada', name: 'Ada', leftAt: '2026-10-20' },
        { id: 'p-bea', name: 'Bea' },
      ],
    },
  };
  assert.equal(leaveSentence(twoGone), 'Ada left the goal. Their money stays counted.');
  assert.equal(leaveSentence(shared()), null);
});

test('a shared goal’s leaving day survives a save and a load', () => {
  const g = { ...shared(), shared: { ...shared().shared, meLeftAt: '2026-10-20' } };
  const back = fromStored(parseStored(toStored(data({ goals: [g] }))));
  assert.equal(back.goals[0].shared.meLeftAt, '2026-10-20');
});

/* The goal's invite is the only way a second person gets onto a goal, and a debt
   is a goal with terms — so a debt's link carries the terms and the joiner files
   a debt. A debt that arrived as a savings goal would say "you owe" nothing and
   count interest at zero. */
const debtTerms = { rate: 22.9, rateType: 'APR', everyDays: 30, payment: 250, frequency: 'Monthly' };

test('an invite carrying terms joins as a debt, with its rate and payment', () => {
  const invite = {
    code: '7K3Q-2M9X',
    goal: {
      name: 'Store card', target: 3000, currency: 'GBP', due: '2027-05-01', from: 'Ada',
      emoji: '💳', debt: debtTerms,
    },
  };
  const { ok, data: d } = joinGoal(data(), invite, '2026-11-06');
  assert.ok(ok);
  const g = d.goals[0];
  assert.deepEqual(g.debt, debtTerms, 'the terms travel, so the joiner knows the rate');
  assert.equal(g.name, 'Store card');
  assert.equal(g.emoji, '💳');
  assert.equal(g.target, 3000);
  assert.equal(g.shared.invite, '7K3Q-2M9X');
  assert.equal(g.shared.people[0].name, 'Ada');
});

test('an invite with no terms still joins as a savings goal', () => {
  const invite = {
    code: '7K3Q-2M9Y',
    goal: { name: 'Japan 2027', target: 6000, currency: 'GBP', due: '2027-06-01', from: 'Ada' },
  };
  const { ok, data: d } = joinGoal(data(), invite, '2026-11-06');
  assert.ok(ok);
  assert.equal(d.goals[0].debt, undefined, 'a link written before debts existed is still a goal');
  assert.equal(d.goals[0].emoji, '🎯', 'and keeps the fallback tile');
});
