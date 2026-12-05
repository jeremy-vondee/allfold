/* Allfold — the pause history of a budget, as the screen reads it.

   Two things are easy to get wrong here and neither shows up as an error on
   screen: the span a user is still in has no end date, so its length has to be
   measured to today rather than left blank or read as zero; and the list is
   newest-first, because the pause someone is asking about is the recent one.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { pauseSpans, prettyDay } from '../src/logic/budgetPause.ts';
import { noticesFor } from '../src/logic/notify.ts';
import { demoData } from '../src/data/demo.ts';

const budget = (pauses) => ({ id: 'b', cat: 'c_food', limit: 200, spent: 0, pauses });

test('a closed pause is measured between its own two days', () => {
  const [span] = pauseSpans(budget([{ from: '2026-09-14', to: '2026-10-02' }]), '2026-11-06');
  assert.equal(span.days, 18);
  assert.equal(span.open, false);
});

test('an open pause is measured to today, and says it is open', () => {
  const [span] = pauseSpans(budget([{ from: '2026-11-02' }]), '2026-11-06');
  assert.equal(span.days, 4);
  assert.equal(span.open, true);
  assert.equal('to' in span, false, 'no end date is invented');
});

test('the newest pause is first, and the dataset is not sorted in place', () => {
  const pauses = [{ from: '2026-09-14', to: '2026-10-02' }, { from: '2026-11-02' }];
  const spans = pauseSpans(budget(pauses), '2026-11-06');
  assert.deepEqual(spans.map((x) => x.from), ['2026-11-02', '2026-09-14']);
  assert.deepEqual(pauses.map((x) => x.from), ['2026-09-14', '2026-11-02'], 'input untouched');
});

test('a budget never paused has no spans, and no key at all', () => {
  assert.deepEqual(pauseSpans({ id: 'b', cat: 'c_food', limit: 1, spent: 0 }, '2026-11-06'), []);
});

test('a day reads as a day, and anything that is not one is left alone', () => {
  assert.equal(prettyDay('2026-11-02'), '2 Nov 2026');
  assert.equal(prettyDay('2026-01-31'), '31 Jan 2026');
  assert.equal(prettyDay(''), '');
  assert.equal(prettyDay('soon'), 'soon');
});

test('a paused budget raises no amber or red notice', () => {
  const data = demoData();
  const settings = { budgetAlerts: true, plannedAlerts: false, leadTime: '1d' };
  const now = new Date(2026, 10, 6);
  const budgetNotices = (d) => noticesFor(d, settings, now).filter((n) => n.type === 'budget');

  const over = { ...data, budgets: [{ id: 'b1', cat: 'c_food', limit: 100, spent: 150 }] };
  assert.equal(budgetNotices(over).length, 1, 'an over budget does alert');

  // The same budget, paused: the cap is one the user stepped away from, so it
  // is not one they are failing to meet.
  const paused = { ...data, budgets: [{ id: 'b1', cat: 'c_food', limit: 100, spent: 150, pausedAt: '2026-11-01' }] };
  assert.equal(budgetNotices(paused).length, 0);
});
