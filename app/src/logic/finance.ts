/* Allfold — finance: derived figures, periods, ledgers.

   Pure functions over an explicit `FinanceData` snapshot. Nothing here reads a
   global or touches the DOM, which is what lets the same code run in the web
   prototype, on a device, and in a test.

   The rule that governs every total: each currency is a separate book. Amounts
   are only ever added to others in the same currency, and are converted only to
   show a single figure on screen — never to store. */

import type {
  Account, Budget, Category, CurrencyCode, CurrencyTotals, DateRange, Goal, GoalContribution,
  Holding, Invoice, InvoiceDirection, LedgerTotals, PeriodRange, Planned, Trade, Transaction, Transfer, Wallet,
} from '../types.ts';
import { plannedNextDue } from './planned.ts';
import { conv } from './money.ts';
import { typeLabel } from './instrumentFields.ts';
import type { Rates } from './rates.ts';
import { dayChange, dayChangePct, priceOf, type Priced, type Quotes } from './quotes.ts';
import { pieSlices, type Slice } from './pie.ts';
import { termAccruedValue } from './term.ts';
import { hasMatured } from './mature.ts';
import { isKnownCurrency } from '../data/currencies.ts';
import type { Snapshot } from './snapshots.ts';

/** Everything the calculations need, passed in rather than imported.

    This is the change that makes the logic portable: the prototype read these
    from globals, so it could not be tested or reused without a browser. */
export interface FinanceData {
  wallets: Wallet[];
  accounts: Account[];
  holdings: Holding[];
  categories: Category[];
  transactions: Transaction[];
  /** Moves between accounts. Optional so a snapshot built before transfers
      existed — and every test fixture that predates them — still type-checks;
      with none, every transfer figure is simply zero. */
  transfers?: Transfer[];
  /** Buys and sells. Optional for the same reason as transfers: a snapshot from
      before trades existed still type-checks, and with none a holding simply has
      no history behind it. */
  trades?: Trade[];
  budgets: Budget[];
  planned: Planned[];
  /** Money owed to the user. Optional so a snapshot built before invoices
      existed — and every test fixture that predates them — still type-checks;
      with none, nothing is owed. */
  invoices?: Invoice[];
  /** Savings goals. Optional for the same reason: a snapshot from before goals
      existed simply has none, and with none the goals section is empty. */
  goals?: Goal[];
  /** The top-ups behind the goals. Optional alongside `goals`; with none, every
      goal's saved total is simply zero. */
  goalContributions?: GoalContribution[];
  /** The currency a single figure is shown in, and the pivot for conversions. */
  displayCurrency: CurrencyCode;
  /** Live rates, passed in rather than imported. A function that read a
      module-level table would keep using a stale rate after a refresh. */
  rates: Rates;
  /** Live instrument quotes, or null when the feed is off or has not answered.
      Optional so every existing caller and test keeps working: with no quotes,
      every figure falls back to the price stored on the holding, which is what
      the app showed before the feed existed. */
  quotes?: Quotes | null;
  /** The date the data is current as of. Part of the snapshot rather than read
      from the clock, so a screen and its tests agree on what "today" means. */
  today: Date;
}

export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/** A fixed "today" so the demo and its tests are stable. The real app passes the
    current date; every function that needs it takes it as an argument. */
export const DEMO_TODAY = new Date(2026, 10, 6);

/** ISO date, as YYYY-MM-DD. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** How many calendar months a window touches, both ends counted.

    The cash-flow chart draws one bar per month, so it needs the count the
    window itself implies: 1 Jan to 31 Jan is one month, 20 Jan to 3 Feb is two,
    and a whole year is twelve. Reading it from the period's *name* left every
    window that was not "Last N months" on the same six bars. */
export function monthsSpanned(from: string, to: string): number {
  const a = parseYmd(from);
  const b = parseYmd(to);
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1;
}

/** How many days a month has, leap years included.

    A date picker reads this so it never offers a day that does not exist — no
    31 February, no 31 April. `monthIndex` is zero-based, matching `Date`. */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/* ---------------- lookups ---------------- */

export function accountById(data: FinanceData, id: string): Account | undefined {
  return data.accounts.find((a) => a.id === id);
}

export function categoryById(data: FinanceData, id: string): Category {
  return (
    data.categories.find((c) => c.id === id) ?? {
      id: 'unknown',
      name: 'Uncategorised',
      emoji: '❔',
      color: '#98a2b3',
    }
  );
}

/** The category's name as a row should show it.

    A category the user deleted but whose transactions still name it is kept as a
    tombstone, so the row can say what the money was. The label is marked, not
    hidden: "Coffee (deleted)" tells the user both what it was and that the label
    is gone, which a bare "Coffee" or a silent re-point to another category would
    not. */
export function categoryName(data: FinanceData, id: string): string {
  const c = categoryById(data, id);
  return c.deleted ? `${c.name} (deleted)` : c.name;
}

/** The currency a transaction was made in, which is its account's currency. */
export function txCurrency(data: FinanceData, t: Transaction): CurrencyCode {
  return accountById(data, t.accountId)?.currency ?? data.displayCurrency;
}

/* ---------------- transfer destinations ---------------- */

/** Where a transfer can land, for a given destination currency.

    The rule: a wallet holds exactly one currency, so only wallets in the chosen
    currency are candidates, and only their accounts in that currency can
    receive. A currency the user keeps but has not given a wallet is still a real
    destination — it just has nothing to land in yet, which `needsWallet` /
    `needsAccount` report so the UI can offer to create it instead of hiding it.

    Passing `destCurrency` equal to the source account's currency gives the
    ordinary same-currency transfer. Passing a different one is the cross-
    currency case, and it must never fall back to a wallet of another currency. */
export interface TransferDestination {
  currency: CurrencyCode;
  /** Wallets that could receive: same currency only. */
  wallets: Wallet[];
  /** Accounts that could receive: in `walletId`, in `currency`, not the source. */
  accounts: Account[];
  /** No wallet in this currency exists yet. */
  needsWallet: boolean;
  /** No account in this currency (other than the source) exists yet. */
  needsAccount: boolean;
}

export function transferDestination(
  data: FinanceData,
  fromAccountId: string,
  destCurrency: CurrencyCode,
  walletId?: string,
): TransferDestination {
  const wallets = data.wallets.filter((w) => w.currency === destCurrency);
  const chosenWallet = walletId && wallets.some((w) => w.id === walletId)
    ? walletId
    : wallets[0]?.id;
  const accounts = data.accounts.filter(
    (a) => a.currency === destCurrency && a.id !== fromAccountId
      && (!chosenWallet || a.walletId === chosenWallet),
  );
  const anyAccount = data.accounts.some(
    (a) => a.currency === destCurrency && a.id !== fromAccountId,
  );
  return {
    currency: destCurrency,
    wallets,
    accounts,
    needsWallet: wallets.length === 0,
    // A same-currency transfer whose only account is the source is a genuine
    // dead end too, so this is not special-cased away.
    needsAccount: !anyAccount,
  };
}

/* ---------------- wallet and portfolio totals ---------------- */

/** Accounts the totals count.

    An account the user excluded is still listed, still holds its transactions,
    and its own screen still shows its balance — it is only left out of every
    sum. So the exclusion is read here, at the point of summing, rather than
    anywhere the account is looked up. */
export function countedAccounts(data: FinanceData): Account[] {
  return data.accounts.filter((a) => !a.excluded);
}

/** Holdings the totals count.

    A position the user excluded is left out, and so is every position in an
    excluded account: the account's cash is already out of the totals, and
    counting the investments inside it while dropping its cash would be half a
    decision. Each screen that lists holdings still shows them all; only the sums
    read this. */
export function countedHoldings(data: FinanceData): Holding[] {
  const live = new Set(countedAccounts(data).map((a) => a.id));
  // A redeemed or rolled-over term is closed: its money is now cash in the
  // account (or a new term), so counting the closed position as well would put
  // the same money in the portfolio twice.
  return data.holdings.filter((h) => !h.excluded && live.has(h.accountId) && !hasMatured(h.term));
}

/** A wallet's cash total, in the wallet's own (reporting) currency.

    A plain wallet holds one currency, so this is a plain sum — nothing is
    converted, and the figure is exact. It used to convert each account into the
    display currency, because a wallet could hold several currencies at once;
    that is no longer a state a plain wallet can reach.

    An investment wallet is the carve-out, and it may hold accounts in several
    currencies — a broker funds a US position and a euro fund from different
    balances. Each account is therefore converted from its own currency into the
    wallet's reporting currency, so the total stays a single figure of a single
    currency. A wallet that holds only its reporting currency converts nothing
    and sums exactly, as before. */
export function walletTotal(data: FinanceData, wallet: Wallet): number {
  return countedAccounts(data)
    .filter((a) => a.walletId === wallet.id)
    .reduce((sum, a) => sum + conv(a.balance, a.currency, wallet.currency, data.rates.gbpPerUnit), 0);
}

/* ---------------- transfers ---------------- */

