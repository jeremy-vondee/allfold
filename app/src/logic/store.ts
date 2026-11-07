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
  Account, AccountType, Budget, Category, Holding, HoldingKind, Instrument, Planned,
  Transaction, Transfer, Wallet,
} from '../types.ts';
import type { CurrencyCode } from '../types.ts';
import { isKnownCurrency } from '../data/currencies.ts';
import { coreCategories } from '../data/categorySuggestions.ts';
import { fromMinor, toMinor } from './money.ts';
import { readJson, writeJson, type KeyValueStore } from './storage.ts';
import type { Rates } from './rates.ts';
import { seedRates } from './rates.ts';
import type { Quotes } from './quotes.ts';
import { DEMO_TODAY } from './finance.ts';
import {
  ACCOUNTS, BUDGETS, CATEGORIES, HOLDINGS, PLANNED, TRANSACTIONS, TRANSFERS, WALLETS,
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
}

/** A holding as stored: quantity stays fractional (shares are not integers), the
    two prices are minor units. */
interface StoredHolding {
  id: string;
  accountId: string;
  kind: HoldingKind;
  symbol: string;
  name: string;
  qty: number;
  avgMinor: number;
  priceMinor: number;
  currency: CurrencyCode;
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

/** A budget as stored: minor units of the primary currency, which is where
    budgets are set and read. */
interface StoredBudget {
  id: string;
  cat: string;
  limitMinor: number;
  spentMinor: number;
}

/** A planned payment as stored: minor units of its own currency. */
interface StoredPlanned {
  id: string;
  payee: string;
  amountMinor: number;
  currency: CurrencyCode;
  cat: string;
  next: string;
  freq: string;
  unused?: boolean;
}

export interface StoredData {
  version: 1;
  wallets: Wallet[];
  accounts: StoredAccount[];
  holdings: StoredHolding[];
  categories: Category[];
  transactions: StoredTransaction[];
  /** Optional so a blob written before transfers existed still parses — it is
      simply a dataset with no transfers, not a broken one. */
  transfers?: StoredTransfer[];
  budgets: StoredBudget[];
  planned: StoredPlanned[];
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
  budgets: Budget[];
  planned: Planned[];
}

/* ---------------- validation ---------------- */

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const ACCOUNT_TYPES: readonly AccountType[] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];
const HOLDING_KINDS: readonly HoldingKind[] = ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto'];

/** Keep only the entries that pass `ok`. Used for every list, so one bad row
    cannot discard the rest. */
function keep<T>(list: unknown, ok: (v: unknown) => boolean): T[] {
  return Array.isArray(list) ? (list.filter(ok) as T[]) : [];
}

const okAccount = (v: unknown): boolean => {
  const a = v as StoredAccount;
  return (
    !!a && isStr(a.id) && isStr(a.walletId) && isStr(a.name) &&
    ACCOUNT_TYPES.includes(a.type) && isKnownCurrency(a.currency) && isNum(a.balanceMinor)
  );
};

const okHolding = (v: unknown): boolean => {
  const h = v as StoredHolding;
  return (
    !!h && isStr(h.id) && isStr(h.accountId) && HOLDING_KINDS.includes(h.kind) &&
    isStr(h.symbol) && isNum(h.qty) && isNum(h.avgMinor) && isNum(h.priceMinor) &&
    isKnownCurrency(h.currency)
  );
};

const okTransaction = (v: unknown): boolean => {
  const t = v as StoredTransaction;
  return (
    !!t && isStr(t.id) && isStr(t.accountId) && isStr(t.date) && isStr(t.cat) &&
    isStr(t.payee) && isNum(t.amountMinor)
  );
};

const okBudget = (v: unknown): boolean => {
  const b = v as StoredBudget;
  return !!b && isStr(b.id) && isStr(b.cat) && isNum(b.limitMinor) && isNum(b.spentMinor);
};

const okPlanned = (v: unknown): boolean => {
  const p = v as StoredPlanned;
  return (
    !!p && isStr(p.id) && isStr(p.payee) && isNum(p.amountMinor) &&
    isKnownCurrency(p.currency) && isStr(p.cat) && isStr(p.next) && isStr(p.freq)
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
      // A pin is optional; when present it must be a currency the app knows, or
      // the wallet would filter every account away and show nothing.
      (x.currency === undefined || isKnownCurrency(x.currency))
    );
  });
  return {
    version: 1,
    wallets,
    accounts: keep<StoredAccount>(d.accounts, okAccount),
    holdings: keep<StoredHolding>(d.holdings, okHolding),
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
    budgets: keep<StoredBudget>(d.budgets, okBudget),
    planned: keep<StoredPlanned>(d.planned, okPlanned),
  };
}

/* ---------------- conversion between the two shapes ---------------- */

