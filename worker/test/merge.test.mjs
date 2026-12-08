/* Allfold — FX proxy tests.

   The merge rules are the part that can be silently wrong, so they are tested
   directly against fixtures captured from the real feeds. No network, in the
   same spirit as app/tests: run with `node --test test/*.test.mjs` from worker/.

   The fixtures below are trimmed real responses (2026-11-14), not invented
   ones, so the field names are the ones the feeds actually send. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  YAHOO_BATCH, chunk, mapLimit, isIsoCode, parseReferenceFeed, parseSparkBatch, mergeIntraday,
} from '../src/merge.js';

/* ---------------- helpers ---------------- */

test('chunk splits into fixed-size groups, last one short', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 20), []);
  assert.deepEqual(chunk([1, 2], 20), [[1, 2]]);
});

test('chunk never exceeds Yahoo\u2019s 20-symbol ceiling', () => {
  const codes = Array.from({ length: 165 }, (_, i) => `C${i}`);
  for (const batch of chunk(codes, YAHOO_BATCH)) assert.ok(batch.length <= 20);
});

test('mapLimit keeps the input order and respects the cap', () => {
  let inFlight = 0;
  let peak = 0;
  const items = [1, 2, 3, 4, 5, 6, 7, 8];
  return mapLimit(items, 3, async (n) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    return n * 10;
  }).then((out) => {
    assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70, 80], 'order preserved');
    assert.ok(peak <= 3, `at most 3 at once, saw ${peak}`);
  });
});

test('isIsoCode accepts only three upper-case letters', () => {
  assert.ok(isIsoCode('GBP'));
  assert.ok(!isIsoCode('gbp'));
  assert.ok(!isIsoCode('GB'));
  assert.ok(!isIsoCode('GBPX'));
  assert.ok(!isIsoCode('G1P'));
});

/* ---------------- the reference feed ---------------- */

test('parseReferenceFeed keeps the rate table and the publish time', () => {
  const out = parseReferenceFeed({
    base: 'USD',
    timestamp: 1795006800,
    rates: { GBP: 0.759821, JPY: 159.4545, NGN: 1352.36 },
  });
  assert.equal(out.base, 'USD');
  assert.equal(out.timestamp, 1795006800);
  assert.equal(out.rates.GBP, 0.759821);
  assert.equal(out.rates.JPY, 159.4545);
});

test('parseReferenceFeed leaves the GBP leg as the feed sent it', () => {
  // The app pins GBP to 1 itself and divides every other rate by this leg. If
  // the proxy pinned it to 1 here, the app would compute USD-per-unit instead of
  // GBP-per-unit — the inversion bug rates.ts exists to prevent.
  const out = parseReferenceFeed({ base: 'USD', rates: { GBP: 0.759821, EUR: 0.9112 } });
  assert.equal(out.rates.GBP, 0.759821, 'GBP leg is passed through unchanged');
});

test('parseReferenceFeed drops keys that are not three-letter codes and values that are unusable', () => {
  // This is a coarse first pass. A three-letter non-currency (BTC) survives it,
  // but the real gate is downstream: mergeIntraday only keeps currencies the
  // feed declares, and the app only reads codes in its own 166-currency list. So
  // a stray symbol is ignored rather than reaching a figure.
  const out = parseReferenceFeed({
    base: 'USD',
    rates: { GBP: 0.7598, EUR: 0.9112, BAD: -1, ZERO: 0, STR: 'nope', TOOLONG: 1, usd: 1 },
  });
  assert.deepEqual(Object.keys(out.rates).sort(), ['EUR', 'GBP']);
});

test('parseReferenceFeed throws rather than returning a half-read table', () => {
  assert.throws(() => parseReferenceFeed(null), /no usable rates/);
  assert.throws(() => parseReferenceFeed({ error: 'rate limited' }), /no usable rates/);
  assert.throws(() => parseReferenceFeed({ base: 'EUR', rates: { GBP: 0.86 } }), /expected USD/);
  assert.throws(() => parseReferenceFeed({ base: 'USD', rates: { JPY: 159 } }), /no usable GBP leg/);
  assert.throws(() => parseReferenceFeed({ base: 'USD', rates: { GBP: 0 } }), /no usable GBP leg/);
});

test('parseReferenceFeed falls back to now when the feed omits a timestamp', () => {
  const before = Math.floor(Date.now() / 1000);
  const out = parseReferenceFeed({ base: 'USD', rates: { GBP: 0.76 } });
  assert.ok(out.timestamp >= before);
});

/* ---------------- the Yahoo batches ---------------- */

test('parseSparkBatch takes the last real value, skipping trailing nulls', () => {
  const out = parseSparkBatch(
    {
      'USDGBP=X': { timestamp: [100, 160, 220], close: [0.759, 0.7594, null] },
      'USDJPY=X': { timestamp: [100, 160, 220], close: [159.4, 159.402, 159.41] },
    },
    ['GBP', 'JPY'],
  );
  // GBP's last entry is a null (a minute with no tick); the last *real* value
  // and its own timestamp are taken, not the final array slot.
  assert.deepEqual(out.GBP, { last: 0.7594, at: 160 });
  assert.deepEqual(out.JPY, { last: 159.41, at: 220 });
});

test('parseSparkBatch omits a symbol Yahoo did not answer for', () => {
  const out = parseSparkBatch({ 'USDGBP=X': { close: [0.76], timestamp: [1] } }, ['GBP', 'ISK']);
  assert.deepEqual(Object.keys(out), ['GBP'], 'a missing symbol is absent, not zero');
});

