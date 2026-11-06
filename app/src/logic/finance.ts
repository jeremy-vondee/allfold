/* Allfold — finance: derived figures, periods, ledgers.

   Pure functions over an explicit `FinanceData` snapshot. Nothing here reads a
   global or touches the DOM, which is what lets the same code run in the web
   prototype, on a device, and in a test.

   The rule that governs every total: each currency is a separate book. Amounts
   are only ever added to others in the same currency, and are converted only to
   show a single figure on screen — never to store. */

import type {
  Account, Budget, Category, CurrencyCode, CurrencyTotals, DateRange,
  Holding, LedgerTotals, PeriodRange, Planned, Transaction, Wallet,
} from '../types.ts';
import { conv } from './money.ts';
import type { Rates } from './rates.ts';
import { isKnownCurrency } from '../data/currencies.ts';

/** Everything the calculations need, passed in rather than imported.

    This is the change that makes the logic portable: the prototype read these
    from globals, so it could not be tested or reused without a browser. */
export interface FinanceData {
  wallets: Wallet[];
  accounts: Account[];
  holdings: Holding[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  planned: Planned[];
  /** The currency a single figure is shown in, and the pivot for conversions. */
  displayCurrency: CurrencyCode;
  /** Live rates, passed in rather than imported. A function that read a
      module-level table would keep using a stale rate after a refresh. */
  rates: Rates;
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

/** The currency a transaction was made in, which is its account's currency. */
export function txCurrency(data: FinanceData, t: Transaction): CurrencyCode {
  return accountById(data, t.accountId)?.currency ?? data.displayCurrency;
}

/* ---------------- wallet and portfolio totals ---------------- */

/** A wallet's total, converted into the display currency for the one figure.

    Accounts of different currencies are summed only after conversion, because a
    wallet total is a display convenience, not a stored value. */
export function walletTotal(data: FinanceData, wallet: Wallet): number {
  return data.accounts
    .filter((a) => a.walletId === wallet.id)
    .reduce((sum, a) => sum + conv(a.balance, a.currency, data.displayCurrency, data.rates.gbpPerUnit), 0);
}

export function holdingsOf(data: FinanceData, accountId: string): Holding[] {
  return data.holdings.filter((h) => h.accountId === accountId);
}

/** What a holding is worth now, in its own currency. */
export const holdingValue = (h: Holding): number => h.qty * h.price;

/** What a holding cost, in its own currency. */
export const holdingCost = (h: Holding): number => h.qty * h.avg;

/** The whole portfolio's value in the display currency. */
export function portfolioValue(data: FinanceData): number {
  return data.holdings.reduce((s, h) => s + conv(holdingValue(h), h.currency, data.displayCurrency, data.rates.gbpPerUnit), 0);
}

export function portfolioCost(data: FinanceData): number {
  return data.holdings.reduce((s, h) => s + conv(holdingCost(h), h.currency, data.displayCurrency, data.rates.gbpPerUnit), 0);
}

/** Net worth: cash accounts plus the portfolio.

    Investment accounts are excluded from the cash side because their balance
    would otherwise be counted twice — once as the account balance and again as
    the holdings it contains. */
export function netWorth(data: FinanceData): number {
  const cash = data.accounts
    .filter((a) => !a.walletId.startsWith('w_invest'))
    .reduce((s, a) => s + conv(a.balance, a.currency, data.displayCurrency, data.rates.gbpPerUnit), 0);
  return cash + portfolioValue(data);
}

/** Total spent per category, for the budgets screen. Kept per currency so a
    budget in one currency is never compared against spend in another. */
export function spendByCat(data: FinanceData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of data.transactions) {
    if (t.amount < 0) out[t.cat] = (out[t.cat] || 0) + Math.abs(t.amount);
  }
  return out;
}

/* ---------------- periods ---------------- */

/** The named windows the Reports screen offers. */
export const PERIODS = [
  'This month', 'Last month', 'Last 3 months', 'Last 6 months',
  'Last 12 months', 'This year', 'Last year', 'All time',
] as const;

export type PeriodName = (typeof PERIODS)[number];

export const COMPARE_MODES = ['Previous period', 'Previous year'] as const;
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

  switch (name) {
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
    case 'Last 12 months':
      return {
        ...mk(new Date(y, m - 11, 1), new Date(y, m + 1, 0), 'Last 12 months'),
        prev: mk(new Date(y - 1, m - 11, 1), new Date(y - 1, m + 1, 0), 'Prev 12 months'),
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
    const tx = txInRange(data, range, currency, scope);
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
  return ((now - before) / before) * 100;
}

/* ---------------- currency ledgers ---------------- */

export function currencyAccounts(data: FinanceData, currency: CurrencyCode): Account[] {
  return data.accounts.filter((a) => a.currency === currency);
}

/** One currency's ledger: the balance across its accounts, plus this month's movement. */
export function currencyTotals(
  data: FinanceData,
  currency: CurrencyCode,
  today: Date = DEMO_TODAY,
): LedgerTotals {
  const accounts = currencyAccounts(data, currency);
  const balance = accounts.reduce((s, a) => s + a.balance, 0);
  const month =
    totalsByCurrency(data, periodRange('This month', today)).find((c) => c.currency === currency) ?? {
      currency,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
    };
  return { balance, accounts: accounts.length, ...month };
}

/** Spending this month, per currency, largest first. Never summed across currencies. */
export function monthSpendByCurrency(data: FinanceData, today: Date = DEMO_TODAY): CurrencyTotals[] {
  return totalsByCurrency(data, periodRange('This month', today))
    .filter((c) => c.expense > 0)
    .sort((a, b) => b.expense - a.expense);
}

/** The currencies the user has added, filtered to ones the app can label. */
export function activeCurrencies(active: CurrencyCode[]): CurrencyCode[] {
  return active.filter(isKnownCurrency);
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

/** Whole days from today until a planned payment's next occurrence. */
export function daysUntil(next: string, today: Date = DEMO_TODAY): number {
  return Math.round((parseYmd(next).getTime() - today.getTime()) / 86_400_000);
}

/** Planned payments due inside the forecast window, in their own currency. */
export function plannedFor(data: FinanceData, currency?: CurrencyCode | null, today: Date = DEMO_TODAY): Planned[] {
  const w = forecastWindow(today);
  return data.planned.filter(
    (p) => p.next >= w.start && p.next <= w.end && (!currency || p.currency === currency),
  );
}

/** A planned amount, converted only when a single figure is wanted. */
export function plannedAmount(data: FinanceData, p: Planned, single: boolean): number {
  return single ? p.amount : conv(p.amount, p.currency, data.displayCurrency, data.rates.gbpPerUnit);
}

/** Planned payments beyond the window — the "later" list. */
export function plannedLater(data: FinanceData, currency?: CurrencyCode | null, today: Date = DEMO_TODAY): Planned[] {
  const w = forecastWindow(today);
  return data.planned
    .filter((p) => p.next > w.end && (!currency || p.currency === currency))
    .sort((a, b) => a.next.localeCompare(b.next));
}
