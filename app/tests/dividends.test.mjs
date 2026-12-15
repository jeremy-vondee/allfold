/* Allfold — upcoming dividend tests.

   The two traps this pins. First, the free feed carries *only* the ex-date and
   the amount — there is no payment date, so nothing here may invent one, and an
   empty answer must read as "no dividend", never as a dividend of nothing.
   Second, a per-symbol failure must not lose the others, exactly as the quote
   feed behaves.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DIVIDEND_NOTE, fetchDividendsFor, nextDividend, payoutFor,
} from '../src/logic/dividends.ts';
import { parseYahooDividends } from '../src/logic/yahooQuotes.ts';

/** A trimmed copy of the chart body Yahoo answers when it is asked for the
    dividend events: keyed by epoch seconds, two fields per entry. */
const BODY = {
  chart: {
    result: [
      {
        meta: { symbol: 'AAPL', currency: 'USD' },
        events: {
          dividends: {
            '1794441600': { amount: 0.27, date: 1794441600 },
            '1786147200': { amount: 0.26, date: 1786147200 },
          },
        },
      },
    ],
  },
};

test('a chart body parses the ex-date and the amount', () => {
  const list = parseYahooDividends(BODY, 'USD');
  assert.equal(list.length, 2);
  // Sorted earliest first, so `nextDividend` and an "upcoming" list read in order.
  assert.deepEqual(list.map((d) => d.exDate), ['2026-08-08', '2026-11-12']);
  assert.equal(list[0].amount, 0.26);
  assert.equal(list[1].amount, 0.27);
  // The currency is the caller's fact: the chart's meta is not trusted for it.
  assert.equal(list[0].currency, 'USD');
});

test('a body with no dividend events is an empty answer, not an error', () => {
  assert.deepEqual(parseYahooDividends({ chart: { result: [{ meta: {} }] } }, 'GBP'), []);
  assert.deepEqual(parseYahooDividends({ chart: { result: [{ events: { dividends: {} } }] } }, 'GBP'), []);
  assert.deepEqual(parseYahooDividends({}, 'GBP'), []);
});

test('an entry with no readable date or amount is skipped, not zeroed', () => {
  const list = parseYahooDividends({
    chart: {
      result: [
        {
          events: {
            dividends: {
              a: { amount: 0.27, date: 1794441600 },
              b: { amount: 0.3 }, // no date
              c: { date: 1796169600 }, // no amount
              d: { amount: 0, date: 1796169600 }, // a dividend of nothing
            },
          },
        },
      ],
    },
  }, 'GBP');
  assert.deepEqual(list, [{ exDate: '2026-11-12', amount: 0.27, currency: 'GBP' }]);
});

test('nextDividend returns the earliest ex-date on or after today', () => {
  const list = parseYahooDividends(BODY, 'USD');
  assert.equal(nextDividend(list, '2026-10-01').exDate, '2026-11-12');
  // The ex-date itself counts as upcoming, not past.
  assert.equal(nextDividend(list, '2026-11-12').exDate, '2026-11-12');
});

test('nextDividend is undefined when every dividend is in the past', () => {
  const list = parseYahooDividends(BODY, 'USD');
  assert.equal(nextDividend(list, '2027-01-01'), undefined);
  assert.equal(nextDividend([], '2026-01-01'), undefined);
});

test('payoutFor is the quantity times the amount, per share', () => {
  const d = { exDate: '2026-11-12', amount: 0.27, currency: 'GBP' };
  const rates = { gbpPerUnit: { GBP: 1 } };
  assert.equal(payoutFor(d, 100, 'GBP', rates), 27);
});

test('payoutFor converts the instrument currency into the holding’s', () => {
  // The amount is quoted in USD; the holding is in GBP. 100 × 0.27 USD at
  // 0.79 GBP per USD is £21.33.
  const d = { exDate: '2026-11-12', amount: 0.27, currency: 'USD' };
  const rates = { gbpPerUnit: { GBP: 1, USD: 0.79 } };
  assert.ok(Math.abs(payoutFor(d, 100, 'GBP', rates) - 21.33) < 1e-9);
});

