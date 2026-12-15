/* Allfold — live instrument quotes.

   The market-data seam, built to the same rules as logic/rates.ts, because it
   has the same two jobs: normalise a provider's answer into one shape, and never
   present an old figure as a current one.

   Three things are deliberate.

   1. THE PROVIDER IS ONE FUNCTION. Everything above this file reads a `Quote`,
      not a response body. Swapping Twelve Data for another feed means writing
      one `fetchQuotes` and one `searchSymbols`, not touching a screen — which is
      the point of the seam, given the provider was chosen on the understanding
      it can be replaced.

   2. THE PROVIDER ANSWERS IN ITS OWN CURRENCY, AND WE KEEP IT. A US stock quotes
      in USD even though the user thinks in GBP. The quote carries `currency`, and
      conversion happens once, in finance.ts, through the same rate table every
      other figure uses. Converting here would need a rate table this module does
      not have and would hide the currency from the caller.

   3. A MISSING QUOTE IS NOT A ZERO. If the feed is down, or a symbol is not
      covered, the stored price stands in and the quote is reported as absent —
      never as a price of nothing, which would silently wipe a position off the
      portfolio total. This mirrors the seed-rate rule in rates.ts.

   Delayed, not live. Twelve Data's free tier is delayed and rate-limited, so a
   quote always carries when the provider last moved it and the UI is expected to
   say so. Calling a delayed figure "live" is the exact mistake rates.ts exists
   to prevent, and it is not repeated here. */

import type { CurrencyCode, HoldingType, Instrument } from '../types.ts';
import { fetchYahooQuotes, type QuoteTarget } from './yahooQuotes.ts';
import { venueOf } from './exchanges.ts';

/** A price for one symbol, as the provider reported it. */
export interface Quote {
  symbol: string;
  /** The provider's name for the instrument, used to keep the holding's label
      current rather than frozen at the moment it was added. */
  name: string;
  /** Price per unit, in `currency` — the instrument's own currency. */
  price: number;
  /** Previous close, in `currency`. Absent when the provider omits it. */
  previousClose?: number;
  /** The currency the price is quoted in. Not the user's currency. */
  currency: CurrencyCode;
  /** When the provider's price was set, epoch ms. */
  at: number;
  /** Which feed this came from, shown so a price can be traced. */
  source: string;
  /** True when the provider says the market is open, so the UI can say whether
      the figure is still moving. */
  marketOpen?: boolean;
}

/** A bag of quotes, keyed by symbol, with one timestamp for the batch. */
export interface Quotes {
  bySymbol: Record<string, Quote>;
  /** When this batch was fetched, epoch ms. */
  fetchedAt: number;
  source: string;
}

/** Whether two batches carry the same figures.

    The Yahoo feed is polled every second, and a poll that returns the same price
    is the common case. Storing that answer as a new object would rebuild the
    whole dataset (`withContext` derives from it) and re-render every screen once
    a second for a number that did not change — the app visibly busy while
    nothing moves. So a batch is compared, and an unchanged one is dropped.

    The batch timestamp is deliberately not compared: it always differs, and it is
    not a figure. */
export function sameQuotes(a: Quotes | null, b: Quotes | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.source !== b.source) return false;
  const ka = Object.keys(a.bySymbol);
  const kb = Object.keys(b.bySymbol);
  if (ka.length !== kb.length) return false;
  for (const key of ka) {
    const x = a.bySymbol[key];
    const y = b.bySymbol[key];
    if (!y) return false;
    if (x.price !== y.price || x.at !== y.at || x.currency !== y.currency || x.name !== y.name) return false;
  }
  return true;
}

/** How long a quote is treated as current before it wants refreshing.

    Short, unlike the rate TTL, because this is genuinely intraday: a minute is
    the finest the free tier offers and the point of the feature is watching a
    price move. Five minutes keeps the screen honest without hammering a
    rate-limited feed. */
export const QUOTES_TTL_MS = 5 * 60 * 1000; // 5 minutes

