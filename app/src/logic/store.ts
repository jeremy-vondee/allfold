/* Allfold — the local data store.

   The app used to open on `demoData()`: a fixed seed, read-only, nothing saved.
   This is the layer that makes it real. It owns one blob — the user's wallets,
   accounts, holdings, transactions, budgets and planned payments — and reads and
   writes it whole through the `KeyValueStore` seam, so the web build and a native
   build can differ in where the bytes live without a screen knowing.

   Two decisions worth stating plainly, because everything else depends on them:

   1. Money is stored as integer minor units. A double cannot hold 0.1 exactly,
      so a balance built from stored decimals drifts. Every amount is converted on
      the way in (`toMinor`) and out (`fromMinor`). Nothing outside this file
      should see a minor unit; nothing inside it should see a decimal.

   2. The store validates what it reads. A blob can be old, hand-edited, or
      half-written, and the app must still open. Anything that fails a check is
      dropped rather than trusted, and a blob that cannot be read at all falls
      back to the seed — losing edits, but never showing a broken screen.

   Amounts live in a flat "stored" shape (minor units, currency alongside) rather
   than the domain types the screens use. That keeps the conversion in one place:
   `loadData` produces the domain shape, `saveData` consumes it. */

import type {
  Account, AccountType, Budget, Pause, Category, Goal, GoalContribution, GoalPerson, GoalShared, Holding, HoldingType, Invoice,
  InvoiceDetails,
  InvoiceDirection, Planned, PlannedKind, Trade, TradeSide, Transaction, Transfer, Wallet,
} from '../types.ts';
import type { CurrencyCode, DebtFrequency, RateType } from '../types.ts';
import { AUTO_POST_FREQUENCIES, DEBT_FREQUENCIES, RATE_TYPES, type AutoPostFrequency } from '../types.ts';
import { isKnownCurrency } from '../data/currencies.ts';
import { catalogueCategories } from '../data/categories.ts';
import { fromMinor, toMinor } from './money.ts';
import { readJson, writeJson, type KeyValueStore } from './storage.ts';
import { LEAD_TIMES, type LeadTime } from './notify.ts';
import type { Rates } from './rates.ts';
import { seedRates } from './rates.ts';
import type { Quotes } from './quotes.ts';
import { DEMO_TODAY } from './finance.ts';
import type { Result } from './mutate.ts';
import {
  ACCOUNTS, BUDGETS, CATEGORIES, GOALS, GOAL_CONTRIBUTIONS, HOLDINGS, INVOICES, PLANNED, TRADES, TRANSACTIONS, TRANSFERS, WALLETS,
} from '../data/demo.ts';

/** The key the whole dataset lives under. One blob, not a table per type: the
    dataset is small (thousands of rows at most), it is always read whole on
    open, and a single write is atomic where several are not. If it ever grows
    past that, this is the file that changes to SQLite, behind the same shape. */
export const DATA_KEY = 'allfold.data.v1';

/* ---------------- the stored shape ---------------- */

/** An account as stored: the balance is minor units of `currency`. */
interface StoredAccount {
  id: string;
  walletId: string;
  name: string;
  emoji: string;
  type: AccountType;
  currency: CurrencyCode;
  balanceMinor: number;
  /** Optional: absent means counted, so a blob written before excluding existed
      loads unchanged. */
  excluded?: boolean;
}

/** A holding as stored: quantity stays fractional (shares are not integers), the
    two prices are minor units. */
interface StoredHolding {
  id: string;
  accountId: string;
  type: HoldingType;
  symbol: string;
  name: string;
  qty: number;
  /** A price is not an amount of money. A penny stock trades at 0.0012, which a
      currency with two decimals cannot hold, so prices are stored as the number
      the user entered — raw, like `qty`. Rounding them to minor units saved a
      sub-penny position with a price of zero. `avgMinor`/`priceMinor` are the
      fields an older blob carries; both are read, and only the raw ones written. */
  avg?: number;
  price?: number;
  avgMinor?: number;
  priceMinor?: number;
  currency: CurrencyCode;
  /** Optional: a hand-entered instrument has no catalogue entry to take a sector
      from, and an absent sector is honest where a guessed one is not. */
  sector?: string;
  /** Optional: where the instrument trades (`LSE`, `NASDAQ`). Absent on a
      hand-entered instrument and on a fund or term, so a blob written before it
      existed loads unchanged. */
  exchange?: string;
  /** Optional: the target share of the holding's pie, in percent. Absent means
      even split, so a blob written before pies existed loads unchanged. */
  targetWeight?: number;
  /** Optional: the terms of a fixed deposit or treasury bill. Absent on every
      other type, so a blob written before these existed loads unchanged. */
  term?: StoredTerm;
  /** Optional: the annual rate a fund or money-market line pays, in percent.
      Absent on everything that is not an income type. */
  rate?: number;
  /** How that rate is quoted — AER, gross, and so on. A plain string so a blob
      written before rate types existed loads unchanged. */
  rateType?: string;
  /** The date income began accruing, when the user gave one. */
  rateStart?: string;
  /** The rate history: the rate in force before the current one, each with the
      day it took effect, oldest first. Absent when the rate has never changed. */
  rateChanges?: StoredRateChange[];
  /** How often the income is posted as entries of its own. Absent means it is
      not posted automatically. */
  autoPost?: string;
  /** Optional: absent means counted, so a blob written before excluding existed
      loads unchanged. */
  excluded?: boolean;
  /** The user-recorded payment date for the holding's next dividend, `YYYY-MM-DD`.
      Absent when the user has not recorded one — the feed carries none, and the
      app never guesses it. */
  dividendPayDate?: string;
  /** The user's reminder for the holding's next dividend. `lead` is a plain
      string so a blob written before dividend reminders existed loads unchanged. */
  dividendReminder?: { exDate: string; lead: string };
}

/** The terms as stored: the two money figures are minor units of the holding's
    currency, like every other amount; the rate is a plain percent, not money, so
    it is a bare number. */
interface StoredTerm {
  principalMinor: number;
  faceValueMinor: number;
  start: string;
  maturity: string;
  rate?: number;
  /** How the rate is quoted — AER, gross, and so on. A plain string so a blob
      written before rate types existed loads unchanged. */
  rateType?: string;
  /** How often the interest is posted as entries of its own. Absent means it is
      not posted automatically. */
  autoPost?: string;
  /** ISO date the term was redeemed. Absent means it is not closed. */
  redeemed?: string;
  /** Id of the holding a rollover created. Absent means no rollover. */
  rolledInto?: string;
  /** Id of the term this one rolled from. Absent means it was bought outright. */
  rolledFrom?: string;
  /** What an early withdrawal kept back, in minor units. Absent means the term
      ran to maturity. */
  penaltyMinor?: number;
  clawbackMinor?: number;
  paidMinor?: number;
}

/** A rate that took effect from a date, as stored. The rate is a plain percent,
    not money, so it is a bare number. */
interface StoredRateChange {
  from: string;
  rate: number;
}

/** A transaction as stored: the amount is minor units of the account's currency,
    which is looked up from the account rather than repeated here. */
interface StoredTransaction {
  id: string;
  accountId: string;
  date: string;
  amountMinor: number;
  cat: string;
  payee: string;
  /** The idempotency key on an entry the app posted by itself. Absent on every
      transaction the user entered. */
  auto?: string;
  /** Set on a payment recorded against a debt — see `Transaction.debtId`. */
  debtId?: string;
  /** Set on a movement inside the app — see `Transaction.internal`. Written only
      when true, so an ordinary entry keeps its byte-for-byte shape. */
  internal?: boolean;
}

/** A transfer as stored: each leg is minor units of its own account's currency,
    and the rate is a plain ratio, not money, so it is stored as a number. */
interface StoredTransfer {
  id: string;
  date: string;
  fromAccountId: string;
  toAccountId: string;
  fromMinor: number;
  toMinor: number;
  rate: number;
  note: string;
}

