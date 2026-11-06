/* Allfold — live rate tests.

   The riskiest logic in the app is the direction of the rate table: the provider
   quotes "units per GBP" and this app needs "GBP per unit", and getting that
   backwards would invert every figure without throwing. So the inversion is
   tested against the provider's real response shape, and the caching rules are
   tested with a fake fetch rather than the network.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ageLabel, fetchRates, isStale, loadRates, memoryCache, parseRatesResponse,
  RATES_TTL_MS, seedRates,
} from '../src/logic/rates.ts';
import { conv } from '../src/logic/money.ts';

/** A trimmed copy of the provider's real response: base GBP, "units per GBP". */
const FEED = {
  result: 'success',
  provider: 'https://www.exchangerate-api.com',
  base_code: 'GBP',
  time_last_update_unix: 1793923351, // 2026-11-06
  rates: {
    GBP: 1,
    USD: 1.346049,
    EUR: 1.198913,
    NGN: 1796.965976,
    JPY: 212.496698,
    KWD: 0.3812,
  },
};

test('the feed direction is inverted exactly once', () => {
  const r = parseRatesResponse(FEED);
  // The feed says 1 GBP buys 1.346 USD, so 1 USD is 1/1.346 = 0.7429 GBP.
  assert.ok(Math.abs(r.gbpPerUnit.USD - 1 / 1.346049) < 1e-12);
  assert.ok(r.gbpPerUnit.USD < 1, 'a dollar is worth less than a pound');
  // NGN is the opposite case: the feed quotes a huge number, so one naira is tiny.
  assert.ok(r.gbpPerUnit.NGN < 0.001);
});

test('the pivot is pinned to exactly 1, not inverted', () => {
  // Inverting GBP would give 1/1, which happens to be 1 — but the pin is what
  // keeps it exact rather than relying on the arithmetic.
  const r = parseRatesResponse(FEED);
  assert.equal(r.gbpPerUnit.GBP, 1);
});

test('a parsed rate converts to the figure the prototype showed', () => {
  // $950 at the live rate is about £706, close to the prototype's seeded £703.
  const r = parseRatesResponse(FEED);
  const gbp = conv(950, 'USD', 'GBP', r.gbpPerUnit);
  assert.ok(gbp > 700 && gbp < 710, `expected ~£706, got ${gbp}`);
});

test('a double inversion is detectable, because it would give a nonsense figure', () => {
  const r = parseRatesResponse(FEED);
  // If the inversion were applied twice, 950 USD would become ~£1,285.
  const wrong = conv(950, 'USD', 'GBP', { ...r.gbpPerUnit, USD: 1.346049 });
  assert.ok(wrong > 1200, 'this is the figure a double inversion would produce');
  assert.ok(conv(950, 'USD', 'GBP', r.gbpPerUnit) < 800);
});

test('the feed timestamp is preferred over the download time', () => {
  const r = parseRatesResponse(FEED, 999_000);
  assert.equal(r.fetchedAt, 1793923351 * 1000);
});

test('a currency the feed omits keeps its seed value rather than becoming undefined', () => {
  // An undefined rate would fall through as if it were GBP and silently
  // mis-convert every amount in that currency.
  const r = parseRatesResponse({ ...FEED, rates: { GBP: 1, USD: 1.35 } });
  assert.equal(typeof r.gbpPerUnit.NGN, 'number');
  assert.ok(r.gbpPerUnit.NGN > 0);
});

test('a feed that reports an error is rejected', () => {
  assert.throws(() => parseRatesResponse({ result: 'error', rates: null }), /no usable rates/);
});

test('a feed with the wrong base is rejected rather than misread', () => {
  // If the base were USD, every rate would be relative to the wrong pivot.
  assert.throws(
    () => parseRatesResponse({ ...FEED, base_code: 'USD' }),
    /expected GBP/,
  );
});

test('a non-OK HTTP response throws', async () => {
  const fakeFetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(() => fetchRates(fakeFetch), /HTTP 503/);
});

test('a seed rate is always stale, because it is not a quote', () => {
  const seed = seedRates();
  assert.equal(isStale(seed), true);
  assert.equal(ageLabel(seed), 'offline estimate');
});