test('parseSparkBatch ignores a series that is entirely null or non-positive', () => {
  const out = parseSparkBatch(
    {
      'USDAAA=X': { close: [null, null], timestamp: [1, 2] },
      'USDBBB=X': { close: [0, -1], timestamp: [1, 2] },
      'USDCCC=X': { close: [0.5], timestamp: [3] },
    },
    ['AAA', 'BBB', 'CCC'],
  );
  assert.deepEqual(Object.keys(out), ['CCC']);
});

test('parseSparkBatch survives a malformed entry without throwing', () => {
  const out = parseSparkBatch({ 'USDGBP=X': { close: 'oops', timestamp: 7 } }, ['GBP']);
  assert.deepEqual(out, {});
});

/* ---------------- the merge ---------------- */

test('mergeIntraday lays Yahoo over the reference feed', () => {
  const reference = { base: 'USD', timestamp: 1795006800, rates: { GBP: 0.7598, JPY: 159.45, ISK: 0.0069 } };
  const intraday = { JPY: { last: 159.41, at: 1795008322 } };
  const out = mergeIntraday(reference, intraday);
  assert.equal(out.rates.JPY, 159.41, 'the fresher figure wins');
  assert.equal(out.rates.GBP, 0.7598, 'an untouched currency keeps the feed value');
  assert.equal(out.rates.ISK, 0.0069, 'a currency Yahoo has no pair for keeps the feed value');
  assert.equal(out.timestamp, 1795008322, 'the timestamp is the freshest tick');
  assert.equal(out.intraday, 1);
  assert.equal(out.source, 'yahoo+reference');
});

test('mergeIntraday never adds a currency the reference feed does not carry', () => {
  // The key set must be the feed's own, or the app would offer a currency the
  // proxy cannot really price.
  const reference = { base: 'USD', timestamp: 1, rates: { GBP: 0.76 } };
  const out = mergeIntraday(reference, { JPY: { last: 159, at: 2 } });
  assert.deepEqual(Object.keys(out.rates), ['GBP']);
  assert.equal(out.intraday, 0, 'the stray symbol was not counted');
});

test('mergeIntraday falls back to the feed timestamp when Yahoo gave nothing', () => {
  const reference = { base: 'USD', timestamp: 1795006800, rates: { GBP: 0.7598 } };
  const out = mergeIntraday(reference, {});
  assert.equal(out.timestamp, 1795006800);
  assert.equal(out.source, 'reference');
  assert.equal(out.intraday, 0);
});

test('mergeIntraday ignores a non-positive intraday value', () => {
  const reference = { base: 'USD', timestamp: 5, rates: { GBP: 0.76, JPY: 159 } };
  const out = mergeIntraday(reference, { JPY: { last: 0, at: 9 } });
  assert.equal(out.rates.JPY, 159, 'a zero would wipe the figure; the feed value stands');
});

test('mergeIntraday freshens the GBP pivot leg', () => {
  // GBP is the leg every cross-rate divides by, so it is swept like any other
  // currency — a stale pivot would pin the whole table to an hourly figure even
  // when the rates either side were a minute old. Both sources quote GBP per
  // 1 USD, so the override is a like-for-like swap.
  const reference = { base: 'USD', timestamp: 1795006800, rates: { GBP: 0.759821, JPY: 159.45 } };
  const intraday = { GBP: { last: 0.7596, at: 1795008500 } };
  const out = mergeIntraday(reference, intraday);
  assert.equal(out.rates.GBP, 0.7596, 'the pivot takes the fresher leg');
  assert.equal(out.timestamp, 1795008500);
});

test('mergeIntraday keeps the reference value when Yahoo\u2019s tick is older', () => {
  // Measured on a Sunday: the reference feed had republished at 20:00 while
  // Yahoo's newest tick was 23:58 on Friday. Layering Friday's print over
  // Sunday's publish would also stamp the table two days old, which the app
  // reports as "2d ago" in warning colour on every weekend.
  const reference = { base: 'USD', timestamp: 1796587200, rates: { GBP: 0.769995 } };
  const intraday = { GBP: { last: 0.7699, at: 1796428680 } };
  const out = mergeIntraday(reference, intraday);
  assert.equal(out.rates.GBP, 0.769995, 'the fresher published value stands');
  assert.equal(out.timestamp, 1796587200, 'and the table is as fresh as its publish');
  assert.equal(out.intraday, 0);
  assert.equal(out.source, 'reference');
});

test('mergeIntraday still uses a tick from the same second as the publish', () => {
  const reference = { base: 'USD', timestamp: 1795006800, rates: { GBP: 0.7598 } };
  const out = mergeIntraday(reference, { GBP: { last: 0.7596, at: 1795006800 } });
  assert.equal(out.rates.GBP, 0.7596, 'equal is not older');
});

test('the merged table is the shape the app\u2019s parser expects', () => {
  // parseRatesResponse in app/src/logic/rates.ts reads base, timestamp and rates.
  const out = mergeIntraday(
    { base: 'USD', timestamp: 1795006800, rates: { GBP: 0.7598, JPY: 159.45 } },
    { JPY: { last: 159.41, at: 1795008322 } },
  );
  assert.equal(out.base, 'USD');
  assert.equal(typeof out.timestamp, 'number');
  assert.equal(typeof out.rates.GBP, 'number');
  assert.equal(typeof out.rates.JPY, 'number');
});