/** A trade as stored. The cash impact is minor units — `feeMinor` and `cashMinor`
    of the account's currency, `realisedMinor` of the account's — but the price is
    stored raw, like a holding's, because a price is not money. The account's
    currency is looked up from the holding rather than repeated, as with a
    transaction. */
interface StoredTrade {
  id: string;
  holdingId: string;
  date: string;
  side: TradeSide;
  qty: number;
  price?: number;
  /** Written before prices were stored raw; still read. */
  priceMinor?: number;
  currency: CurrencyCode;
  feeMinor: number;
  /** The FX conversion fee, in the account's currency. Absent on a trade that
      converted nothing, which is what keeps an old blob without this field
      loading unchanged. */
  fxFeeMinor?: number;
  fxRate: number;
  cashMinor: number;
  realisedMinor?: number;
  note: string;
}

/** A budget as stored: minor units of the primary currency, which is where
    budgets are set and read. */
interface StoredBudget {
  id: string;
  cat: string;
  limitMinor: number;
  spentMinor: number;
  /** Absent on a budget that has never been paused, and on every blob written
      before pausing existed — which reads as "running", exactly right. */
  pausedAt?: string;
  pauses?: Pause[];
}

/** A planned payment as stored: minor units of its own currency. Every field
    added after the first shape is optional, so a blob written before plans could
    repeat, transfer or change amount still loads as the plan it was. */
interface StoredPlanned {
  id: string;
  payee: string;
  amountMinor: number;
  currency: CurrencyCode;
  cat: string;
  next: string;
  freq: string;
  kind?: PlannedKind;
  accountId?: string;
  toAccountId?: string;
  amountChanges?: { on: string; amountMinor: number }[];
  settled?: {
    date: string; status: 'confirmed' | 'dismissed' | 'moved'; to?: string; amountMinor: number;
    /** Minor units of the destination account's currency. */
    toAmountMinor?: number;
  }[];
  unused?: boolean;
}

/** An invoice as stored: minor units of its own currency. */
interface StoredInvoice {
  id: string;
  payee: string;
  amountMinor: number;
  currency: CurrencyCode;
  /** Absent for an incoming invoice (the common case), so a blob written before
      direction existed and a fresh incoming invoice share one stored shape. */
  direction?: InvoiceDirection;
  due: string;
  paid?: string;
  note: string;
  /** The optional details, when any were given. Absent on a simple invoice and
      on a blob written before details existed, which is why it is optional. */
  details?: InvoiceDetails;
}

/** A goal as stored: the target is minor units of the goal's own currency. */
interface StoredGoal {
  id: string;
  name: string;
  emoji: string;
  targetMinor: number;
  currency: CurrencyCode;
  due: string;
  created: string;
  note?: string;
  /** Absent unless the goal is paused, so a goal that never was stores exactly
      what it always did. */
  pausedAt?: string;
  pauses?: Pause[];
  /** Absent on a personal goal, so a goal that was never shared stores exactly
      what it always did. */
  shared?: StoredGoalShared;
  /** Present on a debt and absent on a savings goal, so a goal stores exactly
      what it always did unless it is a debt. */
  debt?: StoredDebtTerms;
}

/** A debt's terms as stored. The payment is minor units like every other
    amount; the rate and the day count are plain numbers. */
interface StoredDebtTerms {
  rate: number;
  rateType: RateType;
  everyDays: number;
  paymentMinor: number;
  frequency: DebtFrequency;
}

/** A second person on a shared goal, as stored. Their monthly amount is minor
    units like everything else, converted in this file and nowhere else. */
interface StoredGoalPerson {
  id: string;
  name: string;
  monthlyMinor?: number;
  pausedAt?: string;
  leftAt?: string;
}

interface StoredGoalShared {
  people: StoredGoalPerson[];
  meMonthlyMinor?: number;
  mePausedAt?: string;
  meLeftAt?: string;
  invite?: string;
}

/** A contribution to a goal, as stored: minor units of the goal's currency. */
interface StoredGoalContribution {
  id: string;
  goalId: string;
  amountMinor: number;
  date: string;
  /** Whose top-up it is on a shared goal; absent for the owner's. */
  by?: string;
}

export interface StoredData {
  version: 1;
  /** The revision of the *sample* ledger this blob holds. Written only when the
      seed is, and dropped by every real save (`toStored` never writes it), so its
      presence means "nothing the user typed is in here". `loadData` uses it to
      hand an untouched demo the current one; a ledger without it is never
      touched, however old. */
  demo?: number;
  /** Which catalogue the categories were seeded from. A blob written before
      this field existed is treated as version 0 and topped up on load, so a
      release that adds categories reaches an existing install instead of
      leaving the picker short. See `mergeCatalogue`. */
  catalogueVersion?: number;
  wallets: Wallet[];
  accounts: StoredAccount[];
  holdings: StoredHolding[];
  categories: Category[];
  transactions: StoredTransaction[];
  /** Optional so a blob written before transfers existed still parses — it is
      simply a dataset with no transfers, not a broken one. */
  transfers?: StoredTransfer[];
  /** Optional for the same reason: a blob written before trades existed is a
      dataset whose holdings were entered directly, with no trade history. */
  trades?: StoredTrade[];
  budgets: StoredBudget[];
  planned: StoredPlanned[];
  /** Optional so a blob written before invoices existed still parses — it is a
      dataset with no debts recorded, not a broken one. */
  invoices?: StoredInvoice[];
  /** Optional so a blob written before goals existed still parses — it is a
      dataset with no savings goals, not a broken one. */
  goals?: StoredGoal[];
  /** Optional for the same reason: a blob written before goals existed is a
      dataset whose goals have no top-ups behind them. */
  goalContributions?: StoredGoalContribution[];
}

/* ---------------- the domain shape the screens use ---------------- */

/** Everything a screen needs, in the shape `logic/finance.ts` already expects,
    plus the accounts and categories it resolves ids against. Rates and `today`
    are attached by the caller, not stored: rates are live, and "today" is a
    property of the moment, not of the data. */
export interface LoadedData {
  wallets: Wallet[];
  accounts: Account[];
  holdings: Holding[];
  categories: Category[];
  transactions: Transaction[];
  transfers: Transfer[];
  trades: Trade[];
  budgets: Budget[];
  planned: Planned[];
  invoices: Invoice[];
  goals: Goal[];
  goalContributions: GoalContribution[];
}

/* ---------------- validation ---------------- */

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const ACCOUNT_TYPES: readonly AccountType[] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];
const HOLDING_TYPES: readonly HoldingType[] = [
  'Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity', 'Fixed deposit', 'Treasury bill',
];

const okTerm = (v: unknown): boolean => {
  const t = v as StoredTerm;
  return (
    !!t && isNum(t.principalMinor) && isNum(t.faceValueMinor) &&
    isStr(t.start) && isStr(t.maturity) &&
    (t.rate === undefined || isNum(t.rate)) &&
    (t.rateType === undefined || RATE_TYPES.includes(t.rateType as RateType)) &&
    (t.autoPost === undefined || AUTO_POST_FREQUENCIES.includes(t.autoPost as AutoPostFrequency)) &&
    (t.redeemed === undefined || isStr(t.redeemed)) &&
    (t.rolledInto === undefined || isStr(t.rolledInto)) &&
    (t.rolledFrom === undefined || isStr(t.rolledFrom)) &&
    (t.penaltyMinor === undefined || isNum(t.penaltyMinor)) &&
    (t.clawbackMinor === undefined || isNum(t.clawbackMinor)) &&
    (t.paidMinor === undefined || isNum(t.paidMinor))
  );
};

/** Keep only the entries that pass `ok`. Used for every list, so one bad row
    cannot discard the rest. */
function keep<T>(list: unknown, ok: (v: unknown) => boolean): T[] {
  return Array.isArray(list) ? (list.filter(ok) as T[]) : [];
}

const okAccount = (v: unknown): boolean => {
  const a = v as StoredAccount;
  return (
    !!a && isStr(a.id) && isStr(a.walletId) && isStr(a.name) &&
    ACCOUNT_TYPES.includes(a.type) && isKnownCurrency(a.currency) && isNum(a.balanceMinor) &&
    (a.excluded === undefined || typeof a.excluded === 'boolean')
  );
};

