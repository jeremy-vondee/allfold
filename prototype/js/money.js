/* ==================================================================
   Allfold — money: conversion and formatting
   ==================================================================

   How an amount is converted between currencies and written for display.
   Pure functions over a value — no DOM, no state beyond the display currency.
*/

/* Convert an amount between currencies. The identity case short-circuits: the
   multiply/divide round trip is not exact (1 / 0.74 * 0.74 != 1), so converting a
   value to the currency it is already in would shift the last digits. */
const conv = (v, cur) => cur === S.currency ? v : v * (FX[cur] ?? 1) / (FX[S.currency] ?? 1);

/* Like fmt, but always shows the sign — a forecast needs "+£300" or "-£300",
   not an unmarked number. */
const signFmt = (v, cur="GBP") => (v > 0 ? "+" : "") + figure(v, cur, ROW_ROOM);
/* The exact form: symbol, two decimals, thousands separators. A symbol-after
   currency (₦, ¥) puts the symbol last. */
const fmt = (v, cur="GBP") => {
  const s = (SYMBOL[cur] ?? (cur + " ")).trim();
  const n = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = v < 0 ? "-" : "";
  return SYMBOL_AFTER[cur] ? `${sign}${n} ${s}` : `${sign}${s}${n}`;
};

/* Above this, a figure counts as "large" and the shorthand setting applies.
   Below it, everyday amounts stay exact — £1,850 is not "1.9k". */
const BIG = 10000;

/* How wide a figure can get before it overflows its container. Measured in
   characters, which is close enough with tabular figures. */
const HERO_ROOM = 12;
const ROW_ROOM = 15;

/* How an amount is written: exact, or shorthand such as 24.5m.
   `room` is the width that container can show before the figure overflows.
   A figure wider than that is abbreviated whatever the setting says — a
   clipped number is worse than a short one. The setting only governs
   figures that are merely large but would still fit. */
const figure = (v, cur="GBP", room=Infinity) => {
  const full = fmt(v, cur), short = abbr(v, cur);
  if (short.length >= full.length) return full;      // no room to be gained
  if (full.length > room) return short;              // would overflow: always shorten
  return (S.settings.shortNumbers && Math.abs(v) >= BIG) ? short : full;
};

/* A hero figure, with the exact value kept alongside it so the shorthand never
   hides the real number. */
const heroFigure = (v, cur) => {
  const shown = figure(v, cur, HERO_ROOM), full = fmt(v, cur);
  return shown === full ? full : `${shown}<span class="abbr"> (${full})</span>`;
};

/* Compact form for a figure with no room to breathe: 24.5m, 2.60m, 45.1k.
   Used by the hero cards, where a full NGN balance runs to 13 digits. */
const abbr = (v, cur="GBP") => {
  const s = (SYMBOL[cur] ?? (cur + " ")).trim();
  const a = Math.abs(v), sign = v < 0 ? "-" : "";
  const [n, suf] = a >= 1e9 ? [(a/1e9).toFixed(1), "b"]
                 : a >= 1e6 ? [(a/1e6).toFixed(1), "m"]
                 : a >= 1e3 ? [(a/1e3).toFixed(1), "k"]
                 : [a.toFixed(0), ""];
  return SYMBOL_AFTER[cur] ? `${sign}${n}${suf} ${s}` : `${sign}${s}${n}${suf}`;
};

/* Sizing class so long amounts (₦1,850,000) shrink instead of overflowing the row */
const amtCls = (v, cur="GBP") => {
  const len = fmt(v, cur).length;
  return len > 16 ? "amt xlong" : len > 12 ? "amt long" : "amt";
};

