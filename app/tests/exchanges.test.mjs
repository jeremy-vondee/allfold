/* The venue vocabulary: exactly NASDAQ, LSE, XETR.

   The provider spells the German exchange `XETRA` and lists many venues the app
   does not price. A search that offered them produced rows that could not be
   quoted and a list that said the same exchange two ways, so the translation
   happens once, here, and everything else reads `venueOf`. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VENUES, venueLabel, venueOf } from '../src/logic/exchanges.ts';
import { parseYahooSearch } from '../src/logic/yahooQuotes.ts';

test('there are three venues and they are spelled one way each', () => {
  assert.deepEqual([...VENUES], ['NASDAQ', 'LSE', 'XETR']);
});

test('the provider spellings map onto the three', () => {
  // Xetra: the name the provider uses, the code Yahoo uses, and the code the app
  // records — one venue.
  assert.equal(venueOf('XETRA'), 'XETR');
  assert.equal(venueOf('xetr'), 'XETR');
  assert.equal(venueOf('GER'), 'XETR');
  // London.
  assert.equal(venueOf('LSE'), 'LSE');
  assert.equal(venueOf('London'), 'LSE');
  // Nasdaq, including the tiers Yahoo reports.
  assert.equal(venueOf('NASDAQ'), 'NASDAQ');
  assert.equal(venueOf('NMS'), 'NASDAQ');
  assert.equal(venueOf('NGM'), 'NASDAQ');
});

test('a venue the app does not cover is not one of its venues', () => {
  assert.equal(venueOf('NYSE'), undefined);
  assert.equal(venueOf('AMS'), undefined);
  assert.equal(venueOf('PINK'), undefined);
  assert.equal(venueOf(''), undefined);
  assert.equal(venueOf(undefined), undefined);
});

test('a row shows the app venue, and an old spelling still reads', () => {
  assert.equal(venueLabel('XETRA'), 'XETR');
  assert.equal(venueLabel('LSE'), 'LSE');
  // A holding recorded before the list was cut keeps its own name rather than
  // going blank; a placeholder is not a venue at all.
  assert.equal(venueLabel('AMS'), 'AMS');
  assert.equal(venueLabel('By hand'), undefined);
  assert.equal(venueLabel('—'), undefined);
  assert.equal(venueLabel(''), undefined);
});

test('the search offers only the three venues, and never two spellings of one', () => {
  const results = parseYahooSearch({
    body: {
      quotes: [
        { symbol: 'SAP', longname: 'SAP SE', exchange: 'GER', quoteType: 'EQUITY' },
        { symbol: 'SAP', longname: 'SAP SE', exchange: 'XETRA', quoteType: 'EQUITY' },
        { symbol: 'SAP', longname: 'SAP SE', exchange: 'FRA', quoteType: 'EQUITY' },
        { symbol: 'SAP', longname: 'SAP SE', exchange: 'NYQ', quoteType: 'EQUITY' },
        { symbol: 'AAPL', longname: 'Apple Inc.', exchange: 'NMS', quoteType: 'EQUITY' },
        { symbol: 'VOD', longname: 'Vodafone Group Plc', exchange: 'LSE', quoteType: 'EQUITY' },
      ],
    },
  });
  // One XETR row, not an XETRA row beside it; nothing from FRA or the NYSE.
  assert.deepEqual(
    results.map((i) => `${i.symbol}:${i.exchange}`),
    ['SAP:XETR', 'AAPL:NASDAQ', 'VOD:LSE'],
  );
  // The currency comes from the venue: the search body carries none, and a
  // London listing valued in dollars is a hundred pence of wrong.
  assert.equal(results.find((i) => i.symbol === 'VOD')?.currency, 'GBP');
  assert.equal(results.find((i) => i.symbol === 'SAP')?.currency, 'EUR');
  assert.equal(results.find((i) => i.symbol === 'AAPL')?.currency, 'USD');
});

test('a search that only matches uncovered venues comes back empty, not wrong', () => {
  const results = parseYahooSearch({
    body: { quotes: [{ symbol: 'JPM', longname: 'JPMorgan Chase & Co.', exchange: 'NYQ', quoteType: 'EQUITY' }] },
  });
  assert.deepEqual(results, []);
});