/** Every transfer with a leg in this account, newest first. */
export function transfersOf(data: FinanceData, accountId: string): Transfer[] {
  return (data.transfers ?? [])
    .filter((t) => t.fromAccountId === accountId || t.toAccountId === accountId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** What one account's leg of a transfer is worth, in that account's currency,
    and which way it moved. A transfer is the one place a currency changes, so
    the caller is told the leg's own currency rather than a converted figure. */
export function transferLeg(
  data: FinanceData,
  t: Transfer,
  accountId: string,
): { amount: number; currency: CurrencyCode; outgoing: boolean } {
  const outgoing = t.fromAccountId === accountId;
  const account = accountById(data, accountId);
  return {
    amount: outgoing ? t.fromAmount : t.toAmount,
    currency: account?.currency ?? data.displayCurrency,
    outgoing,
  };
}

/** The other side of a transfer, as a name and the amount that landed there, for
    the note under a transfer row: "to Cash ISA · £1,000.00". */
export function transferCounterpart(
  data: FinanceData,
  t: Transfer,
  accountId: string,
): { name: string; amount: number; currency: CurrencyCode } {
  const otherId = t.fromAccountId === accountId ? t.toAccountId : t.fromAccountId;
  const other = accountById(data, otherId);
  const amount = t.fromAccountId === accountId ? t.toAmount : t.fromAmount;
  return {
    name: other?.name ?? 'another account',
    amount,
    currency: other?.currency ?? data.displayCurrency,
  };
}

/** How many units of `to` one unit of `from` buys, from the live rate table.

    This is the number a transfer form shows as its rate, and the one it uses to
    pre-fill the arriving amount. It is the market rate, offered as a starting
    point: the user can overwrite the arriving figure with what the bank actually
    delivered, because the achieved rate is the fact and the feed is only an
    estimate of it.

    Rates are held as GBP per unit, so the cross rate cancels GBP out:
    (1 * gbpPerUnit[from]) / gbpPerUnit[to]. Same-currency is exactly 1, taken
    without arithmetic so the round trip cannot shift the last digits. */
export function fxBetween(
  rates: Rates,
  from: CurrencyCode,
  to: CurrencyCode,
): number {
  if (from === to) return 1;
  const fromRate = rates.gbpPerUnit[from] ?? 1;
  const toRate = rates.gbpPerUnit[to] ?? 1;
  if (!toRate) return 1;
  return fromRate / toRate;
}

export function holdingsOf(data: FinanceData, accountId: string): Holding[] {
  return data.holdings.filter((h) => h.accountId === accountId);
}

/** An account's holdings split into the live positions and the closed terms.
    A redeemed or rolled-over term has paid its money out — into cash or into a
    successor — so it is history, not a position: listing it with a value would
    show the same money twice. The two lists keep it visible without counting
    it, which is the same distinction `countedHoldings` draws for the totals. */
export function splitClosedHoldings(holdings: Holding[]): { live: Holding[]; closed: Holding[] } {
  const live: Holding[] = [];
  const closed: Holding[] = [];
  for (const h of holdings) (hasMatured(h.term) ? closed : live).push(h);
  return { live, closed };
}

/** One slice of the allocation pie. */
export interface AllocationSlice {
  name: string;
  /** Value in the display currency, so every slice is comparable. */
  value: number;
  color: string;
}

/** The holdings grouped by instrument type, biggest group first.

    The Invest tab lists holdings; grouping them by what they are turns a flat
    list into the shape of the portfolio — "most of my money is in stocks, a
    little in crypto" — which is the question the tab exists to answer. A group
    carries its own total (in the display currency, the same figure the pie uses,
    so a group heading and its slice agree) so a section can be read at a glance
    without adding the rows up by eye.

    Only types the user actually holds appear, and the order is by the group's
    full value, so the largest exposure leads and a group never moves when a row
    in it is excluded. A holding is never dropped: every one lands in the group
    for its type. */
export interface HoldingGroup {
  /** The stored type — what the group *is*, for callers that compare. */
  type: string;
  /** How that type is named on screen ("Mutual fund", not "Fund"). */
  label: string;
  holdings: Holding[];
  /** The group's total, in the display currency — the counted holdings only, so
      the heading agrees with the hero above it. */
  value: number;
  /** Every holding in the group, counted or not. This orders the groups. Sorting
      by the counted `value` instead made a group move the instant a row in it was
      excluded — the toggle changed the very figure the list was sorted by, so the
      group jumped out from under the finger that tapped it. The full value is
      stable under exclusion, so the list holds still; the heading still reports
      the counted figure. */
  sortValue: number;
}

export function holdingsByType(data: FinanceData): HoldingGroup[] {
  const acc = new Map<string, Holding[]>();
  // Every holding is listed, excluded ones included: a position the user took
  // out of the totals is still a position, and hiding it would leave no way to
  // put it back. Only the group's figure reads the counted set, so a group's
  // total is what the hero counts rather than a sum the hero contradicts.
  const counted = new Set(countedHoldings(data).map((h) => h.id));
  for (const h of data.holdings) {
    const list = acc.get(h.type);
    if (list) list.push(h);
    else acc.set(h.type, [h]);
  }
  return [...acc.entries()]
    .map(([type, holdings]) => ({
      type,
      label: typeLabel(type),
      holdings,
      value: holdings.filter((h) => counted.has(h.id)).reduce((n, h) => n + holdingValueInDisplay(data, h), 0),
      // Sorted by every *position*, excluded ones included, so excluding a row
      // does not move its group out from under the finger. A closed term is not
      // a position — it still reports a face value, and counting that here put a
      // group showing £3,665 above one showing £5,534.
      sortValue: holdings
        .filter((h) => !hasMatured(h.term))
        .reduce((n, h) => n + holdingValueInDisplay(data, h), 0),
    }))
    .sort((a, b) => b.sortValue - a.sortValue);
}

/** The allocation pie, grouped by instrument type.

    Each holding is converted into the display currency before it is summed, so a
    pie can span stocks in dollars, ETFs in pounds and crypto together without
    adding unlike units. This was a real bug: the previous version multiplied by
    the GBP-per-unit rate without converting to the display currency, which is
    only correct when the display currency is GBP. */
export function allocationByType(data: FinanceData, colors: Record<string, string>): AllocationSlice[] {
  const acc: Record<string, number> = {};
  for (const h of countedHoldings(data)) {
    acc[h.type] = (acc[h.type] ?? 0) + holdingValueInDisplay(data, h);
  }
  return Object.entries(acc)
    .sort((a, b) => b[1] - a[1])
    .map(([type, value]) => ({ name: typeLabel(type), value, color: colors[type] ?? '#98a2b3' }));
}

/** The name a holding with no sector falls under. A hand-entered instrument has
    no catalogue entry to take a sector from, and guessing one would be worse
    than admitting the gap, so those holdings are grouped honestly under a label
    that says so rather than being dropped from the pie. */
export const UNCLASSIFIED_SECTOR = 'Unclassified';

/** The allocation pie, grouped by sector — the Trading 212 view.

    Answers "what industries am I exposed to", which is a different question from
    "what do I own" (by holding) or "what instrument types" (by type). Every
    holding contributes, so the slices sum to the portfolio value exactly as the
    other two groupings do; a holding without a sector is not lost, it lands in
    `UNCLASSIFIED_SECTOR`. */
export function allocationBySector(data: FinanceData, colors: Record<string, string>): AllocationSlice[] {
  const acc: Record<string, number> = {};
  for (const h of countedHoldings(data)) {
    const sector = h.sector || UNCLASSIFIED_SECTOR;
    acc[sector] = (acc[sector] ?? 0) + holdingValueInDisplay(data, h);
  }
  return Object.entries(acc)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: colors[name] ?? '#98a2b3' }));
}

/** One wallet's holdings split by instrument type, valued in the wallet's own
    reporting currency, plus a slice for its uninvested cash.

    A wallet reports in one currency, so its slices must add up to its own total —
    never to a cross-currency conversion of the whole portfolio. Each holding is
    valued at its own currency's price converted into the wallet's reporting
    currency, so a USD stock in a GBP wallet contributes its sterling value. Cash
    is taken from each account and converted the same way, because an investment
    wallet may hold accounts in several currencies; the cash sitting in them is
    its own slice, so nothing the wallet total counts is missing from the pie.

    Returns slices largest-first; the caller maps the names to colours. */
export function walletAllocationByType(
  data: FinanceData,
  walletId: string,
): AllocationSlice[] {
  const accounts = countedAccounts(data).filter((a) => a.walletId === walletId);
  const accountIds = new Set(accounts.map((a) => a.id));
  const reporting = data.wallets.find((w) => w.id === walletId)?.currency ?? data.displayCurrency;
  const byType: Record<string, number> = {};
  for (const h of countedHoldings(data)) {
    if (!accountIds.has(h.accountId)) continue;
    const value = conv(
      holdingValue(h, holdingPrice(data, h).price),
      h.currency,
      reporting,
      data.rates.gbpPerUnit,
    );
    byType[h.type] = (byType[h.type] ?? 0) + value;
  }
  const cash = accounts.reduce(
    (sum, a) => sum + conv(a.balance, a.currency, reporting, data.rates.gbpPerUnit),
    0,
  );
  if (cash !== 0) byType.Cash = (byType.Cash ?? 0) + cash;
  return Object.entries(byType)
    .filter(([, value]) => value !== 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([type, value]) => ({ name: typeLabel(type), value: Math.abs(value), color: '#98a2b3' }));
}

