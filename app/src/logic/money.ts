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

/** Above this, a figure counts as "large" and the shorthand setting applies.
    Below it, everyday amounts stay exact — £1,850 is not "1.9k". */
export const BIG = 10000;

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
  shortNumbers = false,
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
  shortNumbers = false,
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
export function heroStr(value: number, currency: CurrencyCode, shortNumbers = false): string {
  return heroFigure(value, currency, shortNumbers).shown;
}

/** Size hint so long amounts (₦1,850,000) can shrink instead of overflowing. */
export function amountSize(value: number, currency: CurrencyCode = 'GBP'): 'normal' | 'long' | 'xlong' {
  const len = fmt(value, currency).length;
  return len > 16 ? 'xlong' : len > 12 ? 'long' : 'normal';
}

/** Re-exported so callers importing money get the currency check too. */
export { isKnownCurrency };
