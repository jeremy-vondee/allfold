/* Allfold — domain types.

   These describe the shape of the data, not the storage. A wallet groups
   accounts; an account belongs to exactly one wallet and holds one currency;
   a holding is a position inside an investment account. */

import type { LeadTime } from './logic/notify.ts';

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

/** A wallet groups accounts and shows one total.

    A wallet holds **exactly one currency**. Every account inside it is in that
    currency, so its total is a plain sum — no conversion, so the figure is exact
    rather than an estimate. There is no multi-currency wallet: a pound wallet and
    a euro wallet are two wallets, which is what "each currency is its own book"
    means once it is a wallet and not just a ledger.

    The currency is the wallet's, and the account follows it. That ordering is the
    point: it is impossible for a wallet to display one currency while holding an
    account in another, because the account form offers only the wallet's. */
export interface Wallet {
  id: string;
  name: string;
  emoji: string;
  tint: string;
  note: string;
  /** Investment wallets are shown in the Invest tab rather than the Wallets tab. */
  investment?: boolean;
  /** The one currency this wallet holds. Required: a wallet is always single-currency. */
  currency: CurrencyCode;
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
  /** True when the account is kept out of every total — a shared pot, a
      forgotten card, a ledger being tracked but not counted. It is still
      listed, still holds its transactions, and its own screen still shows its
      balance; it is only left out of net worth, the wallet total and the
      allocation. Absent means counted, so an account written before this
      existed loads as counted. */
  excluded?: boolean;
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

export type HoldingType =
  | 'Stock'
  | 'ETF'
  | 'Fund'
  | 'Money market'
  | 'Crypto'
  | 'Commodity'
  | 'Fixed deposit'
  | 'Treasury bill';

/** How a stated interest rate is quoted. The figure is a plain annual percent
    either way; the label says what it means, because 4.5% AER and 4.5% gross are
    not the same money and a wallet that showed them as one number would be
    quietly wrong. AER (or APY in the US) is the effective annual rate, so it
    already folds in compounding; gross is the nominal rate before tax; APR is
    the nominal annual rate; simple is a plain linear rate. */
export type RateType = 'AER' | 'APY' | 'Gross' | 'APR' | 'Simple';

/** The rate-type options for a picker, in the order they are offered. AER leads
    because it is the headline figure a UK saver is shown. */
export const RATE_TYPES: readonly RateType[] = ['AER', 'APY', 'Gross', 'APR', 'Simple'];

/** How often the user plans to pay a debt down. A day count rather than a word,
    so the schedule and the notification agree about what "monthly" means. */
export type DebtFrequency = 'Weekly' | 'Every 2 weeks' | 'Monthly';

export const DEBT_FREQUENCIES: readonly DebtFrequency[] = ['Weekly', 'Every 2 weeks', 'Monthly'];

/** The terms of a debt — a goal read backwards.

    A debt is a `Goal` whose `target` is what is *owed* and whose `due` is the day
    the user wants it clear, plus this block: the rate, the rate type the fixed
    term already uses, how often the interest is added, and what they plan to pay.
    Reusing the goal record is deliberate — a debt needs the same pause, the same
    delete and the same list, and a second record type would have to be kept in
    step with the first. */
export interface DebtTerms {
  /** Percent a year. Zero means the debt does not gain interest, which is a
      choice the form offers rather than a blank field. */
  rate: number;
  /** AER/APY are effective, Gross/APR nominal, Simple never compounds. */
  rateType: RateType;
  /** Days between interest additions. Zero means none are ever added. */
  everyDays: number;
  /** What the user plans to pay each period, in the goal's currency. */
  payment: number;
  frequency: DebtFrequency;
}

/** The terms of a fixed-term investment — a fixed deposit or a treasury bill.
    There is no market price to quote; what there is instead is an amount in, an
    amount out, and a start and maturity between which the money accrues. */
export interface Term {
  /** What went in: the deposit, or what the bill was bought for. */
  principal: number;
  /** What comes out at maturity: the deposit plus its interest, or the bill's
      face value. */
  faceValue: number;
  /** ISO date the money went in. */
  start: string;
  /** ISO date it matures. */
  maturity: string;
  /** Annual rate in percent, when the user entered a rate rather than a face
      value. Optional: a treasury bill is usually bought at a price and quoted by
      the yield that follows, not the other way round. */
  rate?: number;
  /** How the rate is quoted — AER, gross, and so on. Optional, and absent means
      the plain annual figure the app has always shown. */
  rateType?: RateType;
  /** Interest taken back when the term was closed early having already been paid
      more than it had earned — the upfront (discounted) deposit. Absent on a
      term that was never closed, and on one closed with nothing to recover. */
  clawback?: number;
  /** Interest already credited to cash on the day the term closed. Stored so the
      money that came back can be worked out from the record alone: the interest
      the term still held is what it earned less what it had already paid. */
  paid?: number;
  /** True when the interest this term earns is posted to the account as entries
      of its own, and how often. Absent means nothing is posted automatically:
      the term just accrues on the holding screen. */
  autoPost?: AutoPostFrequency;
  /** ISO date the term was redeemed — the cash went back to its account. A
      redeemed term is history: it is not counted as a live position and cannot
      be redeemed again. Absent means still running (or matured and waiting). */
  redeemed?: string;
  /** Id of the holding a rollover created from this term. Set when the term was
      rolled over rather than cashed out; the new term carries the proceeds. */
  rolledInto?: string;
  /** Id of the term this one was rolled from. The mirror of `rolledInto`, and
      what lets the term the user now holds say it is a renewal. Absent on a term
      that was bought outright. */
  rolledFrom?: string;
  /** What an early withdrawal kept back, in the term's own currency. Its
      presence is what marks a redemption as a withdrawal before maturity, so a
      closed term can say which of the two happened. Absent on a term that ran to
      maturity. */
  penalty?: number;
}

/** How often a term's interest is posted as a transaction. `never` is not a
    member: it is the absence of the field, so a term with no auto-posting stores
    nothing rather than a value that has to be kept in step. */
export type AutoPostFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

/** A rate that took effect from a date — one entry in an income holding's rate
    schedule. A rate is a fact that holds for a span, not one figure for all time:
    a saver's bank moves the rate, and the interest already posted must not move
    with it. Interest for a past period is worked out with the rate in force
    *then*, so this is the rate analogue of a trade. */
export interface RateChange {
  /** ISO date the rate took effect. Interest for a period from this day on is
      worked out at `rate`. */
  from: string;
  /** Annual rate in percent, from `from`. */
  rate: number;
}

/** The auto-post choices a picker offers, in the order they are shown — the
    shortest first, so "daily" reads as the most frequent. */
export const AUTO_POST_FREQUENCIES: readonly AutoPostFrequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

/** A reminder the user has turned on for one dividend event.

    The lead time is **per event**, not the one global `settings.notifyLead` that
    governs planned payments: a dividend the user cares about and one they do not
    are different events, and a single setting would force the same lead on both.
    The `exDate` is part of the key — a later dividend on the same holding is a
    different event, and turning a reminder on for it must not inherit the
    previous event's choice. Absent means no reminder for any dividend on this
    holding, so a holding the user never touched stores nothing. */
export interface DividendReminder {
  /** The ex-date (`YYYY-MM-DD`) of the event the reminder is for. */
  exDate: string;
  /** How early the reminder arrives, one of `LEAD_TIMES`. */
  lead: LeadTime;
}

/** A position in an instrument: how much is held, what it cost, what it is worth now. */
export interface Holding {
  id: string;
  accountId: string;
  type: HoldingType;
  symbol: string;
  name: string;
  qty: number;
  /** Average price paid per unit, in the holding's currency. */
  avg: number;
  /** Current price per unit, in the holding's currency. Stands in for a live quote. */
  price: number;
  currency: CurrencyCode;
  /** The industry the instrument belongs to, e.g. Technology. Optional because a
      hand-entered instrument — a money market fund, an unlisted fund — has no
      catalogue entry to take one from, and a wrong sector is worse than none.
      Drives the sector view of the allocation pie. */
  sector?: string;
  /** Where the instrument trades — `LSE`, `NASDAQ`, `XETRA` and so on. Optional:
      a hand-entered instrument has no catalogue entry to take one from, and a
      fund or a fixed-term investment is not traded anywhere. It matters because
      a ticker alone is ambiguous — `VOD` is Vodafone on the LSE and Vodacom on
      the JSE — so the holding screen and the trade rows show the ticker and the
      exchange together. Absent means the exchange was never recorded, so the
      app shows the ticker on its own rather than inventing a venue. */
  exchange?: string;
  /** The share of its pie this holding is meant to be, in percent — the target
      weight in Trading 212's terms. Absent means "even split", which is what a
      fresh pie is, so a holding added before pies existed needs no migration and
      a holding moved between pies carries no weight that no longer means
      anything. */
  targetWeight?: number;
  /** Present only for a fixed-term type (fixed deposit, treasury bill): the
      principal, face value and dates. A fixed-term investment has no market
      price, so its value is accrued from these rather than quoted. Absent on
      everything else, so an existing holding loads unchanged. */
  term?: Term;
  /** The annual rate a fund or money-market line pays, in percent. Unlike a
      stock, an income holding is bought to earn a yield, and the figure the
      saver was quoted is worth keeping and showing. Absent on anything that is
      not an income type, and absent on a stock, so nothing is invented for a
      position that has no rate. */
  rate?: number;
  /** How that rate is quoted — AER, APY, gross, and so on. The figure is a plain
      annual percent either way; the label says what it means, because 4.5% AER
      and 4.5% gross are not the same money. Absent means the plain annual
      figure the app has always shown. */
  rateType?: RateType;
  /** The date income began accruing — usually when the holding was bought.
      Absent means the first day of the current year, so a fund entered without
      a start date still has a sane first posting rather than none. */
  rateStart?: string;
  /** The rate history: the rate in force before the current one, each with the
      day it took effect, oldest first. `rate` is the rate in force now; this
      carries the figures that came before it. Absent means the rate has never
      changed, so a holding entered with one rate and left alone stores nothing
      extra — and a rate change applies from its own day, leaving the periods
      already posted computed with the rate they had. */
  rateChanges?: RateChange[];
  /** True when the income this holding earns is posted to the account as
      entries of its own, and how often. Absent means nothing is posted
      automatically: the holding just earns on paper. */
  autoPost?: AutoPostFrequency;
  /** True when the position is kept out of every total — a legacy holding, a
      position being watched but not counted. It is still listed and its own
      screen still shows it; it is only left out of the portfolio value, the
      allocation and the wallet total. Absent means counted, so a holding
      written before this existed loads as counted. */
  excluded?: boolean;
  /** The next dividend's payment date, when the user has recorded it. The free
      feed returns only the ex-date and the amount — it has no payment date — so
      this is the user's own fact and is never computed. Absent means the payment
      date is not known, which the card says plainly rather than guessing one. */
  dividendPayDate?: string;
  /** The user's reminder for the holding's next dividend, with its own lead
      time. Absent means no reminder. */
  dividendReminder?: DividendReminder;
}

/** Which way a trade went. A buy adds units and takes cash; a sell removes units
    and adds cash. */
export type TradeSide = 'Buy' | 'Sell';

/** One recorded trade — the history behind a holding.

    A holding is the *position* (what is held now); a trade is the *event* (what
    was done, when). They are separate records because the position is a moving
    total that an edit can change, while a trade is a fact that happened and must
    not move when a price is corrected.

    The cash impact is stored, not derived. A USD stock bought in a GBP account
    is converted at the trade's own rate, and storing the resulting cash figure
    means a later rate change cannot silently rewrite what the trade cost. */
export interface Trade {
  id: string;
  holdingId: string;
  date: string;
  side: TradeSide;
  /** Units traded. */
  qty: number;
  /** Price per unit, in the instrument's currency. */
  price: number;
  /** The instrument's currency, which may differ from the account's. */
  currency: CurrencyCode;
  /** Commission, in the account's currency — the currency the cash moves in. */
  fee: number;
  /** The FX conversion fee on a cross-currency trade, in the account's currency.
      Held apart from `fee` rather than folded in, because they are different
      charges: one is the broker's commission, the other is the cost of the
      currency conversion, and a statement lists them separately. Absent on a
      same-currency trade, where nothing was converted. */
  fxFee?: number;
  /** Instrument currency -> account currency, at the time of the trade. 1 when
      they are the same. Shown so a converted trade can be traced. */
  fxRate: number;
  /** Signed cash impact in the ACCOUNT's currency, fee included: negative for a
      buy, positive for a sell. Stored so history is exact and rate-independent. */
  cash: number;
  /** Realised gain on a sell, in the account's currency; undefined for a buy.
      Average-cost basis, fee included as a cost. */
  realised?: number;
  note: string;
}

/** A searchable instrument. A stand-in for a real quote/search API. */
export interface Instrument {
  symbol: string;
  name: string;
  type: HoldingType;
  currency: CurrencyCode;
  exchange: string;
  /** The industry this instrument sits in, for the sector view of the pie. */
  sector?: string;
}

/** A category groups transactions for budgets and insight.

    Categories nest to any depth: a category may have children, and those
    children may have children of their own. The tree is what lets one person
    file money as "Food & Dining › Coffee › Flat White" and another stop at
    "Food & Dining", without either imposing a shape on the other. Every screen
    that walks it (the picker, the categories page, the move guard) does so
    recursively rather than assuming a fixed number of levels. */
export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** The category this one sits under. Absent means a top-level category. */
  parentId?: string;
  /** True once the user has deleted the category while transactions still use
      it. The label is kept — a transaction that named it keeps naming it, so the
      history still says what it was — but it is hidden from every picker and
      shown greyed with a "Deleted" tag. Restoring it clears the flag; the only
      way to drop it for good is to purge it, which re-points its transactions. */
  deleted?: boolean;
}