/** How long a *Yahoo* quote is treated as current.

    Yahoo is the one feed close enough to intraday for a second to mean
    something — it returns the exchange's own last trade, where Twelve Data's
    free tier is delayed by a varying number of minutes. So a Yahoo batch is
    polled once a second and a Twelve Data batch keeps the five-minute TTL,
    where polling faster would only spend a rate-limited quota on figures that
    have not moved.

    One request per poll, not one per symbol: the proxy takes the whole batch in
    a single call, so a second's cadence is one request a second. */
export const QUOTES_LIVE_TTL_MS = 1000;

/** How often the tracker may poll, per feed. The timer ticks at this and the
    TTL decides whether the tick does anything, so a slower feed costs nothing
    but a no-op. */
export const QUOTES_POLL_MS = QUOTES_LIVE_TTL_MS;

/** Whether a batch came from the near-real-time feed. A Yahoo answer is the
    exchange's own last trade, so a second of age is worth acting on; Twelve
    Data's free tier is delayed by minutes, so the same age is not. */
export function quotesLive(quotes: Quotes | null): boolean {
  return !!quotes?.source?.includes('yahoo');
}

/** The one sentence every screen uses to say a quote is not tick-by-tick.

    Twelve Data's free tier is delayed and the delay varies by exchange, so the
    app never shows a price without this caveat beside it. It lives here, next to
    the provider choice that causes it, so the Invest tab, a holding and Settings
    cannot drift into three different ways of saying the same thing. */
export const DELAY_NOTE = 'Free feeds are delayed, not tick-by-tick.';

/** The default provider. Chosen over the alternatives because it is the only one
    that returns a usable answer to a browser without a proxy: Yahoo has no CORS
    header at all, and Stooq's plain-quote endpoint no longer resolves. Twelve
    Data sends `access-control-allow-origin: *`, so a PWA can call it directly.
    It is keyed and delayed on the free tier; both are surfaced in the UI. */
export const QUOTES_ENDPOINT = 'https://api.twelvedata.com';

/** The age at which a quote is worth refreshing. A quote with no timestamp is
    always stale, exactly as a seed rate is. */
export function isQuoteStale(
  quotes: Quotes | null,
  now: number = Date.now(),
  ttlMs: number = QUOTES_TTL_MS,
): boolean {
  if (!quotes || !quotes.fetchedAt) return true;
  return now - quotes.fetchedAt > ttlMs;
}

/** How old a quote is, in words, for the UI.

    The age that matters is the age of the **price**, not of the request that
    carried it. The proxy answers a batch from a one-minute cache, so a batch the
    app fetched a second ago can hold a price a minute old — and calling that
    "just now" is how a screen looks frozen while the app is polling perfectly.
    Yahoo stamps each quote with the exchange's own time, so the newest stamp is
    what is shown; a feed that stamps nothing falls back to the fetch time. */