/** What a holding is worth now, in its own currency.

    `price` overrides the stored price, so a caller that has resolved a live
    quote passes it here and every total built on top follows. Omitting it keeps
    the old behaviour: the price stored on the holding. */
export const holdingValue = (h: Holding, price?: number): number => h.qty * (price ?? h.price);

/** What a holding cost, in its own currency. */
export const holdingCost = (h: Holding): number => h.qty * h.avg;

/** The price to value a holding at, from the live feed when there is one.

    A thin wrapper over the quote seam so screens do not reach into `quotes`
    themselves and cannot accidentally read a stored price as though it were a
    live one. */
export function holdingPrice(data: FinanceData, h: Holding): Priced {
  // A fixed-term investment is not quoted: it accrues. The price it reports is
  // what one unit is worth today, so every caller that multiplies by quantity —
  // and every total built from them — counts the interest earned so far rather
  // than the face value it has not reached yet. `live` is false: nothing moved.
  if (h.term) {
    // Interest the automatic poster has already credited to the account is not
    // still owed to the term. Counting the full accrued value *and* the posted
    // interest would show the gain twice — once inside the holding, once in
    // cash. What the term is worth is the principal plus the interest that has
    // not been paid out yet, and the two together always sum to the face value.
    const accrued = termAccruedValue(h.term, ymd(data.today));
    return { price: accrued - postedInterestFor(data, h.id), live: false };
  }
  return priceOf(data.quotes ?? null, h.symbol, h.price);
}

/** Interest the automatic poster has already credited to cash for a holding.

    The poster writes one entry per period, keyed `${holdingId}:${date}`, so a
    holding's own postings are exactly the entries carrying that prefix. A term
    with posting off, and every holding that does not post, has none. */
export function postedInterestFor(data: FinanceData, holdingId: string): number {
  const prefix = `${holdingId}:`;
  return (data.transactions ?? [])
    .filter((t) => t.auto && t.auto.startsWith(prefix))
    .reduce((sum, t) => sum + t.amount, 0);
}

/** A holding's value in the display currency, using its live quote when there is
    one. The one figure most screens want. */
export function holdingValueInDisplay(data: FinanceData, h: Holding): number {
  return conv(holdingValue(h, holdingPrice(data, h).price), h.currency, data.displayCurrency, data.rates.gbpPerUnit);
}

/** The slices of an investment wallet, valued at the live quote where there is
    one and at the stored price where there is not.

    A thin wrapper over `pieSlices` so a screen never reaches into `data.quotes`
    itself: every figure a pie shows — the weights, the drift, the rebalance —
    then follows the market exactly as the rest of the app does, and a stored
    price can never be read as though it were live.

    **Only Stock-type holdings are slices.** A pie's target mix is a *stock*
    mix: "what share of my equities is each company meant to be". The other
    types an investment wallet can hold — ETFs, funds, money market, crypto —
    are investments but not equities, and a target weight on them would say
    something the user did not mean, so they sit in the wallet beside the pie
    rather than inside it. The wallet's own donut (`walletAllocationByType`)
    still shows every type, because that chart answers "what is this wallet made
    of", which is a different question. */
export function pieSlicesForWallet(data: FinanceData, walletId: string): Slice[] {
  return pieSlices(
    stockHoldingsForWallet(data, walletId),
    data.wallets.find((w) => w.id === walletId)?.currency ?? data.displayCurrency,
    data.rates.gbpPerUnit,
    (h) => holdingPrice(data, h).price,
  );
}

/** The Stock-type holdings of a wallet's accounts, in the order they are stored.

    The single definition of "what a pie is made of", so the screen, the editor
    and the mutation layer cannot drift apart on it. */
export function stockHoldingsForWallet(data: FinanceData, walletId: string): Holding[] {
  const accountIds = new Set(
    countedAccounts(data)
      .filter((a) => a.walletId === walletId)
      .map((a) => a.id),
  );
  return countedHoldings(data).filter((h) => accountIds.has(h.accountId) && h.type === 'Stock');
}

/** Whether an investment wallet is run as a pie.

    A pie *is* its target mix, so a wallet has one exactly when at least one of
    its stock slices carries a stored target weight — the figure `createPie`
    writes and the weight editor saves. A wallet the user built by adding
    holdings directly has no targets, and so no pie: the pie feature simply does
    not apply to it and nothing pie-related is shown for it.

    Derived rather than stored on the wallet, so a wallet can never claim a pie
    whose weights are not there, and a wallet that gains its first targets
    becomes a pie without a second flag to keep in step. */
export function walletHasPie(data: FinanceData, walletId: string): boolean {
  const wallet = data.wallets.find((w) => w.id === walletId);
  if (!wallet?.investment) return false;
  return stockHoldingsForWallet(data, walletId).some((h) => h.targetWeight !== undefined);
}

/** What a wallet is worth in its own currency: its accounts' cash plus the value
    of the holdings sitting in them.

    A wallet's stored balance is the *uninvested* cash — the holdings are counted
    from the positions, not from the balance — so an investment wallet's total is
    the two added, not the balance alone. The Wallets tab lists every wallet,
    including the investment ones, and a row that showed only the uninvested cash
    would understate the wallet by the value of everything in it.

    Each holding is converted from its own currency into the wallet's, because an
    instrument need not be priced in the wallet's currency even though the
    accounts are. Nothing is blended across wallets. */
export function walletValue(data: FinanceData, wallet: Wallet): number {
  return walletWorth(
    countedHoldingsByAccount(data),
    countedAccounts(data).filter((a) => a.walletId === wallet.id),
    data,
    wallet,
  );
}

/** Every wallet's worth, in one pass over the ledger.

    `walletValue` rebuilds the account and holding groupings on every call, so
    calling it once per row is O(wallets × accounts) and is what froze the
    Wallets tab on a large ledger. This builds the groupings once and reads each
    wallet against them, so the screen can render N rows in O(accounts +
    holdings) instead of O(N × accounts). */
export function walletValues(data: FinanceData): Map<string, number> {
  const byAccount = countedHoldingsByAccount(data);
  const accountsByWallet = new Map<string, Account[]>();
  for (const a of countedAccounts(data)) {
    const list = accountsByWallet.get(a.walletId);
    if (list) list.push(a);
    else accountsByWallet.set(a.walletId, [a]);
  }
  const out = new Map<string, number>();
  for (const w of data.wallets) {
    out.set(w.id, walletWorth(byAccount, accountsByWallet.get(w.id) ?? [], data, w));
  }
  return out;
}

/** One wallet's worth against groupings the caller already built: the sum of its
    accounts' worths, each converted into the wallet's reporting currency. The
    single definition both `walletValue` and `walletValues` read, so the two
    cannot disagree — and because each term is `accountValueFrom`, a wallet's
    figure is literally the sum of the account rows shown beneath it. */
function walletWorth(
  byAccount: Map<string, Holding[]>,
  accounts: readonly Account[],
  data: FinanceData,
  wallet: Wallet,
): number {
  let total = 0;
  for (const a of accounts) {
    total += conv(accountValueFrom(byAccount, data, a), a.currency, wallet.currency, data.rates.gbpPerUnit);
  }
  return total;
}

/** What a wallet holds, split by the currency each part is held in.

    An investment wallet may hold accounts in several currencies, and summing them
    into the reporting currency would print a converted figure as though it were
    the balance. So each currency gets its own line, in its own currency, and the
    caller decides whether to show a converted total beside them.

    A holding is attributed to the currency of the account it sits in, and valued
    in that currency: the money is *in* the account, so the account's currency is
    the one it is held in. Valuing a USD stock into a GBP account's line does
    convert it, but only from the instrument's currency to the account's — the
    line itself is never restated into a different currency.

    Sorted largest first, so the wallet that matters leads. An empty wallet
    returns no lines rather than a zero in an arbitrary currency. */
