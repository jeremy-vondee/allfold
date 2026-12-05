/* Allfold — where a tapped notice lands.

   A notification is opened from outside the app, so the app has to be told what
   the notice was about. The route is a short string on the notice itself, and
   these tests pin three things: the string survives a round trip, anything
   malformed resolves to nothing rather than a broken screen, and every notice
   the rules produce carries one — a notice with no route opens the front door,
   which is the bug this exists to prevent.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { noticeRoute, parseNoticeRoute } from '../src/logic/noticeRoute.ts';
import { noticesFor } from '../src/logic/notify.ts';

test('a route round-trips, and an id may contain a colon', () => {
  for (const type of ['budget', 'planned', 'goal', 'holding']) {
    assert.deepEqual(parseNoticeRoute(noticeRoute(type, 'x1')), { type, id: 'x1' });
  }
  assert.deepEqual(parseNoticeRoute('budget:a:b'), { type: 'budget', id: 'a:b' });
});

test('anything malformed resolves to nothing', () => {
  for (const bad of [undefined, null, '', 'budget', ':x', 'budget:', 'wallet:x', 'unknown:x']) {
    assert.equal(parseNoticeRoute(bad), undefined, String(bad));
  }
});

/* A minimal FinanceData — only what the rules read. */
const data = (over = {}) => ({
  wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
  budgets: [], planned: [], displayCurrency: 'GBP',
  rates: { gbpPerUnit: { GBP: 1 } }, today: new Date(2026, 10, 6),
  ...over,
});
const cat = (id, name) => ({ id, name, emoji: '🏷️', color: '#999' });
const settings = { budgetAlerts: true, plannedAlerts: true, goalAlerts: true, leadTime: '1 day before' };

test('a budget notice points at that budget', () => {
  const d = data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 100, spent: 130 }], categories: [cat('c_food', 'Food')] });
  const [n] = noticesFor(d, settings, new Date(2026, 10, 6));
  assert.deepEqual(parseNoticeRoute(n.route), { type: 'budget', id: 'b1' });
});

test('a planned payment notice points at that payment', () => {
  const d = data({
    planned: [{ id: 'p1', payee: 'Rent', amount: -1200, currency: 'GBP', next: '2026-11-06', freq: 'monthly', unused: false }],
  });
  const [n] = noticesFor(d, settings, new Date(2026, 10, 6));
  assert.deepEqual(parseNoticeRoute(n.route), { type: 'planned', id: 'p1' });
});

test('every notice the rules produce carries a route this build can open', () => {
  const d = data({
    budgets: [{ id: 'b1', cat: 'c_food', limit: 100, spent: 130 }],
    categories: [cat('c_food', 'Food')],
    planned: [{ id: 'p1', payee: 'Rent', amount: -1200, currency: 'GBP', next: '2026-11-06', freq: 'monthly', unused: false }],
  });
  const notices = noticesFor(d, settings, new Date(2026, 10, 6));
  assert.ok(notices.length >= 2);
  for (const n of notices) assert.ok(parseNoticeRoute(n.route), n.key);
});

test('both delivery paths carry the route, and both listen for a tap', () => {
  for (const file of ['../src/ui/notify.ts', '../src/ui/notify.native.ts']) {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(src, /export function listenForTaps/, file);
    if (file.includes('native')) assert.match(src, /route: notice\.route|route: n\.route/, file);
    else assert.match(src, /allfold:notice-tap/, file);
  }
  const root = readFileSync(new URL('../src/ui/Root.tsx', import.meta.url), 'utf8');
  assert.match(root, /useNoticeTaps\(\)/);
});