/** The worker's answer for a batch, in the shape `/dividends` sends. */
const proxied = (results, errors = {}) => ({
  service: 'allfold-yahoo-dividends',
  results,
  errors,
});

test('fetchDividendsFor keeps the symbols it could read and skips the rest', async () => {
  const fake = async () =>
    new Response(
      JSON.stringify(proxied({ AAPL: BODY }, { 'NOPE.L': 'HTTP 404' })),
      { status: 200 },
    );
  const seen = [];
  const bag = await fetchDividendsFor(
    ['AAPL', 'NOPE'],
    { AAPL: 'USD' },
    'https://proxy',
    fake,
    12345,
    (s) => seen.push(s),
  );
  assert.ok(bag.bySymbol.AAPL, 'AAPL read');
  assert.equal(bag.bySymbol.NOPE, undefined, 'NOPE skipped');
  assert.equal(bag.fetchedAt, 12345);
  assert.equal(bag.source, 'yahoo');
  assert.deepEqual(seen, ['NOPE.L'], 'the failure is recorded, not swallowed');
});

test('fetchDividendsFor tags each amount with the symbol’s own currency', async () => {
  // The amount is per share of the instrument, so it is quoted in that
  // instrument's currency — a USD stock's dividend is USD, not the display
  // currency. Getting this wrong shows "$0.27" as "£0.27".
  const chart = (amount) => ({
    chart: { result: [{ events: { dividends: { x: { amount, date: 1794441600 } } } }] },
  });
  const fake = async () =>
    new Response(JSON.stringify(proxied({ AAPL: chart(0.27), BP: chart(0.4) })), { status: 200 });
  const bag = await fetchDividendsFor(['AAPL', 'BP'], { AAPL: 'USD', BP: 'GBP' }, 'https://proxy', fake, 1);
  assert.equal(bag.bySymbol.AAPL[0].currency, 'USD');
  assert.equal(bag.bySymbol.BP[0].currency, 'GBP');
});

test('a batch where no symbol has a dividend is an empty bag, not an error', async () => {
  const fake = async () => new Response(JSON.stringify(proxied({})), { status: 200 });
  const bag = await fetchDividendsFor(['AAA', 'BBB'], {}, 'https://proxy', fake, 1);
  assert.deepEqual(bag.bySymbol, {});
  assert.equal(bag.source, 'yahoo');
});

test('a worker without the dividends route is refused, not parsed as dividends', async () => {
  // An older worker answers this path with prices, or with its usage JSON.
  // Trusting the status code would read a price as a dividend, so the service
  // marker is the check.
  const fake = async () => new Response(JSON.stringify({ ok: true, service: 'allfold-yahoo-quotes' }), { status: 200 });
  const seen = [];
  const bag = await fetchDividendsFor(['AAA'], {}, 'https://proxy', fake, 1, (s) => seen.push(s));
  assert.deepEqual(bag.bySymbol, {});
  assert.deepEqual(seen, ['dividends:batch']);
});

test('an HTTP failure is a recorded no-op rather than a failed batch', async () => {
  const fake = async () => new Response('nope', { status: 500 });
  const bag = await fetchDividendsFor(['AAA'], {}, 'https://proxy', fake, 1);
  assert.deepEqual(bag.bySymbol, {});
});

test('no proxy is no request at all', async () => {
  let asked = 0;
  const fake = async () => {
    asked += 1;
    return new Response('{}', { status: 200 });
  };
  const bag = await fetchDividendsFor(['AAA'], {}, '', fake, 1);
  assert.deepEqual(bag.bySymbol, {});
  assert.equal(asked, 0);
});

test('the note says there is no payment date, and never promises one', () => {
  assert.match(DIVIDEND_NOTE, /payment date/);
  assert.doesNotMatch(DIVIDEND_NOTE, /\b(ex-date \+|plus)\b/i);
});