const okRateChange = (v: unknown): boolean => {
  const c = v as StoredRateChange;
  return !!c && isStr(c.from) && isNum(c.rate) && c.rate >= 0;
};

const okDividendReminder = (v: unknown): boolean => {
  const r = v as { exDate?: unknown; lead?: unknown };
  return !!r && isStr(r.exDate) && LEAD_TIMES.includes(r.lead as LeadTime);
};

const okHolding = (v: unknown): boolean => {
  const h = v as StoredHolding;
  return (
    !!h && isStr(h.id) && isStr(h.accountId) && HOLDING_TYPES.includes(h.type) &&
    isStr(h.symbol) && isNum(h.qty) &&
    (isNum(h.avg) || isNum(h.avgMinor)) && (isNum(h.price) || isNum(h.priceMinor)) &&
    isKnownCurrency(h.currency) &&
    (h.term === undefined || okTerm(h.term)) &&
    (h.targetWeight === undefined || (isNum(h.targetWeight) && h.targetWeight >= 0)) &&
    (h.rate === undefined || isNum(h.rate)) &&
    (h.rateType === undefined || RATE_TYPES.includes(h.rateType as RateType)) &&
    (h.rateStart === undefined || isStr(h.rateStart)) &&
    (h.rateChanges === undefined || (Array.isArray(h.rateChanges) && h.rateChanges.every(okRateChange))) &&
    (h.autoPost === undefined || AUTO_POST_FREQUENCIES.includes(h.autoPost as AutoPostFrequency)) &&
    (h.excluded === undefined || typeof h.excluded === 'boolean') &&
    (h.dividendPayDate === undefined || isStr(h.dividendPayDate)) &&
    (h.dividendReminder === undefined || okDividendReminder(h.dividendReminder))
  );
};

const TRADE_SIDES: readonly TradeSide[] = ['Buy', 'Sell'];

const okTrade = (v: unknown): boolean => {
  const t = v as StoredTrade;
  return (
    !!t && isStr(t.id) && isStr(t.holdingId) && isStr(t.date) &&
    TRADE_SIDES.includes(t.side) && isNum(t.qty) && (isNum(t.price) || isNum(t.priceMinor)) &&
    isKnownCurrency(t.currency) && isNum(t.feeMinor) && isNum(t.fxRate) &&
    (t.fxFeeMinor === undefined || isNum(t.fxFeeMinor)) &&
    isNum(t.cashMinor) && (t.realisedMinor === undefined || isNum(t.realisedMinor)) &&
    isStr(t.note)
  );
};

const okTransaction = (v: unknown): boolean => {
  const t = v as StoredTransaction;
  return (
    !!t && isStr(t.id) && isStr(t.accountId) && isStr(t.date) && isStr(t.cat) &&
    isStr(t.payee) && isNum(t.amountMinor) &&
    (t.auto === undefined || isStr(t.auto)) &&
    (t.debtId === undefined || isStr(t.debtId)) &&
    (t.internal === undefined || typeof t.internal === 'boolean')
  );
};

/** A debt's terms are readable only when the rate, the day count and the
    payment are numbers and the rate type and frequency are ones the app knows.
    A debt with a broken block is dropped rather than read as a savings goal,
    which would show its target as an amount saved. */
const okDebtTerms = (v: unknown): boolean => {
  const d = v as StoredDebtTerms;
  return (
    !!d && isNum(d.rate) && isNum(d.everyDays) && isNum(d.paymentMinor) &&
    RATE_TYPES.includes(d.rateType) &&
    (DEBT_FREQUENCIES as readonly string[]).includes(d.frequency)
  );
};

const okBudget = (v: unknown): boolean => {
  const b = v as StoredBudget;
  if (!(!!b && isStr(b.id) && isStr(b.cat) && isNum(b.limitMinor) && isNum(b.spentMinor))) return false;
  if (b.pausedAt !== undefined && !isStr(b.pausedAt)) return false;
  if (b.pauses !== undefined) {
    if (!Array.isArray(b.pauses)) return false;
    if (!b.pauses.every((x) => !!x && isStr(x.from) && (x.to === undefined || isStr(x.to)))) return false;
  }
  return true;
};

const okPlanned = (v: unknown): boolean => {
  const p = v as StoredPlanned;
  if (
    !p || !isStr(p.id) || !isStr(p.payee) || !isNum(p.amountMinor) ||
    !isKnownCurrency(p.currency) || !isStr(p.cat) || !isStr(p.next) || !isStr(p.freq)
  ) return false;
  // A hand-edited blob with an unknown kind is a plan whose direction nobody can
  // state; dropping it is the same rule as every other bad row.
  if (p.kind !== undefined && p.kind !== 'out' && p.kind !== 'in' && p.kind !== 'transfer') return false;
  return true;
};

/** The settled and amount-change lists are cleaned entry by entry rather than
    dropping the whole plan: one unreadable row in a year of history costs that
    row, not the plan and its reminders. */
const keepSettled = (v: unknown): StoredPlanned['settled'] => {
  if (!Array.isArray(v)) return undefined;
  const rows = v.filter(
    (r): r is NonNullable<StoredPlanned['settled']>[number] =>
      !!r && isStr(r.date) && isNum(r.amountMinor) &&
      (r.status === 'confirmed' || r.status === 'dismissed' || r.status === 'moved'),
  );
  return rows.length ? rows : undefined;
};

const keepAmountChanges = (v: unknown): StoredPlanned['amountChanges'] => {
  if (!Array.isArray(v)) return undefined;
  const rows = v.filter(
    (r): r is NonNullable<StoredPlanned['amountChanges']>[number] =>
      !!r && isStr(r.on) && isNum(r.amountMinor),
  );
  return rows.length ? rows : undefined;
};

/** An invoice must name who owes, an amount and a due date. `paid` is optional —
    its absence is exactly what "still owed" means — but when present it must be
    a string, or a hand-edited blob could store a settlement that never happened.
    `direction` is optional too, and when present it must be one of the two known
    values: a hand-edited blob with `direction: "sideways"` is dropped rather than
    read as an incoming invoice it is not. */
const okInvoice = (v: unknown): boolean => {
  const i = v as StoredInvoice;
  return (
    !!i && isStr(i.id) && isStr(i.payee) && isNum(i.amountMinor) &&
    isKnownCurrency(i.currency) && isStr(i.due) && isStr(i.note) &&
    (i.direction === undefined || i.direction === 'in' || i.direction === 'out') &&
    (i.paid === undefined || isStr(i.paid)) &&
    okInvoiceDetails(i.details)
  );
};

/** The optional details, when present, must be an object whose every value is a
    string. A hand-edited blob with a number or a nested object is dropped rather
    than trusted, so a bad detail cannot reach the PDF and be printed as junk. */
const okInvoiceDetails = (v: unknown): boolean => {
  if (v === undefined) return true;
  if (typeof v !== 'object' || v === null) return false;
  return Object.values(v as Record<string, unknown>).every(isStr);
};

/** A goal must name itself, a target and a due date, in a currency the app
    knows. `created` is required too: without it a goal made near a month's end
    would be told it missed a month it was never around for. A goal missing any
    of these is dropped rather than guessed at — a goal with no target is not a
    goal, and inventing one would put a figure on screen the user never set. */
const okGoal = (v: unknown): boolean => {
  const g = v as StoredGoal;
  return (
    !!g && isStr(g.id) && isStr(g.name) && isStr(g.emoji) &&
    isNum(g.targetMinor) && isKnownCurrency(g.currency) &&
    isStr(g.due) && isStr(g.created) &&
    (g.note === undefined || isStr(g.note)) &&
    (g.pausedAt === undefined || isStr(g.pausedAt)) &&
    (g.pauses === undefined ||
      (Array.isArray(g.pauses) &&
        g.pauses.every((x) => !!x && isStr(x.from) && (x.to === undefined || isStr(x.to))))) &&
    (g.shared === undefined || okGoalShared(g.shared)) &&
    (g.debt === undefined || okDebtTerms(g.debt))
  );
};