/** One money movement. `amount` is in the account's currency and is never converted. */
export interface Transaction {
  id: string;
  accountId: string;
  date: string;
  amount: number;
  cat: string;
  payee: string;
  /** Set only on an entry the app posted by itself — interest on a fixed-term
      holding. It is the key `<holdingId>:<date>` that makes the posting
      idempotent: the app posts any due date with no entry carrying that key, so
      reopening it never double-pays. Absent on every transaction the user
      entered, so nothing else is mistaken for an automatic one. */
  auto?: string;
  /** Set on a payment recorded against a debt. The debt's "paid so far" is the
      sum of the transactions carrying its id, so the payment and the money
      leaving the account are one record rather than two that can drift. */
  debtId?: string;
  /** Set on an entry that moves money *inside* the app rather than in or out of
      it — the principal half of a term's cash-out, which is the user's own money
      coming back. It is counted in the account's balance (the money did move)
      and excluded from income and spending (it is neither). */
  internal?: boolean;
}

/** A move between two accounts, and the one place currency is allowed to change.

    A transfer is deliberately not two transactions. Two transactions could drift
    — one deleted and the other left behind — and each would carry a category it
    has no business having, so both would land in budgets and insight as though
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

/** One stretch of a budget's or a goal's life when it was not being tracked.

    A pause is a fact with two ends, so it is stored as a span rather than as a
    boolean: "paused" is `to` being absent, and the history is the list. A single
    flag could say *that* a budget was paused but never *when*, which is the only
    thing a user asks afterwards. One shape for both, because the two read the
    same way and the history screen is shared. */
