/* Allfold — pies.

   A pie is a group of holdings with a *target* mix, and the point of it is the
   gap between that target and what is actually held. Set a pie to 60% one stock
   and 40% another, and a year later one has run and the other has not, so the
   real mix is 72/28. The pie is the thing that shows you that, and rebalancing is
   the act of closing the gap.

   The vocabulary is Trading 212's, because that is the product this models:
   target weight (what you want the slice to be), actual weight (what it is now),
   and rebalance (trade back to target).

   A pie is an *investment wallet*. That is the model the app already has: a
   wallet groups accounts and shows one total, and for investments the thing the
   user actually thinks in is the pie. So there is no separate Pie record to keep
   in step with the wallets — the wallet is the pie, its holdings are the slices,
   and `investment: true` is what makes it one.

   Weights are percentages and always sum to 100 across a pie's slices. Targets
   are stored per holding, so moving a holding between pies does not carry a
   weight that no longer means anything. A holding with no stored target falls
   back to an even split, which is what a fresh pie is: every slice the same. */

import type { CurrencyCode, Holding } from '../types.ts';
import { conv } from './money.ts';

/** One slice of a pie: a holding, valued, with its target and actual weights. */
export interface Slice {
  holdingId: string;
  symbol: string;
  name: string;
  /** The slice's value in the pie's own currency. */
  value: number;
  /** What proportion of the pie this slice is now, in percent. */
  actual: number;
  /** What proportion the user wants it to be, in percent. */
  target: number;
  /** `actual - target`, in percentage points. Positive means it has grown past
      its target and is a candidate to sell down; negative means it is short. */
  drift: number;
}

/** The even split for `n` slices, in percent. The remainder goes to the first
    slice so the total is exactly 100 rather than 99.999: with three slices that
    is 33.34, 33.33, 33.33 — a set a user can read and that sums to a round 100. */
export function evenSplit(n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor((100 / n) * 100) / 100;
  const out = new Array(n).fill(base);
  const rest = Math.round((100 - base * n) * 100) / 100;
  if (rest !== 0) out[0] = Math.round((out[0] + rest) * 100) / 100;
  return out;
}

/** The target weight for each holding, in percent.

    A stored target wins. Where none is stored the slice takes the even split, so
    a pie the user has not weighted yet reads as "all the same" rather than as a
    row of zeros — which is also what a fresh pie means. */
export function targetsFor(holdings: Holding[]): number[] {
  if (holdings.length === 0) return [];
  const even = evenSplit(holdings.length);
  return holdings.map((h, i) =>
    typeof h.targetWeight === 'number' && Number.isFinite(h.targetWeight) && h.targetWeight >= 0
      ? h.targetWeight
      : even[i],
  );
}

/** True when the stored targets add up to 100, within a hundredth of a percent.

    The tolerance is not laziness: weights are percentages a user types and the
    app divides, so 33.33 + 33.33 + 33.34 has to pass, and floating point makes
    that sum 99.99999999999999. A pie whose targets do not sum to 100 cannot be
    rebalanced — there is no well-defined target to trade back to — so the editor
    says so rather than silently normalising, which would move a figure the user
    set. */
export function targetsBalanced(targets: number[]): boolean {
  if (targets.length === 0) return true;
  return Math.abs(targetsSum(targets) - 100) < 0.01;
}

/** The targets added up, in percent, rounded to a hundredth so a float sum reads
    as the figure the user typed rather than as 99.99999999999999. Used by the
    editor's running total and by the refusal that names how far off a pie is. */
export function targetsSum(targets: number[]): number {
  return Math.round(targets.reduce((a, b) => a + b, 0) * 100) / 100;
}

/** True when a pie holds anything at all.

    A pie copied from a ready-made template exists before it is funded: its
    slices are real, and every one of them is worth nothing. That is not a badly
    balanced pie — there is no mix yet to be right or wrong about — so the screen
    says "not funded" instead of scoring it. Scoring it would read 0, which says
    "as wrong as possible", and that is the opposite of the truth. */