/** A shared goal's people must each be nameable and individually readable. A
    person with no id or no name is dropped with the goal rather than kept as a
    row nothing can label — the same rule every other stored row follows. */
const okGoalShared = (v: unknown): boolean => {
  const sh = v as StoredGoalShared;
  return (
    !!sh && Array.isArray(sh.people) &&
    sh.people.every(
      (x) => !!x && isStr(x.id) && isStr(x.name) &&
        (x.monthlyMinor === undefined || isNum(x.monthlyMinor)) &&
        (x.pausedAt === undefined || isStr(x.pausedAt)) &&
        (x.leftAt === undefined || isStr(x.leftAt)),
    ) &&
    (sh.meMonthlyMinor === undefined || isNum(sh.meMonthlyMinor)) &&
    (sh.mePausedAt === undefined || isStr(sh.mePausedAt)) &&
    (sh.meLeftAt === undefined || isStr(sh.meLeftAt)) &&
    (sh.invite === undefined || isStr(sh.invite))
  );
};

/** A contribution must name its goal, an amount and a date. Its goal need not
    still exist — a contribution to a goal that has gone is dropped by
    `fromStored`, which is where the goal list is known. */
const okGoalContribution = (v: unknown): boolean => {
  const c = v as StoredGoalContribution;
  return (
    !!c && isStr(c.id) && isStr(c.goalId) && isNum(c.amountMinor) && isStr(c.date) &&
    (c.by === undefined || isStr(c.by))
  );
};

/** A transfer must name two different accounts and carry both legs as numbers.
    A malformed one is dropped rather than guessed at, because a half-readable
    transfer would move a balance the wrong way. */
const okTransfer = (v: unknown): boolean => {
  const t = v as StoredTransfer;
  return (
    !!t && isStr(t.id) && isStr(t.date) && isStr(t.fromAccountId) && isStr(t.toAccountId) &&
    t.fromAccountId !== t.toAccountId && isNum(t.fromMinor) && isNum(t.toMinor) &&
    isNum(t.rate) && isStr(t.note)
  );
};

/** Read a stored blob, validating every list. Returns null when there is nothing
    usable, so the caller can fall back to the seed rather than render an empty
    app.

    "Nothing usable" and "an empty ledger" are different states and must not be
    conflated. A blob whose `wallets` is absent or not a list is corrupt — there is
    nothing to trust — so it returns null and the caller decides what to do. A blob
    whose `wallets` is a list that happens to be empty is a real, valid, empty
    ledger and round-trips as one. Treating the two the same meant a user who
    deleted everything got the demo data back on the next load, because an empty
    ledger was indistinguishable from a broken one. */
/** A holding saved before the field was renamed from `kind` to `type` carries
    the old key. Read it, so a ledger written by an older build keeps its
    positions instead of loading as an investment-free wallet. */
const withType = (v: unknown): unknown => {
  const h = v as { type?: unknown; kind?: unknown };
  return h && typeof h === 'object' && h.type === undefined && typeof h.kind === 'string'
    ? { ...h, type: h.kind }
    : v;
};

export function parseStored(raw: unknown): StoredData | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as StoredData;
  if (d.version !== 1) return null;
  // Not a list at all is corrupt; an empty list is a valid empty ledger.
  if (!Array.isArray(d.wallets)) return null;
  const wallets = keep<Wallet>(d.wallets, (w) => {
    const x = w as Wallet;
    return (
      !!x && isStr(x.id) && isStr(x.name) && isStr(x.emoji) && isStr(x.tint) &&
      // Currency is required by the current model, but a blob written before
      // that rule may omit it. It is accepted here and filled in by
      // `singleCurrencyWallets`, so an old ledger is migrated rather than
      // rejected. A currency that *is* present must be one the app knows, or the
      // wallet would filter every account away and show nothing.
      (x.currency === undefined || isKnownCurrency(x.currency))
    );
  });
  return {
    version: 1,
    // Carried through, not dropped: `loadData` compares it to decide whether the
    // blob predates the current catalogue. A rebuilt object that omitted it would
    // read as version 0 on every load, so the top-up would run forever and a
    // deleted category would come back each time.
    ...(typeof d.catalogueVersion === 'number' ? { catalogueVersion: d.catalogueVersion } : {}),
    ...(typeof d.demo === 'number' ? { demo: d.demo } : {}),
    wallets,
    accounts: keep<StoredAccount>(d.accounts, okAccount),
    holdings: keep<StoredHolding>(
      Array.isArray(d.holdings) ? d.holdings.map(withType) : d.holdings,
      okHolding,
    ),
    categories: keep<Category>(d.categories, (c) => {
      const x = c as Category;
      // `parentId` is optional, but when present it must be a string: a
      // hand-edited blob with a number here would otherwise create a category
      // whose parent can never be found.
      return (
        !!x && isStr(x.id) && isStr(x.name) && isStr(x.emoji) && isStr(x.color) &&
        (x.parentId === undefined || isStr(x.parentId))
      );
    }),
    transactions: keep<StoredTransaction>(d.transactions, okTransaction),
    // Absent on a blob written before transfers existed; an empty list there is
    // exactly right, and a non-array is treated the same way rather than fatal.
    transfers: keep<StoredTransfer>(Array.isArray(d.transfers) ? d.transfers : [], okTransfer),
    // Absent on a blob written before trades existed, where every holding was
    // entered directly. An empty list is exactly right there.
    trades: keep<StoredTrade>(Array.isArray(d.trades) ? d.trades : [], okTrade),
    budgets: keep<StoredBudget>(d.budgets, okBudget),
    planned: keep<StoredPlanned>(d.planned, okPlanned),
    // Absent on a blob written before invoices existed; an empty list there is
    // exactly right — a dataset with nothing owed recorded.
    invoices: keep<StoredInvoice>(Array.isArray(d.invoices) ? d.invoices : [], okInvoice),
    // Absent on a blob written before goals existed; an empty list there is
    // exactly right — a dataset with no savings goals.
    goals: keep<StoredGoal>(Array.isArray(d.goals) ? d.goals : [], okGoal),
    goalContributions: keep<StoredGoalContribution>(
      Array.isArray(d.goalContributions) ? d.goalContributions : [],
      okGoalContribution,
    ),
  };
}

/** The catalogue version the shipped categories represent. Bump this whenever
    `CATEGORY_CATALOGUE` gains entries, so an existing install tops up on the next
    load instead of keeping the list it was seeded with. */
export const CATALOGUE_VERSION = 1;

/** Add catalogue categories the user does not already have.

    Categories are the app's own list (see `data/categories.ts`), but a stored
    blob is authoritative for what the user has: they may have renamed, deleted or
    added their own. So this adds by *name* and never overwrites — a category the
    user already has, whatever they did to its emoji or colour, is left alone.

    A subcategory is matched within its parent, matching how `addCategory` decides
    a duplicate: two "Coffee" under different parents are different labels, so a
    name alone cannot decide whether the user already has this one.

    Used only when the blob's `catalogueVersion` is behind, so a user who deletes
    a seeded category does not get it back on the next load — that would make
    deletion impossible to make stick. */
export function mergeCatalogue(categories: Category[]): Category[] {
  const key = (name: string, parentId?: string) =>
    `${parentId ?? ''}\u0000${name.trim().toLowerCase()}`;
  const have = new Set(categories.map((c) => key(c.name, c.parentId)));
  const idTaken = new Set(categories.map((c) => c.id));

  const added: Category[] = [];
  for (const c of catalogueCategories()) {
    if (have.has(key(c.name, c.parentId))) continue;
    // A user category may already hold the id the catalogue derives (they typed
    // the same name by hand). Reusing it would make two categories with one id,
    // so the catalogue entry is skipped rather than creating an ambiguity.
    if (idTaken.has(c.id)) continue;
    idTaken.add(c.id);
    added.push(c);
  }
  return added.length === 0 ? categories : [...categories, ...added];
}

