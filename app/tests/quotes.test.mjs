/* Allfold — live quote tests.

   The riskiest logic here is what happens when the feed has nothing to say. A
   missing quote must fall back to the stored price, never to zero — a zero would
   silently erase a position from the portfolio total without throwing. So the
   parser is tested against the provider's real response shape, and the
   fallback rules are tested against a fake fetch rather than the network.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  dayChange, dayChangePct, DELAY_NOTE, fetchQuotes, isQuoteStale, typeFor, parseQuoteResponse,
  parseSearchResponse, priceOf, quoteAgeLabel, sameQuotes, QUOTES_LIVE_TTL_MS, QUOTES_TTL_MS, quotesLive, wantsRefresh,
} from '../src/logic/quotes.ts';

/** A trimmed copy of the provider's real quote response for AAPL. Numbers arrive
    as strings, which is the trap the parser has to handle. */
const QUOTE = {
  symbol: 'AAPL',
  name: 'Apple Inc.',
  exchange: 'NASDAQ',
  currency: 'USD',
  datetime: '2026-11-06',
  timestamp: 1793975400,
  last_quote_at: 1793998740,
  close: '342.37000',
  previous_close: '344.17001',
  change: '-1.80002',
  percent_change: '-0.52300266',
  is_market_open: false,
};

/** A trimmed copy of the provider's real symbol-search response. */
const SEARCH = {
  data: [
    { symbol: 'AAPL', instrument_name: 'Apple Inc.', exchange: 'NASDAQ', instrument_type: 'Common Stock', currency: 'USD' },
    { symbol: 'AAPL', instrument_name: 'Apple Inc.', exchange: 'NASDAQ', instrument_type: 'Common Stock', currency: 'USD' },
    { symbol: 'VUSA', instrument_name: 'Vanguard S&P 500 UCITS ETF', exchange: 'LSE', instrument_type: 'ETF', currency: 'GBP' },
    // A Tokyo listing: real, and outside the three venues the app prices.
    { symbol: '2769', instrument_name: 'Village Vanguard Co., Ltd.', exchange: 'JPX', instrument_type: 'Common Stock', currency: 'JPY' },
  ],
};

test('a quote parses the provider’s string numbers into figures', () => {
  const q = parseQuoteResponse(QUOTE, 'AAPL');
  assert.equal(q.price, 342.37);
  assert.equal(q.previousClose, 344.17001);
  assert.equal(q.currency, 'USD');
  assert.equal(q.marketOpen, false);
  // The provider's own quote time, not the moment we happened to parse it.
  assert.equal(q.at, 1793998740 * 1000);
});

test('an error body throws rather than reading as a price of nothing', () => {
  // A rate-limit or bad-key message must not be silently treated as "no price".
  assert.throws(
    () => parseQuoteResponse({ code: 401, message: '**apikey** parameter is incorrect. Get one.', status: 'error' }, 'AAPL'),
    /apikey parameter is incorrect/,
  );
});

test('a quote with no price throws', () => {
  assert.throws(() => parseQuoteResponse({ symbol: 'X', close: '' }, 'X'), /No price/);
  assert.throws(() => parseQuoteResponse({ symbol: 'X', close: '0' }, 'X'), /No price/);
});

test('a missing previous close is undefined, not zero', () => {
  const q = parseQuoteResponse({ symbol: 'X', close: '10', currency: 'GBP' }, 'X');
  assert.equal(q.previousClose, undefined);
});

test('a holding with no quote keeps its stored price and is marked not live', () => {
  const p = priceOf(null, 'AAPL', 171.4);
  assert.equal(p.price, 171.4);
  assert.equal(p.live, false);
});

test('a quote of zero is treated as absent, so a position is never wiped out', () => {
  const quotes = { bySymbol: { AAPL: { symbol: 'AAPL', name: 'Apple', price: 0, currency: 'USD', at: 0, source: 'test' } }, fetchedAt: 1, source: 'test' };
  const p = priceOf(quotes, 'AAPL', 171.4);
  assert.equal(p.price, 171.4);
  assert.equal(p.live, false);
});

test('a real quote overrides the stored price', () => {
  const quotes = { bySymbol: { AAPL: { symbol: 'AAPL', name: 'Apple', price: 342.37, previousClose: 344.17, currency: 'USD', at: 1, source: 'test' } }, fetchedAt: 1, source: 'test' };
  const p = priceOf(quotes, 'AAPL', 171.4);
  assert.equal(p.price, 342.37);
  assert.equal(p.live, true);
  assert.ok(Math.abs((dayChange(p) ?? 0) - (342.37 - 344.17)) < 1e-9);
  assert.ok((dayChangePct(p) ?? 0) < 0, 'AAPL fell on the day in this fixture');
});

