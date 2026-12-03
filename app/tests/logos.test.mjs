/* Where a row's logo comes from.

   Two things matter and both are pinned here: the ticker carries the venue
   suffix the price uses (so a row's logo and its quote cannot be different
   companies), and the proxy is used when the user has one, so the phone does not
   tell a third party what it holds. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOGO_HOST, logoUrl } from '../src/logic/logos.ts';

test('a Nasdaq ticker is the bare symbol', () => {
  assert.equal(logoUrl('AAPL', 'NASDAQ'), `${LOGO_HOST}/AAPL.png`);
  assert.equal(logoUrl('MSFT'), `${LOGO_HOST}/MSFT.png`);
});

test('an LSE or XETR ticker carries the same suffix the price does', () => {
  assert.equal(logoUrl('BP', 'LSE'), `${LOGO_HOST}/BP.L.png`);
  assert.equal(logoUrl('SAP', 'XETR'), `${LOGO_HOST}/SAP.DE.png`);
  // Lower case in, the same ticker out.
  assert.equal(logoUrl('vod', 'lse'), `${LOGO_HOST}/VOD.L.png`);
  // The provider's older spelling is the same exchange, so an old holding still
  // finds its logo.
  assert.equal(logoUrl('SAP', 'XETRA'), `${LOGO_HOST}/SAP.DE.png`);
});

test('with a proxy the image comes from the worker, not the logo host', () => {
  // The point is privacy as much as caching: one host sees the portfolio.
  assert.equal(logoUrl('AAPL', 'NASDAQ', 'https://proxy.example'), 'https://proxy.example/logo?symbol=AAPL');
  // A trailing slash on the setting does not double up.
  assert.equal(logoUrl('BP', 'LSE', 'https://proxy.example/'), 'https://proxy.example/logo?symbol=BP.L');
  // Blank means no proxy.
  assert.equal(logoUrl('AAPL', 'NASDAQ', '   '), `${LOGO_HOST}/AAPL.png`);
});

test('nothing to look up is no logo, not a broken URL', () => {
  assert.equal(logoUrl(''), undefined);
  assert.equal(logoUrl('   ', 'LSE'), undefined);
});