/** Bring a stored blob up to the one-currency-per-wallet rule.

    Blobs written before that rule existed may have a wallet with no currency, or
    a wallet holding accounts in several. Rather than drop those accounts — which
    would take the user's money off screen — a multi-currency *plain* wallet is
    split into one wallet per currency, each keeping the name with the currency
    appended, and each account follows its currency into the wallet that holds it.
    A wallet with no accounts at all is given the fallback currency (the user's
    primary), since a wallet must have one and there is nothing to contradict.

    An investment wallet is left whole. It is the one wallet allowed to hold
    several currencies — its own is the reporting currency its total and pie are
    shown in — so splitting it would break the single thing that makes it a pie.

    The split-off wallets get ids derived from the original and the currency, so
    re-running the migration on the same blob is stable rather than creating a new
    wallet each load. */
export function singleCurrencyWallets(
  wallets: readonly Wallet[],
  accounts: readonly Account[],
  fallback: CurrencyCode = 'GBP',
): { wallets: Wallet[]; accounts: Account[] } {
  const out: Wallet[] = [];
  const moved = new Map<string, string>();

  for (const w of wallets) {
    const held = accounts.filter((a) => a.walletId === w.id);
    const currencies = [...new Set(held.map((a) => a.currency))];
    if (w.investment) {
      // Kept whole. It needs a reporting currency if it somehow has none; the
      // first currency it holds, or the fallback, will do.
      out.push({ ...w, currency: w.currency ?? currencies[0] ?? fallback });
      continue;
    }
    if (currencies.length === 0) {
      out.push({ ...w, currency: w.currency ?? fallback });
      continue;
    }
    // The original keeps its declared currency when it has one and holds it;
    // otherwise it takes the first currency present, so an already-correct
    // wallet is never renamed or re-split.
    const primary =
      w.currency && currencies.includes(w.currency) ? w.currency : currencies[0];
    out.push({ ...w, currency: primary });
    for (const c of currencies) {
      if (c === primary) continue;
      const id = `${w.id}__${c.toLowerCase()}`;
      out.push({ ...w, id, name: `${w.name} (${c})`, currency: c });
      for (const a of held) if (a.currency === c) moved.set(a.id, id);
    }
  }

  return {
    wallets: out,
    accounts: moved.size === 0 ? [...accounts] : accounts.map((a) => (moved.has(a.id) ? { ...a, walletId: moved.get(a.id)! } : a)),
  };
}

/* ---------------- conversion between the two shapes ---------------- */

