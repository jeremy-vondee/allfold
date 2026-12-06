import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  normaliseCode,
  priceFrom,
  rateFor,
  ratesFor,
  symbolList,
  unitsPerUsd,
} from '../../worker/fx.js';

/** A stand-in for Yahoo: one body per URL, keyed by the pair it quotes. */
const fakeFetch = (bodies) => async (url) => {
  const pair = decodeURIComponent(String(url).split('/chart/')[1].split('?')[0]);
  const body = bodies[pair];
  if (!body) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => body };
};

const chart = (price) => ({ chart: { result: [{ meta: { regularMarketPrice: price } }] } });

test('only a three-letter code is proxied', () => {
  assert.equal(normaliseCode('gbp'), 'GBP');
  assert.equal(normaliseCode(' GBP '), 'GBP');
  assert.equal(normaliseCode('GB'), null);
  assert.equal(normaliseCode('GBPX'), null);
  assert.equal(normaliseCode('../../etc'), null);
  assert.equal(normaliseCode(null), null);
});

test('the list is clean, de-duplicated, USD first and capped', () => {
  assert.deepEqual(symbolList('eur,GBP,eur'), ['USD', 'EUR', 'GBP', 'JPY', 'NGN']);
  const many = Array.from({ length: 200 }, (_, i) => `${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}X`);
  assert.equal(symbolList(many.join(',')).length, 60);
});

test('the two legs are inverted the right way round', () => {
  // GBPUSD=X quotes USD per GBP, so units per USD is its inverse.
  assert.equal(unitsPerUsd(1.25, 'inverse'), 0.8);
  // USDNGN=X quotes NGN per USD, so it is used as it stands.
  assert.equal(unitsPerUsd(1_500, 'direct'), 1_500);
  assert.equal(unitsPerUsd(0, 'direct'), null);
  assert.equal(unitsPerUsd(-1, 'inverse'), null);
  assert.equal(unitsPerUsd(Number.NaN, 'inverse'), null);
});

test('the price comes from the meta, else the last close that is a number', () => {
  assert.equal(priceFrom(chart(1.25)), 1.25);
  assert.equal(priceFrom({ chart: { result: [{ meta: {}, indicators: { quote: [{ close: [1.1, null, 1.3] }] } }] } }), 1.3);
  assert.equal(priceFrom({ chart: { result: [] } }), null);
  assert.equal(priceFrom({}), null);
});

test('a currency quoted one way round still gets a rate', async () => {
  const fetchImpl = fakeFetch({ 'GBPUSD=X': chart(1.25), 'USDNGN=X': chart(1_500) });
  assert.equal(await rateFor(fetchImpl, 'USD'), 1);
  assert.equal(await rateFor(fetchImpl, 'GBP'), 0.8);
  assert.equal(await rateFor(fetchImpl, 'NGN'), 1_500);
});

test('a currency with no quote is left out, never guessed', async () => {
  const fetchImpl = fakeFetch({ 'GBPUSD=X': chart(1.25) });
  const rates = await ratesFor(fetchImpl, ['USD', 'GBP', 'XYZ']);
  assert.deepEqual(rates, { USD: 1, GBP: 0.8 });
});
