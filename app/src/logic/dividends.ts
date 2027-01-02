/* Allfold — upcoming dividends.

   The dividend seam, built to the same rules as logic/quotes.ts, because it has
   the same shape: one provider function, normalised into one small type, so
   swapping the feed is a change here and not in a screen.

   Two things are deliberate.

   1. THE FEED GIVES NO PAYMENT DATE. Yahoo's dividend events carry exactly two
      facts per dividend — the ex-date and the amount. There is no payment date,
      and none is derivable: a company sets it separately, sometimes weeks after
      the ex-date, so "ex-date plus N days" would be a guess dressed as a fact.
      The payment date is known only when the user records it themselves, which
      is a stored field on the holding, not something this module produces. See
      DIVIDEND_NOTE.

   2. A MISSING DIVIDEND IS NOT ZERO. An empty list is a valid, complete answer —
      the instrument pays none, or the free tier does not cover it — and it must
      never be shown as a dividend of nothing. This mirrors the quote rule that a
      missing quote falls back to the stored price rather than to zero.

   The amount is in the instrument's own currency, which the caller supplies:
   the feed's `meta` does not carry a reliable currency, and the holding's
   currency is the app's own fact. Conversion happens at the edge, in
   `payoutFor`, through the same rate table every other figure uses. */

import type { CurrencyCode } from '../types.ts';
import type { Rates } from './rates.ts';
import { conv } from './money.ts';
import { DEFAULT_MARKET_PROXY } from './quotes.ts';
import { parseYahooDividends, yahooSymbol } from './yahooQuotes.ts';

/** One dividend as the app uses it: the ex-date and the amount per share. */
export interface Dividend {
  /** The ex-date, `YYYY-MM-DD` — the first day the shares trade without the
      dividend. */
  exDate: string;
  /** Amount per share, in `currency`. */
  amount: number;
  /** The currency the amount is quoted in — the instrument's (the holding's). */
  currency: CurrencyCode;
}

/** A bag of dividends, keyed by symbol, with one timestamp for the batch. */
export interface Dividends {
  bySymbol: Record<string, Dividend[]>;
  /** When this batch was fetched, epoch ms. */
  fetchedAt: number;
  source: string;
}

/** The one sentence every screen uses to say the feed carries no payment date.

    It lives here, next to the provider choice that causes it, so the card and
    Settings cannot drift into two different ways of saying the same thing. */
export const DIVIDEND_NOTE = 'The free feed gives the ex-date and the amount only — it does not provide a payment date.';

/** The worker's answer: one chart body per Yahoo ticker, unparsed. */
interface DividendsBody {
  service?: string;
  results?: Record<string, unknown>;
  errors?: Record<string, string>;
}

/** The service marker. An older worker answers `/dividends` with a 404 or with
    prices; trusting a status code would parse one day of quotes as a dividend
    history, so an answer without this marker is no answer at all. */
const DIVIDENDS_SERVICE = 'allfold-yahoo-dividends';

/** Fetch dividends for several symbols, in one request through the proxy.

    The proxy is the only route a browser has to Yahoo, and it takes the whole
    portfolio at once. A failure on one symbol does not lose the others, and an
    all-empty result is not an error: a portfolio of instruments that pay no
    dividend is a valid, empty answer. `currencies` maps a symbol to its
    instrument's currency, defaulting to the caller's when a symbol is not
    listed. */
export async function fetchDividendsFor(
  symbols: string[],
  currencies: Record<string, CurrencyCode> = {},
  proxy: string = DEFAULT_MARKET_PROXY,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
  /** Told which symbols failed and why. A partial refresh is not an error, but
      the reasons were discarded, so a symbol that never returns dividends had no
      explanation recorded anywhere. */
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
): Promise<Dividends> {
  const unique = [...new Set(symbols.filter(Boolean))];
  const bySymbol: Record<string, Dividend[]> = {};
  const base = (proxy ?? '').trim();
  if (!base || unique.length === 0) return { bySymbol, fetchedAt: now, source: 'yahoo' };

  const tickers = unique.map((s) => ({ app: s.toUpperCase(), yahoo: yahooSymbol(s) }));
  const asked = [...new Set(tickers.map((t) => t.yahoo).filter(Boolean))];
  let body: DividendsBody | null = null;
  try {
    const res = await fetchImpl(`${base}/dividends?symbols=${encodeURIComponent(asked.join(','))}`, {
      headers: { accept: 'application/json' },
    });
    if (res.ok) body = (await res.json()) as DividendsBody;
  } catch (e) {
    onSymbolFailure('dividends:batch', e);
    return { bySymbol, fetchedAt: now, source: 'yahoo' };
  }
  if (body?.service !== DIVIDENDS_SERVICE || !body.results) {
    onSymbolFailure('dividends:batch', new Error('The dividend feed answered in an unknown shape.'));
    return { bySymbol, fetchedAt: now, source: 'yahoo' };
  }

  for (const t of tickers) {
    const chart = body.results[t.yahoo];
    if (!chart) continue;
    // The amount is per share in the instrument's own currency, which the caller
    // states: the chart's `meta` carries one, but the holding's is the app's fact.
    const rows = parseYahooDividends(chart, currencies[t.app] ?? 'GBP');
    if (rows.length) bySymbol[t.app] = rows;
  }
  for (const [askedTicker, why] of Object.entries(body.errors ?? {})) {
    onSymbolFailure(askedTicker, new Error(why || `No dividends for ${askedTicker}.`));
  }
  // A symbol that returned nothing is left out rather than stored as an empty
  // list, letting the card fall back with `bySymbol[symbol] ?? []`.
  return { bySymbol, fetchedAt: now, source: 'yahoo' };
}

/** The next dividend on or after `today`, or undefined when none is left.

    Dates are `YYYY-MM-DD`, so a plain string compare orders them correctly and
    avoids a Date for a comparison that is really lexicographic. */
export function nextDividend(list: Dividend[], today: string): Dividend | undefined {
  let best: Dividend | undefined;
  for (const d of list) {
    if (d.exDate < today) continue;
    if (!best || d.exDate < best.exDate) best = d;
  }
  return best;
}

/** The most recent dividend in the feed, whether or not it is still upcoming.
    The feed only carries past events (Yahoo's dividend calendar is history), so
    between the ex-date and the next declaration `nextDividend` is empty while
    the latest event still has the ex-date and amount the owner asked to see. */
export function latestDividend(list: Dividend[]): Dividend | undefined {
  let best: Dividend | undefined;
  for (const d of list) {
    if (!best || d.exDate > best.exDate) best = d;
  }
  return best;
}

/** What a position receives from one dividend: the per-share amount times the
    quantity held, converted from the instrument's currency into the holding's.

    The conversion is the display one — the stored amount is never rewritten —
    and the identity case is free, since `conv` short-circuits equal currencies. */
export function payoutFor(d: Dividend, qty: number, holdingCurrency: CurrencyCode, rates: Rates): number {
  return conv(d.amount * qty, d.currency, holdingCurrency, rates.gbpPerUnit);
}
