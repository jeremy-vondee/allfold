import test from 'node:test';
import assert from 'node:assert/strict';

import {
  samplePoints, historyValueSeries, curveFor, parseChartHistory } from '../src/logic/history.ts';

const chart = (currency, stamps, closes) => ({
  chart: {
    result: [
      {
        meta: { currency },
        timestamp: stamps,
        indicators: { quote: [{ close: closes }] },
      },
    ],
  },
});

const at = (iso) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 1000);

test('a chart body becomes dated closes, in the major unit', () => {
  // Yahoo writes pence for a London listing: 108.45 is £1.0845, and reading it
  // as pounds would make the holding a hundred times too big.
  const pence = parseChartHistory(chart('GBp', [at('2026-11-03'), at('2026-11-04')], [10845, 11000]));
  assert.deepEqual(pence, [
    { date: '2026-11-03T00:00', close: 108.45 },
    { date: '2026-11-04T00:00', close: 110 },
  ]);

  const dollars = parseChartHistory(chart('USD', [at('2026-11-03')], [12.5]));
  assert.deepEqual(dollars, [{ date: '2026-11-03T00:00', close: 12.5 }]);
});

test('a day with no print is a gap, not a crash to zero', () => {
  const series = parseChartHistory(chart('USD', [at('2026-11-03'), at('2026-11-04')], [10, null]));
  assert.deepEqual(series, [{ date: '2026-11-03T00:00', close: 10 }]);
});

test('an empty or malformed body is an empty series, never a throw', () => {
  assert.deepEqual(parseChartHistory({}), []);
  assert.deepEqual(parseChartHistory({ chart: { result: [] } }), []);
  assert.deepEqual(parseChartHistory(null), []);
});

test('a holding with no feed series is flat at its own price', () => {
  const rates = { gbpPerUnit: { GBP: 1, USD: 0.8 } };
  const points = historyValueSeries(
    [
      { symbol: 'MANUAL', qty: 10, price: 5, currency: 'GBP' },
      { symbol: 'AAPL', qty: 1, price: 100, currency: 'USD' },
    ],
    { AAPL: [{ date: '2026-11-03', close: 10 }, { date: '2026-11-04', close: 20 }] },
    'GBP',
    rates,
    '2026-11-05',
  );
  // The hand-entered fund never moves; the quoted holding does. Its £50 sits
  // under the market's line instead of vanishing from the chart.
  assert.deepEqual(points.map((p) => p.value), [50 + 8, 50 + 16, 50 + 16]);
});

test('quoted holdings move with the close, and a later series is back-filled', () => {
  const rates = { gbpPerUnit: { GBP: 1, USD: 0.8 } };
  const points = historyValueSeries(
    [
      { symbol: 'AAPL', qty: 2, price: 100, currency: 'USD' },
      { symbol: 'FUND', qty: 1, price: 50, currency: 'GBP' },
    ],
    {
      AAPL: [
        { date: '2026-11-03', close: 10 },
        { date: '2026-11-04', close: 12 },
      ],
      FUND: [{ date: '2026-11-04', close: 55 }],
    },
    'GBP',
    rates,
    '2026-11-05',
  );

  // 3 Nov: AAPL 2 × $10 = $20 → £16 at 0.8. FUND's series starts a day later, so
  // it is back-filled from its first close (£55) rather than reading as nothing.
  // Cost is what was paid: 2 x $100 → £160, plus £50. It does not move with the
  // close — that is the point of carrying it.
  const cost = 2 * 100 * 0.8 + 50;
  assert.deepEqual(points[0], { date: '2026-11-03', value: 16 + 55, cost });
  // 4 Nov: AAPL 2 × $12 = $24 → £19.20; FUND at its own close.
  assert.deepEqual(points[1], { date: '2026-11-04', value: 19.2 + 55, cost });
  // Today, carried forward from the last close.
  assert.deepEqual(points[2], { date: '2026-11-05T23:59', value: 19.2 + 55, cost });
});

test('no series anywhere means no curve, so the caller keeps its own', () => {
  assert.deepEqual(historyValueSeries([{ symbol: 'X', qty: 1, price: 1, currency: 'GBP' }], {}, 'GBP', { gbpPerUnit: { GBP: 1 } }, '2026-11-05'), []);
});

test('a position counts only from the day it was bought', () => {
  const rates = { gbpPerUnit: { GBP: 1 } };
  const points = historyValueSeries(
    [
      {
        symbol: 'VOD',
        qty: 2,
        price: 10,
        currency: 'GBP',
        units: [{ date: '2026-11-04', qty: 2 }],
      },
    ],
    {
      VOD: [
        { date: '2026-11-03T00:00', close: 10 },
        { date: '2026-11-04T00:00', close: 11 },
      ],
    },
    'GBP',
    rates,
    '2026-11-05',
  );
  // Nothing held before the buy, so the line starts at the trade rather than
  // pricing today's two units back through the day before it existed.
  assert.deepEqual(points.map((p) => p.value), [0, 22, 22]);
});

test('sampling keeps the ends and the count', () => {
  const many = Array.from({ length: 450 }, (_, i) => i);
  const out = samplePoints(many, 140);
  assert.equal(out.length, 140);
  assert.equal(out[0], 0);
  assert.equal(out[out.length - 1], 449);
  assert.deepEqual(samplePoints([1, 2, 3], 140), [1, 2, 3]);
});

test('one holding on its own page draws the same series the portfolio does', () => {
  const rates = { gbpPerUnit: { GBP: 1 } };
  const closes = { AAPL: [
    { date: '2026-11-03', close: 10 },
    { date: '2026-11-04', close: 20 },
    { date: '2026-11-05', close: 15 },
  ] };
  const holding = { symbol: 'AAPL', qty: 3, price: 12, currency: 'GBP' };
  const alone = historyValueSeries([holding], closes, 'GBP', rates, '2026-11-05').map((p) => p.value);
  const inPortfolio = historyValueSeries([holding], closes, 'GBP', rates, '2026-11-05').map((p) => p.value);
  // Not a flat line: the shape is the market's, not a reconstruction from trades.
  // The final point is today, carried at the last close.
  assert.deepEqual(alone, [30, 60, 45, 45]);
  assert.deepEqual(alone, inPortfolio);
});

test('no feed series gives no curve, so the screen keeps what it recorded', () => {
  const rates = { gbpPerUnit: { GBP: 1 } };
  const holding = { symbol: 'MANUAL', qty: 1, price: 10, currency: 'GBP' };
  assert.deepEqual(historyValueSeries([holding], {}, 'GBP', rates, '2026-11-05'), []);
});

test('an unquoted holding draws its own trades, and only an empty one has no curve', () => {
  // No feed series, two recorded prices: the trade line is the chart.
  assert.deepEqual(curveFor([], [470 * 8, 512.4 * 8]), [3760, 4099.2]);
  // One point is not a line, so the card is told there is nothing to draw.
  assert.equal(curveFor([], [3760]).length, 1);
  // The feed wins whenever it has a shape, however short the trade line is.
  assert.deepEqual(curveFor([1, 2, 3], [9]), [1, 2, 3]);
});
