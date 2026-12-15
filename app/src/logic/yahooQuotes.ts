/* Allfold — the Yahoo Finance feed, through the app's own proxy.

   Why a proxy at all: Yahoo sends no `access-control-allow-origin` header, so a
   browser (and therefore the PWA, and the same code on a phone) cannot read its
   answer. `workers/yahoo-quotes/` is a Cloudflare Worker — free tier — that
   fetches the same JSON and adds the header. It parses nothing: it hands back
   Yahoo's own body, so the one parser is here, tested against captured payloads,
   and the worker cannot drift from it.

   Yahoo is the feed: prices, history, search and dividends all come from it
   through this worker. It is not delayed the way the free tiers are — its figure
   is the exchange's own last trade — but it is still a poll, not a stream, so
   `DELAY_NOTE` still applies.

   Three things this file has to get right, and each is a way a portfolio is
   silently misvalued:

   1. LONDON QUOTES IN PENCE. Yahoo answers `VOD.L` with `currency: "GBp"` and
      `regularMarketPrice: 108.45` — 108.45 pence, not £108.45. Taking that as
      pounds makes the holding worth a hundred times too much. A lowercase final
      letter means the figure is in minor units (`GBp`, `ZAc`, `ILA`), so it is
      divided by 100 and reported in the major currency.
   2. A TICKER IS NOT AN INSTRUMENT. `VOD` is Vodafone on the LSE and Vodacom on
      the JSE; Yahoo separates them by a suffix (`VOD.L`, `VOD.JO`). The holding's
      exchange decides the suffix — that is what `Holding.exchange` is for.
   3. AN UNKNOWN SYMBOL IS AN ERROR, NOT A ZERO. Yahoo answers with
      `chart.error`; that becomes a thrown error so the holding keeps its stored
      price and is reported as not live, exactly as in quotes.ts. */

import type { CurrencyCode, HoldingType, Instrument } from '../types.ts';
import type { Quote, Quotes } from './quotes.ts';
import { venueCurrency, venueOf } from './exchanges.ts';

/** Which holding to price: the ticker, and where it trades. */
export interface QuoteTarget {
  symbol: string;
  exchange?: string;
  /** The currency the holding is priced in. A coin is quoted as a pair
      (`BTC-GBP`), so this is part of the ticker rather than decoration. */
  currency?: string;
}

/** Yahoo's suffix for each venue. The three the app records — `NASDAQ`, `LSE`,
    `XETR` (`logic/exchanges.ts`) — are the ones a new holding can carry; the
    rest are tolerated because a holding recorded earlier may name a venue in
    the provider's spelling, and a missing suffix would price the wrong listing
    rather than fail. `XETR` and `XETRA` are the same exchange. */
const SUFFIX: Record<string, string> = {
  LSE: '.L',
  LON: '.L',
  LONDON: '.L',
  XETR: '.DE',
  XETRA: '.DE',
  GER: '.DE',
  FRANKFURT: '.F',
  FRA: '.F',
  NASDAQ: '',
  NMS: '',
  NGM: '',
  NCM: '',
  NYSE: '',
  NYQ: '',
  AMS: '.AS',
  AMSTERDAM: '.AS',
  PAR: '.PA',
  PARIS: '.PA',
  MIL: '.MI',
  MILAN: '.MI',
  MCE: '.MC',
  MADRID: '.MC',
  STO: '.ST',
  OSL: '.OL',
  CPH: '.CO',
  HEL: '.HE',
  TSX: '.TO',
  TORONTO: '.TO',
  HKG: '.HK',
  HKEX: '.HK',
  TYO: '.T',
  JPX: '.T',
  ASX: '.AX',
  JSE: '.JO',
  SAO: '.SA',
};

/** The Yahoo ticker for a holding.

    A symbol that already carries a suffix is left alone — a hand-entered
    `VOD.L` knows more than the exchange field does — and so is one the app has no
    suffix for, because guessing would price a different company. */
/** Venues that quote a pair rather than a listing. A coin is written as
    `BTC-GBP`, and a bare `BTC` is a **different instrument** — a fund whose price
    has nothing to do with Bitcoin, which is what every crypto holding used to be
    priced from: its chart ran from £29 to £21 while Bitcoin sat at £35,000. */
const CRYPTO_VENUE = new Set(['COINBASE', 'BINANCE', 'KRAKEN', 'BITSTAMP', 'CRYPTO.COM', 'CRYPTO']);

/** Whether a venue trades coins. A coin has no company mark, so the logo host is
    not asked for one — it answers 404 and the monogram is the honest picture. */
export function isCryptoVenue(exchange?: string): boolean {
  return CRYPTO_VENUE.has((exchange ?? '').trim().toUpperCase());
}