export function isFunded(slices: Slice[]): boolean {
  return slices.some((s) => s.value !== 0);
}

/** How well a pie matches its target, out of 10.

    One sentence: the score is 10 minus the total drift, halved, so that the
    worst case scores 0 and a perfect match scores 10. Total drift is the sum of
    the absolute differences, which is 0 when every slice is on target and 100
    when every slice is as wrong as it can be (a two-slice pie with all the money
    in one). Anything in between reads as a proportion of the way off, which is
    what "well balanced, 9.9" is telling the user. */
export function balanceScore(slices: Slice[]): number {
  if (slices.length === 0) return 10;
  const drift = slices.reduce((sum, s) => sum + Math.abs(s.drift), 0);
  return Math.max(0, Math.round((10 - drift / 10) * 10) / 10);
}

/** The slices of a pie: its holdings valued in the pie's own currency, each with
    its actual weight, target weight and the drift between them.

    A holding whose currency differs from the pie's is converted at the current
    rate, because a pie's slices have to be measured in one currency for the
    percentages to mean anything. A pie is a wallet, and a wallet is one
    currency — but the *instruments* inside it need not be, so a USD stock in a
    GBP pie is converted here rather than being dropped or counted at par. */
export function pieSlices(
  holdings: Holding[],
  pieCurrency: CurrencyCode,
  rates: Record<string, number>,
  /** The price to value each holding at. Defaults to the price stored on the
      holding; a caller with live quotes passes the resolved price so a pie's
      weights follow the market the way every other figure in the app does. */
  priceOf: (h: Holding) => number = (h) => h.price,
): Slice[] {
  const targets = targetsFor(holdings);
  const values = holdings.map((h) =>
    conv(h.qty * priceOf(h), h.currency, pieCurrency, rates),
  );
  const total = values.reduce((a, b) => a + b, 0);
  return holdings.map((h, i) => {
    const actual = total > 0 ? (values[i] / total) * 100 : 0;
    const target = targets[i];
    return {
      holdingId: h.id,
      symbol: h.symbol,
      name: h.name,
      value: values[i],
      actual,
      target,
      drift: actual - target,
    };
  });
}

/** The pie's total value in its own currency. */
export function pieValue(slices: Slice[]): number {
  return slices.reduce((sum, s) => sum + s.value, 0);
}

/** Sorted by target weight, descending — the order Trading 212 lists a pie's
    holdings in, and the order that puts the slices that matter first. */
export function byTargetWeight(slices: Slice[]): Slice[] {
  return [...slices].sort((a, b) => b.target - a.target || a.symbol.localeCompare(b.symbol));
}

/** One suggested trade to bring a slice back to its target. */
export interface RebalanceMove {
  holdingId: string;
  symbol: string;
  /** 'Buy' when the slice is under target, 'Sell' when it is over. */
  side: 'Buy' | 'Sell';
  /** The cash to move, in the pie's currency, always positive. */
  amount: number;
}

/** What it would take to rebalance, as a list of buys and sells.

    Deliberately a *suggestion*: this computes the trades and hands them to the
    screen, and nothing here touches the dataset. Rebalancing automatically is
    the type of feature where a bug spends real money, so the app shows the
    moves and lets the user record them — the same way it shows a rate rather
    than acting on one.

    A move smaller than `minMove` is dropped. Without a floor, a pie a hair off
    target would ask for a penny of fifty different stocks, which is noise rather
    than advice. */
export function rebalanceMoves(
  slices: Slice[],
  minMove = 1,
): RebalanceMove[] {
  const total = pieValue(slices);
  if (total <= 0) return [];
  return slices
    .map((s) => {
      const want = (s.target / 100) * total;
      const diff = want - s.value;
      return {
        holdingId: s.holdingId,
        symbol: s.symbol,
        side: (diff >= 0 ? 'Buy' : 'Sell') as 'Buy' | 'Sell',
        amount: Math.round(Math.abs(diff) * 100) / 100,
      };
    })
    .filter((m) => m.amount >= minMove)
    .sort((a, b) => b.amount - a.amount);
}
