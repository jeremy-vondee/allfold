/* Allfold — ready-made pies.

   Trading 212's "copy a ready-made pie": a starting allocation the user can take
   as-is and then change, rather than inventing a mix of instruments from nothing.

   A template is **targets, not positions**. It says what proportion each slice
   should be, and creates the slices unfunded — no quantity, so no money is
   invented. Copying "Global tracker" gives you a pie that is ready to be funded;
   it does not put £10,000 of somebody else's money in your portfolio. That
   distinction is why `PieSliceTemplate` has no quantity: a template that carried
   one would be fabricating a position the user never bought.

   Every slice is a **Stock**, because a pie is a stock mix — see
   `pieSlicesForWallet` in logic/finance.ts. A template offering an ETF slice
   would be refused by `createPie`, so the two cannot disagree.

   Every template's weights sum to exactly 100, because a pie whose targets do
   not sum to 100 cannot be rebalanced — see `targetsBalanced` in logic/pie.ts.
   A test asserts it, so a hand-edited weight cannot quietly break the model. */

import type { CurrencyCode, HoldingKind } from '../types.ts';

/** One slice of a ready-made pie: which instrument, and what share of the pie it
    is meant to be. No quantity — a template is a target, not a position. */
export interface PieSliceTemplate {
  symbol: string;
  name: string;
  kind: HoldingKind;
  /** The industry, for the sector view. Absent where the catalogue has none. */
  sector?: string;
  /** The instrument's own currency, which may differ from the pie's. */
  currency: CurrencyCode;
  /** Share of the pie, in percent. */
  targetWeight: number;
}

export interface PieTemplate {
  name: string;
  emoji: string;
  tint: string;
  note: string;
  /** The slices, and what share each is meant to be. */
  slices: readonly PieSliceTemplate[];
}

export const PIE_TEMPLATES: readonly PieTemplate[] = [
  {
    name: 'Global tracker',
    emoji: '🌍',
    tint: '#2f6bff',
    note: 'A spread of large names across the world',
    slices: [
      { symbol: 'AAPL', name: 'Apple Inc.', kind: 'Stock', sector: 'Technology', currency: 'USD', targetWeight: 25 },
      { symbol: 'MSFT', name: 'Microsoft Corporation', kind: 'Stock', sector: 'Technology', currency: 'USD', targetWeight: 25 },
      { symbol: 'SHEL', name: 'Shell plc', kind: 'Stock', sector: 'Energy', currency: 'GBP', targetWeight: 25 },
      { symbol: 'ASML', name: 'ASML Holding N.V.', kind: 'Stock', sector: 'Technology', currency: 'EUR', targetWeight: 25 },
    ],
  },
  {
    name: 'Tech growth',
    emoji: '🚀',
    tint: '#7b5cff',
    note: 'Four large technology names, equal weight',
    slices: [
      { symbol: 'AAPL', name: 'Apple Inc.', kind: 'Stock', sector: 'Technology', currency: 'USD', targetWeight: 25 },
      { symbol: 'MSFT', name: 'Microsoft Corporation', kind: 'Stock', sector: 'Technology', currency: 'USD', targetWeight: 25 },
      { symbol: 'NVDA', name: 'NVIDIA Corporation', kind: 'Stock', sector: 'Technology', currency: 'USD', targetWeight: 25 },
      { symbol: 'ASML', name: 'ASML Holding N.V.', kind: 'Stock', sector: 'Technology', currency: 'EUR', targetWeight: 25 },
    ],
  },
  {
    name: 'Dividend income',
    emoji: '💷',
    tint: '#0b7a3c',
    note: 'Established UK payers',
    slices: [
      { symbol: 'SHEL', name: 'Shell plc', kind: 'Stock', sector: 'Energy', currency: 'GBP', targetWeight: 30 },
      { symbol: 'HSBA', name: 'HSBC Holdings plc', kind: 'Stock', sector: 'Financials', currency: 'GBP', targetWeight: 30 },
      { symbol: 'BP', name: 'BP plc', kind: 'Stock', sector: 'Energy', currency: 'GBP', targetWeight: 20 },
      { symbol: 'LLOY', name: 'Lloyds Banking Group plc', kind: 'Stock', sector: 'Financials', currency: 'GBP', targetWeight: 20 },
    ],
  },
  {
    name: 'All-weather',
    emoji: '⚖️',
    tint: '#00b8d9',
    note: 'Steady names across sectors, more weight to the defensive ones',
    slices: [
      { symbol: 'AZN', name: 'AstraZeneca plc', kind: 'Stock', sector: 'Health care', currency: 'GBP', targetWeight: 30 },
      { symbol: 'VOD', name: 'Vodafone Group plc', kind: 'Stock', sector: 'Communication services', currency: 'GBP', targetWeight: 20 },
      { symbol: 'SHEL', name: 'Shell plc', kind: 'Stock', sector: 'Energy', currency: 'GBP', targetWeight: 25 },
      { symbol: 'HSBA', name: 'HSBC Holdings plc', kind: 'Stock', sector: 'Financials', currency: 'GBP', targetWeight: 25 },
    ],
  },
];

/** The templates not already used, matched on name — offering "Tech growth" to
    someone who already has one just leads to a name clash. Case-insensitive,
    because "tech growth" is the same pie. */
export function remainingPieTemplates(
  existingNames: readonly string[],
  catalogue: readonly PieTemplate[] = PIE_TEMPLATES,
): PieTemplate[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return catalogue.filter((t) => !have.has(t.name.trim().toLowerCase()));
}
