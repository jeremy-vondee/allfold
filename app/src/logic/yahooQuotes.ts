/* Allfold — the Yahoo Finance feed, through the app's own proxy.

   Why a proxy at all: Yahoo sends no `access-control-allow-origin` header, so a
   browser (and therefore the PWA, and the same code on a phone) cannot read its
   answer. `workers/yahoo-quotes/` is a Cloudflare Worker — free tier — that
   fetches the same JSON and adds the header. It parses nothing: it hands back
   Yahoo's own body, so the one parser is here, tested against captured payloads,
   and the worker cannot drift from it.

   Yahoo is the *primary* feed and Twelve Data the backup (see
   `fetchMarketQuotes` in quotes.ts). Yahoo is not delayed the way the free tiers
   are — its figure is the exchange's own last trade — but it is still a poll, not
   a stream, so `DELAY_NOTE` still applies.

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

import type { CurrencyCode } from '../types.ts';
import type { Quote, Quotes } from './quotes.ts';

/** Which holding to price: the ticker, and where it trades. */
export interface QuoteTarget {
  symbol: string;
  exchange?: string;
}

/** Yahoo's suffix for each venue the app records. The three the product owner
    asked for come first; the rest are here because a holding can be anywhere,
    and a missing suffix would price the wrong listing rather than fail.

    Yahoo's own codes (`NMS`, `GER`, `LSE`) are accepted alongside the names
    Twelve Data returns (`NASDAQ`, `XETRA`), because a holding's exchange is
    whatever catalogue it came from. */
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
export function yahooSymbol(symbol: string, exchange?: string): string {
  const s = symbol.trim().toUpperCase();
  if (!s) return '';
  if (s.includes('.')) return s;
  const suffix = SUFFIX[(exchange ?? '').trim().toUpperCase()];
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
    reported through `onSymbolFailure`, exactly as the Twelve Data path does. */
export async function fetchYahooQuotes(
  targets: QuoteTarget[],
  proxy: string,
  fetchImpl: typeof fetch = fetch,
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
  now: number = Date.now(),
): Promise<Quotes> {
  const wanted = [...new Set(targets.map((t) => yahooSymbol(t.symbol, t.exchange)).filter(Boolean))];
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
      const original = targets.find((t) => yahooSymbol(t.symbol, t.exchange) === asked)?.symbol;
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