test('the day change is undefined without a previous close, never a confident zero', () => {
  const quotes = { bySymbol: { AAPL: { symbol: 'AAPL', name: 'Apple', price: 10, currency: 'USD', at: 1, source: 'test' } }, fetchedAt: 1, source: 'test' };
  const p = priceOf(quotes, 'AAPL', 5);
  assert.equal(dayChange(p), undefined);
  assert.equal(dayChangePct(p), undefined);
});

test('search maps the provider’s instrument types onto holding types', () => {
  assert.equal(typeFor('Common Stock'), 'Stock');
  assert.equal(typeFor('ETF'), 'ETF');
  assert.equal(typeFor('Exchange-Traded Fund'), 'ETF');
  assert.equal(typeFor('Mutual Fund'), 'Fund');
  assert.equal(typeFor('Digital Currency'), 'Crypto');
  assert.equal(typeFor(undefined), 'Stock');
});

test('search dedupes the same listing and drops venues the app does not price', () => {
  const found = parseSearchResponse(SEARCH);
  // The duplicate AAPL on NASDAQ is dropped, the Tokyo listing is outside the
  // three venues, and the two that remain are the ones that can be quoted.
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((i) => i.symbol), ['AAPL', 'VUSA']);
  assert.equal(found.find((i) => i.symbol === 'VUSA')?.type, 'ETF');
  assert.equal(found.find((i) => i.symbol === 'VUSA')?.currency, 'GBP');
});

test('an empty search is an empty list, not an error', () => {
  assert.deepEqual(parseSearchResponse({ data: [] }), []);
  assert.deepEqual(parseSearchResponse({ data: undefined }), []);
});

test('the same symbol on two exchanges stays two instruments', () => {
  // VOD is Vodafone on the LSE (GBP) and its ADR on Nasdaq (USD). Keying on
  // symbol alone would keep one and silently drop the other, or swap the
  // company — and with it the currency.
  const found = parseSearchResponse({
    data: [
      { symbol: 'VOD', instrument_name: 'Vodafone Group plc', exchange: 'LSE', instrument_type: 'Common Stock', currency: 'GBP' },
      { symbol: 'VOD', instrument_name: 'Vodafone Group plc (ADR)', exchange: 'NASDAQ', instrument_type: 'ADR', currency: 'USD' },
    ],
  });
  assert.equal(found.length, 2);
  assert.equal(found.find((i) => i.exchange === 'LSE')?.currency, 'GBP');
  assert.equal(found.find((i) => i.exchange === 'NASDAQ')?.currency, 'USD');
});

test('a failed batch keeps the symbols it could price', async () => {
  const fake = async (input) => {
    const url = String(input);
    if (url.includes('symbol=AAPL')) {
      return new Response(JSON.stringify(QUOTE), { status: 200 });
    }
    return new Response(JSON.stringify({ code: 404, status: 'error', message: 'not found' }), { status: 200 });
  };
  const quotes = await fetchQuotes(['AAPL', 'NOPE'], 'test-key', fake, 'https://x', 12345);
  assert.ok(quotes.bySymbol.AAPL, 'AAPL priced');
  assert.equal(quotes.bySymbol.NOPE, undefined, 'NOPE not priced');
  assert.equal(quotes.fetchedAt, 12345);
});

test('a batch where nothing priced throws rather than returning an empty bag', async () => {
  const fake = async () =>
    new Response(JSON.stringify({ code: 401, status: 'error', message: 'bad key' }), { status: 200 });
  await assert.rejects(() => fetchQuotes(['AAPL'], 'bad', fake, 'https://x'), /no prices/);
});

test('an HTTP failure is reported, not swallowed', async () => {
  const fake = async () => new Response('nope', { status: 429 });
  await assert.rejects(() => fetchQuotes(['AAPL'], 'k', fake, 'https://x'), /no prices/);
});

test('staleness and age read like the rate ones', () => {
  const now = 1_000_000_000;
  assert.equal(isQuoteStale(null, now), true);
  assert.equal(quoteAgeLabel(null, now), 'not connected');

  const fresh = { bySymbol: {}, fetchedAt: now - 60_000, source: 'test' };
  assert.equal(isQuoteStale(fresh, now), false);
  assert.equal(quoteAgeLabel(fresh, now), '1m ago');

  const old = { bySymbol: {}, fetchedAt: now - QUOTES_TTL_MS - 1, source: 'test' };
  assert.equal(isQuoteStale(old, now), true);
  assert.equal(quoteAgeLabel(old, now), '5m ago');
});