export function walletValueByCurrency(
  data: FinanceData,
  walletId: string,
): { currency: CurrencyCode; cash: number; holdings: number; total: number }[] {
  const accounts = countedAccounts(data).filter((a) => a.walletId === walletId);
  const byCurrency = new Map<CurrencyCode, { cash: number; holdings: number }>();
  const bucket = (c: CurrencyCode) => {
    let b = byCurrency.get(c);
    if (!b) {
      b = { cash: 0, holdings: 0 };
      byCurrency.set(c, b);
    }
    return b;
  };
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  for (const a of accounts) bucket(a.currency).cash += a.balance;
  for (const h of countedHoldings(data)) {
    const account = accountById.get(h.accountId);
    if (!account) continue;
    const value = conv(
      holdingValue(h, holdingPrice(data, h).price),
      h.currency,
      account.currency,
      data.rates.gbpPerUnit,
    );
    bucket(account.currency).holdings += value;
  }
  return [...byCurrency.entries()]
    .map(([currency, b]) => ({ currency, cash: b.cash, holdings: b.holdings, total: b.cash + b.holdings }))
    .filter((l) => l.total !== 0)
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

/** The whole portfolio's value in the display currency. */
export function portfolioValue(data: FinanceData): number {
  return countedHoldings(data).reduce((s, h) => s + holdingValueInDisplay(data, h), 0);
}

export function portfolioCost(data: FinanceData): number {
  return countedHoldings(data).reduce((s, h) => s + conv(holdingCost(h), h.currency, data.displayCurrency, data.rates.gbpPerUnit), 0);
}

/** One point on a reconstructed performance curve. */
export interface PerformancePoint {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** The tracked holdings' value on that date, in the display currency. */
  value: number;
  /** What the position held on that date cost, in the display currency. */
  cost: number;
}

/** Reconstruct a value-over-time curve for `holdings` (the whole portfolio by
    default).

    This is not a market chart, and the app is careful not to draw one it cannot
    support. The free quote feed returns a price *now*, never a series, so there
    is no price history to plot. What there is: the trades behind each position,
    each carrying the price at its date — a real observation of the market that
    day — a fixed-term's accrual schedule, and today's price for the final point.
    Between two trades the last known price is held flat, which is the honest
    reading: the price moved, but nothing recorded it.

    Each point carries both `value` and `cost`, so a caller can plot the **gain**
    (`value - cost`) rather than the value. That distinction matters: the value
    curve rises whenever money is added, so a percentage against its first point
    reads as growth when it is mostly contributions. The gain curve starts at
    nothing invested and ends on today's profit or loss — the same figure the
    hero shows — so its shape is what the portfolio earned, not what was put in.

    A holding with no trades and no term — one entered by hand — has no recorded
    history. It is counted at its current quantity and price on every point, so
    it lifts the curve's level without inventing a shape for it.

    The last point is today, so the curve always ends on the figure the hero
    shows. */
export function performanceSeries(
  data: FinanceData,
  holdings: Holding[] = countedHoldings(data),
): PerformancePoint[] {
  const trades = data.trades ?? [];
  const today = ymd(data.today);

  // One point per date something changed, plus today so the curve ends current.
  const dates = new Set<string>([today]);
  for (const t of trades) if (holdings.some((h) => h.id === t.holdingId)) dates.add(t.date);
  for (const h of holdings) if (h.term) dates.add(h.term.start);

  return [...dates].sort().map((date) => {
    const isToday = date === today;
    let value = 0;
    let cost = 0;
    for (const h of holdings) {
      const { units, cost: atCost } = positionAt(h, date, trades);
      if (!units) continue;
      const price = isToday ? holdingPrice(data, h).price : priceKnownAt(h, date, trades);
      value += conv(units * price, h.currency, data.displayCurrency, data.rates.gbpPerUnit);
      cost += conv(atCost, h.currency, data.displayCurrency, data.rates.gbpPerUnit);
    }
    return { date, value, cost };
  });
}

/** Net worth at each month end between two days, ending on the last day.

    Cash is exact: every account's stored balance is today's, so the balance on an
    earlier day is today's minus everything that has landed since — the ledger is
    the whole record of cash moving. The portfolio is priced by
    `performanceSeries`, which marks a holding at the price its own trades
    recorded and at today's price for the final point, so an investment with no
    market history still moves when it is traded.

    The first point is where the period before ended, which is what makes the
    change across the series the change "against the period before". */
export function netWorthSeries(
  data: FinanceData,
  from: string,
  to: string,
  /* The accounts to count. Omitted is the whole ledger, which is what the Assets
     page draws; a currency or a wallet passes its own, so the same arithmetic
     answers "how did this one move" without a second copy of it. */
  only?: ReadonlySet<string>,
): { date: string; value: number }[] {
  const accounts = only ? countedAccounts(data).filter((a) => only.has(a.id)) : countedAccounts(data);
  const perf = performanceSeries(data, countedHoldings(data).filter((h) => !only || only.has(h.accountId)));
  const ends: string[] = [];
  const start = parseYmd(from);
  let y = start.getFullYear();
  let m = start.getMonth();
  for (;;) {
    const end = ymd(new Date(y, m + 1, 0));
    if (end > to) break;
    if (end >= from) ends.push(end);
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  // The window's own first day is a point even when no month ends inside it. A
  // short window ("This month" on the 6th) otherwise held a single point, and a
  // chart needs two — so the card drew no line at all on the most-used range.
  if (ends[0] !== from) ends.unshift(from);
  if (ends[ends.length - 1] !== to) ends.push(to);
  // A one-day window ("This week" on a Monday) has no span to draw, so it takes
  // the day before as its opening point — the same rule a holding's window
  // follows: a window opens on the value it had when it opened, and the line
  // then runs flat across the day instead of vanishing.
  if (ends.length < 2) {
    const day = parseYmd(ends[0] ?? to);
    day.setDate(day.getDate() - 1);
    ends.unshift(ymd(day));
  }
  return ends.map((date) => {
    // The last point IS the figure on the card. The reconstruction below marks a
    // holding at the price its trades recorded, which can differ from the live
    // quote the hero uses, so the line would end beside the number rather than on
    // it — a chart that disagrees with its own headline.
    if (date === to) {
      const values = accountValues(data);
      return {
        date,
        value: accounts.reduce(
          (n, a) => n + conv(values.get(a.id) ?? a.balance, a.currency, data.displayCurrency, data.rates.gbpPerUnit),
          0,
        ),
      };
    }
    let cash = 0;
    for (const a of accounts) {
      let after = 0;
      for (const tx of data.transactions) {
        if (tx.accountId === a.id && tx.date > date) after += tx.amount;
      }
      cash += conv(a.balance - after, a.currency, data.displayCurrency, data.rates.gbpPerUnit);
    }
    let invested = 0;
    for (const pt of perf) {
      if (pt.date <= date) invested = pt.value;
      else break;
    }
    return { date, value: cash + invested };
  });
}

/** The app's own recorded value of a set of holdings, one point per day it
    looked. This is the only past a hand-entered instrument has: no feed, no
    closes, so the days the app wrote down are all the shape there is.

    Values are stored in each holding's own currency, so they are converted here
    with the rates in force now — the same rule the market series follows, and
    the reason the record does not store a converted total. */
export function snapshotSeries(
  record: Snapshot[],
  holdings: Holding[],
  display: CurrencyCode,
  rates: Rates,
): PerformancePoint[] {
  const out: PerformancePoint[] = [];
  for (const snap of record) {
    let value = 0;
    let cost = 0;
    let seen = false;
    for (const h of holdings) {
      const v = snap.values[h.id];
      if (v === undefined) continue;
      seen = true;
      value += conv(v, h.currency, display, rates.gbpPerUnit);
      cost += conv(snap.costs[h.id] ?? 0, h.currency, display, rates.gbpPerUnit);
    }
    if (seen) out.push({ date: snap.date, value, cost });
  }
  return out;
}

/** The chart's series for a set of holdings: what the app recorded where it
    recorded something, and the curve rebuilt from trades everywhere else.

    A union rather than a choice, on purpose. Choosing would let two days of
    recording replace two years of trade history and shrink an all-time chart to
    a dot; unioning keeps the long shape and adds a real point for every day the
    app has looked since. Where both have a figure for the same day the recorded
    one wins — it is what the position was worth, not what a trade price implies. */
export function recordedSeries(
  record: Snapshot[],
  data: FinanceData,
  holdings: Holding[] = countedHoldings(data),
): PerformancePoint[] {
  const rebuilt = performanceSeries(data, holdings);
  if (record.length === 0) return rebuilt;
  const observed = new Map(
    snapshotSeries(record, holdings, data.displayCurrency, data.rates).map((pt) => [pt.date, pt]),
  );
  const traded = new Map(rebuilt.map((pt) => [pt.date, pt]));
  const dates = [...new Set([...traded.keys(), ...observed.keys()])].sort();
  return dates.map(
    (date) => observed.get(date) ?? traded.get(date) ?? { date, value: 0, cost: 0 },
  );
}

/** A performance window: one of the named spans, or a count the user typed. */
export type PerfRange = '1D' | '1W' | '1M' | '3M' | 'YTD' | '1Y' | 'MAX' | 'CUSTOM';

/** The windows the chart offers, in order. One list, so the portfolio and a
    single holding cannot offer different ones. `CUSTOM` is entered elsewhere. */
export const PERF_RANGES: PerfRange[] = ['1D', '1W', '1M', '3M', 'YTD', '1Y', 'MAX'];
export interface PerfCustom {
  count: number;
  unit: 'd' | 'w' | 'm' | 'y';
}

/** The first day a performance window covers, as `YYYY-MM-DD`, or null for all of
    it. A custom count is clamped at 1…10,000 units so an empty box or a stray
    keypress cannot ask for a window of no days or of ten thousand years. */
export function perfWindowStart(
  range: PerfRange,
  today: Date,
  custom?: PerfCustom,
): string | null {
  if (range === 'MAX') return null;
  // Year to date is a calendar window, not a count of days: on 3 January it is
  // three days, in December it is most of a year, and both are what "YTD" means.
  if (range === 'YTD') return ymd(new Date(today.getFullYear(), 0, 1));
  const days =
    range === '1D'
      ? 1
      : range === '1W'
        ? 7
        : range === '1M'
          ? 30
          : range === '3M'
            ? 90
            : range === '1Y'
              ? 365
              : null;
  const span = days ?? customSpan(custom);
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  from.setDate(from.getDate() - span);
  return ymd(from);
}

/** What a window's figure should say: the gain now minus the gain the position
    already had on the day the window opened.

    Subtracting the *gain* rather than the value is what makes a top-up inside
    the window read as money put in rather than as growth — the same rule the
    portfolio's own card follows. The percentage is against the value at the
    open, so a window that opens at nothing cannot divide by zero. */
export function windowGainOf(
  series: PerformancePoint[],
  gainNow: number,
): { gain: number; pct: number } {
  /* Fewer than two points says nothing about the window: a position with no
     trades and no market series is known only as it stands today, so the only
     figure the app has is the lifetime one, measured against what it cost. */
  if (series.length < 2) {
    const cost = series[0]?.cost ?? 0;
    return { gain: gainNow, pct: cost > 0 ? (gainNow / cost) * 100 : 0 };
  }
  const first = series[0];
  const gain = gainNow - (first.value - first.cost);
  return { gain, pct: first.value > 0 ? (gain / first.value) * 100 : 0 };
}

/** The words a window goes by when a figure has to name its own span — "▲ £120
    (3.42%) last 3 months". One list, so the holding card and the portfolio
    cannot call the same window two different things. */
export function perfWindowLabel(range: PerfRange, custom?: PerfCustom): string {
  switch (range) {
    case '1D':
      return 'today';
    case '1W':
      return 'last 7 days';
    case '1M':
      return 'last 30 days';
    case '3M':
      return 'last 3 months';
    case 'YTD':
      return 'this year';
    case '1Y':
      return 'last 12 months';
    case 'MAX':
      return 'all time';
    default:
      return custom ? `last ${custom.count}${custom.unit}` : 'the window';
  }
}

function customSpan(custom?: PerfCustom): number {
  if (!custom) return 365;
  const n = Number.isFinite(custom.count) ? Math.max(1, Math.min(10_000, Math.floor(custom.count))) : 1;
  return custom.unit === 'd' ? n : custom.unit === 'w' ? n * 7 : custom.unit === 'm' ? n * 30 : n * 365;
}

/** A series trimmed to a window.

    The point immediately before the window is kept as the window's own first
    point, carrying its value and cost forward: the series is step-wise — a value
    holds from one recorded change to the next — so that is where the line was on
    the day the window opened. Without it the curve would begin at the first trade
    inside the window, which draws a gap the portfolio did not have. */
export function seriesWindow(
  series: PerformancePoint[],
  from: string | null,
): PerformancePoint[] {
  if (!from) return series;
  const before = series.filter((pt) => pt.date <= from).pop();
  const after = series.filter((pt) => pt.date > from);
  if (!before) return after;
  return [{ date: from, value: before.value, cost: before.cost }, ...after];
}

/** The curve a chart draws, from the series available to it.

    The candidates are tried in order and the first one with a shape *inside the
    window* wins: the window's own bars, then the daily closes, then the curve
    rebuilt from trades. Windowing before choosing is the point — a series with
    two hundred points overall can hold one inside a narrow window, and choosing
    on the unwindowed length drew a single point and called it no chart at all.

    One rule for both chart screens (the portfolio's and a single holding's), so
    a position's page and the account it sits in cannot disagree about the past.
    Empty only when nothing has two points, which is the one case the card says
    "no recorded history" instead of drawing a dot. */
export function pickCurve<T extends PerformancePoint>(
  candidates: (T[] | null | undefined)[],
  from: string | null,
): T[] {
  for (const c of candidates) {
    if (!c || c.length === 0) continue;
    const windowed = seriesWindow(c, from);
    if (windowed.length > 1) return windowed as T[];
  }
  return [];
}

/** The units held on a date and what they cost, by average cost: a buy adds the
    units and what it paid, a sell removes the units and the running average cost
    of what it takes out.

    The cost is read from the trades *as they stood on that date*, not from the
    holding's current `avg`. That matters because `avg` moves when money is added:
    a top-up at a different price would otherwise rewrite the cost of every
    earlier point, so a purchase that had earned nothing would suddenly show a
    loss it never had. Reading each date's own basis keeps the past fixed and the
    gain a record of what the portfolio earned, not of what was put in.

    A holding entered by hand has no opening trade, so the part of the position
    the trades do not explain is taken to have been held from the start — the same
    convention the interest figures use. A fixed term enters on its start date at
    its own cost, and a holding with no trades at all is its current position
    throughout, as before. */
function positionAt(h: Holding, date: string, trades: Trade[]): { units: number; cost: number } {
  if (h.term) return date >= h.term.start ? { units: h.qty, cost: h.qty * h.avg } : { units: 0, cost: 0 };
  const own = trades
    .filter((t) => t.holdingId === h.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (own.length === 0) return { units: h.qty, cost: h.qty * h.avg };
  const end = tradedAt(own, '9999-12-31');
  // What the trades leave unexplained, held from the start. It can be negative —
  // a position edited down by hand is less than the trades that built it — so the
  // offset is subtracted rather than clamped away.
  const openingUnits = h.qty - end.units;
  const openingCost = h.qty * h.avg - end.cost;
  const at = tradedAt(own, date);
  return {
    units: Math.max(0, at.units + openingUnits),
    cost: Math.max(0, at.cost + openingCost),
  };
}

/** The part of a holding's position its trades do not explain — a holding entered
    or edited by hand. It is found by replaying the trades *backwards* from the
    position now, which is exact: undoing a buy removes its units and its cost,
    and undoing a sell puts its units back at the average in force at the time (a
    sell does not move the average, so the average after it is the one to use).

    Reading it forwards instead — the position minus what the trades build — is
    wrong the moment a sale draws on the hand-entered part, because the replay
    clamps that sale at zero and the shortfall is silently credited to the
    opening. */
export function positionOpening(
  h: Pick<Holding, 'qty' | 'avg'>,
  ownTrades: Trade[],
): { units: number; cost: number } {
  const ordered = tradesOldestFirst(ownTrades);
  let units = h.qty;
  let cost = h.qty * h.avg;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const t = ordered[i];
    if (t.side === 'Buy') {
      units -= t.qty;
      cost -= t.qty * t.price;
    } else if (units > 1e-9) {
      cost += t.qty * (cost / units);
      units += t.qty;
    } else {
      units += t.qty;
    }
  }
  return { units, cost };
}

/** A holding's trades, oldest first. Same-day trades keep the order they were
    recorded in (a new trade is prepended), so a buy and a sell on one day read in
    the order they happened. */
export function tradesOldestFirst(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** The position a holding's trades build, from the trades alone: the units and
    their average cost, walking them oldest-first. A buy adds its units and what
    it paid; a sell removes the units and the running average cost of what it
    takes out, so a partly-sold position keeps its per-unit cost. This is the
    arithmetic `tradedAt` does, exposed for the mutation layer, which needs to
    rebuild a holding's stored `qty`/`avg` after a trade is edited or removed.

    `opening` is the part of the position the trades do not explain — a holding
    entered by hand, or edited down by hand. A positive opening is held from
    before the first trade, so a later sell draws on it rather than clamping at
    zero; a negative one (a position edited down below what its trades built) has
    no "before the first trade" reading and is applied at the end. Omitted, the
    trades alone decide. */
export function replayTrades(
  trades: Trade[],
  opening: { units: number; cost: number } = { units: 0, cost: 0 },
): { units: number; cost: number } {
  const ordered = tradesOldestFirst(trades);
  let units = 0;
  let cost = 0;
  if (opening.units > 1e-9) {
    units = opening.units;
    cost = opening.cost;
  }
  for (const t of ordered) {
    if (t.side === 'Buy') {
      units += t.qty;
      cost += t.qty * t.price;
    } else if (units > 0) {
      const sold = Math.min(t.qty, units);
      cost -= (cost / units) * sold;
      units -= sold;
    }
  }
  if (opening.units <= 1e-9) {
    units += opening.units;
    cost += opening.cost;
  }
  return { units, cost };
}

/** The units held just before a trade, walking the holding's trades oldest-first
    with the hand-entered opening seeded first. A sell can only take what is
    there, so this is the ceiling for a sell — and, for an edited sell, the right
    ceiling rather than the current position, which the sale has already reduced. */
export function unitsBeforeTrade(
  trades: Trade[],
  opening: { units: number; cost: number },
  targetId: string,
): number {
  let units = opening.units > 1e-9 ? opening.units : 0;
  for (const t of tradesOldestFirst(trades)) {
    if (t.id === targetId) return units;
    if (t.side === 'Buy') units += t.qty;
    else units = Math.max(0, units - t.qty);
  }
  return units;
}

/** The units and their average cost the trades build by `date`, walking them
    oldest-first. A sell removes the running average cost of the units it takes
    out, so a partly-sold position keeps its per-unit cost. */
function tradedAt(trades: Trade[], date: string): { units: number; cost: number } {
  let units = 0;
  let cost = 0;
  for (const t of trades) {
    if (t.date > date) break;
    if (t.side === 'Buy') {
      units += t.qty;
      cost += t.qty * t.price;
    } else if (units > 0) {
      const sold = Math.min(t.qty, units);
      cost -= (cost / units) * sold;
      units -= sold;
    }
  }
  return { units, cost };
}

/** The last price known on or before a date: a term's accrued value, the most
    recent trade price, or the stored price when nothing earlier is recorded. */
function priceKnownAt(h: Holding, date: string, trades: Trade[]): number {
  if (h.term) return termAccruedValue(h.term, date);
  let price = h.price;
  let at = '';
  for (const t of trades) {
    if (t.holdingId !== h.id || t.date > date || t.date < at) continue;
    at = t.date;
    price = t.price;
  }
  return price;
}

/** The portfolio's value today versus at the previous close, in the display
    currency. Both sides are undefined-safe: holdings without a previous close
    contribute their value to each side equally, so they neither add nor subtract
    from the day's move. Returns undefined when no holding has a day figure, so
    the UI can omit the line rather than show a confident zero. */
export function portfolioDayChange(data: FinanceData): number | undefined {
  let change = 0;
  let any = false;
  for (const h of countedHoldings(data)) {
    const p = holdingPrice(data, h);
    const d = dayChange(p);
    if (d === undefined) continue;
    any = true;
    change += conv(h.qty * d, h.currency, data.displayCurrency, data.rates.gbpPerUnit);
  }
  return any ? change : undefined;
}

/** The portfolio's day move as a percentage of yesterday's value. */
export function portfolioDayChangePct(data: FinanceData): number | undefined {
  const change = portfolioDayChange(data);
  if (change === undefined) return undefined;
  const yesterday = portfolioValue(data) - change;
  if (!yesterday) return undefined;
  return (change / yesterday) * 100;
}

/** One holding's day change **for the position**, in its own currency, or
    undefined. `dayChange` is one unit's move, so it is multiplied by the
    quantity: a 200-share holding that moved 20p a share moved £40, and the
    percentage beside it is that same move over yesterday's value. Returning the
    per-unit figure made a fractional coin report £159 on a £293 position. */
export function holdingDayChange(data: FinanceData, h: Holding): number | undefined {
  const d = dayChange(holdingPrice(data, h));
  return d === undefined ? undefined : h.qty * d;
}

/** One holding's day change as a percentage, or undefined. */
export function holdingDayChangePct(data: FinanceData, h: Holding): number | undefined {
  return dayChangePct(holdingPrice(data, h));
}

/** The counted holdings, grouped by the account they sit in. */
function countedHoldingsByAccount(data: FinanceData): Map<string, Holding[]> {
  const byAccount = new Map<string, Holding[]>();
  for (const h of countedHoldings(data)) {
    const list = byAccount.get(h.accountId);
    if (list) list.push(h);
    else byAccount.set(h.accountId, [h]);
  }
  return byAccount;
}

/** One account's worth against a grouping the caller already built, in the
    account's own currency: its cash plus its holdings, each holding converted
    from its own currency into the account's.

    An account's stored balance is the **uninvested cash** sitting in it, not the
    value of its holdings — the holdings are counted separately, from the
    positions themselves. So the two add up rather than one standing in for the
    other. This holds for any account that can carry positions, not just the ones
    typed `Investment`: a Crypto account holds coins the same way.

    This is the fix for a real bug. The old code excluded an investment account's
    balance from net worth on the grounds that it would be counted twice, but the
    balance and the holdings are different money: the balance is what has not been
    invested yet. Excluding it dropped the uninvested cash out of net worth
    entirely — £411.40 on the demo's Stocks & Shares account alone.

    The conversion matters as much as the addition: an account may hold an
    instrument priced in another currency (a USD stock from a GBP account), and
    adding the two at par is a number of no currency. The wallet row and the
    account screen both read this, so they cannot disagree. */
function accountValueFrom(
  byAccount: Map<string, Holding[]>,
  data: FinanceData,
  account: Account,
): number {
  const holdings = byAccount.get(account.id) ?? [];
  return (
    account.balance +
    holdings.reduce(
      (s, h) =>
        s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, account.currency, data.rates.gbpPerUnit),
      0,
    )
  );
}

/** One account's worth, in its own currency. For a screen that lists many
    accounts, prefer `accountValues`, which groups the holdings once. */
export function accountValue(data: FinanceData, account: Account): number {
  return accountValueFrom(countedHoldingsByAccount(data), data, account);
}

/** Every account's worth, in its own currency, keyed by account id.

    `accountValue` rebuilds the counted-holdings set and rescans every holding on
    each call, so a screen reading it once per row was O(accounts x holdings) per
    render — the wallets screen froze ~1.8s at 4x CPU with 3,000 rows, invisible
    to the DOM-node budget because the node count stayed low. Building the
    grouping once makes the whole screen one pass. */
export function accountValues(data: FinanceData): Map<string, number> {
  const byAccount = countedHoldingsByAccount(data);
  const out = new Map<string, number>();
  for (const a of data.accounts) out.set(a.id, accountValueFrom(byAccount, data, a));
  return out;
}

/** Net worth: every account's cash plus every holding, each converted once.

    Every account is counted, including investment ones, because an investment
    account's balance is cash rather than a restatement of its holdings — see
    `accountValue`. There is no longer a special case for an investment wallet:
    the previous version skipped those accounts' balances entirely, which quietly
    removed their uninvested cash from the total.

    The grouping is built once and indexed, rather than calling a per-account
    helper that regrouped the holdings on every row (the same O(accounts x
    holdings) cost `accountValue` had). */
export function netWorth(data: FinanceData): number {
  const byAccount = countedHoldingsByAccount(data);
  return countedAccounts(data).reduce((s, a) => {
    const holdings = byAccount.get(a.id) ?? [];
    return (
      s +
      conv(a.balance, a.currency, data.displayCurrency, data.rates.gbpPerUnit) +
      holdings.reduce((n, h) => n + holdingValueInDisplay(data, h), 0)
    );
  }, 0);
}

/** Total spent per category, as positive numbers.

    This sums across every currency into one figure per category, so it is only
    meaningful for a single-currency ledger. It is not what the Budgets screen
    shows — that reads each budget's stored `spent`. Do not wire it to a screen
    that spans currencies without grouping by currency first. */
export function spendByCat(data: FinanceData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of data.transactions) {
    if (t.internal) continue;
    if (t.amount < 0) out[t.cat] = (out[t.cat] || 0) + Math.abs(t.amount);
  }
  return out;
}

/** Two series of figures that say the same thing. Used to drop a comparison
    line that would be a second copy of another: on a calendar year, "the
    previous period" and "the same period last year" are the same twelve
    months, so drawing both would name one year twice. */
export function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/* ---------------- periods ---------------- */

/** The named windows the Insight screen offers. */
export const PERIODS = [
  'This week', 'Last week', 'This month', 'Last month', 'Last 3 months',
  'Last 6 months', 'This year', 'Last year', 'All time',
] as const;

export type PeriodName = (typeof PERIODS)[number];

/** The units a custom window is counted in. `Day` is the 4-days-or-2-weeks case;
    `Year` the 2-years case. Weeks are 7 days, months are calendar months (so
    "1 month" is a real month, not 30 days). */
export const CUSTOM_UNITS = ['Day', 'Week', 'Month', 'Year'] as const;
export type CustomUnit = (typeof CUSTOM_UNITS)[number];

/** The largest count a custom window accepts, so a slipped keypress cannot ask
    for a window of ten thousand years. */
export const CUSTOM_MAX = 999;

export const COMPARE_MODES = ['Previous period', 'Previous year', 'Past date'] as const;
export type CompareMode = (typeof COMPARE_MODES)[number];

/** The window for a named period, plus the equivalent earlier window.

    `prev` is the SAME span one step earlier, so a comparison is like-for-like:
    a 31-day month is compared against a 31-day month, not against whatever
    happened to precede it. */
export function periodRange(name: PeriodName, today: Date = DEMO_TODAY): PeriodRange {
  const y = today.getFullYear();
  const m = today.getMonth();
  const mk = (s: Date, e: Date, label: string): DateRange => ({ start: ymd(s), end: ymd(e), label });
  const monthOf = (yy: number, mm: number) =>
    mk(new Date(yy, mm, 1), new Date(yy, mm + 1, 0), `${MONTHS[((mm % 12) + 12) % 12]} ${yy}`);

  /* A week starts on Monday, which is the week the user means. `This week` ends
     today rather than on Sunday: the days still to come hold nothing, and a
     window that ran into the future would draw them on the net-worth chart. */
  const weekOf = (offset: number, label: string, endToday: boolean): DateRange => {
    const d = new Date(y, m, today.getDate() + offset * 7);
    const start = new Date(d);
    start.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const end = endToday ? new Date(today) : new Date(start);
    if (!endToday) end.setDate(start.getDate() + 6);
    return mk(start, end, label);
  };

  switch (name) {
    case 'This week':
      return { ...weekOf(0, 'This week', true), prev: weekOf(-1, 'Last week', false) };
    case 'Last week':
      return { ...weekOf(-1, 'Last week', false), prev: weekOf(-2, 'Prev week', false) };
    case 'This month':
      return { ...monthOf(y, m), prev: monthOf(y, m - 1) };
    case 'Last month':
      return { ...monthOf(y, m - 1), prev: monthOf(y, m - 2) };
    case 'Last 3 months':
      return {
        ...mk(new Date(y, m - 2, 1), new Date(y, m + 1, 0), 'Last 3 months'),
        prev: mk(new Date(y, m - 5, 1), new Date(y, m - 2, 0), 'Prev 3 months'),
      };
    case 'Last 6 months':
      return {
        ...mk(new Date(y, m - 5, 1), new Date(y, m + 1, 0), 'Last 6 months'),
        prev: mk(new Date(y, m - 11, 1), new Date(y, m - 5, 0), 'Prev 6 months'),
      };
    case 'This year':
      return {
        ...mk(new Date(y, 0, 1), new Date(y, 11, 31), `${y}`),
        prev: mk(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), `${y - 1}`),
      };
    case 'Last year':
      return {
        ...mk(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), `${y - 1}`),
        prev: mk(new Date(y - 2, 0, 1), new Date(y - 2, 11, 31), `${y - 2}`),
      };
    case 'All time':
      return {
        ...mk(new Date(2000, 0, 1), new Date(y, 11, 31), 'All time'),
        prev: mk(new Date(2000, 0, 1), new Date(2000, 0, 0), '—'),
      };
    default:
      return { ...monthOf(y, m), prev: monthOf(y, m - 1) };
  }
}

