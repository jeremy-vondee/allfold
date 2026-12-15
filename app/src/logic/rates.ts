/* Allfold — exchange rates.

   Rates are fetched from the app's own FX proxy (a Cloudflare Worker that merges
   Yahoo's intraday figures over the hourly reference table), normalised to one
   direction, and cached with a timestamp. Nothing here is baked in, and nothing
   here is presented as fresher than it is: a rate always carries the time of the
   print behind it, and the UI is expected to say so.

   Two rules this file exists to enforce:

   1. ONE direction. Providers quote either "units per base" or "base per unit",
      and mixing the two silently inverts every figure. This module normalises
      everything to GBP per 1 unit of the currency, which is the direction
      money.conv() expects, and it does the inversion in exactly one place.
   2. Never silently stale. A cached rate keeps its timestamp. If a refresh
      fails the old rate is still usable, but it is reported as old rather than
      quietly passed off as current. */

import type { CurrencyCode } from '../types.ts';
import { CURRENCY_CODES } from '../data/currencies.ts';

/** A set of rates, all quoted as GBP per 1 unit of the currency. */
export interface Rates {
  /** GBP per 1 unit of the currency. GBP is always exactly 1. */
  gbpPerUnit: Record<CurrencyCode, number>;
  /** When these were fetched, in epoch milliseconds. */
  fetchedAt: number;
  /** Where they came from, shown in the UI so a rate can be traced. */
  source: string;
}

/** How long a fetched rate is treated as current.

    The feed is intraday now: the proxy (`worker/`) lays Yahoo's minute ticks
    over the hourly reference table, so a fetched table can be a minute old
    rather than up to an hour. The TTL is the app's own polling interval, and it
    is a compromise: short enough that a figure does not sit stale on screen,
    long enough that the app is not asking for a number that cannot have moved.
    Five minutes is the wallet's answer — one request a minute would be 1,440 a
    day for no visible gain, and an hour would throw away the fresher feed. */
export const RATES_TTL_MS = 5 * 60 * 1000; // 5 minutes

/** When an age is worth flagging to the user.

    A separate number from the poll interval, because they answer different
    questions: the TTL says how often to ask, this says when the answer has
    stopped being believable. The two were one value while the feed published
    hourly, and they only look alike while the source is as fast as the poll.

    The reference half of the table is republished hourly, and on a weekend —
    when FX is shut — that is the newest print there is, so a perfectly healthy
    table can be 59 minutes old. Warning at that point would paint the rate line
    amber every weekend for a market that has simply closed. Ninety minutes
    leaves room for that cycle plus a missed publish. */
export const RATES_WARN_MS = 90 * 60 * 1000; // 90 minutes

/** The default feed: Allfold's own Cloudflare Worker (`worker/`), which merges
    Yahoo's minute-by-minute figures over the hourly reference table and answers
    in the same shape — base USD, units per USD, no key, CORS `*`.

    It is the app's own deployment rather than a third party because the only
    intraday FX source found sends no CORS header (see AGENTS.md), and a feed
    the app depends on for every converted figure should not be someone else's
    free tier. Quoted base USD, so the parser divides out the USD leg; see
    `parseRatesResponse`. */
export const RATES_ENDPOINT = 'https://allfold-fx-proxy.solomonodonkor79.workers.dev/latest?base=USD';

/** A last-resort seed, used only before the first fetch completes and when the
    device is offline with no cache.

    These are the currencies the seeded demo data uses. Anything else is seeded
    at 1, which is wrong but is never shown as a live rate — a seed is always
    reported as stale (fetchedAt 0), and the UI labels it "offline estimate". */
export const SEED_GBP_PER_UNIT: Record<CurrencyCode, number> = {
  GBP: 1,
  USD: 0.7798,
  EUR: 0.837,
  NGN: 0.000569,
  JPY: 0.00481,
  CHF: 0.8979,
  CAD: 0.5402,
  AUD: 0.5023,
};

/** GBP per 1 unit, seeded. Used before the first fetch and when offline with no
    cache. */
export function seedRates(): Rates {
  return { gbpPerUnit: { ...SEED_GBP_PER_UNIT }, fetchedAt: 0, source: 'seed' };
}

/** Whether two fetched tables say the same thing.

    A poll that changes no figure must change no state: on a weekend every fetch
    returns the same closed-market table, and handing the store a fresh object
    would re-render every screen for numbers that had not moved. `fetchedAt` is
    compared too — a newer print with identical values is still news. */
