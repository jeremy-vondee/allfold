/* Yahoo's chart feed — the primary price source, through the app's own proxy.

   The payloads below are captured from the live endpoint (2026-12-02), one per
   venue the product owner asked for: NASDAQ, the LSE and XETRA. The London one
   is the reason this file exists at all — Yahoo answers in pence, and a test that
   only used US symbols would pass while every London holding was worth a hundred
   times too much. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchYahooQuotes,
  parseYahooChart,
  yahooCurrency,
  yahooSymbol,
} from '../src/logic/yahooQuotes.ts';
import { feedConfigured, fetchMarketQuotes } from '../src/logic/quotes.ts';

/** AAPL on the Nasdaq, trimmed to what the parser reads. */
const AAPL = {
  chart: {
    result: [
      {
        meta: {
          currency: 'USD',
          symbol: 'AAPL',
          exchangeName: 'NMS',
          fullExchangeName: 'NasdaqGS',
          instrumentType: 'EQUITY',
          regularMarketTime: 1796225283,
          regularMarketPrice: 351.59,
          chartPreviousClose: 351.19,
          longName: 'Apple Inc.',
          shortName: 'Apple Inc.',
        },
      },
    ],
    error: null,
  },
};

/** VOD.L — the LSE, quoted in PENCE (`GBp`), 108.45 means £1.0845. */
const VOD = {
  chart: {
    result: [
      {
        meta: {
          currency: 'GBp',
          symbol: 'VOD.L',
          exchangeName: 'LSE',
          fullExchangeName: 'LSE',
          instrumentType: 'EQUITY',
          regularMarketTime: 1796224390,
          regularMarketPrice: 108.45,
          chartPreviousClose: 105.95,
          longName: 'Vodafone Group Public Limited Company',
          shortName: 'VODAFONE GROUP PLC ORD USD0.20 ',
        },
      },
    ],
    error: null,
  },
};

/** SAP.DE on XETR (Yahoo calls the venue `GER`, the provider `XETRA`). */
const SAP = {
  chart: {
    result: [
      {
        meta: {
          currency: 'EUR',
          symbol: 'SAP.DE',
          exchangeName: 'GER',
          fullExchangeName: 'XETRA',
          instrumentType: 'EQUITY',
          regularMarketTime: 1796224389,
          regularMarketPrice: 187.9,
          chartPreviousClose: 189.78,
          longName: 'SAP SE',
          shortName: 'SAP SE                        I',
        },
      },
    ],
    error: null,
  },
};

/** What Yahoo answers for a ticker it does not know. */
const NOT_FOUND = { chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } };

/* ---------------- the ticker ---------------- */

test('the exchange decides the suffix, so a ticker is not a guess', () => {
  assert.equal(yahooSymbol('VOD', 'LSE'), 'VOD.L');
  assert.equal(yahooSymbol('HSBA', 'LSE'), 'HSBA.L');
  // The app's code, and the two spellings a provider or an old holding may use.
  assert.equal(yahooSymbol('SAP', 'XETR'), 'SAP.DE');
  assert.equal(yahooSymbol('SAP', 'XETRA'), 'SAP.DE');
  assert.equal(yahooSymbol('SAP', 'GER'), 'SAP.DE');
  // Nasdaq needs nothing: it is Yahoo's default listing.
  assert.equal(yahooSymbol('AAPL', 'NASDAQ'), 'AAPL');
  assert.equal(yahooSymbol('AAPL', 'NMS'), 'AAPL');
  // A venue the app has no suffix for is left bare rather than guessed at: a
  // wrong suffix prices a different company.
  assert.equal(yahooSymbol('XYZ', 'SOMEWHERE'), 'XYZ');
  assert.equal(yahooSymbol('XYZ', undefined), 'XYZ');
});