export interface Pause {
  /** The day it was paused, as YYYY-MM-DD. */
  from: string;
  /** The day it was resumed. Absent while the pause is still open. */
  to?: string;
}

export interface Budget {
  id: string;
  cat: string;
  limit: number;
  spent: number;
  /** The day it was paused, or absent while it is running. `pauses` holds the
      same fact as spans, so the two can never be read apart. */
  pausedAt?: string;
  /** Every pause it has had, oldest first. The last one is open while paused. */
  pauses?: Pause[];
}

/** A savings goal: an amount to reach by a date.

    A goal is the mirror of a budget. A budget watches money *leaving* against a
    monthly cap; a goal watches money *set aside* towards a target. It is not a
    `Planned` payment — a plan is money that will move on a date, while a goal is
    a pot the user tops up in whatever amounts and whenever they like. It is not a
    `Budget` either: a budget is per category and resets each month, where a goal
    has one target, one deadline, and a running total that only grows.

    `saved` is deliberately **not** stored. It is the sum of the goal's
    contributions (`goalContributions`), which are the record of what was put in
    and when — so the total can never drift from the entries that built it, and
    "did the user add anything this month" is answerable from the same records
    rather than a separate flag that could disagree with them. */
export interface Goal {
  id: string;
  name: string;
  emoji: string;
  /** The amount to reach, in `currency`. */
  target: number;
  /** The goal's own currency. A savings pot is denominated like anything else,
      so a naira goal and a pound goal are two goals, never one converted total. */
  currency: CurrencyCode;
  /** ISO date the goal should be reached by. */
  due: string;
  /** ISO date the goal was created. Kept so the "you missed a month" reminder
      can tell a month that went by unfunded from one the goal did not yet exist
      for — without it, a goal made near the end of a month would be told it had
      missed a month it was never around for. */
  created: string;
  note?: string;
  /** The day it was paused, or absent while it is being tracked. A paused goal
      keeps its target, its date and every top-up — it is simply not being
      chased, so it raises no "missed a month" reminder and asks for no monthly
      figure. `pauses` holds the same fact as spans, so the two cannot be read
      apart. */
  pausedAt?: string;
  /** Every pause it has had, oldest first. The last one is open while paused. */
  pauses?: Pause[];
  /** Present once a second person is saving toward it. Absent on a personal
      goal, which is every goal that has never been shared. */
  shared?: GoalShared;
  /** Present on a debt and absent on a savings goal, so every goal written
      before debts existed loads unchanged. On a debt, `target` is the amount
      owed and `due` is the day the user wants it clear. */
  debt?: DebtTerms;
}

