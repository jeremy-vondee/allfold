/* Allfold — which fields the hand-entry instrument form shows, per kind.

   The hand-entry form is not one form. A share, a coin and a fixed deposit are
   different shapes of thing, and the fields a person fills in follow the kind
   they picked. The rule lives here, in one place, so the holding editor and the
   trade form cannot drift apart about what a kind needs — and so a new kind is
   a row here, not an edit in three screens.

   Two ideas decide it:

   - **A fixed-term investment is named, not tickered.** A deposit or a bill is
     sold by its terms, not quoted, so it has no symbol, no sector and no
     quantity-and-price to size — it has a principal, a rate and dates.
   - **Only an equity has an industry sector.** A share, an ETF and a fund are
     classified by industry in the allocation's sector view; a coin and a
     money-market line have no industry — their "sector" would only restate their
     kind — so the field is not offered for them. Asking for one would be a field
     with nothing real to put in it. */

import type { HoldingKind } from '../types.ts';
import { venueLabel } from './exchanges.ts';
import { isIncomeKind } from './interest.ts';
import { isTermKind } from './term.ts';

/** How each kind is named in the UI. **One map.** The picker, the allocation
    donut's slice, the holdings list heading and the catalogue subtitle all read
    it, so a fund is "Mutual fund" everywhere — it used to be "Mutual fund" in
    the picker and "Fund" in the donut, which reads as two different things. */
export const KIND_LABELS: Record<HoldingKind, string> = {
  Stock: 'Stock',
  ETF: 'ETF',
  Fund: 'Mutual fund',
  'Money market': 'Money market',
  Crypto: 'Crypto',
  Commodity: 'Commodity',
  'Fixed deposit': 'Fixed deposit',
  'Treasury bill': 'Treasury bill',
};

/** The label for a kind, or the string itself when it is not one (a cash slice,
    for instance). */
export function kindLabel(kind: HoldingKind | string): string {
  return KIND_LABELS[kind as HoldingKind] ?? kind;
}

/** The kinds with an industry sector to record: the equity instruments. A share
    is the obvious one; an ETF and a fund are baskets of shares, and the demo
    files them under a sector ("Diversified"). A coin and a money-market line are
    not equities, so they have none. */
export const SECTOR_KINDS: readonly HoldingKind[] = ['Stock', 'ETF', 'Fund'];

/** True when the hand-entry form should offer a Sector for this kind. */
export function hasSector(kind: HoldingKind): boolean {
  return SECTOR_KINDS.includes(kind);
}

/** True when a kind is known by a ticker, so the Symbol field is offered. A
    quoted instrument is bought and sold by its ticker; a fixed-term investment
    is named, and a **mutual fund** is entered by the amount put in and its rate
    — a saver knows "I put £500 in the HSBC Global Strategy", not "I hold the
    ticker HSBC-G" — so neither is asked for a symbol. The complement of the
    `symbol` flag below, exposed by name for the callers that key on it. */
export function hasSymbol(kind: HoldingKind): boolean {
  return !isTermKind(kind) && kind !== 'Fund';
}

/** True when a kind is quoted — priced by the market, bought and sold by the
    unit. The complement of a fixed-term investment. A trade is a unit-price
    buy or sell, so a term kind has no trade to record and is not offered. */
export function isQuotedKind(kind: HoldingKind): boolean {
  return !isTermKind(kind);
}

/** The kinds that can pay a dividend or a distribution: a share and an ETF.

    The upcoming-events card is gated on this rather than on `kind === 'Stock'`,
    which is what it used to be — that hid the card for every distributing ETF
    (VUSA, VWRL and the rest), so a dividend-paying ETF showed no card while the
    share beside it did. The four exclusions are each a real thing: a **fund** is
    entered by its amount and modelled as an income holding with a rate, a
    **money-market** line pays interest rather than a dividend, a **coin** pays
    none, and a **fixed term** has no market event at all. Offering the card for
    those would only ever print "no dividend recorded". */
export const DIVIDEND_KINDS: readonly HoldingKind[] = ['Stock', 'ETF'];

/** True when a kind can pay a dividend, so the upcoming-events card applies. */
export function paysDividends(kind: HoldingKind): boolean {
  return DIVIDEND_KINDS.includes(kind);
}