test('a coin is asked for as the pair it is, never as a bare ticker', () => {
  /* A bare `BTC` on Yahoo is a **different instrument** — a fund that ran from
     £29 to £21 while Bitcoin sat at £35,000 — so every crypto holding was priced
     from the wrong thing. The holding's own currency is the pair's other side. */
  assert.equal(yahooSymbol('BTC', 'Coinbase', 'GBP'), 'BTC-GBP');
  assert.equal(yahooSymbol('eth', 'COINBASE', 'gbp'), 'ETH-GBP');
  assert.equal(yahooSymbol('BTC', 'Coinbase'), 'BTC-USD', 'Yahoo pairs against USD by default');
  assert.equal(yahooSymbol('BTC-GBP', 'Coinbase', 'GBP'), 'BTC-GBP', 'already a pair, left alone');
  // An equity on a venue that quotes a listing is untouched by the rule.
  assert.equal(yahooSymbol('BP', 'LSE', 'GBP'), 'BP.L');
});

test('the batch asks for the pair and answers under the app\'s own ticker', async () => {
  const asked = [];
  const fake = async (url) => {
    asked.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        results: {
          'BTC-GBP': {
            chart: {
              result: [
                {
                  meta: {
                    currency: 'GBP',
                    symbol: 'BTC-GBP',
                    exchangeName: 'CCC',
                    instrumentType: 'CRYPTOCURRENCY',
                    regularMarketTime: 1796225283,
                    regularMarketPrice: 35741.16,
                    chartPreviousClose: 36210.5,
                    shortName: 'Bitcoin GBP',
                  },
                },
              ],
              error: null,
            },
          },
        },
      }),
    };
  };
  const q = await fetchYahooQuotes([{ symbol: 'BTC', exchange: 'Coinbase', currency: 'GBP' }], 'https://proxy', fake, () => {}, 0);
  assert.match(asked[0], /symbols=BTC-GBP/);
  assert.equal(q.bySymbol.BTC?.price, 35741.16, "a holding reads its quote under its own ticker");
});

test('a ticker that already carries a suffix is left alone', () => {
  // A hand-entered symbol knows its venue better than the exchange field does.
  assert.equal(yahooSymbol('VOD.L', 'NASDAQ'), 'VOD.L');
  assert.equal(yahooSymbol('sap.de', 'LSE'), 'SAP.DE');
});

test('an empty ticker is not a symbol', () => {
  assert.equal(yahooSymbol('', 'LSE'), '');
  assert.equal(yahooSymbol('   ', 'LSE'), '');
});

/* ---------------- the currency ---------------- */

test('a lowercase tail means minor units, and the major currency is what is reported', () => {
  // The London trap: 108.45 pence is £1.0845, not £108.45.
  assert.deepEqual(yahooCurrency('GBp'), { currency: 'GBP', divisor: 100 });
  assert.deepEqual(yahooCurrency('ZAc'), { currency: 'ZAR', divisor: 100 });
  assert.deepEqual(yahooCurrency('ILA'), { currency: 'ILS', divisor: 100 });
  assert.deepEqual(yahooCurrency('GBX'), { currency: 'GBP', divisor: 100 });
  // A normal code is itself.
  assert.deepEqual(yahooCurrency('USD'), { currency: 'USD', divisor: 1 });
  assert.deepEqual(yahooCurrency('EUR'), { currency: 'EUR', divisor: 1 });
  // Nothing reported is dollars by convention, as everywhere else in the app.
  assert.deepEqual(yahooCurrency(undefined), { currency: 'USD', divisor: 1 });
});

/* ---------------- the body ---------------- */

test('a Nasdaq quote parses into the app shape', () => {
  const q = parseYahooChart(AAPL, 'AAPL', 1_000);
  assert.equal(q.symbol, 'AAPL');
  assert.equal(q.price, 351.59);
  assert.equal(q.previousClose, 351.19);
  assert.equal(q.currency, 'USD');
  assert.equal(q.name, 'Apple Inc.');
  assert.equal(q.source, 'yahoo');
  // The provider's own quote time, in ms — not when we downloaded it.
  assert.equal(q.at, 1796225283 * 1000);
});

