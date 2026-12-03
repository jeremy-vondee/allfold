/* Allfold — the venue vocabulary.

   Three venues, exactly: **NASDAQ, LSE, XETR**. They are the ones the price feed
   is relied on for, and one spelling each — `XETR` is the code, `XETRA` is what
   a provider calls it, and a list that shows both is a list that looks wrong.

   The point of this module is that the *display* name and the *provider* name are
   different things, and only one place may translate between them. A search
   result arrives as `NYSE`, `XETRA`, `NMS` or `LSE`; what the app stores and
   shows is one of the three, or nothing — an instrument on a venue the app does
   not cover is not offered, because its quote could not be trusted.

   `yahooSymbol` in `yahooQuotes.ts` still accepts the wider set of codes, on
   purpose: a holding recorded before the list was cut keeps pricing. */

/** The venues the app records, in the order it offers them. */
export const VENUES = ['NASDAQ', 'LSE', 'XETR'] as const;

export type Venue = (typeof VENUES)[number];

/** Provider codes and older spellings, mapped onto the three. */
const ALIASES: Record<string, Venue> = {
  // Nasdaq — the exchange's name, and the market tiers Yahoo reports for it.
  NASDAQ: 'NASDAQ',
  NMS: 'NASDAQ',
  NGM: 'NASDAQ',
  NCM: 'NASDAQ',
  NASDAQGS: 'NASDAQ',
  NASDAQCM: 'NASDAQ',
  NASDAQGM: 'NASDAQ',
  'NASDAQ GLOBAL MARKET': 'NASDAQ',
  'NASDAQ CAPITAL MARKET': 'NASDAQ',
  // London.
  LSE: 'LSE',
  LON: 'LSE',
  LONDON: 'LSE',
  'LONDON STOCK EXCHANGE': 'LSE',
  // Xetra, which Twelve Data spells out and Yahoo abbreviates to GER.
  XETR: 'XETR',
  XETRA: 'XETR',
  GER: 'XETR',
};

/** The app's venue for a provider's code, or undefined when it is not one of
    the three the app covers. */
export function venueOf(exchange: string | undefined): Venue | undefined {
  const key = (exchange ?? '').trim().toUpperCase();
  if (!key) return undefined;
  return ALIASES[key];
}

/** What a row shows. A venue outside the three is shown as it was stored — a
    holding entered before the list was cut still reads correctly rather than
    going blank — and a placeholder (`—`, `By hand`) is not a venue at all. */
export function venueLabel(exchange: string | undefined): string | undefined {
  const venue = venueOf(exchange);
  if (venue) return venue;
  const raw = (exchange ?? '').trim();
  if (!raw || raw === '—' || raw.toLowerCase() === 'by hand') return undefined;
  return raw;
}