/** The quoted kinds, in the order the picker lists them. What a trade form
    offers, since a trade is a unit-price buy or sell. */
export const QUOTED_KINDS: readonly HoldingKind[] = [
  'Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity',
];

/** The field groups the hand-entry form shows for a kind. */
export interface InstrumentFields {
  /** The ticker. A quoted instrument has one; a fixed-term investment is named
      and a **mutual fund** is entered by its amount, so neither is asked for one
      (see `hasSymbol`). */
  symbol: boolean;
  /** The industry sector, for the sector view. Equity instruments only. */
  sector: boolean;
  /** The sizing group: the amount invested, and — for a unit-priced instrument —
      the quantity and prices beside it. A quoted kind has it; a fixed-term
      investment does not, its terms standing in its place. */
  position: boolean;
  /** The unit fields inside the sizing group — quantity, average price paid and
      current price. Asked for a unit-priced instrument (a share, an ETF, a
      money-market line, a coin) but not for a **mutual fund**, which is entered
      by the amount invested and its rate: a saver thinks "I put £500 in", not
      "I hold 37.3 units at £13.40", so the unit fields would ask for figures the
      user has no reason to have to hand. */
  units: boolean;
  /** The annual rate and its posting schedule. A fund or a money-market line. */
  income: boolean;
  /** Principal, rate-or-discount and dates. A fixed deposit or a treasury bill. */
  terms: boolean;
}

/** The fields to show for a kind. The single answer the form reads. */
export function instrumentFields(kind: HoldingKind): InstrumentFields {
  const terms = isTermKind(kind);
  const position = !terms;
  return {
    symbol: hasSymbol(kind),
    sector: hasSector(kind),
    position,
    // A mutual fund is the one quoted kind entered by amount alone. Every other
    // quoted kind — a share, an ETF, a money-market line, a coin — is sized by
    // the unit, so its quantity and prices are asked for.
    units: position && kind !== 'Fund',
    income: !terms && isIncomeKind(kind),
    terms,
  };
}

/** How a kind's label reads inside a sentence or a title: "Add fixed deposit",
    but "Add ETF" — an all-capitals label is an acronym, not a word to
    lower-case. */
export function kindTitleCase(label: string): string {
  return /^[A-Z0-9]+$/.test(label) ? label : label.toLowerCase();
}

/** What one unit of a position is called in a form label. A share and an ETF are
    bought in **shares** — that is the word a holder uses for both — while a
    unit-priced thing that is not an equity (a coin, a money-market line) is
    bought in **units**. The one place the word lives, so the holding form, the
    trade form and the holding screen cannot disagree about what the figure
    counts. A mutual fund is entered by its amount alone and never shows the
    label; a fixed term has no units at all. */
export function unitNoun(kind: HoldingKind): string {
  return kind === 'Stock' || kind === 'ETF' ? 'Shares' : 'Units';
}

/** How a holding reads in a list row or a heading. A tickered instrument reads
    as its ticker; a fund or a fixed-term investment is named rather than quoted,
    so it reads as its name — the list never shows a symbol the user never gave.
    The one place the rule lives, so the invest list, the account list and the
    holding screen cannot disagree about how a position is labelled. */
export function holdingLabel(h: { kind: HoldingKind; symbol: string; name: string }): string {
  return hasSymbol(h.kind) ? h.symbol : h.name;
}

/** The line under a holding's name on its own screen.

    A quoted instrument reads as **its ticker and the venue it trades on** —
    `CSH2 · LSE` — because that is how the user identifies it, and the kind and
    the currency are already answered by the name above and the figure below.
    Showing `MONEY MARKET · LSE · GBP` there answered three questions nobody
    asked and left out the one identifier they use.

    A fund or a fixed-term investment is not quoted, so it has no ticker to lead
    with and keeps its kind and its currency. */
export function holdingSubtitle(h: {
  kind: HoldingKind;
  symbol: string;
  currency: string;
  exchange?: string;
}): string {
  const venue = venueLabel(h.exchange);
  if (hasSymbol(h.kind)) return venue ? `${h.symbol} · ${venue}` : h.symbol;
  return venue ? `${h.kind.toUpperCase()} · ${venue} · ${h.currency}` : `${h.kind.toUpperCase()} · ${h.currency}`;
}
