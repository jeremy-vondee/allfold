/* Allfold — FX proxy: the pure half.

   The Worker exists because genuine intraday FX cannot be fetched from a
   browser: Yahoo has the freshest figures (a tick every ~1 min) but sends no
   CORS header, so the page cannot read it. A server we control can, and then
   hands the answer on with CORS.

   This file holds everything that does not touch the network, so the merge can
   be tested without one — the same split logic/rates.ts uses for its own
   parser. The Worker (index.js) is the thin fetch wrapper around it.

   The response deliberately mimics `api.exchangerate.fun`:

     { base: 'USD', timestamp: <seconds>, rates: { CODE: <units per USD> } }

   so the app's existing `parseRatesResponse` reads it with no change at all. A
   provider swap that needs the caller rewritten is not a swap. */

/** Yahoo's `spark` endpoint rejects more than 20 symbols in one call. */
export const YAHOO_BATCH = 20;

/** The hourly reference feed. It covers every currency the app offers,
    including the 23 Yahoo has no pair for, so it is the floor the intraday
    figures are laid over. */
export const REFERENCE_ENDPOINT = 'https://api.exchangerate.fun/latest?base=USD';

/** Yahoo's batched quote endpoint. `/v7/finance/quote` now requires a crumb and
    answers 401; `spark` does not, and carries the 1-minute series we want. */
export const YAHOO_SPARK = 'https://query1.finance.yahoo.com/v8/finance/spark';

/** Sent to both upstreams. Yahoo answers a bare request from a Worker, but the
    identifying agent is polite and makes the traffic traceable. */
export const USER_AGENT = 'allfold-fx-proxy/1.0 (+https://github.com/jeremy-vondee/allfold)';

/** ISO 4217, the only keys worth keeping from the reference feed. */
export function isIsoCode(key) {
  return /^[A-Z]{3}$/.test(key);
}

/** Split an array into fixed-size chunks. */
export function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Run `fn` over `items`, at most `limit` at once, keeping the input order.

    The Yahoo batches are independent, so they run concurrently — but a burst of
    nine at once is what earns a 429, so the concurrency is capped rather than
    left to `Promise.all`. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(runners);
  return out;
}

/** The reference feed, reduced to what we rely on. Throws on anything unusable
    rather than passing a half-read body on: a partial rate table converts some
    currencies and silently leaves others at a stale value. */
export function parseReferenceFeed(json) {
  if (!json || json.error || !json.rates) {
    throw new Error('reference feed returned no usable rates');
  }
  const base = json.base || 'USD';
  if (base !== 'USD') throw new Error(`reference feed base is ${base}, expected USD`);
  // The GBP leg is the pivot the app divides every other rate by, so it must be
  // present and real. It is passed through UNCHANGED — the app pins GBP to 1
  // itself. Pinning it here would make the app compute USD-per-unit instead of
  // GBP-per-unit, which is the inversion bug rates.ts exists to prevent.
  const gbp = json.rates.GBP;
  if (typeof gbp !== 'number' || !(gbp > 0)) {
    throw new Error('reference feed has no usable GBP leg');
  }
  const rates = {};
  for (const [code, value] of Object.entries(json.rates)) {
    if (isIsoCode(code) && typeof value === 'number' && value > 0) rates[code] = value;
  }
  return {
    base: 'USD',
    timestamp: typeof json.timestamp === 'number' ? json.timestamp : Math.floor(Date.now() / 1000),
    rates,
  };
}

/** One `spark` batch, keyed back to currency codes.

    Each symbol's series may carry nulls (a minute with no tick), so the last
    *real* value is taken with the timestamp at the same index — reading the
    final array entry blindly would pick up a null or misdate the figure. A
    symbol Yahoo omits is simply absent, so the reference value stands. */
export function parseSparkBatch(json, codes) {
  const out = {};
  for (const code of codes) {
    const entry = json && json[`USD${code}=X`];
    if (!entry) continue;
    const closes = Array.isArray(entry.close) ? entry.close : [];
    const stamps = Array.isArray(entry.timestamp) ? entry.timestamp : [];
    let last;
    let at;
    for (let i = 0; i < closes.length; i++) {
      const v = closes[i];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        last = v;
        at = stamps[i];
      }
    }
    if (!(last > 0)) continue;
    out[code] = { last, at: typeof at === 'number' ? at : undefined };
  }
  return out;
}

/** Lay the intraday figures over the reference ones.

    Only currencies the reference feed already knows are overridden, so the key
    set — and therefore the app's currency list — is exactly what the feed
    declares. `timestamp` is the freshest Yahoo tick when any were used, so the
    app's "just now" is honest; with none, it falls back to the feed's own
    publish time.

    **A quote never overrides a fresher one.** Yahoo keeps serving its last tick
    when the market is shut, so on a Sunday every symbol answers with Friday's
    print — measured: the reference feed republished at 20:00 Sunday while
    Yahoo's newest tick was 23:58 Friday. Layering that over the reference would
    replace a value published a minute ago with one from two days ago, and stamp
    the whole table two days old, which the app would then label "2d ago" in
    warning colour every weekend. So a tick older than the reference publish is
    skipped and the reference value stands: the same figure the app shows today,
    without a false alarm. */
export function mergeIntraday(reference, intraday) {
  const rates = { ...reference.rates };
  const publishedAt = Number.isFinite(reference.timestamp) ? reference.timestamp : 0;
  let used = 0;
  let newest = 0;
  for (const [code, quote] of Object.entries(intraday)) {
    if (!(code in rates)) continue;
    if (!(quote.last > 0)) continue;
    if (typeof quote.at === 'number' && quote.at < publishedAt) continue;
    rates[code] = quote.last;
    used++;
    if (typeof quote.at === 'number' && quote.at > newest) newest = quote.at;
  }
  return {
    base: 'USD',
    timestamp: used > 0 && newest > 0 ? newest : reference.timestamp,
    rates,
    // Extra fields the app ignores, kept so a figure can be traced to its source
    // when someone asks where a number came from.
    intraday: used,
    source: used > 0 ? 'yahoo+reference' : 'reference',
  };
}
