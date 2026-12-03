/* The venue vocabulary: exactly NASDAQ, LSE, XETR.

   The provider spells the German exchange `XETRA` and lists many venues the app
   does not price. A search that offered them produced rows that could not be
   quoted and a list that said the same exchange two ways, so the translation
   happens once, here, and everything else reads `venueOf`. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VENUES, venueLabel, venueOf } from '../src/logic/exchanges.ts';
import { parseSearchResponse } from '../src/logic/quotes.ts';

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
  const results = parseSearchResponse({
    status: 'ok',
    data: [
      { symbol: 'SAP', instrument_name: 'SAP SE', exchange: 'XETRA', instrument_type: 'Common Stock', currency: 'EUR' },
      { symbol: 'SAP', instrument_name: 'SAP SE', exchange: 'XETR', instrument_type: 'Common Stock', currency: 'EUR' },
      { symbol: 'SAP', instrument_name: 'SAP SE', exchange: 'FRA', instrument_type: 'Common Stock', currency: 'EUR' },
      { symbol: 'SAP', instrument_name: 'SAP SE', exchange: 'NYSE', instrument_type: 'ADR', currency: 'USD' },
      { symbol: 'AAPL', instrument_name: 'Apple Inc', exchange: 'NASDAQ', instrument_type: 'Common Stock', currency: 'USD' },
      { symbol: 'VOD', instrument_name: 'Vodafone', exchange: 'LSE', instrument_type: 'Common Stock', currency: 'GBP' },
    ],
  });
  // One XETR row, not an XETRA row beside it; nothing from FRA or the NYSE.
  assert.deepEqual(
    results.map((i) => `${i.symbol}:${i.exchange}`),
    ['SAP:XETR', 'AAPL:NASDAQ', 'VOD:LSE'],
  );
});

test('a search that only matches uncovered venues comes back empty, not wrong', () => {
  const results = parseSearchResponse({
    status: 'ok',
    data: [{ symbol: 'JPM', instrument_name: 'JPMorgan Chase', exchange: 'NYSE', instrument_type: 'Common Stock', currency: 'USD' }],
  });
  assert.deepEqual(results, []);
});