/** A custom window of `count` `unit`s ending today.

    The count is clamped to at least 1 and at most CUSTOM_MAX, and a count that
    is not a whole number is floored — the field is free text, so "0", "-3" and
    "abc" all have to land somewhere sensible rather than producing a range that
    runs backwards or spans a century. */
export function customRange(count: number, unit: CustomUnit, today: Date = DEMO_TODAY): DateRange {
  const n = Math.min(CUSTOM_MAX, Math.max(1, Math.floor(Number.isFinite(count) ? count : 1)));
  const start = new Date(today);
  switch (unit) {
    case 'Day':
      start.setDate(start.getDate() - (n - 1));
      break;
    case 'Week':
      start.setDate(start.getDate() - (n * 7 - 1));
      break;
    case 'Month':
      start.setMonth(start.getMonth() - (n - 1));
      start.setDate(1);
      break;
    case 'Year':
      start.setFullYear(start.getFullYear() - (n - 1));
      start.setMonth(0);
      start.setDate(1);
      break;
  }
  return { start: ymd(start), end: ymd(today), label: `Last ${n} ${unit.toLowerCase()}${n === 1 ? '' : 's'}` };
}

/** The same window, one step earlier — the whole span immediately before it.

    Unlike `periodRange`'s `prev`, which is the *named* period one step back (a
    calendar month against a calendar month), this walks the exact length of the
    window. A custom "last 14 days" is therefore compared against the 14 days
    before it, which is the only like-for-like baseline a free window has. */
