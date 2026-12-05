/* Allfold — the recorded value, once a day.

   A hand-entered holding has no feed behind it, so its chart used to be a
   straight line between its trades. The app now writes down what it saw each
   holding worth, once a day, and the chart plots that. These tests pin the three
   rules that make it usable: one row per day, a defensive read, and a union with
   the trade history rather than a replacement for it.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { demoData } from '../src/data/demo.ts';
import { recordedSeries, snapshotSeries } from '../src/logic/finance.ts';
import { SNAPSHOTS_MAX, parseSnapshots, withSnapshot } from '../src/logic/snapshots.ts';

const data = demoData('GBP');

test('a day is recorded once, and a second look rewrites that day', () => {
  const a = withSnapshot([], '2026-11-20', { h1: 10, h2: 5 }, { h1: 8, h2: 4 });
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].values, { h1: 10, h2: 5 });

  // Opening the app again the same day updates the row rather than adding one.
  const b = withSnapshot(a, '2026-11-20', { h1: 11, h2: 5 }, { h1: 8, h2: 4 });
  assert.equal(b.length, 1, 'one row per day');
  assert.equal(b[0].values.h1, 11, "the day's last sighting wins");

  // Nothing changed: the same array comes back, so the caller writes nothing.
  assert.equal(withSnapshot(b, '2026-11-20', { h1: 11, h2: 5 }, { h1: 8, h2: 4 }), b);
});

test('the record stays in date order and drops the oldest day', () => {
  let record = withSnapshot([], '2026-11-02', { h1: 1 }, { h1: 1 });
  record = withSnapshot(record, '2026-11-01', { h1: 1 }, { h1: 1 });
  assert.deepEqual(record.map((s) => s.date), ['2026-11-01', '2026-11-02']);

  let big = [];
  for (let i = 0; i < SNAPSHOTS_MAX + 5; i += 1) {
    const day = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    big = withSnapshot(big, day, { h1: i }, { h1: i });
  }
  assert.equal(big.length, SNAPSHOTS_MAX, 'bounded, so the file cannot grow for ever');
  assert.equal(big[big.length - 1].values.h1, SNAPSHOTS_MAX + 4, 'and the newest day is kept');
});

test('a stored record is read defensively', () => {
  const raw = [
    { date: '2026-11-02', values: { h1: 3 }, costs: { h1: 2 } },
    { date: 'nonsense', values: { h1: 1 } },
    { date: '2026-11-01', values: {} },
    null,
    'x',
    { date: '2026-11-03', values: { h1: 'nine' } },
  ];
  const parsed = parseSnapshots(raw);
  assert.deepEqual(parsed, [{ date: '2026-11-02', values: { h1: 3 }, costs: { h1: 2 } }]);
  assert.deepEqual(parseSnapshots('not an array'), []);
});

test('a recorded value is per holding and in its own currency', () => {
  const gbp = data.holdings.find((h) => h.currency === 'GBP');
  const usd = data.holdings.find((h) => h.currency === 'USD');
  assert.ok(gbp && usd, 'the demo holds one of each');

  const series = snapshotSeries(
    [{ date: '2026-11-20', values: { [gbp.id]: 100, [usd.id]: 100 }, costs: { [gbp.id]: 90, [usd.id]: 90 } }],
    [gbp, usd],
    'GBP',
    data.rates,
  );
  assert.equal(series.length, 1);
  // A dollar is worth less than a pound, so the USD leg adds less than 100.
  assert.ok(series[0].value > 100 && series[0].value < 200);
  assert.ok(series[0].cost < series[0].value);
});

test('recorded days join the trade history instead of replacing it', () => {
  const fund = data.holdings.find((h) => h.type === 'Fund' && !h.term);
  assert.ok(fund, 'the demo needs a hand-entered fund for this to mean anything');

  const traded = recordedSeries([], data, [fund]);
  assert.ok(traded.length > 1, 'the trade history is the baseline');

  // Two recorded days must not shrink a two-year chart to two points.
  const merged = recordedSeries(
    [
      { date: '2026-11-19', values: { [fund.id]: 250 }, costs: { [fund.id]: 190 } },
      { date: '2026-11-20', values: { [fund.id]: 252 }, costs: { [fund.id]: 190 } },
    ],
    data,
    [fund],
  );
  assert.ok(merged.length > traded.length, 'the recorded days are added to the shape');
  const last = merged[merged.length - 1];
  assert.equal(last.value, 252, 'and the recorded figure wins for its own day');
});