test('the age shown is the price\'s own, not the request\'s', () => {
  const now = 10_000_000;
  const quote = (symbol, at) => ({ symbol, name: symbol, price: 1, currency: 'USD', at, source: 'yahoo' });

  // Fetched a second ago, but the proxy answered from its minute-old cache.
  const cached = {
    bySymbol: { AAPL: quote('AAPL', now - 62_000), TSLA: quote('TSLA', now - 58_000) },
    fetchedAt: now - 1_000,
    source: 'yahoo',
  };
  assert.equal(quoteAgeLabel(cached, now), '58s ago');

  // A stamp newer than the batch is nonsense (a clock skew); ignore it rather
  // than showing a negative age.
  const skewed = {
    bySymbol: { AAPL: quote('AAPL', now + 60_000) },
    fetchedAt: now - 30_000,
    source: 'yahoo',
  };
  assert.equal(quoteAgeLabel(skewed, now), '30s ago');
});

/* ---------------- the tracking policy ---------------- */

test('the tracker refreshes only when the batch is no longer current', () => {
  const now = 1_000_000_000;
  // Nothing fetched yet: always worth a first fetch.
  assert.equal(wantsRefresh(null, now), true);
  // Younger than the TTL: on screen already, so re-polling wastes the quota.
  assert.equal(wantsRefresh({ bySymbol: {}, fetchedAt: now - 60_000, source: 'test' }, now), false);
  // At the TTL: no longer current, so fetch again.
  assert.equal(wantsRefresh({ bySymbol: {}, fetchedAt: now - QUOTES_TTL_MS, source: 'test' }, now), false);
  // Past the TTL: stale, fetch.
  assert.equal(wantsRefresh({ bySymbol: {}, fetchedAt: now - QUOTES_TTL_MS - 1, source: 'test' }, now), true);
});

/* ---------------- the delay caveat ---------------- */

test('the delay note says delayed, and never claims live', () => {
  assert.match(DELAY_NOTE, /delayed/);
  assert.doesNotMatch(DELAY_NOTE, /\blive\b/i);
  assert.doesNotMatch(DELAY_NOTE, /\breal-?time\b/i);
});

/* ---------------- the poll cadence follows the feed ----------------

   A Yahoo batch is the exchange's own last trade, so a second of age is worth
   acting on; Twelve Data's free tier is delayed by minutes, so polling it every
   second would spend a rate-limited quota on figures that cannot have moved.
   The TTL is therefore a property of the batch, not a constant. */

test('a Yahoo batch is refreshed on every tick, a delayed one only when it ages out', () => {
  const now = 1_000_000;
  const at = (ms, source) => ({ bySymbol: {}, fetchedAt: now - ms, source });

  assert.equal(quotesLive(at(0, 'yahoo')), true);
  assert.equal(quotesLive(at(0, 'yahoo+twelvedata')), true);
  assert.equal(quotesLive(at(0, 'twelvedata')), false);

  // Live: the poller paces it, so even a half-second-old batch asks again —
  // the timer's own second is what stops it becoming a request storm.
  assert.equal(wantsRefresh(at(500, 'yahoo'), now), true);
  assert.equal(wantsRefresh(at(1_500, 'yahoo'), now), true);
  // Delayed: the same age is still current, and so is a minute.
  assert.equal(wantsRefresh(at(1_500, 'twelvedata'), now), false);
  assert.equal(wantsRefresh(at(60_000, 'twelvedata'), now), false);
  assert.equal(wantsRefresh(at(QUOTES_TTL_MS + 1, 'twelvedata'), now), true);
  // The poll interval is the live TTL, so the two cannot drift apart.
  assert.equal(QUOTES_LIVE_TTL_MS, 1000);
});

test('a poll that returns the same prices is not a new batch', () => {
  const q = (price, at) => ({
    bySymbol: { AAPL: { symbol: 'AAPL', name: 'Apple', price, currency: 'USD', at, source: 'yahoo' } },
    fetchedAt: 1,
    source: 'yahoo',
  });
  assert.equal(sameQuotes(q(10, 100), q(10, 100)), true);
  // A moved price, a moved timestamp with the same price (a re-quote), or a
  // dropped symbol all count as a change — and the batch timestamp alone does
  // not, because it differs on every poll.
  assert.equal(sameQuotes(q(10, 100), q(11, 100)), false);
  assert.equal(sameQuotes(q(10, 100), q(10, 200)), false);
  assert.equal(sameQuotes(q(10, 100), null), false);
  assert.equal(sameQuotes(null, null), true);
});