export function previousSpan(range: DateRange): DateRange {
  const start = parseYmd(range.start);
  const end = parseYmd(range.end);
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  return { start: ymd(prevStart), end: ymd(prevEnd), label: `Previous ${days} days` };
}

/** The window to compare an insight against.

    - `Previous period` — the baseline the window itself carries (`range.prev`).
    - `Previous year` — the *same* window one year earlier. The prototype read
      `range.prev` here too, so "Previous year" silently showed the previous
      month; this shifts the actual window by a year instead.
    - `Past date` — a window of the same length ending on the user's date. If no
      date is given yet, it falls back to the previous period so the block still
      has a baseline to show. */
export function compareRange(range: PeriodRange, mode: CompareMode, pastDate?: string | null): DateRange {
  if (mode === 'Previous year') {
    const shift = (s: string) => {
      const d = parseYmd(s);
      d.setFullYear(d.getFullYear() - 1);
      return ymd(d);
    };
    return { start: shift(range.start), end: shift(range.end), label: `${range.label} · a year earlier` };
  }
  if (mode === 'Past date' && pastDate && /^\d{4}-\d{2}-\d{2}$/.test(pastDate)) {
    const start = parseYmd(range.start);
    const end = parseYmd(range.end);
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    const pastEnd = parseYmd(pastDate);
    const pastStart = addDays(pastEnd, -(days - 1));
    return { start: ymd(pastStart), end: ymd(pastEnd), label: `To ${pastDate}` };
  }
  return range.prev;
}

