/* Allfold — matching the built-in instrument catalogue.

   The catalogue is the fast path for finding a holding: type a symbol or a name
   and pick it. Two places read it — the market search box (which also asks the
   provider) and the hand-entry form's autocomplete — and they must rank a match
   the same way, or "AAPL" would sort differently depending on which field the
   user typed it into. The ranking lives here, pure and tested, so the two cannot
   drift.

   The order is deliberate: a symbol whose *start* matches comes first (typing
   "AA" means AAPL, not "Vanguard"), a symbol hit beats a name hit, and ties fall
   back to the symbol alphabetically so the list is stable between keystrokes. */

import type { Instrument } from '../types.ts';

/** Catalogue instruments matching `query`, best first.

    `query` is matched against the symbol and the name, case-insensitively. A
    blank query yields nothing — the list is a suggestion while typing, not a
    browse. `limit` caps the result so a one-letter query does not return the
    whole catalogue. */
export function suggestInstruments(
  catalogue: readonly Instrument[],
  query: string,
  limit = 8,
): Instrument[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { i: Instrument; rank: number }[] = [];
  for (const i of catalogue) {
    const symbol = i.symbol.toLowerCase();
    const name = i.name.toLowerCase();
    const rank =
      symbol.startsWith(q) ? 0
        : symbol.includes(q) ? 1
          : name.includes(q) ? 2
            : -1;
    if (rank >= 0) scored.push({ i, rank });
  }
  scored.sort((a, b) => a.rank - b.rank || a.i.symbol.localeCompare(b.i.symbol));
  return scored.slice(0, limit).map((s) => s.i);
}
