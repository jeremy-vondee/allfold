/* The quotes proxy is part of the build, not a question.

   Price tracking is always on, so the app must arrive able to price. The address
   is a constant; the only thing that could go wrong is someone pasting the
   address the README says to *check* (`/health`) instead of the worker itself, so
   anything after the host is stripped rather than passed on to `?symbols=`. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_MARKET_PROXY, normaliseProxy } from '../src/logic/quotes.ts';

test('the app ships with a proxy address, and it is a bare origin', () => {
  assert.match(DEFAULT_MARKET_PROXY, /^https:\/\/[^/]+$/);
  assert.equal(normaliseProxy(DEFAULT_MARKET_PROXY), DEFAULT_MARKET_PROXY);
});

test('a pasted address is reduced to the origin the app appends its paths to', () => {
  const host = 'https://allfold-yahoo-quotes.example.workers.dev';
  // The README tells the user to open `/health`, so that is the address they
  // paste — and one of them pasted `/heath`. Both must work.
  assert.equal(normaliseProxy(`${host}/health`), host);
  assert.equal(normaliseProxy(`${host}/heath`), host);
  assert.equal(normaliseProxy(`${host}/`), host);
  assert.equal(normaliseProxy(`${host}/logo?symbol=AAPL`), host);
  assert.equal(normaliseProxy(`  ${host}/health  `), host);
  // No scheme typed: the worker is https, so assume it rather than produce a
  // relative URL the fetch would resolve against the page.
  assert.equal(normaliseProxy('allfold-yahoo-quotes.example.workers.dev'), host);
});

test('nothing is not an address', () => {
  assert.equal(normaliseProxy(''), '');
  assert.equal(normaliseProxy('   '), '');
  assert.equal(normaliseProxy(undefined), '');
});

test('Settings never asks for the proxy, or for a price feed at all', () => {
  // The proxy is the app's, so a field for it here is the bug this test exists
  // to catch — and with one feed there is nothing left to choose or to key.
  const settings = readFileSync(new URL('../src/screens/SettingsScreen.tsx', import.meta.url), 'utf8');
  assert.ok(!settings.includes('marketProxy'), 'Settings asks for the proxy again');
  assert.ok(!/Yahoo proxy/i.test(settings), 'Settings asks the user to deploy a worker');
  assert.ok(!settings.includes('quoteKey'), 'Settings asks for a market-data key again');
  assert.ok(!settings.includes('marketFeed'), 'Settings offers a feed picker again');
});