/** A second person on a shared goal. The owner is not stored — the owner is you,
    the person holding the device — so this list holds only the others, in the
    order they joined.

    **A pause belongs to a person, never to the goal.** One person stopping must
    not close the goal, move the target or touch the other person's plan, so the
    flag sits here rather than on `Goal`. That single choice is what makes "she
    paused and I carried on" true by construction. */
export interface GoalPerson {
  id: string;
  name: string;
  /** What they mean to put in each month, in the goal's currency. Theirs to set;
      absent or zero means they have not said. */
  monthly?: number;
  /** The day they paused their side, absent while they are saving. Their money
      stays counted while they are paused. */
  pausedAt?: string;
  /** The day they left, absent while they are still in. Leaving is not pausing:
      a pause is reversible, and a leaver's money stays counted either way. */
  leftAt?: string;
}

export interface GoalShared {
  people: GoalPerson[];
  /** Your own monthly amount. Kept apart from `people[].monthly` because it is
      yours to set and nobody else's to move. */
  meMonthly?: number;
  /** The day *your* side was paused. A shared goal is never paused as a whole,
      so the goal's own `pausedAt` stays empty once it is shared. */
  mePausedAt?: string;
  /** The day *you* left. Leaving is not pausing: a pause is reversible and you
      are still on the goal, while a leaver is out and their money stays counted.
      Kept for you exactly as `GoalPerson.leftAt` is kept for the others. */
  meLeftAt?: string;
  /** The code the goal's invite link carries. Generated when the goal is shared
      and kept for as long as it is shared, so a link already sent keeps working
      and two people cannot end up on different codes for one goal. */
  invite?: string;
}

