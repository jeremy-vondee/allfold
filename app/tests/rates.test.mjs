/* Allfold — live rate tests.

   The riskiest logic in the app is the direction of the rate table: the provider
   quotes every currency against USD ("units per USD") and this app needs "GBP
   per unit", so a currency's GBP value is the USD->GBP leg divided by its own
   USD leg — and getting that backwards would invert every figure without
   throwing. So the normalisation is tested against the provider's real response
   shape, and the caching rules are tested with a fake fetch rather than the
   network.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ageLabel, fetchRates, isStale, loadRates, memoryCache, parseRatesResponse,
  ratesFromStored,
  RATES_ENDPOINT, RATES_TTL_MS, seedRates,
} from '../src/logic/rates.ts';
import { conv } from '../src/logic/money.ts';

/** A trimmed copy of the provider's real response: base USD, "units per USD". */
const FEED = {
  timestamp: 1794506400, // 2026-11-12 18:00 UTC
  base: 'USD',
  rates: {
    USD: 1,
    GBP: 0.756072,
    EUR: 0.905194,
    NGN: 1346.9,
    JPY: 159.7735,
    KWD: 0.309737,
  },
};

test('the endpoint asks for a USD base, which is what the parser expects', () => {
  assert.match(RATES_ENDPOINT, /^https:\/\/api\.exchangerate\.fun\/latest\?base=USD$/);
});

test('each rate is the USD->GBP leg divided by the currency\'s own USD leg', () => {
  const r = parseRatesResponse(FEED);
  // The feed says 1 USD buys 0.756 GBP and 1.3469... NGN; so one NGN is
  // 0.756 / 1346.9 GBP.
  assert.ok(Math.abs(r.gbpPerUnit.USD - 0.756072) < 1e-12);
  assert.ok(r.gbpPerUnit.USD < 1, 'a dollar is worth less than a pound');
  // NGN is the opposite case: the feed quotes a huge number, so one naira is tiny.
  assert.ok(Math.abs(r.gbpPerUnit.NGN - 0.756072 / 1346.9) < 1e-12);
  assert.ok(r.gbpPerUnit.NGN < 0.001);
});

test('the pivot is pinned to exactly 1, not divided out', () => {
  // Dividing GBP by itself would give 1 anyway, but the pin is what keeps it
  // exact rather than relying on the arithmetic.
  const r = parseRatesResponse(FEED);
  assert.equal(r.gbpPerUnit.GBP, 1);
});

test('a parsed rate converts to the figure the prototype showed', () => {
  // $950 at the live rate is about £718, close to the prototype's seeded £703.
  const r = parseRatesResponse(FEED);
  const gbp = conv(950, 'USD', 'GBP', r.gbpPerUnit);
  assert.ok(gbp > 715 && gbp < 722, `expected ~£718, got ${gbp}`);
});

test('a double inversion is detectable, because it would give a nonsense figure', () => {
  const r = parseRatesResponse(FEED);
  // If the leg were applied the wrong way round, 950 USD would become ~£1,278.
  const wrong = conv(950, 'USD', 'GBP', { ...r.gbpPerUnit, USD: 1.346049 });
  assert.ok(wrong > 1200, 'this is the figure a wrong-way-round rate would produce');
  assert.ok(conv(950, 'USD', 'GBP', r.gbpPerUnit) < 800);
});

test('the feed timestamp is preferred over the download time', () => {
  const r = parseRatesResponse(FEED, 999_000);
  assert.equal(r.fetchedAt, 1794506400 * 1000);
});

test('a currency the feed omits keeps its seed value rather than becoming undefined', () => {
  // An undefined rate would fall through as if it were GBP and silently
  // mis-convert every amount in that currency.
  const r = parseRatesResponse({ ...FEED, rates: { USD: 1, GBP: 0.756, JPY: 159 } });
  assert.equal(typeof r.gbpPerUnit.NGN, 'number');
  assert.ok(r.gbpPerUnit.NGN > 0);
});

test('a feed that reports an error is rejected', () => {
  assert.throws(() => parseRatesResponse({ error: 'currency is error', rates: null }), /no usable rates/);
});

test('a feed with the wrong base is rejected rather than misread', () => {
  // If the base were GBP, every rate would be relative to the wrong pivot.
  assert.throws(
    () => parseRatesResponse({ ...FEED, base: 'GBP' }),
    /unexpected currency/,
  );
});