test('a fresh fetch is not stale', () => {
  // The fixture's own timestamp is fixed in the past, so freshness is tested by
  // stamping the rate as fetched now — which is what a live fetch would do.
  const now = Date.now();
  const r = { ...parseRatesResponse(FEED, now), fetchedAt: now };
  assert.equal(isStale(r, now), false);
});

test('a rate older than the TTL is stale', () => {
  const old = { gbpPerUnit: { GBP: 1 }, fetchedAt: Date.now() - RATES_TTL_MS - 1, source: 'test' };
  assert.equal(isStale(old), true);
  const fresh = { gbpPerUnit: { GBP: 1 }, fetchedAt: Date.now() - 1000, source: 'test' };
  assert.equal(isStale(fresh), false);
});

test('the TTL outlasts the feed, which publishes once a day', () => {
  // A regression guard. The feed is daily, so a one-hour TTL marked a current
  // rate stale within the hour and the UI sat on its warning colour. The TTL
  // must be longer than the publish interval, or it warns about nothing.
  assert.ok(RATES_TTL_MS > 24 * 60 * 60 * 1000, `TTL ${RATES_TTL_MS}ms is shorter than a day`);
  const dayOld = { gbpPerUnit: { GBP: 1 }, fetchedAt: Date.now() - 23 * 60 * 60 * 1000, source: 'test' };
  assert.equal(isStale(dayOld), false, 'a day-old daily quote is still current');
});

test('age is reported in the largest sensible unit', () => {
  const now = 1_800_000_000_000;
  assert.equal(ageLabel({ gbpPerUnit: {}, fetchedAt: now - 30_000, source: 't' }, now), 'just now');
  assert.equal(ageLabel({ gbpPerUnit: {}, fetchedAt: now - 5 * 60_000, source: 't' }, now), '5m ago');
  assert.equal(ageLabel({ gbpPerUnit: {}, fetchedAt: now - 3 * 3_600_000, source: 't' }, now), '3h ago');
  assert.equal(ageLabel({ gbpPerUnit: {}, fetchedAt: now - 2 * 86_400_000, source: 't' }, now), '2d ago');
});

test('a fresh cache is used without hitting the network', async () => {
  let called = 0;
  const fakeFetch = async () => {
    called++;
    return { ok: true, json: async () => FEED };
  };
  // Stamp it with the current time: the feed's own timestamp is when the rate
  // was set, which in this fixture is already older than the TTL.
  const now = Date.now();
  const cache = memoryCache({ ...parseRatesResponse(FEED, now), fetchedAt: now });
  const r = await loadRates(cache, fakeFetch, now);
  assert.equal(called, 0, 'a fresh cached rate should avoid the network entirely');
  assert.equal(r.source, 'open.er-api.com');
});

test('a stale cache triggers a refresh', async () => {
  let called = 0;
  const fakeFetch = async () => {
    called++;
    return { ok: true, json: async () => FEED };
  };
  const stale = { gbpPerUnit: { GBP: 1 }, fetchedAt: 0, source: 'seed' };
  const r = await loadRates(memoryCache(stale), fakeFetch, Date.now());
  assert.equal(called, 1);
  assert.equal(r.source, 'open.er-api.com');
});

test('a failed refresh keeps the last known rate instead of losing it', async () => {
  const failing = async () => {
    throw new Error('offline');
  };
  const cached = { gbpPerUnit: { GBP: 1, USD: 0.7 }, fetchedAt: 1, source: 'open.er-api.com' };
  const r = await loadRates(memoryCache(cached), failing, Date.now());
  // The old rate is returned, and its age is carried so the UI can label it.
  assert.equal(r.source, 'open.er-api.com');
  assert.equal(r.gbpPerUnit.USD, 0.7);
  assert.equal(isStale(r, Date.now()), true, 'it must be reported as old, not as current');
});

test('with no cache and no network, the seed is used', async () => {
  const failing = async () => {
    throw new Error('offline');
  };
  const r = await loadRates(memoryCache(null), failing, Date.now());
  assert.equal(r.source, 'seed');
  assert.equal(ageLabel(r), 'offline estimate');
});

test('a fetched rate is saved for next time', async () => {
  const cache = memoryCache(null);
  const fakeFetch = async () => ({ ok: true, json: async () => FEED });
  await loadRates(cache, fakeFetch, Date.now());
  const held = await cache.load();
  assert.equal(held?.source, 'open.er-api.com');
});
