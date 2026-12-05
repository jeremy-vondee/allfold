/* Allfold — money: conversion and formatting.

   Pure functions. Every one takes the data it needs as an argument rather than
   reading a global, which is what makes this file portable: it is the same code
   in the browser prototype, in React Native, and in a test. The only piece of
   ambient state is the display currency, and that is passed in explicitly too.

   The rule that governs everything here: an amount is only ever converted for
   display. Stored amounts keep the currency they were made in.

   Rates are passed in, never imported. They are live data now, so a function
   that read a module-level table would silently use a stale rate the moment the
   feed refreshed. Callers hold the current rates and hand them over. */

import type { CurrencyCode } from '../types.ts';
import {
  decimalsFor, isKnownCurrency, symbolFor, symbolGoesAfter, symbolSeparator,
} from '../data/currencies.ts';

/** At or above this, a figure counts as "large" and the shorthand setting
    applies. Below it, amounts stay exact — £950 is not "0.9k".

    Set at a thousand, not ten thousand: the shorthand is there to stop a figure
    outgrowing its container, and a four-digit figure is already long enough to
    crowd a hero or a row on a narrow phone. */
export const BIG = 1000;

/** How wide a figure can get before it overflows its container. Measured in
    characters, which is close enough with tabular figures. */
export const HERO_ROOM = 12;
export const ROW_ROOM = 15;

/** Convert an amount from one currency to another.

    `gbpPerUnit` is a rate table in the one direction this app uses: GBP per 1
    unit of the currency, with GBP pinned to 1. See logic/rates.ts, where the
    provider's direction is normalised — so that inversion happens in exactly one
    place rather than here.

    The identity case short-circuits deliberately: the multiply/divide round trip
    is not exact (1 / 0.74 * 0.74 !== 1), so converting a value to the currency it
    is already in would shift the last digits. */
export function conv(
  value: number,
  from: CurrencyCode,
  to: CurrencyCode,
  gbpPerUnit: Record<CurrencyCode, number>,
): number {
  if (from === to) return value;
  const fromRate = gbpPerUnit[from] ?? 1;
  const toRate = gbpPerUnit[to] ?? 1;
  return (value * fromRate) / toRate;
}

/** The figure the other side of a cross-currency transfer implies.

    Both transfer editors show the arriving amount as the user types and the
    source amount when they type the arriving side, so the arithmetic has to be
    one rule rather than one per screen — the two copies had already started to
    drift apart in their comments, which is how a rounding fix lands in half the
    app. Rounded to the currency's own decimals because that is what actually
    lands: a bank does not deliver 18.918918.. dollars.

    `to` converts a source amount into the destination's figure; `from` goes the
    other way. Both return '' rather than NaN when there is nothing to convert,
    so a half-filled form shows a blank rather than "NaN". */
export function transferToAmount(
  fromAmount: number,
  currency: CurrencyCode,
  rate: number,
): string {
  if (!rate) return '';
  return (fromAmount * rate).toFixed(decimalsFor(currency));
}

export function transferFromAmount(
  toAmount: number,
  currency: CurrencyCode,
  rate: number,
): string {
  if (!rate) return '';
  return (toAmount / rate).toFixed(decimalsFor(currency));
}

/** Whether large amounts are written short (24.5m) or in full.

    A module-level default, set once by AppState when the setting changes, and
    read by every caller that does not pass the flag itself. This is a deliberate
    exception to the rule that money.ts reads no ambient state.

    The rule exists so that *rates* are never read from a global — a stale rate
    is a silently wrong number. This is different in type: it is a display
    preference, it is the same value everywhere on screen, and the alternative is
    threading a boolean through roughly fifty call sites and every prop between
    them, which is how the setting ends up missed on one screen and not another.

    Callers that care about the flag (the hero, a test) still pass it explicitly;
    the parameter wins over the default. */
let defaultShortNumbers = false;

/** Set the app-wide default for short numbers. Called by AppState. */
export function setDefaultShortNumbers(on: boolean): void {
  defaultShortNumbers = on;
}

/** The current app-wide default. Exported for tests. */
export function getDefaultShortNumbers(): boolean {
  return defaultShortNumbers;
}

/** The exact form: symbol, two decimals, thousands separators.

    Symbol placement comes from ICU, not from a list: en-GB puts the symbol
    first for every currency, so "₦1,850,000.00" and "¥52,000" are correct and
    "1,850,000.00 ₦" is not. An unknown currency falls back to the code, so the
    figure is never left unlabelled. */
export function fmt(value: number, currency: CurrencyCode = 'GBP'): string {
  const symbol = symbolFor(currency);
  // The currency's own decimal count, not a fixed 2: the yen has none, so
  // "¥52,000.00" would be wrong. Taken from ICU via data/currencies.ts.
  const digits = decimalsFor(currency);
  const n = Math.abs(value).toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const sign = value < 0 ? '-' : '';
  return symbolGoesAfter(currency)
    ? `${sign}${n} ${symbol}`
    : `${sign}${symbol}${symbolSeparator(currency)}${n}`;
}