/** A reporting scope: everything, one wallet, or one account. */
export type Scope = 'all' | `w:${string}` | `a:${string}`;

/** Transactions inside a range.

    Amounts stay in their own currency — never converted here. Optionally scoped
    to one wallet or one account. */
export function txInRange(
  data: FinanceData,
  range: DateRange,
  currency?: CurrencyCode | null,
  scope: Scope = 'all',
): Transaction[] {
  return data.transactions.filter((t) => {
    if (!(t.date >= range.start && t.date <= range.end)) return false;
    if (currency && txCurrency(data, t) !== currency) return false;
    if (scope !== 'all') {
      const a = accountById(data, t.accountId);
      if (!a) return false;
      if (scope.startsWith('w:') && a.walletId !== scope.slice(2)) return false;
      if (scope.startsWith('a:') && a.id !== scope.slice(2)) return false;
    }
    return true;
  });
}

/** Totals grouped BY CURRENCY. Nothing is summed across currencies. */
export function totalsByCurrency(data: FinanceData, range: DateRange, scope: Scope = 'all'): CurrencyTotals[] {
  const byCurrency: Record<string, CurrencyTotals> = {};
  for (const t of txInRange(data, range, null, scope)) {
    // A movement between the user's own pots is in the list but is not a flow:
    // counting it as income reports a gain that never happened.
    if (t.internal) continue;
    const cur = txCurrency(data, t);
    byCurrency[cur] ??= { currency: cur, income: 0, expense: 0, net: 0, count: 0 };
    if (t.amount >= 0) byCurrency[cur].income += t.amount;
    else byCurrency[cur].expense += Math.abs(t.amount);
    byCurrency[cur].net += t.amount;
    byCurrency[cur].count++;
  }
  return Object.values(byCurrency).sort((a, b) => b.count - a.count);
}

/** Currencies that actually have transactions, GBP first. */
export function currenciesPresent(data: FinanceData): CurrencyCode[] {
  return [...new Set(data.transactions.map((t) => txCurrency(data, t)))].sort((a, b) =>
    a === 'GBP' ? -1 : b === 'GBP' ? 1 : a.localeCompare(b),
  );
}

/** Monthly income and expense per currency, for the trend chart. */
export function monthlyTrend(
  data: FinanceData,
  currency: CurrencyCode,
  months: number,
  scope: Scope = 'all',
  today: Date = DEMO_TODAY,
) {
  const out: { key: string; year: number; income: number; expense: number }[] = [];
  for (let back = months - 1; back >= 0; back--) {
    const d = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const range: DateRange = {
      start: ymd(d),
      end: ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
      label: MONTHS[d.getMonth()],
    };
    const tx = txInRange(data, range, currency, scope).filter((t) => !t.internal);
    out.push({
      key: MONTHS[d.getMonth()],
      year: d.getFullYear(),
      income: tx.filter((t) => t.amount >= 0).reduce((s, t) => s + t.amount, 0),
      expense: tx.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0),
    });
  }
  return out;
}

/** Percentage change, guarding the divide-by-zero case.

    Going from nothing to something is reported as +100%, which reads better
    than an infinity and is what the prototype showed. */
export function pctChange(now: number, before: number): number {
  if (!before) return now ? 100 : 0;
  /* The baseline's SIZE is the denominator, not its sign: a net that goes from
     -£1,000 to +£50 has risen, and dividing by -1,000 reported that as -105%. */
  return ((now - before) / Math.abs(before)) * 100;
}

/* ---------------- currency ledgers ---------------- */

export function currencyAccounts(data: FinanceData, currency: CurrencyCode): Account[] {
  return data.accounts.filter((a) => a.currency === currency);
}

/** One currency's ledger: the balance across its accounts, plus this month's movement.

    `balance` is cash alone — the exact sum of the accounts' stored balances, no
    conversion, which is what the currency ledger screen leads with. `value` adds
    the holdings sitting in those accounts, each instrument converted into this
    ledger's currency, and is what the combined view lists: summing the cash-only
    `balance` across currencies would not reconcile with the "Estimated total",
    which counts investments. */
export function currencyTotals(
  data: FinanceData,
  currency: CurrencyCode,
  /* Required, and deliberately so: it used to default to `DEMO_TODAY`, so every
     caller that forgot it reported November 2026's flows for ever — the hero's
     In/Out read zero while the balance moved, which reads as a broken app. A
     default that is right for the fixture and wrong for the user is a trap. */
  today: Date,
): LedgerTotals {
  const accounts = countedAccounts(data).filter((a) => a.currency === currency);
  const balance = accounts.reduce((s, a) => s + a.balance, 0);
  const ids = new Set(accounts.map((a) => a.id));
  const invested = countedHoldings(data)
    .filter((h) => ids.has(h.accountId))
    .reduce(
      (s, h) => s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, currency, data.rates.gbpPerUnit),
      0,
    );
  const month =
    totalsByCurrency(data, periodRange('This month', today)).find((c) => c.currency === currency) ?? {
      currency,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
    };
  return { balance, value: balance + invested, invested, accounts: accounts.length, ...month };
}

/** The currencies the user has added, filtered to ones the app can label. */
export function activeCurrencies(active: CurrencyCode[]): CurrencyCode[] {
  return active.filter(isKnownCurrency);
}

/** The ledgers a first run should open on: the primary plus any others the user
    picked, de-duplicated and filtered to currencies the app can label.

    The primary is always included and always first — every figure needs a
    currency to be shown in, and the Wallets hero leads with it. This is the rule
    that replaced the demo defaults: opening on GBP must mean one ledger, not the
    four currencies the sample data happened to use. */
