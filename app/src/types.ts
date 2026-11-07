/* Allfold — domain types.

   These describe the shape of the data, not the storage. A wallet groups
   accounts; an account belongs to exactly one wallet and holds one currency;
   a holding is a position inside an investment account. */

/** An ISO 4217 code, e.g. "GBP". Kept as a string so adding a currency is data, not a code change. */
export type CurrencyCode = string;

/** A currency the app knows how to display. Generated from ICU data, so the
    decimal count is the currency's real one rather than a fixed 2. */
export interface CurrencyInfo {
  name: string;
  symbol: string;
  flag: string;
  /** Minor units used when displaying. 0 for the yen and the won, 3 for the
      Kuwaiti dinar. Taken from ICU, not assumed. */
  decimals: number;
  /** True when the symbol is written after the amount, as NGN and JPY do. */
  symbolAfter?: boolean;
}

/** A wallet groups accounts and shows one converted total.

    A wallet may be **pinned to one currency**. A pinned wallet holds only
    accounts in that currency, and its total is a plain sum — no conversion, so
    the figure is exact rather than an estimate. A wallet with no `currency` is
    multi-currency: it may hold accounts of several currencies, and its total is
    the converted estimate it always was. */
export interface Wallet {
  id: string;
  name: string;
  emoji: string;
  tint: string;
  note: string;
  /** Investment wallets are shown in the Invest tab rather than the Wallets tab. */
  investment?: boolean;
  /** The one currency this wallet holds, or absent for a multi-currency wallet. */
  currency?: CurrencyCode;
}

/** An account is where money actually sits. Its balance is always in its own currency. */
export interface Account {
  id: string;
  walletId: string;
  name: string;
  emoji: string;
  type: AccountType;
  currency: CurrencyCode;
  /** Negative means money owed, as on a credit card. Never converted in place. */
  balance: number;
}

export type AccountType =
  | 'Bank'
  | 'Cash'
  | 'Credit card'
  | 'Savings'
  | 'Investment'
  | 'Crypto'
  | 'Loan'
  | 'Asset'
  | 'Other';

export type HoldingKind = 'Stock' | 'ETF' | 'Fund' | 'Money market' | 'Crypto';

/** A position in an instrument: how much is held, what it cost, what it is worth now. */
export interface Holding {
  id: string;
  accountId: string;
  kind: HoldingKind;
  symbol: string;
  name: string;
  qty: number;
  /** Average price paid per unit, in the holding's currency. */
  avg: number;
  /** Current price per unit, in the holding's currency. Stands in for a live quote. */
  price: number;
  currency: CurrencyCode;
}

/** A searchable instrument. A stand-in for a real quote/search API. */
export interface Instrument {
  symbol: string;
  name: string;
  kind: HoldingKind;
  currency: CurrencyCode;
  exchange: string;
}

/** A category groups transactions for budgets and reports.

    Categories nest one level deep: a top-level category may have
    subcategories, but a subcategory cannot have its own children. That limit is
    deliberate — the point of a subcategory is a finer label, not an arbitrary
    tree, and one level keeps every screen (and the roll-up into reports) simple
    enough to reason about at a glance. */
export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** The category this one sits under. Absent means a top-level category. */
  parentId?: string;
}

/** One money movement. `amount` is in the account's currency and is never converted. */
export interface Transaction {
  id: string;
  accountId: string;
  date: string;
  amount: number;
  cat: string;
  payee: string;
}

/** A move between two accounts, and the one place currency is allowed to change.

    A transfer is deliberately not two transactions. Two transactions could drift
    — one deleted and the other left behind — and each would carry a category it
    has no business having, so both would land in budgets and reports as though
    money had been spent. A transfer is a single record with two legs, and every
    screen renders the leg that belongs to the account it is looking at: the
    sending account shows `fromAmount` leaving, the receiving account shows
    `toAmount` arriving. Each leg is in its own account's currency, so a GBP→NGN
    move stores pounds on one side and naira on the other and never converts.

    `rate` is the effective rate actually achieved (`toAmount / fromAmount`,
    expressed as units of the destination per unit of the source). It is stored
    rather than derived so the note can show exactly what happened at the time,
    even if one leg is later edited. */
export interface Transfer {
  id: string;
  date: string;
  fromAccountId: string;
  toAccountId: string;
  /** Amount leaving the source account, in the source account's currency. */
  fromAmount: number;
  /** Amount arriving in the destination account, in its currency. */
  toAmount: number;
  /** Destination units per source unit, as achieved. */
  rate: number;
  note: string;
}

export interface Budget {
  id: string;
  cat: string;
  limit: number;
  spent: number;
}

/** A recurring payment, either upcoming or a template for one. */
export interface Planned {
  id: string;
  payee: string;
  amount: number;
  currency: CurrencyCode;
  cat: string;
  /** ISO date of the next occurrence. */
  next: string;
  freq: string;
  /** True when this payment is scheduled but not yet used in a forecast. */
  unused?: boolean;
}

/** A named reporting window, plus the equivalent earlier window to compare against. */
export interface DateRange {
  start: string;
  end: string;
  label: string;
}

export interface PeriodRange extends DateRange {
  /** The same span one step earlier, so comparisons are like-for-like. */
  prev: DateRange;
}

/** Income, expense and net for one currency. Never mixed with another currency. */
export interface CurrencyTotals {
  currency: CurrencyCode;
  income: number;
  expense: number;
  net: number;
  count: number;
}

/** A currency ledger: the balance across its accounts, plus this month's movement. */
export interface LedgerTotals extends CurrencyTotals {
  balance: number;
  accounts: number;
}