test('a feed with no GBP leg is rejected rather than guessed', () => {
  assert.throws(
    () => parseRatesResponse({ ...FEED, rates: { USD: 1, EUR: 0.9 } }),
    /no usable pound rate/,
  );
});

test('a non-OK HTTP response throws', async () => {
  const fakeFetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(() => fetchRates(fakeFetch), /could not be reached/);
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

test('the TTL outlasts the feed, which publishes about once an hour', () => {
  // A regression guard. The TTL must be a little longer than the publish
  // interval, or it warns about nothing; and it must not be so long that a
  // missed publish goes unnoticed.
  assert.ok(RATES_TTL_MS >= 60 * 60 * 1000, `TTL ${RATES_TTL_MS}ms is shorter than the publish interval`);
  const halfHour = { gbpPerUnit: { GBP: 1 }, fetchedAt: Date.now() - 30 * 60 * 1000, source: 'test' };
  assert.equal(isStale(halfHour), false, 'a half-hour-old hourly quote is still current');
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
  assert.equal(r.source, 'api.exchangerate.fun');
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
  assert.equal(r.source, 'api.exchangerate.fun');
});

test('a failed refresh keeps the last known rate instead of losing it', async () => {
  const failing = async () => {
    throw new Error('offline');
  };
  const cached = { gbpPerUnit: { GBP: 1, USD: 0.7 }, fetchedAt: 1, source: 'api.exchangerate.fun' };
  const r = await loadRates(memoryCache(cached), failing, Date.now());
  // The old rate is returned, and its age is carried so the UI can label it.
  assert.equal(r.source, 'api.exchangerate.fun');
  assert.equal(r.gbpPerUnit.USD, 0.7);
  assert.equal(isStale(r, Date.now()), true, 'it must be reported as old, not as current');
});

test('a failed refresh tells the caller why, rather than discarding the reason', async () => {
  // The fallback is deliberate, but it used to swallow the cause, so a feed
  // outage left no trace anywhere and the diagnostics log stayed empty.
  const failing = async () => {
    throw new Error('rates: HTTP 429');
  };
  const seen = [];
  await loadRates(memoryCache(null), failing, Date.now(), (e) => seen.push(e));
  assert.equal(seen.length, 1, 'the failure is reported once');
  assert.match(String(seen[0]), /HTTP 429/, 'the reason travels, not just "failed"');
});

test('a successful refresh reports no failure', async () => {
  const ok = async () => ({ ok: true, json: async () => ({ base: 'USD', rates: { USD: 1, GBP: 0.74 } }) });
  const seen = [];
  await loadRates(memoryCache(null), ok, Date.now(), (e) => seen.push(e));
  assert.deepEqual(seen, [], 'nothing is reported when it worked');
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
  assert.equal(held?.source, 'api.exchangerate.fun');
});

/* The service worker writes a raw feed body into the shared cache and the app
   writes a normalised `Rates`; `ratesFromStored` has to read both, because the
   two writers live in different worlds and only agree on the cache entry. */
test('ratesFromStored reads a normalised Rates the app wrote', () => {
  const held = { gbpPerUnit: { GBP: 1, USD: 0.756072 }, fetchedAt: 5, source: 'api.exchangerate.fun' };
  const r = ratesFromStored(held);
  assert.equal(r, held, 'a normalised entry is returned as-is');
});

test('ratesFromStored reads a raw feed body the worker wrote', () => {
  const r = ratesFromStored(FEED);
  assert.ok(r, 'a raw body is parsed');
  assert.equal(r.source, 'api.exchangerate.fun');
  assert.ok(Math.abs(r.gbpPerUnit.USD - 0.756072) < 1e-12);
});

test('ratesFromStored treats anything unreadable as no cached rate', () => {
  // A corrupt or half-written entry must cost one fetch, not take the app down.
  assert.equal(ratesFromStored(null), null);
  assert.equal(ratesFromStored('nonsense'), null);
  assert.equal(ratesFromStored({ base: 'EUR', rates: { GBP: 0.8 } }), null);
  assert.equal(ratesFromStored({ base: 'USD', error: 'currency is error' }), null);
});