export function chosenCurrencies(primary: CurrencyCode, others: readonly CurrencyCode[] = []): CurrencyCode[] {
  return [...new Set([primary, ...others.filter(isKnownCurrency)])];
}

/* ---------------- what a holding needs first ---------------- */

/** The step that stands between an empty Invest tab and a first holding.

    A holding sits in an investment account, and an account sits in a wallet, so
    on a fresh install there is nothing to add a holding *to*. Rather than send
    the user into an editor that cannot save, the Invest empty state asks for
    whichever prerequisite is missing. */
export type InvestPrerequisite = 'wallet' | 'account' | 'holding';

export function investPrerequisite(data: FinanceData): InvestPrerequisite {
  if (data.wallets.length === 0) return 'wallet';
  if (!data.accounts.some((a) => a.type === 'Investment')) return 'account';
  return 'holding';
}

/* ---------------- cash-flow forecast ---------------- */

/** How far ahead the forecast looks. */
export const FORECAST_DAYS = 30;

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** The forecast window: today through FORECAST_DAYS ahead. */
export function forecastWindow(today: Date = DEMO_TODAY): DateRange {
  return { start: ymd(today), end: ymd(addDays(today, FORECAST_DAYS)), label: `Next ${FORECAST_DAYS} days` };
}

/** Whole days from today until a date. Both sides are floored to midnight: the
    app's `today` is `new Date()`, which carries a time of day, and subtracting it
    from a midnight date made every payment due *today* read "in -1 days" and
    every overdue one a day further away than it is. */
export function daysUntil(next: string, today: Date = DEMO_TODAY): number {
  const day = parseYmd(next).getTime();
  const now = parseYmd(ymd(today)).getTime();
  return Math.round((day - now) / 86_400_000);
}

/** How far away a dated payment is, in words. A date that has passed must not
    read "in -27 days": the sign printed straight out is the bug this prevents. */
export function dueLabel(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days < 0 ? `${-days} days ago` : `in ${days} days`;
}

/** Planned payments due inside the forecast window, in their own currency. */
export function plannedFor(data: FinanceData, currency?: CurrencyCode | null, today: Date = DEMO_TODAY): Planned[] {
  const w = forecastWindow(today);
  const day = ymd(today);
  // The plan's own `next` is the oldest occurrence still owed, which may be
  // months ago. What the forecast asks is when it is next *due*, so a plan that
  // fell behind still appears on the day it catches up to.
  return data.planned.filter((p) => {
    // A closed plan (a settled one-off) and a template owe nothing, so neither
    // belongs in a forecast of what is coming.
    if (p.unused) return false;
    const due = plannedNextDue(p, day);
    return due >= w.start && due <= w.end && (!currency || p.currency === currency);
  });
}

/** A planned amount, converted only when a single figure is wanted. */
export function plannedAmount(data: FinanceData, p: Planned, single: boolean): number {
  return single ? p.amount : conv(p.amount, p.currency, data.displayCurrency, data.rates.gbpPerUnit);
}

/** The total of some planned payments, in ONE currency.

    Pass payments already filtered to a single currency and `single: true`, or the
    sum crosses currencies and stops being a figure. The display currency leads the
    order so the block a reader cares about is first and does not move around as
    payment dates change; the rest are alphabetical. */
export function plannedTotal(data: FinanceData, planned: Planned[], single: boolean): number {
  return planned.reduce((sum, p) => sum + plannedAmount(data, p, single), 0);
}

/** The currencies a set of planned payments is denominated in, display currency
    first. A forecast is reported one currency at a time — see plannedTotal. */
export function plannedCurrencies(data: FinanceData, planned: Planned[]): CurrencyCode[] {
  return [...new Set(planned.map((p) => p.currency))].sort((a, b) => {
    if (a === data.displayCurrency) return -1;
    if (b === data.displayCurrency) return 1;
    return a.localeCompare(b);
  });
}

/** What the accounts in one currency hold, added up — never converted. The
    per-currency counterpart of `netWorth`. */
export function balanceOf(data: FinanceData, currency: CurrencyCode): number {
  return countedAccounts(data).filter((a) => a.currency === currency).reduce((s, a) => s + a.balance, 0);
}

/** Planned payments beyond the window — the "later" list. */
export function plannedLater(data: FinanceData, currency?: CurrencyCode | null, today: Date = DEMO_TODAY): Planned[] {
  const w = forecastWindow(today);
  const day = ymd(today);
  return data.planned
    .filter((p) => plannedNextDue(p, day) > w.end && (!currency || p.currency === currency))
    .sort((a, b) => plannedNextDue(a, day).localeCompare(plannedNextDue(b, day)));
}

/** Every invoice on record, outstanding or settled. */
export function invoicesOf(data: FinanceData): Invoice[] {
  return data.invoices ?? [];
}

/** Every savings goal on record. Reads through the optional, so a snapshot from
    before goals existed simply has none. */
export function goalsOf(data: FinanceData): Goal[] {
  return data.goals ?? [];
}

/** Every goal top-up on record, read through the optional. */
export function goalContributionsOf(data: FinanceData): GoalContribution[] {
  return data.goalContributions ?? [];
}

/** Which way an invoice runs. Absent means `'in'` — money owed to you — so every
    invoice written before direction existed reads as incoming. */
export function invoiceDirection(i: Invoice): InvoiceDirection {
  return i.direction === 'out' ? 'out' : 'in';
}

/** The invoices still outstanding in one direction, soonest due first.

    Overdue ones are not separated out here: they are the most urgent, so they
    come first, and the screen marks them rather than hiding them in a list of
    their own — "who owes me" is one question, and a debt that is late is still
    a debt. Settled invoices are excluded; they are history, not a thing to chase. */
export function invoicesDue(data: FinanceData, direction: InvoiceDirection): Invoice[] {
  return invoicesOf(data)
    .filter((i) => i.paid === undefined && invoiceDirection(i) === direction)
    .sort((a, b) => a.due.localeCompare(b.due));
}

/** The invoices you are owed — money coming in. The common case, and the one a
    bare "invoice" meant before direction existed. */
export function invoicesOwed(data: FinanceData): Invoice[] {
  return invoicesDue(data, 'in');
}

/** The invoices you owe someone else — money going out, a one-off bill. */
export function invoicesPayable(data: FinanceData): Invoice[] {
  return invoicesDue(data, 'out');
}

/** The invoices settled in one direction, most recently due first. */
export function invoicesSettledIn(data: FinanceData, direction: InvoiceDirection): Invoice[] {
  return invoicesOf(data)
    .filter((i) => i.paid !== undefined && invoiceDirection(i) === direction)
    .sort((a, b) => b.due.localeCompare(a.due));
}

/** The invoices already settled, most recently due first. Incoming only, so the
    existing caller keeps the meaning it had. */
export function invoicesSettled(data: FinanceData): Invoice[] {
  return invoicesSettledIn(data, 'in');
}

/** True when an outstanding invoice is past its due date. */
export function isOverdue(i: Invoice, today: Date = DEMO_TODAY): boolean {
  return i.paid === undefined && i.due < ymd(today);
}

/** The total still outstanding in ONE currency and ONE direction.

    Pass invoices already filtered to a single currency and direction. Like every
    other total here, it is never summed across currencies: what is owed in pounds
    and what is owed in naira are two answers, and one converted figure would be
    an estimate dressed up as a fact. Direction is filtered too, so "owed to me"
    and "I owe" stay two figures — netting them would hide a debt behind a
    credit. */
export function owedTotal(invoices: Invoice[]): number {
  return invoices.reduce((sum, i) => sum + i.amount, 0);
}

/** The currencies a set of invoices is denominated in, display currency first. */
export function owedCurrencies(data: FinanceData, invoices: Invoice[]): CurrencyCode[] {
  return [...new Set(invoices.map((i) => i.currency))].sort((a, b) => {
    if (a === data.displayCurrency) return -1;
    if (b === data.displayCurrency) return 1;
    return a.localeCompare(b);
  });
}

/** Transactions in day groups, newest first, each with its own net.

    Every transaction list draws the same rail — the day names the group, the
    dots are the payments, the net is what the day came to — so the grouping is
    one function rather than a copy in each screen. `items` must already be
    newest first; `valueOf` decides the currency a row counts in, which is the
    ledger's own when the list is filtered and the converted figure when it is
    not.

    It sorts, rather than trusting the caller. A list in insertion order grouped
    every row into its own day and drew a rail that ran 1 Nov 2026, 10 May 2024,
    8 May 2024 — the account's own screen did exactly that. */
export type DayGroup<T> = { day: string; items: T[]; net: number };

export function groupByDay<T extends { date: string }>(
  items: readonly T[],
  valueOf: (item: T) => number,
): DayGroup<T>[] {
  const out: DayGroup<T>[] = [];
  for (const item of [...items].sort((a, b) => b.date.localeCompare(a.date))) {
    const last = out[out.length - 1];
    if (last && last.day === item.date) {
      last.items.push(item);
      last.net += valueOf(item);
    } else {
      out.push({ day: item.date, items: [item], net: valueOf(item) });
    }
  }
  return out;
}