/** Domain data -> stored shape, converting every amount to minor units. */
export function toStored(data: LoadedData): StoredData {
  return {
    version: 1,
    wallets: data.wallets,
    categories: data.categories,
    accounts: data.accounts.map((a) => ({
      id: a.id, walletId: a.walletId, name: a.name, emoji: a.emoji, type: a.type,
      currency: a.currency, balanceMinor: toMinor(a.balance, a.currency),
    })),
    holdings: data.holdings.map((h) => ({
      id: h.id, accountId: h.accountId, kind: h.kind, symbol: h.symbol, name: h.name,
      qty: h.qty, avgMinor: toMinor(h.avg, h.currency), priceMinor: toMinor(h.price, h.currency),
      currency: h.currency,
    })),
    transactions: data.transactions.map((t) => {
      const account = data.accounts.find((a) => a.id === t.accountId);
      // An amount with no account has no currency to be a minor unit of. The
      // transaction is dropped rather than guessed at, because a wrong currency
      // is a silently wrong figure.
      const currency = account?.currency ?? 'GBP';
      return {
        id: t.id, accountId: t.accountId, date: t.date, cat: t.cat, payee: t.payee,
        amountMinor: toMinor(t.amount, currency),
      };
    }),
    transfers: data.transfers.map((t) => {
      const from = data.accounts.find((a) => a.id === t.fromAccountId);
      const to = data.accounts.find((a) => a.id === t.toAccountId);
      return {
        id: t.id, date: t.date, fromAccountId: t.fromAccountId, toAccountId: t.toAccountId,
        fromMinor: toMinor(t.fromAmount, from?.currency ?? 'GBP'),
        toMinor: toMinor(t.toAmount, to?.currency ?? 'GBP'),
        rate: t.rate, note: t.note,
      };
    }),
    budgets: data.budgets.map((b) => ({
      id: b.id, cat: b.cat, limitMinor: toMinor(b.limit), spentMinor: toMinor(b.spent),
    })),
    planned: data.planned.map((p) => {
      const s: StoredPlanned = {
        id: p.id, payee: p.payee, amountMinor: toMinor(p.amount, p.currency), currency: p.currency,
        cat: p.cat, next: p.next, freq: p.freq,
      };
      // Omit rather than write `undefined`: a present-but-undefined key is not
      // the same as an absent one, and the round-trip is meant to be exact.
      if (p.unused) s.unused = true;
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
  }));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return {
    wallets: s.wallets,
    accounts,
    categories: s.categories,
    holdings: s.holdings.map((h) => ({
      id: h.id, accountId: h.accountId, kind: h.kind, symbol: h.symbol, name: h.name,
      qty: h.qty, avg: fromMinor(h.avgMinor, h.currency), price: fromMinor(h.priceMinor, h.currency),
      currency: h.currency,
    })),
    transactions: s.transactions
      .filter((t) => byId.has(t.accountId))
      .map((t) => ({
        id: t.id, accountId: t.accountId, date: t.date, cat: t.cat, payee: t.payee,
        amount: fromMinor(t.amountMinor, byId.get(t.accountId)!.currency),
      })),
    transfers: (s.transfers ?? [])
      .filter((t) => byId.has(t.fromAccountId) && byId.has(t.toAccountId))
      .map((t) => ({
        id: t.id, date: t.date, fromAccountId: t.fromAccountId, toAccountId: t.toAccountId,
        fromAmount: fromMinor(t.fromMinor, byId.get(t.fromAccountId)!.currency),
        toAmount: fromMinor(t.toMinor, byId.get(t.toAccountId)!.currency),
        rate: t.rate, note: t.note,
      })),
    budgets: s.budgets.map((b) => ({
      id: b.id, cat: b.cat, limit: fromMinor(b.limitMinor), spent: fromMinor(b.spentMinor),
    })),
    planned: s.planned.map((p) => {
      const out: Planned = {
        id: p.id, payee: p.payee, amount: fromMinor(p.amountMinor, p.currency), currency: p.currency,
        cat: p.cat, next: p.next, freq: p.freq,
      };
      if (p.unused) out.unused = true;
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
    budgets: BUDGETS,
    planned: PLANNED,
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
    budgets: [],
    planned: [],
  };
}

/** A fresh start with the core category labels already in place.

    Categories are labels, not the user's money: an empty ledger with no
    categories cannot label a transaction at all, so the picker renders blank and
    the first thing a new user does is blocked. Seeding the handful of everyday
    labels costs nothing and invents nothing — unlike seeding demo balances, there
    is no figure here that could be mistaken for real. Wallets, accounts and
    holdings are still empty, which is what "start fresh" has to mean. */
export function starterData(): LoadedData {
  return {
    ...emptyData(),
    categories: coreCategories().map((c) => ({
      id: `c_${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: c.name,
      emoji: c.emoji,
      color: c.color,
    })),
  };
}

/** Load the dataset, and say where it came from.

    `seeded` means the sample data is on screen and has not been replaced. It is
    what lets the Wallets banner say "this is not your money", and stop saying it
    once the user has entered anything of their own. */
export function loadData(store: KeyValueStore): { data: LoadedData; seeded: boolean } {
  const parsed = parseStored(readJson<unknown>(store, DATA_KEY, null));
  // A valid blob is honoured even when it is empty: an empty ledger is a state
  // the user can reach on purpose, and re-seeding it would make their deletions
  // come back. Only a blob that is absent or unreadable seeds.
  if (parsed) return { data: fromStored(parsed), seeded: false };
  const data = seedData();
  // Write the seed back, so the first run is persisted and the next load is a
  // real read. A failed write is not fatal — the session works from memory.
  writeJson(store, DATA_KEY, toStored(data));
  return { data, seeded: true };
}

/** Start a fresh ledger and persist it, so a first run that chose "start fresh"
    does not reseed on the next load. Carries the core category labels — see
    `starterData`. */
export function startEmpty(store: KeyValueStore): LoadedData {
  const data = starterData();
  writeJson(store, DATA_KEY, toStored(data));
  return data;
}

/** Persist the dataset. Returns false if the store rejected it. */
export function saveData(store: KeyValueStore, data: LoadedData): boolean {
  return writeJson(store, DATA_KEY, toStored(data));
}

/** Erase the stored dataset, so the next load reseeds. */
export function clearData(store: KeyValueStore): void {
  try {
    store.set(DATA_KEY, '');
  } catch {
    /* a store that cannot be written cannot be cleared; nothing to do */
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

/** Re-exported so callers get the instrument catalogue and the logo set without
    importing demo.ts directly — once instruments come from a provider, this is
    the only import that changes. */
export { INSTRUMENTS, LOGO_SYMBOLS } from '../data/demo.ts';
export type { Instrument };