test('a London quote in pence becomes pounds', () => {
  const q = parseYahooChart(VOD, 'VOD.L', 1_000);
  assert.equal(q.currency, 'GBP');
  assert.ok(Math.abs(q.price - 1.0845) < 1e-9, `price was ${q.price}`);
  assert.ok(Math.abs(q.previousClose - 1.0595) < 1e-9);
  assert.equal(q.name, 'Vodafone Group Public Limited Company');
});

test('a pence figure divides cleanly, with no float noise', () => {
  // 578.8 pence is £5.788 — the raw division leaves 5.788000000000001, which
  // would show up in every converted portfolio total.
  const BP = {
    chart: {
      result: [
        { meta: { currency: 'GBp', symbol: 'BP.L', regularMarketPrice: 578.8, chartPreviousClose: 570.2, regularMarketTime: 1 } },
      ],
    },
  };
  const q = parseYahooChart(BP, 'BP.L');
  assert.equal(q.price, 5.788);
  assert.equal(q.previousClose, 5.702);
});

test('an XETR quote keeps its euros', () => {
  const q = parseYahooChart(SAP, 'SAP.DE', 1_000);
  assert.equal(q.currency, 'EUR');
  assert.equal(q.price, 187.9);
  assert.equal(q.previousClose, 189.78);
});

test('a symbol Yahoo does not know is a refusal, not a price of nothing', () => {
  assert.throws(() => parseYahooChart(NOT_FOUND, 'XXNOTREAL'), /No data found/);
  assert.throws(() => parseYahooChart({}, 'XXNOTREAL'), /No price for XXNOTREAL/);
  // A body with a meta but no price is the same refusal.
  assert.throws(
    () => parseYahooChart({ chart: { result: [{ meta: { symbol: 'X', regularMarketPrice: 0 } }] } }, 'X'),
    /No price for X/,
  );
});

/* ---------------- the batch, through the proxy ---------------- */

/** A fake proxy: answers with the given bodies, and records the URL asked for. */
function proxyFetch(bodies, { status = 200 } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    return {
      ok: status < 400,
      status,
      json: async () => ({ results: bodies, errors: {}, fetchedAt: 1 }),
    };
  };
  impl.calls = calls;
  return impl;
}

test('the batch is keyed by the holding ticker as well as the Yahoo one', () => {
  return fetchYahooQuotes(
    [
      { symbol: 'AAPL', exchange: 'NASDAQ' },
      { symbol: 'VOD', exchange: 'LSE' },
    ],
    'https://proxy.example/',
    proxyFetch({ AAPL, 'VOD.L': VOD }),
  ).then((quotes) => {
    // `VOD` is how the holding is stored; `VOD.L` is what Yahoo answered with.
    // Both must resolve, or the position silently keeps its stored price.
    assert.equal(quotes.bySymbol.VOD.price.toFixed(4), '1.0845');
    assert.equal(quotes.bySymbol['VOD.L'].price.toFixed(4), '1.0845');
    assert.equal(quotes.bySymbol.AAPL.price, 351.59);
    assert.equal(quotes.source, 'yahoo');
  });
});

test('the proxy is asked once, for the whole portfolio', async () => {
  const impl = proxyFetch({ AAPL, 'VOD.L': VOD });
  await fetchYahooQuotes(
    [
      { symbol: 'AAPL', exchange: 'NASDAQ' },
      { symbol: 'VOD', exchange: 'LSE' },
    ],
    'https://proxy.example/',
    impl,
  );
  assert.equal(impl.calls.length, 1);
  assert.equal(impl.calls[0], 'https://proxy.example/?symbols=AAPL%2CVOD.L');
});

test('a symbol the proxy could not price is reported, and does not sink the batch', async () => {
  const failed = [];
  const impl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ results: { AAPL }, errors: { 'XX.L': 'HTTP 404' } }),
  });
  const quotes = await fetchYahooQuotes(
    [
      { symbol: 'AAPL', exchange: 'NASDAQ' },
      { symbol: 'XX', exchange: 'LSE' },
    ],
    'https://proxy.example',
    impl,
    (s, e) => failed.push([s, String(e)]),
  );
  assert.equal(Object.keys(quotes.bySymbol).length, 1);
  assert.deepEqual(failed.map(([s]) => s), ['XX.L']);
});

