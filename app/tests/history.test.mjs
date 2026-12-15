import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  samplePoints, historyValueSeries, curveFor, parseChartHistory } from '../src/logic/history.ts';
import { ALL_SPAN, DAILY_SPAN, TRADE_SPAN, closeOn, fetchHistory, priceOnDay } from '../src/logic/historyFetch.ts';
import { seriesWindow } from '../src/logic/finance.ts';

const here = dirname(fileURLToPath(import.meta.url));
const readSrc = (rel) => readFileSync(join(here, '..', 'src', rel), 'utf8');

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


/* ---------------- the all-time window ----------------

   A year of daily closes was asked for every window, so the MAX chip drew the
   same line as 1Y — the two chips looked like they did nothing. All time is now
   its own, longer series, and both chart screens have to read it for MAX or the
   chip silently falls back to the daily one. */

test('all time is its own series, longer than the daily one', () => {
  assert.notEqual(ALL_SPAN.range, DAILY_SPAN.range, 'MAX must not be the 1Y series');
  assert.equal(ALL_SPAN.range, 'max');
  // Weekly, so decades fit in a few hundred points — a phone-width chart cannot
  // show more, and every point is a path segment rebuilt on each render.
  assert.equal(ALL_SPAN.interval, '1wk');
});

test('the store and both chart screens read the all-time bag for MAX', () => {
  const store = readSrc('state/AppState.tsx');
  assert.match(
    store,
    /range === 'MAX'\) loadSpan\(range, ALL_KEY, ALL_TTL_MS, ALL_SPAN, setHistoryAll\)/,
    'MAX must be fetched with ALL_SPAN into its own bag',
  );
  for (const file of ['screens/HoldingScreen.tsx', 'screens/InvestScreen.tsx']) {
    assert.match(
      readSrc(file),
      /(?:r|range) === 'MAX'\s*\? app\.historyAll/,
      `${file} must draw the all-time bag for MAX`,
    );
  }
});

/* ---------------- the frames must draw different lines ----------------

   The complaint was that the chips after 3M drew the same picture as the ones
   before it, and that the all-time and today views never changed. Two causes:
   every long window read the same year of daily closes, and a close's own date
   carries a time (`2026-11-03T14:30`) while a window boundary does not
   (`2026-11-03`) — so a boundary comparison that treats them as equal collapses
   every window onto the first print. */

test('with market closes, every window opens on its own day', () => {
  const closes = {
    VUSA: [
      { date: '2025-01-02T14:30', close: 50 },
      { date: '2026-01-02T14:30', close: 60 },
      { date: '2026-08-03T14:30', close: 70 },
      { date: '2026-11-02T14:30', close: 80 },
      { date: '2026-11-27T14:30', close: 90 },
    ],
  };
  const rates = { gbpPerUnit: { GBP: 1 } };
  const holdings = [{ symbol: 'VUSA', qty: 10, price: 90, currency: 'GBP' }];
  const series = historyValueSeries(holdings, closes, 'GBP', rates, '2026-11-29');

  // A window opens on the last print at or before its boundary — the value the
  // position held on that day, not the first print after it.
  const open = (from) => seriesWindow(series, from)[0].value;
  assert.equal(open('2026-11-22'), 800, 'a week back, at the 2 Nov close');
  assert.equal(open('2026-08-31'), 700, 'three months back, at the 3 Aug close');
  assert.equal(open('2026-01-03'), 600, 'this year, at the 2 Jan close');
  assert.equal(open(null), 500, 'all time, at the first print');

  // And the whole window differs, not only its opening value: the line the
  // chart draws is not the same picture four times.
  const ends = (from) => {
    const w = seriesWindow(series, from);
    return [w[0].value, w[w.length - 1].value];
  };
  assert.deepEqual(ends('2026-11-22'), [800, 900]);
  assert.deepEqual(ends(null), [500, 900]);
});