/** Convert a displayed amount into integer minor units — the form money is
    stored in.

    A double cannot hold 0.1 exactly, so a running balance built from stored
    decimals drifts: add £0.10 ten times and you get 0.9999999999999999, which
    prints as £1.00 but compares as less. Integers do not drift, so the stored
    form is the smallest unit of the currency — pence, cents, kobo, satoshi-scale
    for currencies with no minor unit. The currency's own decimal count decides
    the scale, so ¥52,000 stores as 52000 and KWD 1.234 stores as 1234.

    Rounding, not truncation: 1.005 is not representable and lands just under, so
    truncating would drop a penny. */
export function toMinor(value: number, currency: CurrencyCode = 'GBP'): number {
  return Math.round(value * 10 ** decimalsFor(currency));
}

/** The inverse of toMinor: integer minor units back to a displayed amount.
    Exact for any value that round-trips through toMinor, which is every value
    the app stores. */
export function fromMinor(minor: number, currency: CurrencyCode = 'GBP'): number {
  return minor / 10 ** decimalsFor(currency);
}

/** Compact form for a figure with no room to breathe: 24.5m, 2.60m, 45.1k.

    Used by the hero cards, where a full NGN balance runs to 13 digits. */
export function abbr(value: number, currency: CurrencyCode = 'GBP'): string {
  const symbol = symbolFor(currency);
  const a = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const [n, suffix] =
    a >= 1e9 ? [(a / 1e9).toFixed(1), 'b']
    : a >= 1e6 ? [(a / 1e6).toFixed(1), 'm']
    : a >= 1e3 ? [(a / 1e3).toFixed(1), 'k']
    : [a.toFixed(0), ''];
  return symbolGoesAfter(currency)
    ? `${sign}${n}${suffix} ${symbol}`
    : `${sign}${symbol}${symbolSeparator(currency)}${n}${suffix}`;
}

/** How an amount is written: exact, or shorthand such as 24.5m.

    `room` is the width the container can show before the figure overflows.
    A figure wider than that is abbreviated whatever the setting says — a clipped
    number is worse than a short one. The setting only governs figures that are
    merely large but would still fit. */
export function figure(
  value: number,
  currency: CurrencyCode = 'GBP',
  room: number = Infinity,
  shortNumbers: boolean = defaultShortNumbers,
): string {
  const full = fmt(value, currency);
  const short = abbr(value, currency);
  if (short.length >= full.length) return full; // no room to be gained
  if (full.length > room) return short; // would overflow: always shorten
  return shortNumbers && Math.abs(value) >= BIG ? short : full;
}

/** Like fmt, but always shows the sign — a forecast needs "+£300" or "-£300",
    not an unmarked number. */
export function signFmt(
  value: number,
  currency: CurrencyCode = 'GBP',
  shortNumbers: boolean = defaultShortNumbers,
): string {
  return (value > 0 ? '+' : '') + figure(value, currency, ROW_ROOM, shortNumbers);
}

/** A hero figure, with the exact value kept alongside it so the shorthand never
    hides the real number. Returns the two parts separately so the caller decides
    how to style them; the web prototype returned one HTML string. */
export function heroFigure(
  value: number,
  currency: CurrencyCode,
  shortNumbers: boolean,
): { shown: string; full: string; abbreviated: boolean } {
  const shown = figure(value, currency, HERO_ROOM, shortNumbers);
  const full = fmt(value, currency);
  return { shown, full, abbreviated: shown !== full };
}

/** The hero string alone, for callers that only need the text. */
export function heroStr(value: number, currency: CurrencyCode, shortNumbers: boolean = defaultShortNumbers): string {
  return heroFigure(value, currency, shortNumbers).shown;
}

/** Size hint so long amounts (₦1,850,000) can shrink instead of overflowing. */
export function amountSize(value: number, currency: CurrencyCode = 'GBP'): 'normal' | 'long' | 'xlong' {
  const len = fmt(value, currency).length;
  return len > 16 ? 'xlong' : len > 12 ? 'long' : 'normal';
}

/** The font size a figure needs to fit inside a ring of `ringSize` pixels.

    Lives here, not in the chart, so it can be tested without rendering. The hole
    in the ring is a little under two thirds of its diameter, and the figure must
    fit that width. Measured by character count, which is close enough with
    tabular figures and matches how the rest of the app sizes text (see
    amountSize). */
export function donutFigureSize(
  text: string,
  ringSize: number,
  base = 18,
  min = 10,
): number {
  const room = ringSize * 0.62;
  // Measured: "£12,745.45" at 18px is 93px wide, so a character averages about
  // 0.52em. The separators are narrower than the digits, which makes this a
  // slight overestimate — it errs towards a smaller figure, never a clipped one.
  const perChar = base * 0.52;
  const fits = Math.floor(room / perChar);
  // One character of slack: the estimate is not exact, and a figure that exactly
  // fills the hole should keep the base size rather than shrink for nothing.
  if (text.length <= fits + 1) return base;
  return Math.max(min, Math.floor((base * fits) / text.length));
}

/** Re-exported so callers importing money get the currency check too. */
export { isKnownCurrency };