/** One amount put towards a goal, on a day. The record of what was added, and
    the only thing that moves a goal's saved total — a goal with no contributions
    is simply a goal nothing has been put in yet. */
export interface GoalContribution {
  id: string;
  goalId: string;
  /** The size of the entry, in the goal's currency: positive for a top-up,
      negative for money taken back out. One list, so the saved total is one sum. */
  amount: number;
  /** ISO date the money moved. */
  date: string;
  /** Who added it: a `GoalPerson.id` on a shared goal, absent for you. Absent on
      every contribution written before sharing existed, which are all yours. */
  by?: string;
}

/** Which way a plan moves money. `out` is a bill, `in` is income, `transfer`
    moves money between two of the user's own accounts — so it is neither. */
export type PlannedKind = 'out' | 'in' | 'transfer';

/** An occurrence that has been dealt with, kept so history cannot be rewritten.

    `date` is the occurrence's own due date, not the day the user acted: a rent
    confirmed three weeks late was still owed on the 1st. `amount` is what that
    occurrence carried, so raising the plan's amount later cannot restate a month
    already settled. `to` is where a postponed occurrence moved to. */
export interface PlannedSettled {
  date: string;
  status: 'confirmed' | 'dismissed' | 'moved';
  to?: string;
  amount: number;
  /** What actually arrived, in the destination account's currency. A
      cross-currency transfer moves two figures and the arriving one is the fact
      the user accepted, so it is kept beside the one that left. */
  toAmount?: number;
}

/** A dated change to the amount, so past occurrences keep the figure they were
    due at. `amount` is in the plan's currency. */
export interface PlannedAmountChange {
  on: string;
  amount: number;
}

