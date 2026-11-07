/* Allfold — currency lookup.

   A thin layer over the generated table in currencyMeta.ts. Screens ask this
   module for a name, symbol or decimal count rather than reading the table
   directly, so a future change (a user's own label for a currency, say) has one
   place to live.

   Exchange rates are deliberately NOT here. They are live data, fetched and
   cached by logic/rates.ts. */

import type { CurrencyCode, CurrencyInfo } from '../types.ts';
import { CURRENCY_CODES, CURRENCY_META } from './currencyMeta.ts';

export { CURRENCY_CODES };

/** Every currency the app can price. Alphabetical, as generated. */
export const ALL_CURRENCIES: CurrencyCode[] = CURRENCY_CODES;

/** Currencies in picker order: alphabetical, by code.

    A "popular first" block was tried and removed. It helped a few users reach
    GBP quickly but made the list unpredictable — the ordering looked arbitrary
    unless you already knew the rule, and a currency you had seen once was not
    where you looked for it next time. Alphabetical is the order a long list is
    searched, and the search box is what makes the common choices quick to
    reach. */
export function currencyPickerOrder(): CurrencyCode[] {
  return [...CURRENCY_CODES];
}

/** Region -> the currency most people there keep. Used only to *suggest* a
    starting point from the device; it never reorders the grid. Deliberately
    small: a wrong guess costs one tap, and a wrong guess on a long tail is worse
    than no guess at all. */
const REGION_CURRENCY: Record<string, CurrencyCode> = {
  GB: 'GBP', IE: 'EUR', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', PT: 'EUR', AT: 'EUR', BE: 'EUR', FI: 'EUR', GR: 'EUR',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK',
  NG: 'NGN', ZA: 'ZAR', KE: 'KES', GH: 'GHS', EG: 'EGP',
  IN: 'INR', JP: 'JPY', CN: 'CNY', SG: 'SGD', HK: 'HKD', AE: 'AED', SA: 'SAR', TR: 'TRY', BR: 'BRL', MX: 'MXN',
};

/** A best guess at the user's own currency, from the device's region. Returns
    null when the region cannot be read or is not one we map — the caller then
    simply shows no suggestion. Reads are guarded because neither `Intl` nor
    `navigator` is guaranteed on every runtime this app runs on. */
export function suggestedCurrency(): CurrencyCode | null {
  try {
    const region =
      // The locale's region, e.g. "en-GB" -> "GB".
      (typeof navigator !== 'undefined' && navigator.language
        ? new Intl.Locale(navigator.language).maximize().region
        : undefined) ??
      // Fall back to the timezone's region, e.g. "Europe/London" -> "GB".
      (() => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
        const city = tz.split('/')[1];
        if (!city) return undefined;
        try {
          return new Intl.Locale(`und-${city}`).maximize().region;
        } catch {
          return undefined;
        }
      })();
    if (!region) return null;
    const code = REGION_CURRENCY[region.toUpperCase()];
    return code && isKnownCurrency(code) ? code : null;
  } catch {
    return null;
  }
}

/** Metadata for a currency, or undefined if we cannot price it. */
export function currencyInfo(code: CurrencyCode): CurrencyInfo | undefined {
  return CURRENCY_META[code];
}

/** True when the app knows this currency, so callers can reject an unknown code
    instead of storing an amount they can never label or convert. */
export function isKnownCurrency(code: CurrencyCode): boolean {
  return code in CURRENCY_META;
}

/** How many decimals this currency uses. 32 currencies use none — the yen, the
    won, the dong — so a fixed 2 would be wrong for them. */
export function decimalsFor(code: CurrencyCode): number {
  return CURRENCY_META[code]?.decimals ?? 2;
}

/** The bare symbol for a currency, falling back to the code so an amount is
    never shown unlabelled. */
export function symbolFor(code: CurrencyCode): string {
  return CURRENCY_META[code]?.symbol ?? code;
}

/** The gap between the symbol and the amount when the symbol comes first.

    A glyph symbol sits tight against the number — "$950.00", "£1,234.50" — but a
    symbol that is really letters needs a space, or it reads as one word:
    "KWD52,000.500". This is why the symbol cannot simply be padded and trimmed. */
export function symbolSeparator(code: CurrencyCode): string {
  return /[A-Za-z]$/.test(symbolFor(code)) ? ' ' : '';
}

/** True when this currency writes its symbol after the amount, as NGN and JPY do. */
export function symbolGoesAfter(code: CurrencyCode): boolean {
  return CURRENCY_META[code]?.symbolAfter === true;
}

/** A currency's flag, or a neutral one for a currency with no single territory. */
export function flagFor(code: CurrencyCode): string {
  return CURRENCY_META[code]?.flag ?? '🏳️';
}

/** A currency's English name, falling back to the code. */
export function nameFor(code: CurrencyCode): string {
  return CURRENCY_META[code]?.name ?? code;
}

/** "a" or "an" for a currency code, so a sentence reads "an AED wallet" not
    "a AED wallet". Codes are read as letters, so the rule is the sound of the
    first letter: A, E, F, I, L, M, N, O, R, S, X take "an", and the vowel-letter
    codes that are read as a word with a consonant sound (EUR "euro", USD
    "you-ess-dee") take "a". A wrong article is cosmetic, so this is a small
    table, not a pronunciation engine. */
const AN_CODES = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'ERN', 'ETB', 'IDR', 'ILS', 'INR', 'IQD', 'IRR', 'ISK', 'NAD', 'NGN',
  'OMR', 'RSD', 'SDG', 'SLL', 'SOS', 'SRD', 'SSP', 'STN', 'SYP', 'SZL',
  'UAH', 'UGX', 'UYU', 'UZS', 'XAF', 'XCD', 'XOF', 'XPF',
]);

export function articleFor(code: CurrencyCode): 'a' | 'an' {
  return AN_CODES.has(code.toUpperCase()) ? 'an' : 'a';
}