export function yahooSymbol(symbol: string, exchange?: string, currency?: string): string {
  const s = symbol.trim().toUpperCase();
  if (!s) return '';
  if (s.includes('.')) return s;
  const venue = (exchange ?? '').trim().toUpperCase();
  if (CRYPTO_VENUE.has(venue)) {
    // Already a pair (`BTC-GBP`) is left alone; the holding's own currency is
    // the pair's other side, so a GBP coin is asked for as `BTC-GBP`.
    return s.includes('-') ? s : `${s}-${(currency ?? 'USD').trim().toUpperCase()}`;
  }
  const suffix = SUFFIX[venue];
  return suffix ? `${s}${suffix}` : s;
}

/** The major currency behind a Yahoo quote currency, and what to divide by.

    `GBp` is pence, `ZAc` cents, `ILA` agorot: Yahoo writes a minor unit with a
    lowercase final letter. Three of them have a major currency that is not just
    the upper-case form, so they are named; anything else follows the rule. */
export function yahooCurrency(code: string | undefined): { currency: CurrencyCode; divisor: number } {
  const raw = (code ?? '').trim();
  if (!raw) return { currency: 'USD', divisor: 1 };
  // Three minor units are written in capitals and are not the major currency
  // with a letter lowered, so they are named.
  if (raw === 'GBX') return { currency: 'GBP', divisor: 100 };
  if (raw === 'ILA') return { currency: 'ILS', divisor: 100 };
  if (raw === 'ZAc' || raw === 'ZAC') return { currency: 'ZAR', divisor: 100 };
  const last = raw[raw.length - 1];
  if (last && last === last.toLowerCase() && last !== last.toUpperCase()) {
    // `GBp` is GBP with its last letter lowered: 108.45 means 108.45 pence.
    return { currency: raw.toUpperCase() as CurrencyCode, divisor: 100 };
  }
  return { currency: raw.toUpperCase() as CurrencyCode, divisor: 1 };
}

/** Yahoo's chart response, as far as it is relied on. */
interface YahooChart {
  chart?: {
    result?: {
      meta?: {
        currency?: string;
        symbol?: string;
        exchangeName?: string;
        fullExchangeName?: string;
        instrumentType?: string;
        regularMarketTime?: number;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        longName?: string;
        shortName?: string;
        marketState?: string;
      };
    }[];
    error?: { code?: string; description?: string } | null;
  };
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** Pence to pounds. Rounded to six places because dividing a binary float by 100
    leaves noise (`578.8 / 100` is `5.788000000000001`) that would travel into
    every converted total on the portfolio screen. */
function major(value: number, divisor: number): number {
  if (divisor === 1) return value;
  return Math.round((value / divisor) * 1e6) / 1e6;
}

/** Parse one Yahoo chart body into the app's quote shape. Pure, so it is tested
    against captured payloads from all three venues.

    Throws when Yahoo reports an error or sends no price: an unknown or delisted
    symbol must not read as "worth nothing". */
export function parseYahooChart(json: unknown, symbol: string, now: number = Date.now()): Quote {
  const body = json as YahooChart;
  const result = body?.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta) {
    const why = body?.chart?.error?.description;
    throw new Error(why ? `No price for ${symbol}: ${why}.` : `No price for ${symbol}.`, {
      cause: `yahoo: ${JSON.stringify(body?.chart?.error ?? null)}`,
    });
  }
  const price = num(meta.regularMarketPrice);
  if (price === undefined || price <= 0) {
    throw new Error(`No price for ${symbol}.`, {
      cause: `yahoo: ${symbol} regularMarketPrice=${String(meta.regularMarketPrice)}`,
    });
  }
  const { currency, divisor } = yahooCurrency(meta.currency);
  const prev = num(meta.chartPreviousClose) ?? num(meta.previousClose);
  const at = num(meta.regularMarketTime);
  return {
    symbol: (meta.symbol || symbol).toUpperCase(),
    name: (meta.longName || meta.shortName || symbol).trim() || symbol,
    price: major(price, divisor),
    previousClose: prev !== undefined && prev > 0 ? major(prev, divisor) : undefined,
    currency,
    at: at !== undefined ? at * 1000 : now,
    source: 'yahoo',
    marketOpen: meta.marketState === 'REGULAR',
  };
}

/** What the worker answers: Yahoo's own body per symbol, keyed by the Yahoo
    ticker that was asked for. The worker does not parse it. */
interface ProxyBody {
  results?: Record<string, unknown>;
  errors?: Record<string, string>;
}

/** Fetch a batch through the proxy.

    One request for the whole portfolio: the worker fans out to Yahoo, and the
    app parses each answer here. A symbol that fails keeps its stored price and is
    reported through `onSymbolFailure`, so one unpriced ticker costs one row. */