/** A recurring payment, either upcoming or a template for one. */
export interface Planned {
  id: string;
  payee: string;
  amount: number;
  currency: CurrencyCode;
  cat: string;
  /** ISO date of the **oldest open** occurrence — the next one to deal with. */
  next: string;
  freq: string;
  /** Absent on a plan written before kinds existed: the sign of `amount` then
      decides, exactly as it did before. */
  kind?: PlannedKind;
  /** Where the money posts: the account it leaves (`out`), arrives in (`in`), or
      the source of a `transfer`. Absent until the user picks one. */
  accountId?: string;
  /** A transfer's destination. */
  toAccountId?: string;
  amountChanges?: PlannedAmountChange[];
  settled?: PlannedSettled[];
  /** True when this payment is scheduled but not yet used in a forecast. */
  unused?: boolean;
}

/** A debt in one direction: money coming to you, or money you are sending.

    Absent means `'in'`, so an invoice written before direction existed loads as
    what it always was — money owed to you — and a simple incoming invoice still
    stores no direction key at all. Only an outgoing one carries `'out'`. */
export type InvoiceDirection = 'in' | 'out';

/** Money owed between you and someone else: a person, an amount and a due date.

    An invoice is the mirror of a planned payment. A `Planned` records money
    *moving* — rent going out, a salary coming in, on a repeating schedule. An
    invoice records a *debt*: one person owes one amount by one date, once. It is
    deliberately not a `Planned` with a flag, because the two answer different
    questions — "what will my balance look like" versus "who still owes me, and
    when is it due" — and a debt that repeats is a standing arrangement, not an
    invoice.

    It runs in **either direction**. `direction: 'in'` (the default, and what an
    absent key means) is money owed *to you* — you raise it, someone pays it.
    `direction: 'out'` is money you owe *someone else* — a one-off bill you are
    sending. A `Planned` only covers the recurring case, because it carries a
    frequency; a one-off bill fits nowhere else, which is why an invoice takes
    both directions rather than a bill being modelled as a plan.

    The amount is positive in both directions: it is the size of the debt, and
    `direction` says which way it runs. Keeping it positive means one sign
    convention rather than two — a total is a sum of magnitudes and the direction
    is read from the field beside it, never inferred from a minus sign. `paid` is
    the day it was settled, absent while the debt is still outstanding, so
    "outstanding" and "settled" are read from one field rather than a separate
    status that could disagree with the date beside it. */
export interface Invoice {
  id: string;
  /** The person on the other side: who owes you (`'in'`), or whom you owe
      (`'out'`). */
  payee: string;
  /** Positive: the size of the debt, in `currency`. `direction` says which way
      it runs. */
  amount: number;
  currency: CurrencyCode;
  /** Which way the debt runs. Absent means `'in'` — money owed to you — so a
      blob written before this field existed loads unchanged and an incoming
      invoice stores no key. */
  direction?: InvoiceDirection;
  /** ISO date the money is due. */
  due: string;
  /** ISO date it was settled. Absent while it is still outstanding. */
  paid?: string;
  note: string;
  /** The optional "more details" an invoice can carry. Every one is absent until
      the user opens the details section and fills it in, so a simple invoice — a
      name, an amount and a date — stores exactly what it always did. See
      `INVOICE_DETAIL_FIELDS` for the list, in the order they are shown and
      printed. */
  details?: InvoiceDetails;
}

/** The extra fields an invoice can carry, all optional. Grouped so the editor,
    the store and the PDF read one list rather than three that could drift. */
export type InvoiceDetails = Partial<Record<InvoiceDetailKey, string>>;

/** The keys of the optional detail fields, in the order they are shown in the
    editor and laid out on the PDF. The labels and the groups they sit under live
    in `logic/invoiceDetails.ts`, which is where the editor and the PDF both read
    them from. */
export const INVOICE_DETAIL_FIELDS = [
  // Your business details
  'business',
  'soleTrader',
  'businessAddress',
  'businessContact',
  'companyNo',
  'vatNo',
  'bank',
  'payMethod',
  // Customer details
  'contact',
  'email',
  'phone',
  'address',
  'customerVat',
  'po',
  'reference',
  // Invoice details
  'number',
  'issued',
  'supply',
  'terms',
  'lateTerms',
  // Payment
  'payment',
] as const;

export type InvoiceDetailKey = (typeof INVOICE_DETAIL_FIELDS)[number];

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

/** A currency ledger: the cash across its accounts, the value of the investments
    held in them, and this month's movement. `balance` is cash alone (an exact sum
    in this currency); `value` is `balance + invested`, the figure the combined
    view lists so its rows reconcile with the "Estimated total". */
export interface LedgerTotals extends CurrencyTotals {
  balance: number;
  invested: number;
  value: number;
  accounts: number;
}