/** Domain data -> stored shape, converting every amount to minor units. */
export function toStored(data: Omit<LoadedData, 'transfers' | 'trades' | 'invoices' | 'goals' | 'goalContributions'> & {
  /** Optional here, though required on `LoadedData`: a dataset built before
      transfers, trades or invoices existed — and `FinanceData`, which a screen
      holds — simply has none. Absent is an empty list, not an error. */
  transfers?: Transfer[];
  trades?: Trade[];
  invoices?: Invoice[];
  goals?: Goal[];
  goalContributions?: GoalContribution[];
}): StoredData {
  return {
    version: 1,
    catalogueVersion: CATALOGUE_VERSION,
    wallets: data.wallets,
    categories: data.categories,
    accounts: data.accounts.map((a) => ({
      id: a.id, walletId: a.walletId, name: a.name, emoji: a.emoji, type: a.type,
      currency: a.currency, balanceMinor: toMinor(a.balance, a.currency),
      ...(a.excluded ? { excluded: true } : {}),
    })),
    holdings: data.holdings.map((h) => ({
      id: h.id, accountId: h.accountId, type: h.type, symbol: h.symbol, name: h.name,
      // The raw figures are authoritative; the minor units are written beside
      // them so a build that predates this change — an over-the-air rollback —
      // still reads the position rather than dropping it.
      qty: h.qty, avg: h.avg, price: h.price,
      avgMinor: toMinor(h.avg, h.currency), priceMinor: toMinor(h.price, h.currency),
      currency: h.currency,
      ...(h.sector ? { sector: h.sector } : {}),
      ...(h.exchange ? { exchange: h.exchange } : {}),
      ...(h.targetWeight !== undefined ? { targetWeight: h.targetWeight } : {}),
      ...(h.term
        ? {
            term: {
              principalMinor: toMinor(h.term.principal, h.currency),
              faceValueMinor: toMinor(h.term.faceValue, h.currency),
              start: h.term.start,
              maturity: h.term.maturity,
              ...(h.term.rate !== undefined ? { rate: h.term.rate } : {}),
              ...(h.term.rateType !== undefined ? { rateType: h.term.rateType } : {}),
              ...(h.term.autoPost !== undefined ? { autoPost: h.term.autoPost } : {}),
              ...(h.term.redeemed !== undefined ? { redeemed: h.term.redeemed } : {}),
              ...(h.term.rolledInto !== undefined ? { rolledInto: h.term.rolledInto } : {}),
              ...(h.term.rolledFrom !== undefined ? { rolledFrom: h.term.rolledFrom } : {}),
              ...(h.term.penalty !== undefined ? { penaltyMinor: toMinor(h.term.penalty, h.currency) } : {}),
              ...(h.term.clawback !== undefined ? { clawbackMinor: toMinor(h.term.clawback, h.currency) } : {}),
              ...(h.term.paid !== undefined ? { paidMinor: toMinor(h.term.paid, h.currency) } : {}),
            },
          }
        : {}),
      ...(h.rate !== undefined ? { rate: h.rate } : {}),
      ...(h.rateType !== undefined ? { rateType: h.rateType } : {}),
      ...(h.rateStart !== undefined ? { rateStart: h.rateStart } : {}),
      ...(h.rateChanges && h.rateChanges.length ? { rateChanges: h.rateChanges.map((c) => ({ from: c.from, rate: c.rate })) } : {}),
      ...(h.autoPost !== undefined ? { autoPost: h.autoPost } : {}),
      ...(h.excluded ? { excluded: true } : {}),
      ...(h.dividendPayDate !== undefined ? { dividendPayDate: h.dividendPayDate } : {}),
      ...(h.dividendReminder !== undefined
        ? { dividendReminder: { exDate: h.dividendReminder.exDate, lead: h.dividendReminder.lead } }
        : {}),
    })),
    transactions: data.transactions
      // An amount with no account has no currency to be a minor unit of, so the
      // transaction is dropped rather than guessed at — a wrong currency is a
      // silently wrong figure. The old code said this in a comment but kept the
      // row with a hardcoded GBP amount.
      .filter((t) => data.accounts.some((a) => a.id === t.accountId))
      .map((t) => {
        const currency = data.accounts.find((a) => a.id === t.accountId)!.currency;
        return {
          id: t.id, accountId: t.accountId, date: t.date, cat: t.cat, payee: t.payee,
          amountMinor: toMinor(t.amount, currency),
          ...(t.auto ? { auto: t.auto } : {}),
          ...(t.debtId ? { debtId: t.debtId } : {}),
          ...(t.internal ? { internal: true } : {}),
        };
      }),
    transfers: (data.transfers ?? [])
      // Same rule: a leg with no account has no currency, so the transfer is
      // dropped rather than stored as a GBP amount it may never have been.
      .filter((t) =>
        data.accounts.some((a) => a.id === t.fromAccountId)
        && data.accounts.some((a) => a.id === t.toAccountId))
      .map((t) => {
        const from = data.accounts.find((a) => a.id === t.fromAccountId)!;
        const to = data.accounts.find((a) => a.id === t.toAccountId)!;
        return {
          id: t.id, date: t.date, fromAccountId: t.fromAccountId, toAccountId: t.toAccountId,
          fromMinor: toMinor(t.fromAmount, from.currency),
          toMinor: toMinor(t.toAmount, to.currency),
          rate: t.rate, note: t.note,
        };
      }),
    budgets: data.budgets.map((b) => ({
      id: b.id, cat: b.cat, limitMinor: toMinor(b.limit), spentMinor: toMinor(b.spent),
      ...(b.pausedAt !== undefined ? { pausedAt: b.pausedAt } : {}),
      ...(b.pauses !== undefined && b.pauses.length > 0 ? { pauses: b.pauses } : {}),
    })),
    trades: (data.trades ?? []).map((t) => {
      // The cash and fee are in the account's currency, which is looked up from
      // the holding's account. A trade whose holding has gone is dropped: with no
      // account there is no currency for its amounts, and a guessed one would be
      // a silently wrong figure.
      const holding = data.holdings.find((h) => h.id === t.holdingId);
      const account = holding && data.accounts.find((a) => a.id === holding.accountId);
      const s: StoredTrade = {
        id: t.id, holdingId: t.holdingId, date: t.date, side: t.side, qty: t.qty,
        price: t.price, priceMinor: toMinor(t.price, t.currency), currency: t.currency,
        feeMinor: toMinor(t.fee, account?.currency ?? t.currency),
        ...(t.fxFee !== undefined
          ? { fxFeeMinor: toMinor(t.fxFee, account?.currency ?? t.currency) }
          : {}),
        fxRate: t.fxRate,
        cashMinor: toMinor(t.cash, account?.currency ?? t.currency),
        note: t.note,
      };
      if (t.realised !== undefined) {
        s.realisedMinor = toMinor(t.realised, account?.currency ?? t.currency);
      }
      return s;
    }),
    planned: data.planned.map((p) => {
      const s: StoredPlanned = {
        id: p.id, payee: p.payee, amountMinor: toMinor(p.amount, p.currency), currency: p.currency,
        cat: p.cat, next: p.next, freq: p.freq,
      };
      // Omit rather than write `undefined`: a present-but-undefined key is not
      // the same as an absent one, and the round-trip is meant to be exact.
      if (p.kind) s.kind = p.kind;
      if (p.accountId) s.accountId = p.accountId;
      if (p.toAccountId) s.toAccountId = p.toAccountId;
      if (p.amountChanges?.length) {
        s.amountChanges = p.amountChanges.map((c) => ({ on: c.on, amountMinor: toMinor(c.amount, p.currency) }));
      }
      if (p.settled?.length) {
        // The arriving figure is in the *destination* account's currency, so it
        // is converted with that account's decimals, not the plan's.
        const toCur = p.toAccountId
          ? data.accounts.find((a) => a.id === p.toAccountId)?.currency
          : undefined;
        s.settled = p.settled.map((r) => ({
          date: r.date,
          status: r.status,
          amountMinor: toMinor(r.amount, p.currency),
          ...(r.to ? { to: r.to } : {}),
          ...(r.toAmount !== undefined && toCur ? { toAmountMinor: toMinor(r.toAmount, toCur) } : {}),
        }));
      }
      if (p.unused) s.unused = true;
      return s;
    }),
    invoices: (data.invoices ?? []).map((i) => {
      const s: StoredInvoice = {
        id: i.id, payee: i.payee, amountMinor: toMinor(i.amount, i.currency),
        currency: i.currency, due: i.due, note: i.note,
      };
      // An absent `paid` is the "still owed" state, so it is omitted, never
      // written as undefined.
      if (i.paid !== undefined) s.paid = i.paid;
      // `'in'` is the default and is omitted, so an incoming invoice's stored
      // form is byte-for-byte what it was before direction existed; only an
      // outgoing one carries the key.
      if (i.direction === 'out') s.direction = 'out';
      // Details are absent on a simple invoice; written only when there are some,
      // so a simple invoice's stored form is byte-for-byte what it always was.
      if (i.details && Object.keys(i.details).length > 0) s.details = i.details;
      return s;
    }),
    goals: (data.goals ?? []).map((g) => {
      const s: StoredGoal = {
        id: g.id, name: g.name, emoji: g.emoji,
        targetMinor: toMinor(g.target, g.currency), currency: g.currency,
        due: g.due, created: g.created,
      };
      // A note is optional; written only when there is one, so a goal with no
      // note stores exactly what it always did.
      if (g.note && g.note.length > 0) s.note = g.note;
      // The debt block is written only on a debt, so a savings goal stores
      // exactly what it always did. The payment is minor units.
      if (g.debt) {
        s.debt = {
          rate: g.debt.rate, rateType: g.debt.rateType, everyDays: g.debt.everyDays,
          paymentMinor: toMinor(g.debt.payment, g.currency), frequency: g.debt.frequency,
        };
      }
      // The pause is written the same way a budget's is: the day, plus the spans
      // when there are any, and nothing at all for a goal that was never paused.
      if (g.pausedAt !== undefined) s.pausedAt = g.pausedAt;
      if (g.pauses !== undefined && g.pauses.length > 0) s.pauses = g.pauses;
      // Sharing is written only when there is someone on it, so a personal goal
      // stores exactly what it always did. Every figure inside is minor units.
      if (g.shared) {
        const shared: StoredGoalShared = {
          people: g.shared.people.map((person) => {
            const p: StoredGoalPerson = { id: person.id, name: person.name };
            if (person.monthly) p.monthlyMinor = toMinor(person.monthly, g.currency);
            if (person.pausedAt !== undefined) p.pausedAt = person.pausedAt;
            if (person.leftAt !== undefined) p.leftAt = person.leftAt;
            return p;
          }),
        };
        if (g.shared.meMonthly) shared.meMonthlyMinor = toMinor(g.shared.meMonthly, g.currency);
        if (g.shared.mePausedAt !== undefined) shared.mePausedAt = g.shared.mePausedAt;
        if (g.shared.meLeftAt !== undefined) shared.meLeftAt = g.shared.meLeftAt;
        if (g.shared.invite !== undefined) shared.invite = g.shared.invite;
        s.shared = shared;
      }
      return s;
    }),
    goalContributions: (data.goalContributions ?? [])
      // A top-up whose goal has gone is dropped, the same rule a trade with no
      // holding follows: with no goal there is no currency for its amount, and
      // guessing one would be a wrong figure.
      .filter((c) => (data.goals ?? []).some((g) => g.id === c.goalId))
      .map((c) => {
        const goal = (data.goals ?? []).find((g) => g.id === c.goalId)!;
        const s: StoredGoalContribution = {
          id: c.id, goalId: c.goalId,
          amountMinor: toMinor(c.amount, goal.currency),
          date: c.date,
        };
        // Whose top-up it is. Absent for yours, so a personal goal's top-ups
        // store byte-for-byte what they always did.
        if (c.by !== undefined) s.by = c.by;
        return s;
      }),
  };
}

/** Stored shape -> domain data, converting minor units back to decimals. A
    transaction whose account is missing is dropped: it has no currency to be
    shown in. */
