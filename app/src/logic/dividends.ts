/* Allfold — upcoming dividends.

   The dividend seam, built to the same rules as logic/quotes.ts, because it has
   the same shape: one provider function, normalised into one small type, so
   swapping the feed is a change here and not in a screen.

   Two things are deliberate.

   1. THE FEED GIVES NO PAYMENT DATE. Twelve Data's free `/dividends` endpoint
      returns exactly two fields per dividend — the ex-date and the amount. There
      is no payment date, and none is derivable: a company sets it separately,
      sometimes weeks after the ex-date, so "ex-date plus N days" would be a
      guess dressed as a fact. The payment date is known only when the user
      records it themselves, which is a stored field on the holding, not
      something this module produces. See DIVIDEND_NOTE.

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

/** Same host as quotes: one provider, one endpoint root. */
export const DIVIDENDS_ENDPOINT = 'https://api.twelvedata.com';

/** The one sentence every screen uses to say the feed carries no payment date.

    It lives here, next to the provider choice that causes it, so the card and
    Settings cannot drift into two different ways of saying the same thing. */
export const DIVIDEND_NOTE = 'The free feed gives the ex-date and the amount only — it does not provide a payment date.';

/** A readable `YYYY-MM-DD` date. */
const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** An amount from the feed, which sends numbers as strings. Absent or unreadable
    is undefined — never 0, which would read as a dividend of nothing. */
function amount(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Twelve Data's dividends response, as far as we rely on it. */
interface TdDividends {
  dividends?: { ex_date?: string; amount?: string | number }[];
  status?: string;
  code?: number;
  message?: string;
}

/** The provider's error text mentions the key and a signup link. Trimmed to the
    first sentence so the UI shows a reason, not an advert. */
function stripKey(message: string): string {
  const first = message.split('. ')[0];
  return first.replace(/\*\*/g, '').trim();
}

/** Parse a Twelve Data dividends response. Pure, so it is tested against a real
    captured body without a network.

    Throws on an error body rather than reading it as "no dividends": a 401 or a
    rate-limit message is indistinguishable from an instrument that pays nothing,
    and conflating the two would quietly hide a dividend the user owns.

    A valid empty or missing list is `[]`, not an error — "no dividend" is a real
    answer. `currency` is the instrument's, passed by the caller, because the
    feed's `meta` does not reliably carry one and inventing one would be worse
    than requiring the caller to say. */
export function parseDividendsResponse(json: unknown, currency: CurrencyCode): Dividend[] {
  const d = json as TdDividends;
  if (!d || d.status === 'error' || d.code) {
    throw new Error(d?.message ? stripKey(d.message) : 'The dividend service returned an error.');
  }
  const rows = Array.isArray(d.dividends) ? d.dividends : [];
  const out: Dividend[] = [];
  for (const row of rows) {
    if (!isYmd(row?.ex_date)) continue;
    const amt = amount(row?.amount);
    if (amt === undefined) continue;
    out.push({ exDate: row.ex_date, amount: amt, currency });
  }
  // Earliest first, so `nextDividend` and any "upcoming" list read in order.
  return out.sort((a, b) => (a.exDate < b.exDate ? -1 : a.exDate > b.exDate ? 1 : 0));
}

/** Fetch the dividend history for one symbol. The network call is injected so
    this is testable without one, and so a caller can supply another provider.

    `currency` is the instrument's, passed through to `parseDividendsResponse`:
    the feed does not carry a reliable one, so the caller states the app's own
    fact rather than this module guessing. It is a trailing optional argument so
    the documented `(symbol, apiKey, fetchImpl?, endpoint?)` call keeps working;
    omitting it is only honest for a GBP-quoted instrument. */
export async function fetchDividends(
  symbol: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = DIVIDENDS_ENDPOINT,
  currency: CurrencyCode = 'GBP',
): Promise<Dividend[]> {
  const url = `${endpoint}/dividends?symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('The dividend service could not be reached.', { cause: `dividends: HTTP ${res.status}` });
  return parseDividendsResponse(await res.json(), currency);
}

/** Fetch dividends for several symbols, one request each.

    The free tier refuses batches, so this is a small number of single-symbol
    calls. A failure on one symbol does not lose the others — exactly as
    `fetchQuotes` behaves — and, unlike `fetchQuotes`, an all-empty result is not
    an error: a portfolio of instruments that pay no dividend is a valid, empty
    answer. `currencies` maps a symbol to its instrument's currency, defaulting
    to the caller's when a symbol is not listed. */
export async function fetchDividendsFor(
  symbols: string[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = DIVIDENDS_ENDPOINT,
  now: number = Date.now(),
  currencies: Record<string, CurrencyCode> = {},
  /** Told which symbols failed and why. A partial refresh is not an error, but
      the reasons were discarded, so a symbol that never returns dividends had no
      explanation recorded anywhere. */
  onSymbolFailure: (symbol: string, error: unknown) => void = () => {},
): Promise<Dividends> {
  const unique = [...new Set(symbols.filter(Boolean))];
  const results = await Promise.all(
    unique.map(async (s) => {
      try {
        return [s, await fetchDividends(s, apiKey, fetchImpl, endpoint, currencies[s])] as const;
      } catch (e) {
        // One bad symbol is not a failed refresh. The others are kept, and this
        // symbol simply has no dividends to show rather than blanking the batch.
        onSymbolFailure(s, e);
        return null;
      }
    }),
  );
  const bySymbol: Record<string, Dividend[]> = {};
  // A symbol that returned nothing is left out rather than stored as an empty
  // list — matching `fetchQuotes`, and letting the card fall back with
  // `bySymbol[symbol] ?? []`. A symbol absent because the request failed and one
  // absent because it pays nothing read the same, which is honest: the app has
  // no dividends to show for it either way.
  for (const r of results) if (r && r[1].length) bySymbol[r[0]] = r[1];
  return { bySymbol, fetchedAt: now, source: 'twelvedata' };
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

/** What a position receives from one dividend: the per-share amount times the
    quantity held, converted from the instrument's currency into the holding's.

    The conversion is the display one — the stored amount is never rewritten —
    and the identity case is free, since `conv` short-circuits equal currencies. */
export function payoutFor(d: Dividend, qty: number, holdingCurrency: CurrencyCode, rates: Rates): number {
  return conv(d.amount * qty, d.currency, holdingCurrency, rates.gbpPerUnit);
}