export async function fetchYahooQuotes(
  targets: QuoteTarget[],
  proxy: string,
  fetchImpl: typeof fetch = fetch,
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
  now: number = Date.now(),
): Promise<Quotes> {
  const wanted = [
    ...new Set(targets.map((t) => yahooSymbol(t.symbol, t.exchange, t.currency)).filter(Boolean)),
  ];
  if (wanted.length === 0) throw new Error('There is nothing to price.');
  const base = proxy.replace(/\/+$/, '');
  const url = `${base}/?symbols=${encodeURIComponent(wanted.join(','))}`;
  const res = await fetchImpl(url);
  if (!res.ok) {
    throw new Error('The price proxy could not be reached.', {
      cause: `yahoo: HTTP ${res.status} from ${base}`,
    });
  }
  const body = (await res.json()) as ProxyBody;
  const results = body?.results ?? {};
  const bySymbol: Record<string, Quote> = {};
  for (const [asked, payload] of Object.entries(results)) {
    try {
      const q = parseYahooChart(payload, asked, now);
      bySymbol[q.symbol] = q;
      // The holding is keyed by its own ticker, which may carry no suffix.
      const original = targets.find((t) => yahooSymbol(t.symbol, t.exchange, t.currency) === asked)?.symbol;
      if (original && original.toUpperCase() !== q.symbol) bySymbol[original.toUpperCase()] = q;
    } catch (e) {
      onSymbolFailure(asked, e);
    }
  }
  for (const [asked, why] of Object.entries(body?.errors ?? {})) {
    onSymbolFailure(asked, new Error(why || `No price for ${asked}.`));
  }
  if (Object.keys(bySymbol).length === 0) {
    throw new Error('The price proxy returned no prices.', {
      cause: `yahoo: none of ${wanted.length} symbols priced (${wanted.slice(0, 8).join(',')})`,
    });
  }
  return { bySymbol, fetchedAt: now, source: 'yahoo' };
}

/** Map a provider's instrument type onto the app's holding types.

    Anything unrecognised becomes a Stock rather than being dropped: a user
    searching for a real instrument should find it, and a slightly wrong label is
    better than an empty list. Punctuation is stripped first, because a provider
    writes "Exchange-Traded Fund" and a hyphen would otherwise slip past the
    "exchange traded" check and fall through to Fund. */
export function typeFor(instrumentType: string | undefined): HoldingType {
  const t = (instrumentType || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  // Most specific first: a "Money Market Fund" is a money market before it is a
  // fund, and an "ETF" before either.
  if (t.includes('etf') || t.includes('exchange traded')) return 'ETF';
  if (t.includes('money market')) return 'Money market';
  if (t.includes('crypto') || t.includes('digital')) return 'Crypto';
  if (t.includes('commodit')) return 'Commodity';
  if (t.includes('bond')) return 'Money market';
  if (t.includes('fund') || t.includes('mutual')) return 'Fund';
  return 'Stock';
}

/** Yahoo's search body, as far as we rely on it. */
interface YSearchRow {
  symbol?: string;
  shortname?: string;
  longname?: string;
  exchange?: string;
  quoteType?: string;
  typeDisp?: string;
}

/** Yahoo's search answer → the app's instruments.

    Only the three venues the app covers are offered, under one spelling each,
    and a listing anywhere else is dropped rather than shown: a row the app
    cannot price is worse than no row. The same symbol is listed on several
    exchanges, so the key is symbol + venue and a duplicate does not pad the list.

    The currency comes from the venue (`venueCurrency`): the search body carries
    none, and defaulting every result to dollars would value a London holding
    against the wrong ledger. */
export function parseYahooSearch(json: unknown): Instrument[] {
  const rows = (json as { body?: { quotes?: YSearchRow[] } })?.body?.quotes;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const out: Instrument[] = [];
  for (const row of rows) {
    const symbol = (row.symbol || '').trim().toUpperCase();
    const name = (row.longname || row.shortname || '').trim();
    if (!symbol || !name) continue;
    const venue = venueOf(row.exchange);
    const currency = venueCurrency(row.exchange);
    if (!venue || !currency) continue;
    const key = `${symbol}:${venue}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      symbol,
      name,
      type: typeFor(row.typeDisp || row.quoteType),
      currency,
      exchange: venue,
    });
  }
  return out;
}

/** Yahoo's dividend events for one symbol, from a chart body.

    The chart endpoint answers `events.dividends` keyed by epoch seconds when it
    is asked for them, which is the whole of what the app shows: the ex-date and
    the amount per share. There is still no payment date — the feed does not carry
    one — so `DIVIDEND_NOTE` still stands. */
export function parseYahooDividends(chart: unknown, currency: CurrencyCode): { exDate: string; amount: number; currency: CurrencyCode }[] {
  const events = (chart as { chart?: { result?: { events?: { dividends?: Record<string, { amount?: number; date?: number }> } }[] } })
    ?.chart?.result?.[0]?.events?.dividends;
  if (!events || typeof events !== 'object') return [];
  const out: { exDate: string; amount: number; currency: CurrencyCode }[] = [];
  for (const row of Object.values(events)) {
    const at = row?.date;
    const amount = row?.amount;
    if (typeof at !== 'number' || typeof amount !== 'number' || !(amount > 0)) continue;
    const exDate = new Date(at * 1000).toISOString().slice(0, 10);
    out.push({ exDate, amount, currency });
  }
  return out.sort((a, b) => (a.exDate < b.exDate ? -1 : a.exDate > b.exDate ? 1 : 0));
}