export function fromStored(s: StoredData): LoadedData {
  const accounts: Account[] = s.accounts.map((a) => ({
    id: a.id, walletId: a.walletId, name: a.name, emoji: a.emoji, type: a.type,
    currency: a.currency, balance: fromMinor(a.balanceMinor, a.currency),
    ...(a.excluded ? { excluded: true } : {}),
  }));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return {
    wallets: s.wallets,
    accounts,
    categories: s.categories,
    holdings: s.holdings.map((h) => ({
      id: h.id, accountId: h.accountId, type: h.type, symbol: h.symbol, name: h.name,
      qty: h.qty,
      avg: h.avg ?? fromMinor(h.avgMinor!, h.currency),
      price: h.price ?? fromMinor(h.priceMinor!, h.currency),
      currency: h.currency,
      ...(h.sector ? { sector: h.sector } : {}),
      ...(h.exchange ? { exchange: h.exchange } : {}),
      ...(h.targetWeight !== undefined ? { targetWeight: h.targetWeight } : {}),
      ...(h.term
        ? {
            term: {
              principal: fromMinor(h.term.principalMinor, h.currency),
              faceValue: fromMinor(h.term.faceValueMinor, h.currency),
              start: h.term.start,
              maturity: h.term.maturity,
              ...(h.term.rate !== undefined ? { rate: h.term.rate } : {}),
              ...(h.term.rateType !== undefined ? { rateType: h.term.rateType as RateType } : {}),
              ...(h.term.autoPost !== undefined ? { autoPost: h.term.autoPost as AutoPostFrequency } : {}),
              ...(h.term.redeemed !== undefined ? { redeemed: h.term.redeemed } : {}),
              ...(h.term.rolledInto !== undefined ? { rolledInto: h.term.rolledInto } : {}),
              ...(h.term.rolledFrom !== undefined ? { rolledFrom: h.term.rolledFrom } : {}),
              ...(h.term.penaltyMinor !== undefined ? { penalty: fromMinor(h.term.penaltyMinor, h.currency) } : {}),
              ...(h.term.clawbackMinor !== undefined ? { clawback: fromMinor(h.term.clawbackMinor, h.currency) } : {}),
              ...(h.term.paidMinor !== undefined ? { paid: fromMinor(h.term.paidMinor, h.currency) } : {}),
            },
          }
        : {}),
      ...(h.rate !== undefined ? { rate: h.rate } : {}),
      ...(h.rateType !== undefined ? { rateType: h.rateType as RateType } : {}),
      ...(h.rateStart !== undefined ? { rateStart: h.rateStart } : {}),
      ...(h.rateChanges && h.rateChanges.length ? { rateChanges: h.rateChanges.map((c) => ({ from: c.from, rate: c.rate })) } : {}),
      ...(h.autoPost !== undefined ? { autoPost: h.autoPost as AutoPostFrequency } : {}),
      ...(h.excluded ? { excluded: true } : {}),
      ...(h.dividendPayDate !== undefined ? { dividendPayDate: h.dividendPayDate } : {}),
      ...(h.dividendReminder !== undefined
        ? { dividendReminder: { exDate: h.dividendReminder.exDate, lead: h.dividendReminder.lead as LeadTime } }
        : {}),
    })),
    transactions: s.transactions
      .filter((t) => byId.has(t.accountId))
      .map((t) => ({
        id: t.id, accountId: t.accountId, date: t.date, cat: t.cat, payee: t.payee,
        amount: fromMinor(t.amountMinor, byId.get(t.accountId)!.currency),
        ...(t.auto ? { auto: t.auto } : {}),
        ...(t.debtId ? { debtId: t.debtId } : {}),
        ...(t.internal ? { internal: true } : {}),
      })),
    transfers: (s.transfers ?? [])
      .filter((t) => byId.has(t.fromAccountId) && byId.has(t.toAccountId))
      .map((t) => ({
        id: t.id, date: t.date, fromAccountId: t.fromAccountId, toAccountId: t.toAccountId,
        fromAmount: fromMinor(t.fromMinor, byId.get(t.fromAccountId)!.currency),
        toAmount: fromMinor(t.toMinor, byId.get(t.toAccountId)!.currency),
        rate: t.rate, note: t.note,
      })),
    // A trade whose holding has gone has no account to take its cash currency
    // from, so it is dropped — the same rule the transactions and transfers use.
    trades: (s.trades ?? [])
      .filter((t) => s.holdings.some((h) => h.id === t.holdingId))
      .map((t) => {
        const holding = s.holdings.find((h) => h.id === t.holdingId)!;
        const currency = byId.get(holding.accountId)?.currency ?? t.currency;
        const out: Trade = {
          id: t.id, holdingId: t.holdingId, date: t.date, side: t.side, qty: t.qty,
          price: t.price ?? fromMinor(t.priceMinor!, t.currency), currency: t.currency,
          fee: fromMinor(t.feeMinor, currency),
          ...(t.fxFeeMinor !== undefined ? { fxFee: fromMinor(t.fxFeeMinor, currency) } : {}),
          fxRate: t.fxRate,
          cash: fromMinor(t.cashMinor, currency),
          note: t.note,
        };
        if (t.realisedMinor !== undefined) out.realised = fromMinor(t.realisedMinor, currency);
        return out;
      }),
    budgets: s.budgets.map((b) => ({
      id: b.id, cat: b.cat, limit: fromMinor(b.limitMinor), spent: fromMinor(b.spentMinor),
      ...(b.pausedAt !== undefined ? { pausedAt: b.pausedAt } : {}),
      ...(b.pauses !== undefined && b.pauses.length > 0 ? { pauses: b.pauses } : {}),
    })),
    planned: s.planned.map((p) => {
      const out: Planned = {
        id: p.id, payee: p.payee, amount: fromMinor(p.amountMinor, p.currency), currency: p.currency,
        cat: p.cat, next: p.next, freq: p.freq,
      };
      if (p.kind) out.kind = p.kind;
      if (p.accountId) out.accountId = p.accountId;
      if (p.toAccountId) out.toAccountId = p.toAccountId;
      const changes = keepAmountChanges(p.amountChanges);
      if (changes) out.amountChanges = changes.map((c) => ({ on: c.on, amount: fromMinor(c.amountMinor, p.currency) }));
      const settled = keepSettled(p.settled);
      if (settled) {
        const toCur = p.toAccountId ? byId.get(p.toAccountId)?.currency : undefined;
        out.settled = settled.map((r) => ({
          date: r.date,
          status: r.status,
          amount: fromMinor(r.amountMinor, p.currency),
          ...(r.to ? { to: r.to } : {}),
          ...(r.toAmountMinor !== undefined && toCur
            ? { toAmount: fromMinor(r.toAmountMinor, toCur) }
            : {}),
        }));
      }
      if (p.unused) out.unused = true;
      return out;
    }),
    invoices: (s.invoices ?? []).map((i) => {
      const out: Invoice = {
        id: i.id, payee: i.payee, amount: fromMinor(i.amountMinor, i.currency),
        currency: i.currency, due: i.due, note: i.note,
      };
      if (i.paid !== undefined) out.paid = i.paid;
      // Only an outgoing invoice carries the key; an absent or `'in'` direction
      // means money owed to you, so it is left off rather than written as `'in'`.
      if (i.direction === 'out') out.direction = 'out';
      if (i.details && Object.keys(i.details).length > 0) out.details = i.details;
      return out;
    }),
    goals: (s.goals ?? []).map((g) => {
      const out: Goal = {
        id: g.id, name: g.name, emoji: g.emoji,
        target: fromMinor(g.targetMinor, g.currency), currency: g.currency,
        due: g.due, created: g.created,
      };
      if (g.note && g.note.length > 0) out.note = g.note;
      if (g.debt) {
        out.debt = {
          rate: g.debt.rate, rateType: g.debt.rateType, everyDays: g.debt.everyDays,
          payment: fromMinor(g.debt.paymentMinor, g.currency), frequency: g.debt.frequency,
        };
      }
      if (g.pausedAt !== undefined) out.pausedAt = g.pausedAt;
      if (g.pauses !== undefined && g.pauses.length > 0) out.pauses = g.pauses;
      if (g.shared) {
        const shared: GoalShared = {
          people: g.shared.people.map((person) => {
            const p: GoalPerson = { id: person.id, name: person.name };
            if (person.monthlyMinor !== undefined) {
              p.monthly = fromMinor(person.monthlyMinor, g.currency);
            }
            if (person.pausedAt !== undefined) p.pausedAt = person.pausedAt;
            if (person.leftAt !== undefined) p.leftAt = person.leftAt;
            return p;
          }),
        };
        if (g.shared.meMonthlyMinor !== undefined) {
          shared.meMonthly = fromMinor(g.shared.meMonthlyMinor, g.currency);
        }
        if (g.shared.mePausedAt !== undefined) shared.mePausedAt = g.shared.mePausedAt;
        if (g.shared.meLeftAt !== undefined) shared.meLeftAt = g.shared.meLeftAt;
        if (g.shared.invite !== undefined) shared.invite = g.shared.invite;
        out.shared = shared;
      }
      return out;
    }),
    // A contribution to a goal that has gone is dropped, the same rule a trade
    // with no holding follows: with no goal there is no currency for its amount.
    goalContributions: (s.goalContributions ?? [])
      .filter((c) => (s.goals ?? []).some((g) => g.id === c.goalId))
      .map((c) => {
        const goal = (s.goals ?? []).find((g) => g.id === c.goalId)!;
        const out: GoalContribution = {
          id: c.id, goalId: c.goalId,
          amount: fromMinor(c.amountMinor, goal.currency),
          date: c.date,
        };
        if (c.by !== undefined) out.by = c.by;
        return out;
      }),
  };
}

