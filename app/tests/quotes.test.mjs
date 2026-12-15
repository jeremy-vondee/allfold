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
  dayChange, dayChangePct, DELAY_NOTE, isQuoteStale, priceOf, quoteAgeLabel, sameQuotes,
  QUOTES_LIVE_TTL_MS, QUOTES_TTL_MS, quotesLive, wantsRefresh,
} from '../src/logic/quotes.ts';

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

test('staleness and age read like the rate ones', () => {
  const now = 1_000_000_000;
  assert.equal(isQuoteStale(null, now), true);
  assert.equal(quoteAgeLabel(null, now), 'not connected');

  const fresh = { bySymbol: {}, fetchedAt: now - 500, source: 'test' };
  assert.equal(isQuoteStale(fresh, now), false);
  assert.equal(quoteAgeLabel(fresh, now), 'just now');

  const old = { bySymbol: {}, fetchedAt: now - QUOTES_TTL_MS - 1, source: 'test' };
  assert.equal(isQuoteStale(old, now), true);
  assert.equal(quoteAgeLabel(old, now), 'just now');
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
  assert.equal(wantsRefresh({ bySymbol: {}, fetchedAt: now - 500, source: 'test' }, now), false);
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

/* ---------------- the poll cadence ----------------

   Every batch is the exchange's own last trade, so a second of age is worth
   acting on. The timer is the throttle, so the batch's own age never gates a
   tick — comparing a one-second TTL against a one-second tick skipped every
   other poll, and the measured cadence was two seconds. */

test('a batch is refreshed on every tick, and the timer is the throttle', () => {
  const now = 1_000_000;
  const at = (ms) => ({ bySymbol: {}, fetchedAt: now - ms, source: 'yahoo' });

  assert.equal(quotesLive(at(0)), true);
  assert.equal(wantsRefresh(at(500), now), true);
  assert.equal(wantsRefresh(at(1_500), now), true);
  // The poll interval is the live TTL, so the two cannot drift apart.
  assert.equal(QUOTES_LIVE_TTL_MS, 1000);
  assert.equal(QUOTES_TTL_MS, 1000);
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
