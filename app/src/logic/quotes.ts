/* Allfold — live instrument quotes.

   The market-data seam, built to the same rules as logic/rates.ts, because it
   has the same two jobs: normalise a provider's answer into one shape, and never
   present an old figure as a current one.

   Three things are deliberate.

   1. THE PROVIDER IS ONE FUNCTION. Everything above this file reads a `Quote`,
      not a response body. Swapping Yahoo for another feed means writing one
      `fetchMarketQuotes` and one `searchSymbols`, not touching a screen — which
      is the point of the seam.

   2. THE PROVIDER ANSWERS IN ITS OWN CURRENCY, AND WE KEEP IT. A US stock quotes
      in USD even though the user thinks in GBP. The quote carries `currency`, and
      conversion happens once, in finance.ts, through the same rate table every
      other figure uses. Converting here would need a rate table this module does
      not have and would hide the currency from the caller.

   3. A MISSING QUOTE IS NOT A ZERO. If the feed is down, or a symbol is not
      covered, the stored price stands in and the quote is reported as absent —
      never as a price of nothing, which would silently wipe a position off the
      portfolio total. This mirrors the seed-rate rule in rates.ts.

   Polled, not live. A quote carries when the provider last moved it, and the UI
   says the figure is a poll rather than a stream. Calling it "live" is the exact
   mistake rates.ts exists to prevent, and it is not repeated here. */

import type { CurrencyCode, Instrument } from '../types.ts';
import { fetchYahooQuotes, parseYahooSearch, type QuoteTarget } from './yahooQuotes.ts';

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

    A second, because the feed is the exchange's own last trade and the point of
    the feature is watching a price move. One request per poll, not one per
    symbol: the proxy takes the whole batch in a single call, so a second's
    cadence is one request a second. */
export const QUOTES_TTL_MS = 1000;
export const QUOTES_LIVE_TTL_MS = 1000;

/** How often the tracker may poll, per feed. The timer ticks at this and the
    TTL decides whether the tick does anything, so a slower feed costs nothing
    but a no-op. */
export const QUOTES_POLL_MS = QUOTES_LIVE_TTL_MS;

/** Whether a batch is worth showing as a moving figure. Every batch is the
    exchange's own last trade, so a second of age is worth acting on. */
export function quotesLive(quotes: Quotes | null): boolean {
  return !!quotes?.source?.includes('yahoo');
}

/** The one sentence every screen uses to say a quote is not tick-by-tick.

    A polled last trade is not a stream, so the app never shows a price without
    this caveat beside it. It lives here, next to the feed that causes it, so the
    Invest tab, a holding and Settings cannot drift into three different ways of
    saying the same thing. */
export const DELAY_NOTE = 'Free feeds are delayed, not tick-by-tick.';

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

/** Where prices come from: Yahoo, through the app's own proxy.

    One feed and one address. The proxy is built in, so the app arrives able to
    price; a build with none set simply keeps the prices the user entered, which
    the screens already say in their own words. */
export interface MarketSources {
  /** The Yahoo proxy — a Cloudflare Worker; see workers/yahoo-quotes/. */
  proxy?: string;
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

/** Whether the app has somewhere to ask for prices. */
export function feedConfigured(sources: MarketSources): boolean {
  return (sources.proxy ?? '').trim() !== '';
}

/** Fetch a portfolio's prices. A symbol Yahoo does not cover costs that symbol
    only: it keeps its stored price and is reported as not live. */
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
  const proxy = (sources.proxy ?? '').trim();
  if (!proxy) {
    throw new Error('No price feed could be reached.', {
      cause: `quotes: ${wanted.length} symbols, no proxy configured`,
    });
  }
  try {
    const yahoo = await fetchYahooQuotes(wanted, proxy, fetchImpl, onSymbolFailure, now);
    for (const [sym, q] of Object.entries(yahoo.bySymbol)) bySymbol[sym] = q;
  } catch (e) {
    onSymbolFailure('yahoo:batch', e);
  }

  if (Object.keys(bySymbol).length === 0) {
    throw new Error('No price feed could be reached.', {
      cause: `quotes: ${wanted.length} symbols, proxy=${proxy}`,
    });
  }
  return { bySymbol, fetchedAt: now, source: 'yahoo' };
}

/** Search the market for an instrument, through the proxy.

    Yahoo's search index is the source: the app carries a small catalogue of its
    own for the common names, and anything else has to be found somewhere. The
    proxy is the only way a browser can read it, and the answer is parsed by the
    one parser in `yahooQuotes.ts`. */
export async function searchSymbols(
  query: string,
  proxy: string = DEFAULT_MARKET_PROXY,
  fetchImpl: typeof fetch = fetch,
): Promise<Instrument[]> {
  const q = query.trim();
  if (!q) return [];
  const base = (proxy ?? '').trim();
  if (!base) return [];
  const res = await fetchImpl(`${base}/search?q=${encodeURIComponent(q)}`, {
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new Error('The symbol search could not be reached.', { cause: `search: HTTP ${res.status}` });
  return parseYahooSearch(await res.json());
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