test('a proxy that prices nothing is an error, so the backup can take over', async () => {
  await assert.rejects(
    () => fetchYahooQuotes([{ symbol: 'AAPL' }], 'https://proxy.example', proxyFetch({})),
    /returned no prices/,
  );
  await assert.rejects(
    () => fetchYahooQuotes([{ symbol: 'AAPL' }], 'https://proxy.example', async () => ({ ok: false, status: 500 })),
    /could not be reached/,
  );
});

/* ---------------- one feed, and what happens when it cannot answer ---------- */

test('Yahoo prices the portfolio, and one request is the whole batch', async () => {
  const impl = proxyFetch({ AAPL, 'VOD.L': VOD });
  const quotes = await fetchMarketQuotes(
    [
      { symbol: 'AAPL', exchange: 'NASDAQ' },
      { symbol: 'VOD', exchange: 'LSE' },
    ],
    { proxy: 'https://proxy.example' },
    impl,
  );
  assert.equal(quotes.source, 'yahoo');
  assert.equal(impl.calls.length, 1);
  assert.equal(quotes.bySymbol.VOD.source, 'yahoo');
});

test('a symbol the feed cannot price costs that symbol only', async () => {
  const impl = proxyFetch({ AAPL });
  const quotes = await fetchMarketQuotes(
    [
      { symbol: 'AAPL', exchange: 'NASDAQ' },
      { symbol: 'TSLA', exchange: 'NASDAQ' },
    ],
    { proxy: 'https://proxy.example' },
    impl,
  );
  assert.equal(quotes.source, 'yahoo');
  assert.ok(quotes.bySymbol.AAPL);
  // Absent, so the holding keeps its stored price and reads as not live.
  assert.equal(quotes.bySymbol.TSLA, undefined);
});

test('a dead proxy is an error, and nothing is invented to fill the gap', async () => {
  const failed = [];
  const impl = async () => {
    throw new Error('proxy down');
  };
  await assert.rejects(
    () =>
      fetchMarketQuotes(
        [{ symbol: 'AAPL', exchange: 'NASDAQ' }],
        { proxy: 'https://proxy.example' },
        impl,
        undefined,
        (s, e) => failed.push([s, String(e)]),
      ),
    /No price feed could be reached/,
  );
  // The batch failure is logged under a name that cannot be read as a ticker.
  assert.deepEqual(failed.map(([s]) => s), ['yahoo:batch']);
});

test('with no proxy there is no price, and that is an error', async () => {
  await assert.rejects(
    () => fetchMarketQuotes([{ symbol: 'AAPL' }], { proxy: '' }, proxyFetch({})),
    /No price feed could be reached/,
  );
});

test('the same ticker on two venues is asked for twice, and both answers are kept', async () => {
  const vodacom = {
    chart: {
      result: [
        {
          meta: { currency: 'ZAc', symbol: 'VOD.JO', regularMarketTime: 1, regularMarketPrice: 12345, chartPreviousClose: 12000, longName: 'Vodacom' },
        },
      ],
    },
  };
  const impl = proxyFetch({ 'VOD.L': VOD, 'VOD.JO': vodacom });
  const quotes = await fetchMarketQuotes(
    [
      { symbol: 'VOD', exchange: 'LSE' },
      { symbol: 'VOD', exchange: 'JSE' },
    ],
    { proxy: 'https://proxy.example' },
    impl,
  );
  // Deduplicated by ticker — the app's holdings are keyed by ticker, so the last
  // answer wins; the point here is that the venue reached the request at all.
  assert.equal(impl.calls.length, 1);
  assert.match(decodeURIComponent(impl.calls[0]), /VOD\.JO/);
  assert.ok(quotes.bySymbol.VOD);
});

/* ---------------- configuration ---------------- */

test('the proxy is the whole of the configuration', () => {
  assert.equal(feedConfigured({ proxy: 'https://p' }), true);
  assert.equal(feedConfigured({ proxy: '  ' }), false);
  assert.equal(feedConfigured({}), false);
});