export function sameRates(a: Rates, b: Rates): boolean {
  if (a === b) return true;
  if (a.fetchedAt !== b.fetchedAt || a.source !== b.source) return false;
  const codes = Object.keys(a.gbpPerUnit);
  if (codes.length !== Object.keys(b.gbpPerUnit).length) return false;
  for (const code of codes) {
    if (a.gbpPerUnit[code] !== b.gbpPerUnit[code]) return false;
  }
  return true;
}

/** True when a rate is old enough to want refreshing.

    A seed rate (fetchedAt 0) is always stale, which is correct: it is a
    placeholder, not a quote. */
export function isStale(rates: Rates, now: number = Date.now(), ttlMs: number = RATES_TTL_MS): boolean {
  if (!rates.fetchedAt) return true;
  return now - rates.fetchedAt > ttlMs;
}

/** How old a rate is, in words, for the UI. */
export function ageLabel(rates: Rates, now: number = Date.now()): string {
  if (!rates.fetchedAt) return 'offline estimate';
  // Floor, not round: 90 seconds is "1m ago", not "2m ago" — you report the
  // whole minutes that have elapsed.
  const mins = Math.max(0, Math.floor((now - rates.fetchedAt) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

/** The shape of the feed's response, as far as we rely on it. */
interface ErApiResponse {
  /** A Unix timestamp in seconds for when the rates were published. */
  timestamp?: number;
  /** The currency the rates are quoted against. Expected to be USD. */
  base?: string;
  /** An error message, present instead of `rates` when the request is bad. */
  error?: string;
  /** Which sources built the table (`yahoo+reference`, `reference`). The proxy
      sends it so a figure can be traced; the app only carries it along. */
  source?: string;
  rates?: Record<string, number>;
}

/** Turn a feed response into normalised rates. Pure, so it is tested directly.

    The feed quotes USD as its base: `rates[X]` is how many units of X one USD
    buys. GBP per unit of X is therefore `rates.GBP / rates[X]` — one X is
    `1/rates[X]` USD, and one USD is `rates.GBP` GBP. GBP itself is pinned to
    exactly 1 rather than divided out, so the pivot stays exact. A currency the
    feed omits keeps its seed value rather than becoming undefined, which would
    silently convert as if it were GBP. */
export function parseRatesResponse(json: unknown, now: number = Date.now()): Rates {
  const res = json as ErApiResponse;
  if (!res || res.error || !res.rates) {
    throw new Error('The rate service sent no usable rates.', {
      cause: `rates: response had no rates object (error=${String(res?.error)})`,
    });
  }
  if (res.base && res.base !== 'USD') {
    throw new Error('The rate service sent an unexpected currency.', {
      cause: `rates: base=${res.base}, expected USD`,
    });
  }
  const usdToGbp = res.rates.GBP;
  if (typeof usdToGbp !== 'number' || usdToGbp <= 0) {
    throw new Error('The rate service sent no usable pound rate.', {
      cause: `rates: GBP=${String(res.rates.GBP)}`,
    });
  }

  const gbpPerUnit: Record<CurrencyCode, number> = { ...SEED_GBP_PER_UNIT };
  for (const code of CURRENCY_CODES) {
    if (code === 'GBP') {
      gbpPerUnit.GBP = 1;
      continue;
    }
    const unitsPerUsd = res.rates[code];
    if (typeof unitsPerUsd === 'number' && unitsPerUsd > 0) {
      gbpPerUnit[code] = usdToGbp / unitsPerUsd;
    }
  }

  return {
    gbpPerUnit,
    // Prefer the feed's own timestamp: it is when the rate was set, which is
    // more honest than when we happened to download it. The feed reports
    // seconds; the app works in milliseconds.
    fetchedAt: res.timestamp ? res.timestamp * 1000 : now,
    source: typeof res.source === 'string' && res.source ? res.source : 'rate feed',
  };
}

/** Where a fetched rate is kept between launches.

    An interface rather than a direct call, because the web build has
    localStorage and a device does not. The caller supplies the implementation. */
export interface RatesCache {
  load(): Promise<Rates | null>;
  save(rates: Rates): Promise<void>;
}

/** A dated rate feed, for a trade recorded on a past day.

    The live feed publishes only today's rate, which is the wrong one for a trade
    that happened three weeks ago. Frankfurter serves the European Central Bank's
    published rates by date, needs no key, and sends CORS headers, so the web
    build can read it directly. */
export const HISTORY_ENDPOINT = 'https://api.frankfurter.dev/v1';

/** The rate from one currency to another on a given date, or undefined when the
    feed has nothing for that day.

    Returns the from->to rate, the same direction `fxBetween` produces, so a
    dated figure and a live one are interchangeable at the call site. Undefined
    on a weekend or holiday, when the ECB publishes nothing: the caller keeps the
    live rate and says which one it used, rather than inventing a number. */
export async function fxOn(
  from: CurrencyCode,
  to: CurrencyCode,
  date: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = HISTORY_ENDPOINT,
): Promise<number | undefined> {
  if (from === to) return 1;
  if (!date) return undefined;
  const url = `${endpoint}/${encodeURIComponent(date)}?base=${from}&symbols=${to}`;
  const res = await fetchImpl(url);
  if (!res.ok) return undefined;
  const body = (await res.json()) as { rates?: Record<string, number> };
  const rate = body.rates?.[to];
  return Number.isFinite(rate) ? rate : undefined;
}

/** Fetch fresh rates. The network call is injected so this is testable without
    one, and so a caller can supply a different feed. */
export async function fetchRates(
  fetchImpl: typeof fetch = fetch,
  endpoint: string = RATES_ENDPOINT,
): Promise<Rates> {
  const res = await fetchImpl(endpoint);
  if (!res.ok) throw new Error('The rate service could not be reached.', { cause: `rates: HTTP ${res.status}` });
  return parseRatesResponse(await res.json());
}

/** Get the best rates available without blocking on a slow network.

    Order of preference: a cached rate that is still fresh, then a fresh fetch,
    then a cached rate that is merely old, then the seed. A failed refresh never
    loses the last known rate — the app shows a slightly old figure with its age
    rather than nothing. */
export async function loadRates(
  cache: RatesCache,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
  /** Told why the fetch failed when the fallback is used, so the caller can log
      it. The fallback is deliberate — an old rate beats no rate — but swallowing
      the reason meant a feed outage left no trace anywhere. */
  onFailure: (error: unknown) => void = () => {},
): Promise<Rates> {
  const cached = await cache.load().catch(() => null);

  if (cached && !isStale(cached, now)) return cached;

  try {
    const fresh = await fetchRates(fetchImpl);
    await cache.save(fresh).catch(() => undefined);
    return fresh;
  } catch (e) {
    // Offline, or the feed is down. An old rate beats no rate, and its age is
    // carried with it so the UI can say so.
    onFailure(e);
    return cached ?? seedRates();
  }
}

/** An in-memory cache, for tests and for a first run before storage is wired. */
export function memoryCache(initial: Rates | null = null): RatesCache {
  let held = initial;
  return {
    load: async () => held,
    save: async (rates) => {
      held = rates;
    },
  };
}

/** Where the app and the service worker share a fetched rate.

    Both the page and the worker can reach Cache Storage, which is the only store
    they have in common — a worker has no `localStorage`. So a rate the worker
    fetched while the app was closed is waiting when the app next opens, which is
    the whole point of a background refresh.

    The value stored is either a normalised `Rates` (written by the app) or a raw
    feed body (written by the worker, which does no parsing); `ratesFromStored`
    accepts both. */
export const RATES_CACHE_NAME = 'allfold-rates';
export const RATES_CACHE_URL = '/__rates__';

/** The tag for the background sync that refreshes the feed. The page registers
    it and the worker listens for it, so the two must agree. */
export const RATES_SYNC_TAG = 'rates-refresh';

/** Accept either shape that can be sitting in the shared cache: a normalised
    `Rates` the app wrote, or a raw feed body the service worker wrote.

    Anything unreadable is treated as "no cached rate", so a corrupt or
    half-written entry costs one fetch rather than taking the app down. Pure, so
    it is tested directly. */
export function ratesFromStored(raw: unknown): Rates | null {
  if (!raw || typeof raw !== 'object') return null;
  if ('gbpPerUnit' in raw && typeof (raw as Rates).gbpPerUnit === 'object') return raw as Rates;
  try {
    return parseRatesResponse(raw);
  } catch {
    return null;
  }
}

/** A rates cache in Cache Storage, shared with the service worker.

    Falls back to memory where Cache Storage is unavailable — a non-secure
    origin, or a runtime without it — so the app still works; the rate simply does
    not survive a reload. */
export function persistentRatesCache(
  cacheStorage: CacheStorage | undefined = typeof caches !== 'undefined' ? caches : undefined,
): RatesCache {
  if (!cacheStorage) return memoryCache();
  const open = () => cacheStorage.open(RATES_CACHE_NAME);
  return {
    async load() {
      try {
        const hit = await (await open()).match(RATES_CACHE_URL);
        return hit ? ratesFromStored(await hit.json()) : null;
      } catch {
        return null;
      }
    },
    async save(rates) {
      try {
        await (await open()).put(RATES_CACHE_URL, new Response(JSON.stringify(rates)));
      } catch {
        // A cache that refuses the write (quota, private mode) must not break
        // the fetch that produced the rate.
      }
    },
  };
}