export function quoteAgeLabel(quotes: Quotes | null, now: number = Date.now()): string {
  if (!quotes || !quotes.fetchedAt) return 'not connected';
  const stamps = Object.values(quotes.bySymbol)
    .map((q) => q.at)
    .filter((at) => typeof at === 'number' && at > 0 && at <= now);
  const at = stamps.length > 0 ? Math.max(...stamps) : quotes.fetchedAt;
  const secs = Math.max(0, Math.round((now - at) / 1000));
  // Seconds matter here: the proxy caches a batch for a minute, so a figure
  // that has not moved is 10-60 seconds old, and "just now" would hide exactly
  // the thing the user is asking about.
  if (secs < 5) return 'just now';
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** Whether the tracker should fetch again now.

    A batch younger than the TTL is still current, so re-polling it would spend a
    rate-limited free tier's quota on figures already on screen. This is the
    policy the background timer asks on every tick, pulled out of the effect so
    it can be pinned by a test rather than only observed. */
export function wantsRefresh(quotes: Quotes | null, now: number = Date.now()): boolean {
  if (!quotes) return true;
  // A live feed is paced by the poller itself — the tick is the throttle, so
  // every tick that finds a Yahoo batch asks for the next one. Comparing its
  // age instead would spend the gap between "a second old" and "the tick after
  // the one that could not see it" doing nothing, and the cadence drifted to
  // two seconds.
  if (quotesLive(quotes)) return true;
  return isQuoteStale(quotes, now);
}

/** The price to use for a holding: the live quote when there is one, otherwise
    the price stored on the holding.

    Returned as a small record rather than a bare number so the caller can say
    where the figure came from. A bare number would let a screen present a
    stored price as if it were a quote — the one thing this seam exists to
    prevent. */
export interface Priced {
  /** Price per unit in the holding's currency. */
  price: number;
  /** True when this came from the feed rather than from storage. */
  live: boolean;
  /** The provider's previous close, when it gave one. */
  previousClose?: number;
  /** When the provider set the price, when known. */
  at?: number;
  /** True when the provider reported the market open. */
  marketOpen?: boolean;
}

/** Resolve one holding's price. `holdingPrice` is the stored fallback; `symbol`
    and `currency` are the holding's. */
export function priceOf(
  quotes: Quotes | null,
  symbol: string,
  holdingPrice: number,
): Priced {
  const q = quotes?.bySymbol[symbol];
  // A quote of zero is treated as absent: a provider that returns 0 for an
  // unknown symbol would otherwise value the position at nothing.
  if (!q || !(q.price > 0)) return { price: holdingPrice, live: false };
  return {
    price: q.price,
    live: true,
    previousClose: q.previousClose,
    at: q.at,
    marketOpen: q.marketOpen,
  };
}

/** The day's change, in the price's own currency, when the provider gave a
    previous close. Undefined when it did not, so the UI can omit the line
    rather than invent a zero. */
export function dayChange(p: Priced): number | undefined {
  if (!p.live || p.previousClose === undefined) return undefined;
  return p.price - p.previousClose;
}

/** The day's change as a percentage, or undefined without a previous close. */
export function dayChangePct(p: Priced): number | undefined {
  const change = dayChange(p);
  if (change === undefined || !p.previousClose) return undefined;
  return (change / p.previousClose) * 100;
}

/* ---------------- provider: Twelve Data ---------------- */

/** Twelve Data's quote response, as far as we rely on it. Everything is a
    string, including the numbers, which is why parsing is explicit. */
interface TdQuote {
  symbol?: string;
  name?: string;
  currency?: string;
  exchange?: string;
  datetime?: string;
  timestamp?: number;
  last_quote_at?: number;
  close?: string;
  previous_close?: string;
  percent_change?: string;
  is_market_open?: boolean;
  status?: string;
  code?: number;
  message?: string;
}

/** Parse a Twelve Data quote response for one symbol. Pure, so it is tested
    against a real captured body without a network.

    Throws on an error body rather than returning a partial quote: a 401 or a
    rate-limit message would otherwise be read as "no price", which is
    indistinguishable from a symbol the provider does not cover. */
export function parseQuoteResponse(json: unknown, symbol: string, now: number = Date.now()): Quote {
  const d = json as TdQuote;
  if (!d || d.status === 'error' || d.code) {
    throw new Error(d?.message ? stripKey(d.message) : 'The price service returned an error.');
  }
  const price = num(d.close);
  if (price === undefined || price <= 0) {
    throw new Error(`No price for ${symbol}.`, {
      cause: `quotes: ${symbol} close=${String(d.close)} previous_close=${String(d.previous_close)}`,
    });
  }
  const previousClose = num(d.previous_close);
  // Prefer the provider's own quote time: it is when the price was set, which is
  // more honest than when we downloaded it.
  const at = (d.last_quote_at ? d.last_quote_at * 1000 : undefined)
    ?? (d.timestamp ? d.timestamp * 1000 : undefined)
    ?? now;
  return {
    symbol: d.symbol || symbol,
    name: d.name || symbol,
    price,
    previousClose: previousClose && previousClose > 0 ? previousClose : undefined,
    currency: d.currency || 'USD',
    at,
    source: 'twelvedata',
    marketOpen: d.is_market_open,
  };
}

/** Twelve Data's symbol-search response. */
interface TdSearch {
  data?: {
    symbol?: string;
    instrument_name?: string;
    exchange?: string;
    instrument_type?: string;
    currency?: string;
  }[];
  status?: string;
  code?: number;
  message?: string;
}

/** Map the provider's instrument types onto the app's holding types.

    Anything unrecognised becomes a Stock rather than being dropped: a user
    searching for a real instrument should find it, and a slightly wrong label
    is better than an empty list. */
export function typeFor(instrumentType: string | undefined): HoldingType {
  // Punctuation is stripped first: the provider writes "Exchange-Traded Fund",
  // and a hyphen would otherwise slip past the "exchange traded" check and fall
  // through to Fund.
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

/** Parse a Twelve Data symbol-search response into the app's Instrument shape. */
export function parseSearchResponse(json: unknown): Instrument[] {
  const d = json as TdSearch;
  if (!d || d.status === 'error' || !Array.isArray(d.data)) {
    // An empty result is not an error: "nothing matched" is a valid answer.
    if (d?.status === 'error') throw new Error(d.message ? stripKey(d.message) : 'The symbol search failed.');
    return [];
  }
  const seen = new Set<string>();
  const out: Instrument[] = [];
  for (const row of d.data) {
    const symbol = (row.symbol || '').trim().toUpperCase();
    const name = (row.instrument_name || '').trim();
    if (!symbol || !name) continue;
    // Only the three venues the app covers are offered, and under one spelling
    // each (XETRA arrives from the provider; the app stores XETR). A listing on
    // another exchange is not shown at all: its quote is not one the app can be
    // relied on to fetch, and a row that cannot be priced is worse than no row.
    const venue = venueOf(row.exchange);
    if (!venue) continue;
    // The same symbol is listed on several exchanges. Keyed on symbol+venue so a
    // genuinely different listing survives, but a duplicate does not pad the list.
    const key = `${symbol}:${venue}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      symbol,
      name,
      type: typeFor(row.instrument_type),
      currency: (row.currency || 'USD').toUpperCase(),
      exchange: venue,
    });
  }
  return out;
}

/** The provider's error text mentions the key and a signup link. Trimmed to the
    first sentence so the UI shows a reason, not an advert. */
function stripKey(message: string): string {
  const first = message.split('. ')[0];
  return first.replace(/\*\*/g, '').trim();
}

/** A number from the provider's string field, or undefined. The provider sends
    numbers as strings, and "" must not become 0. */
function num(v: string | undefined): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** Fetch one quote. The network call is injected so this is testable without
    one, and so a caller can supply a different provider. */
export async function fetchQuote(
  symbol: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = QUOTES_ENDPOINT,
): Promise<Quote> {
  const url = `${endpoint}/quote?symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('The price service could not be reached.', { cause: `quotes: HTTP ${res.status}` });
  return parseQuoteResponse(await res.json(), symbol);
}

/** Fetch the closing price for one symbol on one date.

    Used by the trade form to pre-fill the price for a back-dated trade: a trade
    recorded today at a price from three weeks ago is wrong, and typing the price
    from memory is worse. Twelve Data's free tier serves this from `/eod`, which
    takes an explicit date and returns that session's close.

    Returns undefined rather than throwing when the date has no session — a
    weekend, a holiday, or a symbol the free tier does not cover — because the
    caller's job is to leave the field as the user had it, not to show an error
    for a day the market was shut. */
export async function fetchPriceOn(
  symbol: string,
  date: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = QUOTES_ENDPOINT,
): Promise<number | undefined> {
  if (!symbol || !date) return undefined;
  const url =
    `${endpoint}/eod?symbol=${encodeURIComponent(symbol)}` +
    `&date=${encodeURIComponent(date)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url);
  if (!res.ok) return undefined;
  const body = (await res.json()) as { close?: string; status?: string };
  if (body.status === 'error') return undefined;
  return num(body.close);
}

/** Fetch several quotes, one request each.

    Twelve Data's free tier refuses a multi-symbol request, so this is a small
    number of single-symbol calls rather than one batch. A portfolio is a handful
    of symbols, and the calls are issued together, so the cost is one round trip
    in wall-clock terms. A failure on one symbol does not lose the others — the
    holdings it could not price keep their stored price and are marked as not
    live. */
export async function fetchQuotes(
  symbols: string[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = QUOTES_ENDPOINT,
  now: number = Date.now(),
  /** Told which symbols failed and why, one call per symbol. A partial refresh is
      not an error — the rest still price — but the reasons used to be discarded,
      so "why is this holding never live" had no answer anywhere. */
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
): Promise<Quotes> {
  const unique = [...new Set(symbols.filter(Boolean))];
  const results = await Promise.all(
    unique.map(async (s) => {
      try {
        return await fetchQuote(s, apiKey, fetchImpl, endpoint);
      } catch (e) {
        // One bad symbol is not a failed refresh. The holding keeps its stored
        // price, and the UI shows it as not live rather than blank.
        onSymbolFailure(s, e);
        return null;
      }
    }),
  );
  const bySymbol: Record<string, Quote> = {};
  for (const q of results) if (q) bySymbol[q.symbol] = q;
  if (Object.keys(bySymbol).length === 0) {
    throw new Error('The price service returned no prices.', {
      cause: `quotes: none of ${symbols.length} symbols priced (${symbols.slice(0, 8).join(',')})`,
    });
  }
  return { bySymbol, fetchedAt: now, source: 'twelvedata' };
}

/** The feeds, in the order they are tried. Yahoo through the app's own proxy is
    the primary — it is the exchange's own last trade, and it covers the LSE,
    NASDAQ and XETRA — and Twelve Data is the backup for whatever it does not
    price: a symbol it does not know, or the proxy being down.

    Either can be absent. No proxy means Twelve Data alone (the old behaviour, and
    what a user who has not deployed one gets). No key means Yahoo alone. Both
    absent is no feed at all, which the caller already treats as "prices are the
    ones you entered". */
export interface MarketSources {
  /** The user's Yahoo proxy — a Cloudflare Worker; see workers/yahoo-quotes/. */
  proxy?: string;
  /** The Twelve Data key. */
  apiKey?: string;
  /** Which feed the user asked for. `auto` (the default) is Yahoo first with
      Twelve Data filling in whatever it cannot price; `yahoo` and `twelvedata`
      pin one feed and refuse to fall back, which is what the Settings choice
      promises. */
  feed?: MarketFeed;
}

/** The quotes proxy this build talks to.

    A Cloudflare Worker in the project owner's account that fetches Yahoo's chart
    JSON and adds the CORS header a browser needs (see
    `app/workers/yahoo-quotes/`). It is baked in rather than asked for: price
    tracking is always on, so the app must arrive able to price, not with a
    settings field waiting to be filled in. Nothing secret is in here — the
    address is a public endpoint, and the worker holds no key. */
export const DEFAULT_MARKET_PROXY = 'https://allfold-yahoo-quotes.solomonodonkor79.workers.dev';

/** A pasted address reduced to the origin the app appends its own paths to.

    The app calls `<proxy>?symbols=…` and `<proxy>/logo?symbol=…`, so anything
    after the host is a mistake that breaks both — and the likeliest mistake is
    pasting the address the README told the user to *check*, `/health` (or a typo
    of it). Keeping the origin makes either paste work. */
export function normaliseProxy(input: string | undefined): string {
  const raw = (input ?? '').trim();
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const origin = /^(https?:\/\/[^/?#]+)/i.exec(withScheme);
  return origin ? origin[1] : '';
}

/** The user's feed choice, as Settings offers it. */
export type MarketFeed = 'auto' | 'yahoo' | 'twelvedata';

/** The choice, in the order Settings shows it. */
export const MARKET_FEEDS: MarketFeed[] = ['auto', 'yahoo', 'twelvedata'];

/** Whether any feed the choice allows is configured. */
export function feedConfigured(sources: MarketSources): boolean {
  const feed = sources.feed ?? 'auto';
  const proxy = (sources.proxy ?? '').trim();
  const apiKey = (sources.apiKey ?? '').trim();
  return (feed !== 'twelvedata' && proxy !== '') || (feed !== 'yahoo' && apiKey !== '');
}

/** Fetch a portfolio's prices from the best available feed, falling back per
    symbol rather than per batch: one ticker Yahoo does not cover must not cost
    the other twelve their quote. */
export async function fetchMarketQuotes(
  targets: QuoteTarget[],
  sources: MarketSources,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
): Promise<Quotes> {
  const wanted: QuoteTarget[] = [];
  const seen = new Set<string>();
  for (const t of targets) {
    const symbol = t.symbol.trim().toUpperCase();
    if (!symbol) continue;
    // Deduplicated by ticker *and* venue: BP is BP on the LSE and BP on the NYSE,
    // and asking for one would price the other. The batch is still keyed by
    // ticker alone (`Quotes.bySymbol`), which is the known limit noted in
    // AGENTS.md — a portfolio holding both listings resolves to one of them.
    // The currency is part of the identity too: a coin is quoted as a pair
    // (`BTC-GBP`), so dropping it here asked for `BTC-USD` and priced Bitcoin in
    // dollars while the holding said pounds.
    const key = `${symbol}:${(t.exchange ?? '').toUpperCase()}:${(t.currency ?? '').toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    wanted.push({ symbol, exchange: t.exchange, currency: t.currency });
  }
  if (wanted.length === 0) throw new Error('There is nothing to price.');

  const bySymbol: Record<string, Quote> = {};
  const used = new Set<string>();
  const proxy = (sources.proxy ?? '').trim();
  const apiKey = (sources.apiKey ?? '').trim();
  const feed = sources.feed ?? 'auto';

  /* Yahoo runs whenever the proxy is there — the proxy is built in, so that is
     always. The one exception is a user who explicitly chose Twelve Data *and*
     gave it a key: then their choice is honoured. A stored "twelvedata" with no
     key is not a choice, it is a dead end, and honouring it left the portfolio
     with no prices at all and the movers list frozen on the gain since purchase. */
  const preferTwelve = feed === 'twelvedata' && Boolean(apiKey);
  if (proxy && !preferTwelve) {
    try {
      const yahoo = await fetchYahooQuotes(wanted, proxy, fetchImpl, onSymbolFailure, now);
      for (const [sym, q] of Object.entries(yahoo.bySymbol)) bySymbol[sym] = q;
      if (Object.keys(yahoo.bySymbol).length > 0) used.add('yahoo');
    } catch (e) {
      // The whole proxy failing is not the end: the backup may still price the
      // portfolio. The reason is kept for the diagnostics log, under a name that
      // cannot be mistaken for a ticker.
      onSymbolFailure('yahoo:batch', e);
    }
  }

  const remaining = wanted.filter((t) => !bySymbol[t.symbol]);
  if (remaining.length > 0 && apiKey && feed !== 'yahoo') {
    try {
      const backup = await fetchQuotes(
        remaining.map((t) => t.symbol),
        apiKey,
        fetchImpl,
        undefined,
        now,
        onSymbolFailure,
      );
      for (const [sym, q] of Object.entries(backup.bySymbol)) bySymbol[sym] = q;
      if (Object.keys(backup.bySymbol).length > 0) used.add('twelvedata');
    } catch (e) {
      onSymbolFailure('twelvedata:batch', e);
    }
  }

  if (Object.keys(bySymbol).length === 0) {
    throw new Error('No price feed could be reached.', {
      cause: `quotes: ${wanted.length} symbols, feed=${feed} proxy=${proxy ? 'yes' : 'no'} key=${apiKey ? 'yes' : 'no'}`,
    });
  }
  return { bySymbol, fetchedAt: now, source: [...used].join('+') };
}

/** Search the provider's catalogue. */
export async function searchSymbols(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = QUOTES_ENDPOINT,
): Promise<Instrument[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `${endpoint}/symbol_search?symbol=${encodeURIComponent(q)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('The symbol search could not be reached.', { cause: `search: HTTP ${res.status}` });
  return parseSearchResponse(await res.json());
}

/** Where fetched quotes are kept between launches. An interface, like
    RatesCache, because the web build and a device differ in where bytes live. */
export interface QuotesCache {
  load(): Promise<Quotes | null>;
  save(quotes: Quotes): Promise<void>;
}

/** An in-memory cache, for tests and for a first run before storage is wired. */
export function memoryCache(initial: Quotes | null = null): QuotesCache {
  let held = initial;
  return {
    load: async () => held,
    save: async (quotes) => {
      held = quotes;
    },
  };
}
