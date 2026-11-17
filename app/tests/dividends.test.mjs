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
  DIVIDENDS_ENDPOINT, DIVIDEND_NOTE, fetchDividendsFor, nextDividend,
  parseDividendsResponse, payoutFor,
} from '../src/logic/dividends.ts';

/** A trimmed copy of the provider's real dividends response: two fields per
    entry, the amount sent as a string, which is the trap the parser handles. */
const BODY = {
  meta: { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', currency: 'USD' },
  dividends: [
    { ex_date: '2026-11-12', amount: '0.27' },
    { ex_date: '2026-08-08', amount: '0.26' },
  ],
};

test('a dividends body parses the ex-date and the string amount', () => {
  const list = parseDividendsResponse(BODY, 'USD');
  assert.equal(list.length, 2);
  // Sorted earliest first, so `nextDividend` and an "upcoming" list read in order.
  assert.deepEqual(list.map((d) => d.exDate), ['2026-08-08', '2026-11-12']);
  assert.equal(list[0].amount, 0.26);
  assert.equal(list[1].amount, 0.27);
  // The currency is the caller's fact: the feed's meta is not trusted for it.
  assert.equal(list[0].currency, 'USD');
});

test('an empty or missing dividend list is an empty answer, not an error', () => {
  assert.deepEqual(parseDividendsResponse({ dividends: [] }, 'GBP'), []);
  assert.deepEqual(parseDividendsResponse({ meta: { symbol: 'X' } }, 'GBP'), []);
});

test('an error body throws rather than reading as "pays no dividend"', () => {
  // A rate-limit or bad-key message must not be silently treated as "none".
  assert.throws(
    () => parseDividendsResponse({ code: 401, message: '**apikey** parameter is incorrect. Get one.', status: 'error' }, 'GBP'),
    /apikey parameter is incorrect/,
  );
});

test('an entry with no readable ex-date or amount is skipped, not zeroed', () => {
  const list = parseDividendsResponse({
    dividends: [
      { ex_date: '2026-11-12', amount: '0.27' },
      { amount: '0.30' },                       // no ex-date
      { ex_date: 'not-a-date', amount: '0.30' }, // unreadable ex-date
      { ex_date: '2026-12-01' },                // no amount
      { ex_date: '2026-12-02', amount: '' },    // empty amount
    ],
  }, 'GBP');
  assert.deepEqual(list, [{ exDate: '2026-11-12', amount: 0.27, currency: 'GBP' }]);
});

test('nextDividend returns the earliest ex-date on or after today', () => {
  const list = parseDividendsResponse(BODY, 'USD');
  assert.equal(nextDividend(list, '2026-10-01').exDate, '2026-11-12');
  // The ex-date itself counts as upcoming, not past.
  assert.equal(nextDividend(list, '2026-11-12').exDate, '2026-11-12');
});

test('nextDividend is undefined when every dividend is in the past', () => {
  const list = parseDividendsResponse(BODY, 'USD');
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

test('fetchDividendsFor keeps the symbols it could read and skips the rest', async () => {
  const fake = async (input) => {
    const url = String(input);
    if (url.includes('symbol=AAPL')) return new Response(JSON.stringify(BODY), { status: 200 });
    // A rate-limit message is an error body, so this symbol is simply skipped.
    return new Response(JSON.stringify({ code: 429, status: 'error', message: 'limit reached' }), { status: 200 });
  };
  const bag = await fetchDividendsFor(['AAPL', 'NOPE'], 'test-key', fake, 'https://x', 12345);
  assert.ok(bag.bySymbol.AAPL, 'AAPL read');
  assert.equal(bag.bySymbol.NOPE, undefined, 'NOPE skipped');
  assert.equal(bag.fetchedAt, 12345);
  assert.equal(bag.source, 'twelvedata');
});

test('fetchDividendsFor tags each amount with the symbol’s own currency', async () => {
  // The amount is per share of the instrument, so it is quoted in that
  // instrument's currency — a USD stock's dividend is USD, not the display
  // currency. Getting this wrong shows "$0.27" as "£0.27".
  const fake = async (input) => {
    const body = String(input).includes('symbol=AAPL')
      ? { dividends: [{ ex_date: '2026-11-12', amount: '0.27' }] }
      : { dividends: [{ ex_date: '2026-11-12', amount: '0.40' }] };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const bag = await fetchDividendsFor(['AAPL', 'BP'], 'k', fake, 'https://x', 1, { AAPL: 'USD', BP: 'GBP' });
  assert.equal(bag.bySymbol.AAPL[0].currency, 'USD');
  assert.equal(bag.bySymbol.BP[0].currency, 'GBP');
});

test('a batch where no symbol has a dividend is an empty bag, not an error', async () => {
  const fake = async () => new Response(JSON.stringify({ dividends: [] }), { status: 200 });
  const bag = await fetchDividendsFor(['AAA', 'BBB'], 'k', fake, 'https://x', 1);
  assert.deepEqual(bag.bySymbol, {});
  assert.equal(bag.source, 'twelvedata');
});

test('an HTTP failure is skipped per symbol rather than failing the batch', async () => {
  const fake = async () => new Response('nope', { status: 500 });
  const bag = await fetchDividendsFor(['AAA'], 'k', fake, 'https://x', 1);
  assert.deepEqual(bag.bySymbol, {});
});

test('the endpoint is the same host as the quotes feed', () => {
  assert.equal(DIVIDENDS_ENDPOINT, 'https://api.twelvedata.com');
});

test('the note says there is no payment date, and never promises one', () => {
  assert.match(DIVIDEND_NOTE, /payment date/);
  assert.doesNotMatch(DIVIDEND_NOTE, /\b(ex-date \+|plus)\b/i);
});