/* ---------------- where the bars come from ----------------

   Yahoo answers a phone with 429 often enough that every chart fell back to the
   curve rebuilt from trades — a straight line for a position bought once. The
   proxy the prices already use now serves history too, in one request for the
   whole portfolio, with Yahoo direct as the fallback. */

const chartBody = (symbol, day) => ({
  chart: {
    result: [
      {
        meta: { currency: 'GBP' },
        timestamp: [at('2026-11-02'), at(day)],
        indicators: { quote: [{ close: [100, 110] }] },
      },
    ],
  },
});

test('history comes from the proxy in one request when it answers', async () => {
  const calls = [];
  const fake = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        service: 'allfold-yahoo-history',
        results: { 'VUSA.L': chartBody('VUSA', '2026-11-03') },
        errors: {},
      }),
    };
  };
  const bag = await fetchHistory([{ symbol: 'VUSA', exchange: 'LSE' }], DAILY_SPAN, fake);
  assert.equal(calls.length, 1, 'one request for the whole portfolio');
  assert.match(calls[0], /\/history\?symbols=VUSA\.L&interval=1d&range=1y/);
  assert.deepEqual(Object.keys(bag), ['VUSA'], "keyed by the app's own ticker");
  assert.equal(bag.VUSA.length, 2);
});

test('a worker without the history path is ignored, not misread', async () => {
  const calls = [];
  const fake = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/history')) {
      // An older worker answers this path with *prices*: a 1-day chart, no marker.
      return { ok: true, status: 200, json: async () => ({ results: { 'VUSA.L': chartBody('VUSA', '2026-11-03') } }) };
    }
    return { ok: true, status: 200, json: async () => chartBody('VUSA', '2026-11-03') };
  };
  const bag = await fetchHistory([{ symbol: 'VUSA', exchange: 'LSE' }], DAILY_SPAN, fake);
  assert.equal(calls.length, 2, 'the proxy answer is discarded and Yahoo is asked directly');
  assert.match(calls[1], /query1\.finance\.yahoo\.com\/v8\/finance\/chart\/VUSA\.L/);
  assert.equal(bag.VUSA.length, 2);
});

/* ---- the price a back-dated trade fills at -------------------------------

   Today's quote is the one figure that is certainly wrong for an old trade, so
   the form asks the feed for that day's own close. The close carries a time, a
   shut market has no close of its own, and the answer must be the last session
   at or before the day — not the nearest, and never a later one. */

const closes = [
  { date: '2026-10-30T16:00', close: 100 },
  { date: '2026-11-02T16:00', close: 110 },
  { date: '2026-11-03T16:00', close: 120 },
];

test('a close is the last session at or before the day, time and all', () => {
  assert.equal(closeOn(closes, '2026-11-03'), 120, "the day's own close, though it carries a time");
  assert.equal(closeOn(closes, '2026-11-01'), 100, 'a shut day takes the previous session');
  assert.equal(closeOn(closes, '2027-01-01'), 120, 'a later day takes the newest close');
  assert.equal(closeOn(closes, '2026-10-01'), undefined, 'nothing before the series is no answer');
});

test('a zero or missing close is no answer, so the user\'s figure stands', () => {
  assert.equal(closeOn([{ date: '2026-11-02T16:00', close: 0 }], '2026-11-03'), undefined);
  assert.equal(closeOn([], '2026-11-03'), undefined);
});

test('priceOnDay asks the history path for five years of daily closes', async () => {
  const calls = [];
  const fake = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        service: 'allfold-yahoo-history',
        results: { 'VUSA.L': chartBody('VUSA', '2026-11-03') },
        errors: {},
      }),
    };
  };
  const p = await priceOnDay({ symbol: 'VUSA', exchange: 'LSE' }, '2026-11-03', fake);
  assert.equal(p, 110);
  assert.match(calls[0], new RegExp(`interval=${TRADE_SPAN.interval}&range=${TRADE_SPAN.range}`));
  assert.equal(await priceOnDay({ symbol: '', exchange: 'LSE' }, '2026-11-03', fake), undefined);
});