/* ---------------- the seed ---------------- */

/** The first-run dataset: the same figures as the prototype, so a fresh install
    and the prototype agree. Built from the demo tables, run through the same
    minor-unit conversion the store uses, so the seed cannot be a special case
    that skips the rounding the rest of the app relies on. */
export function seedData(): LoadedData {
  return {
    wallets: WALLETS,
    accounts: ACCOUNTS,
    holdings: HOLDINGS,
    categories: CATEGORIES,
    transactions: TRANSACTIONS,
    transfers: TRANSFERS,
    trades: TRADES,
    budgets: BUDGETS,
    planned: PLANNED,
    invoices: INVOICES,
    goals: GOALS,
    goalContributions: GOAL_CONTRIBUTIONS,
  };
}

/* ---------------- load and save ---------------- */

/** An empty ledger: valid, saved, and deliberately empty. Used for a first run
    where the user asked to start fresh rather than explore the sample data. */
export function emptyData(): LoadedData {
  return {
    wallets: [],
    accounts: [],
    holdings: [],
    categories: [],
    transactions: [],
    transfers: [],
    trades: [],
    budgets: [],
    planned: [],
    invoices: [],
    goals: [],
    goalContributions: [],
  };
}

/** A fresh start with the full category catalogue already in place.

    Categories are labels, not the user's money: an empty ledger with no
    categories cannot label a transaction at all, so the picker renders blank and
    the first thing a new user does is blocked. Seeding the catalogue costs
    nothing and invents nothing — unlike seeding demo balances, there is no figure
    here that could be mistaken for real. Wallets, accounts and holdings are still
    empty, which is what "start fresh" has to mean. */
export function starterData(): LoadedData {
  return {
    ...emptyData(),
    categories: catalogueCategories(),
  };
}

/** The revision of the sample. Bump it whenever `seedData()` changes, so a phone
    still showing the untouched demo gets the new one rather than a snapshot of an
    older demo. It can never replace real records: only a blob written by the seed
    carries the stamp, and the first real save drops it.

    **Bump it in the same commit as any seed edit** — the demo's prices, its
    quantities, its trades, a new holding. Forgetting it is invisible on a fresh
    install and looks like the change never landed on a device that already had
    the sample: the numbers sit at the old demo while the code is new. 3: the
    sample priced from the real market; 4: the money-market ETF priced too. */
export const DEMO_VERSION = 4;

/** Load the dataset, and say where it came from.

    `seeded` means the sample data is on screen and has not been replaced. It is
    what lets the Wallets banner say "this is not your money", and stop saying it
    once the user has entered anything of their own. */
export function loadData(
  store: KeyValueStore,
  fallback: CurrencyCode = 'GBP',
): { data: LoadedData; seeded: boolean; lost: boolean } {
  const raw = store.get(DATA_KEY);
  const parsed = parseStored(readJson<unknown>(store, DATA_KEY, null));
  // A valid blob is honoured even when it is empty: an empty ledger is a state
  // the user can reach on purpose, and re-seeding it would make their deletions
  // come back. Only a blob that is absent or unreadable seeds.
  if (parsed) {
    // An untouched sample from an older build is replaced by the current one, so
    // a new demo (a new commodity, a new example) reaches a phone that has only ever
    // looked at the sample. The stamp is what makes that safe: a ledger the user
    // has edited was written without it.
    if (typeof parsed.demo === 'number' && parsed.demo < DEMO_VERSION) {
      const fresh = seedData();
      const migrated = singleCurrencyWallets(fresh.wallets, fresh.accounts, fallback);
      const data = { ...fresh, wallets: migrated.wallets, accounts: migrated.accounts };
      writeJson(store, DATA_KEY, { ...toStored(data), demo: DEMO_VERSION });
      return { data, seeded: true, lost: false };
    }
    const data = fromStored(parsed);
    // The stamp is the whole truth about whether this is still the sample: it is
    // written only by the seed and dropped by the first real save. Reading it as
    // "was it seeded just now" hid the sample banner from the second open onward
    // — the app looked like the user's own money one launch after showing it was
    // not — and let the launch-time interest posting edit the demo.
    const onDemo = typeof parsed.demo === 'number';
    // A blob written before wallets were single-currency is migrated in memory.
    // It is not written back here: loadData is called on every render pass that
    // touches the store, and persisting on a read would make opening the app a
    // write. The next real save persists the migrated shape. `fallback` is the
    // user's primary currency, so a currency-less wallet lands on the one they
    // actually use rather than a hardcoded GBP.
    const migrated = singleCurrencyWallets(data.wallets, data.accounts, fallback);
    // Top up categories the blob predates. Same rule as above: migrated in
    // memory, not written back on a read — the next real save persists it.
    const categories =
      (parsed.catalogueVersion ?? 0) < CATALOGUE_VERSION
        ? mergeCatalogue(data.categories)
        : data.categories;
    return {
      data: { ...data, wallets: migrated.wallets, accounts: migrated.accounts, categories },
      seeded: onDemo,
      lost: false,
    };
  }
  const data = seedData();
  // Write the seed back, so the first run is persisted and the next load is a
  // real read. A failed write is not fatal — the session works from memory.
  writeJson(store, DATA_KEY, { ...toStored(data), demo: DEMO_VERSION });
  // A blob that was *there* and would not parse means the user's ledger was lost
  // and the seed is standing in for it. That is different from a first run, and
  // the screen has to say so rather than quietly showing invented balances.
  return { data, seeded: true, lost: raw !== null && raw !== '' };
}

/** Start a fresh ledger and persist it, so a first run that chose "start fresh"
    does not reseed on the next load. Carries the core category labels — see
    `starterData`. */
export function startEmpty(store: KeyValueStore): { data: LoadedData; saved: boolean } {
  const data = starterData();
  return { data, saved: writeJson(store, DATA_KEY, toStored(data)) };
}

/** Persist the dataset. Returns false if the store rejected it. */
export function saveData(store: KeyValueStore, data: LoadedData): boolean {
  return writeJson(store, DATA_KEY, toStored(data));
}

/** The message shown when a change could not be written to storage. One wording,
    so the reason reads the same wherever a save is attempted. */
export const SAVE_FAILED = 'Could not save — storage is full. Free some space and try again.';

/** Run a mutation, persist it, and report the outcome as a `Result`.

    This is the rule every edit goes through, and it exists because a save can
    **fail**: `saveData` returns false when the store rejects the write (a full
    quota, Safari in private mode). The failure has to be visible, not swallowed —
    a change that is on screen but not on disk is silently lost on the next load,
    and the user is told their edit worked.

    So on a failed write this returns the same `{ ok: false, error }` shape a
    refused mutation does, and the screen shows it exactly as it shows any other
    refusal. Nothing is adopted on failure: `data` is only handed back on success,
    so a caller can never persist-on-screen what storage refused. */
export function applySave(
  store: KeyValueStore,
  data: LoadedData,
  op: (d: LoadedData) => Result,
): Result {
  const result = op(data);
  if (!result.ok) return result;
  if (!saveData(store, result.data)) return { ok: false, error: SAVE_FAILED, storage: true };
  return result;
}

/** Erase the stored dataset, so the next load reseeds. Returns false when the
    store refused the write — a clear that silently did nothing would leave the
    user's data on disk after they asked for it gone. */
export function clearData(store: KeyValueStore): boolean {
  try {
    store.set(DATA_KEY, '');
    return true;
  } catch {
    return false;
  }
}

/** Assemble the full `FinanceData` a screen reads, attaching the live rates and
    the current day. Kept here so the attachment happens in one place. */
export function withContext(
  data: LoadedData,
  displayCurrency: CurrencyCode,
  rates: Rates = seedRates(),
  today: Date = DEMO_TODAY,
  quotes: Quotes | null = null,
) {
  return { ...data, displayCurrency, rates, today, quotes };
}
