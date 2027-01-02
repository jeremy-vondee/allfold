/* Allfold — dataset mutations.

   Phase 3: the user edits their own data. Every change to the dataset goes
   through one of these functions, and every one of them is pure — it takes the
   current data and returns a new dataset, or a refusal. Nothing here touches
   React or storage, so the rules can be tested without a browser, and the state
   layer is left with the single job of persisting the result.

   The rule that shapes this file: **an account balance is a stored running
   total, not a figure derived from its transactions.** So a transaction does not
   just get added to a list — it moves the balance of the account it is booked
   against. That means an edit has to reverse the old amount before applying the
   new one, and a delete has to reverse it exactly. Get the sign wrong and the
   number on screen is quietly wrong: the app still runs, the total is just not
   true. That is why the balance arithmetic is done in minor units here rather
   than in floating-point decimals.

   Refusals are returned, not thrown. A screen can then say *why* it will not
   delete a wallet, and a refused change leaves the dataset untouched rather than
   half-applied. */

import type {
  Account, AccountType, AutoPostFrequency, Budget, Category, DebtTerms, DividendReminder, Goal, GoalContribution,
  GoalPerson, GoalShared, Holding, HoldingType,
  Invoice, InvoiceDetails, InvoiceDirection,
  Planned,
  PlannedKind,
  RateType,
  Term, Trade, TradeSide, Transaction, Transfer, Wallet,
} from '../types.ts';
import type { CurrencyCode } from '../types.ts';
import { AUTO_POST_FREQUENCIES, DEBT_FREQUENCIES, RATE_TYPES } from '../types.ts';
import { articleFor, flagFor, isKnownCurrency, nameFor } from '../data/currencies.ts';
import { descendantIds, categoryId } from '../data/categories.ts';
import { fromMinor, toMinor } from './money.ts';
import { PLANNED_FREQS, amountAt, plannedNextDue, plannedOpen, stepPlannedDate } from './planned.ts';
import { replayTrades, tradesOldestFirst, unitsBeforeTrade, positionOpening } from './finance.ts';
import { cleanInvoiceDetails } from './invoiceDetails.ts';
import { isInviteCode, newInviteCode } from './invite.ts';
import type { Invite } from './invite.ts';
import { targetsBalanced, targetsSum } from './pie.ts';
import { TERM_TYPES, daysBetween, faceValueFromRate, isTermType, termRate } from './term.ts';
import {
  hasMatured,
  redeemSplit,
  rolloverTerm,
  termDaysName,
  termIsDue,
  termLengthDays,
  withdrawSplit,
  type Penalty,
  type RolloverBasis,
} from './mature.ts';
import { LEAD_TIMES } from './notify.ts';
import { hasSymbol } from './instrumentFields.ts';
import { debtFigures, debtPayments } from './debt.ts';
import { interestForPeriod, isIncomeType, planForHolding, postingsDue, recordRateChange } from './interest.ts';
import type { LoadedData } from './store.ts';

/** The result of a mutation: the new dataset, or the reason nothing changed.

    `storage` marks the one refusal that is not the user's fault and not fixable
    in the form: the change was valid, but it could not be written to the device
    (a full quota, a read-only store). The screen shows an ordinary refusal beside
    the field it came from, but a storage failure needs a louder, central notice —
    the change is lost whatever the user does next, so it must not read as "fix
    this field". */
export type Result =
  | { ok: true; data: LoadedData }
  | { ok: false; error: string; storage?: true };

const fail = (error: string): Result => ({ ok: false, error });
const done = (data: LoadedData): Result => ({ ok: true, data });

/** Apply the `excluded` flag to a merged row. Absent means "counted in", so
    clearing it must *remove* the key — spreading the old row first would leave a
    stale `true` behind, and the toggle could then never be turned back on. An
    `undefined` patch leaves the row as it was. */
function applyExcluded<T extends { excluded?: boolean }>(row: T, patch: boolean | undefined): T {
  if (patch === undefined) return row;
  const next = { ...row };
  if (patch) next.excluded = true;
  else delete next.excluded;
  return next;
}

/** A fresh id. Prefixed by type so a stray id in a log says what it names. */
function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Move a balance by `delta`, through minor units.

    A balance is a decimal in the domain and an integer on disk. Adjusting it in
    floating point accumulates error — add 0.1 a hundred times and you are short.
    Converting both sides to minor units, adding, and converting back keeps the
    balance exactly what the store would have held, so a reload cannot disagree
    with the screen. */
function adjust(balance: number, delta: number, currency: CurrencyCode): number {
  return fromMinor(toMinor(balance, currency) + toMinor(delta, currency), currency);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/* ---------------- transactions ---------------- */

export interface TransactionInput {
  accountId: string;
  date: string;
  amount: number;
  cat: string;
  payee: string;
  /** The idempotency key for an entry the app posts by itself — interest on a
      fixed-term holding. When set, a second entry carrying the same key is a
      no-op rather than a duplicate, so reopening the app never double-pays.
      Absent on every entry the user makes. */
  auto?: string;
  /** Set on a payment recorded against a debt. The debt's "paid so far" is the
      sum of the entries carrying its id, so this is what links the two. */
  debtId?: string;
}

/** Book a transaction against an account and move that account's balance. */
export function addTransaction(d: LoadedData, input: TransactionInput): Result {
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  if (!isNum(input.amount)) return fail('Enter an amount.');
  // Rounded to the account's currency before it is stored or applied, so the
  // record and the balance carry the same figure. Stored raw, a half-yen entry
  // moved the balance by one and left the record saying nought, and deleting it
  // then could not reverse it.
  const amount = adjust(input.amount, 0, account.currency);
  if (amount === 0) return fail('Enter an amount.');
  if (!isText(input.date)) return fail('Pick a date for this entry.');
  // An automatic entry is keyed, so posting the same date twice is a no-op. The
  // dataset is returned untouched, and the caller cannot tell it was already
  // there — which is the point.
  if (isText(input.auto) && d.transactions.some((t) => t.auto === input.auto)) {
    return done(d);
  }

  const tx: Transaction = {
    id: newId('t'),
    accountId: input.accountId,
    date: input.date,
    amount,
    cat: input.cat,
    payee: isText(input.payee) ? input.payee.trim() : 'Transaction',
    ...(isText(input.auto) ? { auto: input.auto } : {}),
    ...(isText(input.debtId) ? { debtId: input.debtId } : {}),
  };

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, amount, a.currency) } : a,
    ),
    transactions: [tx, ...d.transactions],
  });
}

export interface TransactionPatch {
  accountId?: string;
  date?: string;
  amount?: number;
  cat?: string;
  payee?: string;
}

/** Change a transaction, moving the money correctly.

    The old amount is reversed on the old account and the new amount applied to
    the new one. Doing it as a delta (rather than recomputing the balance from
    the transaction list) is what keeps the balance right even though it is
    stored, not derived. */
export function editTransaction(d: LoadedData, id: string, patch: TransactionPatch): Result {
  const before = d.transactions.find((t) => t.id === id);
  if (!before) return fail('That transaction no longer exists.');

  const from = d.accounts.find((a) => a.id === before.accountId);
  if (!from) return fail('That account no longer exists.');

  const targetId = patch.accountId ?? before.accountId;
  const target = d.accounts.find((a) => a.id === targetId);
  if (!target) return fail('That account does not exist.');

  // A transaction has no currency of its own; it borrows its account's. Moving
  // it to an account in another currency would silently reinterpret the amount
  // as a different currency, so it is refused. Converting it would cross the
  // one rule this app does not break: ledgers are never mixed.
  if (target.currency !== from.currency) {
    return fail(
      `A transaction cannot move from a ${from.currency} account to a ${target.currency} one.`,
    );
  }

  if (patch.amount !== undefined && !isNum(patch.amount)) {
    return fail('Enter an amount.');
  }
  const amount = patch.amount !== undefined
    ? adjust(patch.amount, 0, target.currency)
    : before.amount;
  if (amount === 0) return fail('Enter an amount.');

  const after: Transaction = {
    ...before,
    accountId: targetId,
    date: patch.date ?? before.date,
    amount,
    cat: patch.cat ?? before.cat,
    payee: patch.payee !== undefined ? patch.payee.trim() || before.payee : before.payee,
  };

  // Reverse the old amount on its account, then apply the new one on its
  // account. When the two are the same account the two deltas simply combine.
  const balances = new Map(d.accounts.map((a) => [a.id, a.balance]));
  balances.set(from.id, adjust(balances.get(from.id)!, -before.amount, from.currency));
  balances.set(target.id, adjust(balances.get(target.id)!, after.amount, target.currency));

  return done({
    ...d,
    accounts: d.accounts.map((a) => ({ ...a, balance: balances.get(a.id)! })),
    transactions: d.transactions.map((t) => (t.id === id ? after : t)),
  });
}

/** Remove a transaction and reverse its effect on the balance. */
export function deleteTransaction(d: LoadedData, id: string): Result {
  const tx = d.transactions.find((t) => t.id === id);
  if (!tx) return fail('That transaction no longer exists.');
  const account = d.accounts.find((a) => a.id === tx.accountId);
  return done({
    ...d,
    accounts: account
      ? d.accounts.map((a) =>
          a.id === account.id ? { ...a, balance: adjust(a.balance, -tx.amount, a.currency) } : a,
        )
      : d.accounts,
    transactions: d.transactions.filter((t) => t.id !== id),
  });
}

/* ---------------- importing many transactions at once ---------------- */

export interface ImportTransactionInput {
  date: string;
  amount: number;
  payee: string;
  /** An existing category id, or '' for Uncategorised. */
  cat: string;
  /** A category name the file used that matched no existing category. Used only
      when `createMissing` is true, to create the label in the same write. */
  catName?: string;
}

/** The emoji and colour a category created by an import is given.

    A category made from a file is a real category the user can rename and
    recolour like any other; these are only its starting look, chosen to match
    the app's own muted palette rather than to stand out as imported. */
const IMPORT_CATEGORY_EMOJI = '🏷️';
const IMPORT_CATEGORY_COLOR = '#667085';

/** Book a whole file's worth of transactions in one mutation.

    One mutation, not one per row, because an import that failed halfway would
    leave the account part-imported with no way to tell which rows landed — the
    same "either it all exists or nothing changed" rule the rest of this layer
    follows. Every row is validated first, so a single bad row refuses the whole
    import with its row named, rather than writing the good rows and quietly
    dropping the rest.

    Category names the file uses that the app does not have are created here, in
    the same write, when `createMissing` is set — so the labels and the rows that
    use them land together. Creating them from the screen would be several
    mutations, and several mutations in one gesture each start from the same
    snapshot, so the last would clobber the rest.

    All the rows are in the one account's currency by construction: the importer
    asks the currency of the file before reading it, and the account it is
    importing into is already in that currency. The balances are adjusted in
    minor units through `adjust`, so importing a thousand rows lands on exactly
    the total the same rows would if entered by hand. */
export function importTransactions(
  d: LoadedData,
  accountId: string,
  rows: readonly ImportTransactionInput[],
  createMissing = false,
): Result {
  const account = d.accounts.find((a) => a.id === accountId);
  if (!account) return fail('That account does not exist.');
  if (rows.length === 0) return fail('There is nothing to import.');

  // Resolve each row's category before writing anything, so a bad row refuses
  // the import rather than leaving half the rows with a label and half without.
  const byName = new Map<string, string>();
  for (const c of d.categories) {
    if (!c.deleted) byName.set(c.name.trim().toLowerCase(), c.id);
  }
  const created: Category[] = [];
  const resolve = (r: ImportTransactionInput): string => {
    if (r.cat) return r.cat;
    const name = r.catName?.trim();
    if (!name) return '';
    const key = name.toLowerCase();
    const existing = byName.get(key);
    if (existing) return existing;
    if (!createMissing) return '';
    const cat: Category = {
      id: newId('c'),
      name,
      emoji: IMPORT_CATEGORY_EMOJI,
      color: IMPORT_CATEGORY_COLOR,
    };
    byName.set(key, cat.id);
    created.push(cat);
    return cat.id;
  };

  const tx: Transaction[] = [];
  let balance = account.balance;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!isText(r.date)) return fail(`Row ${i + 1} has no date.`);
    if (!isNum(r.amount) || r.amount === 0) return fail(`Row ${i + 1} has no amount.`);
    balance = adjust(balance, r.amount, account.currency);
    tx.push({
      id: newId('t'),
      accountId,
      date: r.date,
      amount: r.amount,
      cat: resolve(r),
      payee: isText(r.payee) ? r.payee.trim() : 'Imported',
    });
  }

  return done({
    ...d,
    categories: [...d.categories, ...created],
    accounts: d.accounts.map((a) => (a.id === account.id ? { ...a, balance } : a)),
    // Prepended as a block, newest import first, so the account's history reads
    // the same way it would if each row had been added on top.
    transactions: [...tx, ...d.transactions],
  });
}

/** One file's rows and the account they go into. */
export interface ImportBatch {
  /** The account the rows go into. Empty means "none yet": the import creates
      one in `currency`, so a foreign-currency file is never a dead end. */
  accountId: string;
  /** The currency the file's amounts are in. When set, it must match the
      account's currency: a pound file into a dollar account is refused rather
      than silently converted. Optional so an older caller (and the tests) can
      still import without declaring it. */
  currency?: string;
  /** The type for an account the import creates. Defaults to 'Bank'. */
  accountType?: AccountType;
  /** The name for an account the import creates. Defaults to "<Currency> account". */
  accountName?: string;
  rows: readonly ImportTransactionInput[];
}

/** Import several files in one write, each into its own account.

    The screen imports "multiple files at once", and those files may belong to
    different accounts. Folding the per-account import over the batches here — as
    one mutation rather than one per file — is what keeps a multi-file import
    atomic: every mutation in a single gesture would otherwise start from the
    same snapshot and the last would clobber the rest, and a failure on the third
    file would leave the first two imported with no way to say so.

    A batch with no account — the file is in a currency the user has no account
    in — gets one created here, in the same write, so the rows have somewhere
    honest to land instead of being booked into a different currency's account.
    The account is created once per currency: two files in the same currency
    share the one account, and a currency that already has an account uses it. */
export function importFiles(
  d: LoadedData,
  batches: readonly ImportBatch[],
  createMissing = false,
): Result {
  let acc = d;
  // Accounts created by this import, keyed by currency *and* name, so two files
  // in the same currency with the same name land in one new account rather than
  // making two, while two named accounts in one currency (a "Cash" and a "Bank"
  // both in GHS, as a Wallet export carries) each get their own.
  const createdFor = new Map<string, string>();
  const createdKey = (currency: string, name: string) => `${currency}\u0000${name.trim().toLowerCase()}`;

  for (const b of batches) {
    let accountId = b.accountId;

    if (!accountId && b.currency !== undefined) {
      const name = b.accountName?.trim() || `${nameFor(b.currency)} account`;
      const key = createdKey(b.currency, b.accountName?.trim() || '');
      accountId = createdFor.get(key) ?? '';
      if (!accountId) {
        const r = addAccountWithWallet(acc, {
          name,
          emoji: flagFor(b.currency),
          type: b.accountType ?? 'Bank',
          currency: b.currency,
        });
        if (!r.ok) return r;
        acc = r.data;
        accountId = acc.accounts[acc.accounts.length - 1].id;
        createdFor.set(key, accountId);
      }
    }

    if (b.currency !== undefined) {
      const account = acc.accounts.find((a) => a.id === accountId);
      if (!account) return fail('That account does not exist.');
      if (account.currency !== b.currency) {
        return fail(
          `${account.name} is ${articleFor(account.currency)} ${nameFor(account.currency)} account, but this ` +
          `file is in ${nameFor(b.currency)}. Choose ${articleFor(b.currency)} ${nameFor(b.currency)} account to ` +
          `import into, or change the currency you picked for the file.`,
        );
      }
    }
    const r = importTransactions(acc, accountId, b.rows, createMissing);
    if (!r.ok) return r;
    acc = r.data;
  }
  return done(acc);
}

/* ---------------- transfers ---------------- */

export interface TransferInput {
  date: string;
  fromAccountId: string;
  toAccountId: string;
  /** Positive, in the source account's currency. */
  fromAmount: number;
  /** Positive, in the destination account's currency. */
  toAmount: number;
  note?: string;
}

/** Move money between two accounts, possibly across currencies.

    Both legs move at once or not at all: the source balance falls by
    `fromAmount` in its currency, the destination rises by `toAmount` in its
    currency. The rate is recorded as achieved so the two sides agree forever,
    even though the app also knows the market rate — what happened is the fact,
    not what the feed said. */
export function addTransfer(d: LoadedData, input: TransferInput): Result {
  const from = d.accounts.find((a) => a.id === input.fromAccountId);
  const to = d.accounts.find((a) => a.id === input.toAccountId);
  if (!from) return fail('The account the money leaves does not exist.');
  if (!to) return fail('The account the money arrives in does not exist.');
  if (from.id === to.id) return fail('Pick two different accounts.');
  if (!isNum(input.fromAmount) || input.fromAmount <= 0) return fail('Enter an amount greater than zero.');
  if (!isNum(input.toAmount) || input.toAmount <= 0) return fail('Enter what arrives in the other account.');
  if (!isText(input.date)) return fail('Pick a date for this entry.');
  // Rounded to each account's own currency, for the same reason as a
  // transaction: what is stored has to be what moved, or a delete cannot undo it.
  const fromAmount = adjust(input.fromAmount, 0, from.currency);
  const toAmount = adjust(input.toAmount, 0, to.currency);
  // Rounding can take a sub-unit amount to nothing, and a leg of zero would
  // divide the achieved rate into infinity.
  if (fromAmount <= 0) return fail('Enter an amount greater than zero.');
  if (toAmount <= 0) return fail('Enter what arrives in the other account.');

  const transfer: Transfer = {
    id: newId('x'),
    date: input.date,
    fromAccountId: from.id,
    toAccountId: to.id,
    fromAmount,
    toAmount,
    rate: toAmount / fromAmount,
    note: isText(input.note) ? input.note.trim() : '',
  };

  return done({
    ...d,
    accounts: d.accounts.map((a) => {
      if (a.id === from.id) return { ...a, balance: adjust(a.balance, -fromAmount, a.currency) };
      if (a.id === to.id) return { ...a, balance: adjust(a.balance, toAmount, a.currency) };
      return a;
    }),
    transfers: [transfer, ...d.transfers],
  });
}

export interface TransferPatch {
  date?: string;
  fromAmount?: number;
  toAmount?: number;
  note?: string;
}

/** Change a transfer, moving both legs correctly.

    The old amounts are reversed on their accounts and the new ones applied, as
    a delta rather than a recompute, so the stored balances stay right. The
    accounts themselves cannot be changed: moving a transfer to different
    accounts would silently reinterpret both amounts in currencies that may not
    match, so the way to do that is to delete it and record it again. */
export function editTransfer(d: LoadedData, id: string, patch: TransferPatch): Result {
  const before = d.transfers.find((t) => t.id === id);
  if (!before) return fail('That transfer no longer exists.');

  const from = d.accounts.find((a) => a.id === before.fromAccountId);
  const to = d.accounts.find((a) => a.id === before.toAccountId);
  if (!from || !to) return fail('One of the accounts no longer exists.');

  const fromAmount = patch.fromAmount !== undefined
    ? adjust(patch.fromAmount, 0, from.currency)
    : before.fromAmount;
  const toAmount = patch.toAmount !== undefined
    ? adjust(patch.toAmount, 0, to.currency)
    : before.toAmount;
  if (!isNum(fromAmount) || fromAmount <= 0) return fail('Enter an amount greater than zero.');
  if (!isNum(toAmount) || toAmount <= 0) return fail('Enter what arrives in the other account.');

  const after: Transfer = {
    ...before,
    date: patch.date ?? before.date,
    fromAmount,
    toAmount,
    rate: toAmount / fromAmount,
    note: patch.note !== undefined ? patch.note.trim() : before.note,
  };

  const balances = new Map(d.accounts.map((a) => [a.id, a.balance]));
  balances.set(from.id, adjust(balances.get(from.id)!, before.fromAmount, from.currency));
  balances.set(to.id, adjust(balances.get(to.id)!, -before.toAmount, to.currency));
  balances.set(from.id, adjust(balances.get(from.id)!, -after.fromAmount, from.currency));
  balances.set(to.id, adjust(balances.get(to.id)!, after.toAmount, to.currency));

  return done({
    ...d,
    accounts: d.accounts.map((a) => ({ ...a, balance: balances.get(a.id)! })),
    transfers: d.transfers.map((t) => (t.id === id ? after : t)),
  });
}

/** Change only the arriving amount of an existing transfer, keeping the rate
    consistent.

    Used by the transfer form's converter when the user types into the
    destination field: the source stays as entered, the arriving figure becomes
    what the bank actually delivered, and the recorded rate follows. The source
    leg is not touched, so the source balance is not re-adjusted. */
export function setTransferToAmount(d: LoadedData, id: string, toAmount: number): Result {
  const before = d.transfers.find((t) => t.id === id);
  if (!before) return fail('That transfer no longer exists.');
  const to = d.accounts.find((a) => a.id === before.toAccountId);
  if (!to) return fail('The account the money arrives in no longer exists.');
  if (!isNum(toAmount) || toAmount <= 0) return fail('Enter an amount greater than zero.');
  const arriving = adjust(toAmount, 0, to.currency);
  if (arriving <= 0) return fail('Enter an amount greater than zero.');

  const after: Transfer = {
    ...before,
    toAmount: arriving,
    rate: arriving / before.fromAmount,
  };

  const balances = new Map(d.accounts.map((a) => [a.id, a.balance]));
  // Only the destination leg changes: reverse what was there, apply what is.
  balances.set(to.id, adjust(balances.get(to.id)!, -before.toAmount, to.currency));
  balances.set(to.id, adjust(balances.get(to.id)!, after.toAmount, to.currency));

  return done({
    ...d,
    accounts: d.accounts.map((a) => ({ ...a, balance: balances.get(a.id)! })),
    transfers: d.transfers.map((t) => (t.id === id ? after : t)),
  });
}

/** Remove a transfer and reverse both legs. */
export function deleteTransfer(d: LoadedData, id: string): Result {
  const tx = d.transfers.find((t) => t.id === id);
  if (!tx) return fail('That transfer no longer exists.');
  return done({
    ...d,
    accounts: d.accounts.map((a) => {
      if (a.id === tx.fromAccountId) return { ...a, balance: adjust(a.balance, tx.fromAmount, a.currency) };
      if (a.id === tx.toAccountId) return { ...a, balance: adjust(a.balance, -tx.toAmount, a.currency) };
      return a;
    }),
    transfers: d.transfers.filter((t) => t.id !== id),
  });
}

/* ---------------- wallets ---------------- */

export interface WalletInput {
  name: string;
  emoji: string;
  tint: string;
  note?: string;
  investment?: boolean;
  /** The one currency this wallet holds. Required: every wallet is single-currency. */
  currency: CurrencyCode;
}

export function addWallet(d: LoadedData, input: WalletInput): Result {
  if (!isText(input.name)) return fail('Give the wallet a name.');
  if (!isKnownCurrency(input.currency)) return fail('Pick a currency for the wallet.');
  const wallet: Wallet = {
    id: newId('w'),
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '💼',
    tint: isText(input.tint) ? input.tint : '#2f6bff',
    note: input.note?.trim() ?? '',
    currency: input.currency,
  };
  if (input.investment) wallet.investment = true;
  return done({ ...d, wallets: [...d.wallets, wallet] });
}

/** A wallet and its first account, made together.

    Setup's "tell it myself" answer needs both, and they must not be able to come
    apart: a wallet with no account shows "No accounts yet", which is exactly the
    dead end the answer exists to avoid. The account is created inside the wallet
    just built, so it is always one of its own currency. */
export interface WalletWithAccountInput {
  wallet: WalletInput;
  accountName: string;
  accountType?: AccountType;
}

export function addWalletWithAccount(d: LoadedData, input: WalletWithAccountInput): Result {
  const made = addWallet(d, input.wallet);
  if (!made.ok) return made;
  const wallet = made.data.wallets[made.data.wallets.length - 1];
  return addAccount(made.data, {
    walletId: wallet.id,
    name: input.accountName,
    emoji: input.wallet.emoji,
    type: input.accountType ?? 'Bank',
    currency: input.wallet.currency,
  });
}

export function updateWallet(d: LoadedData, id: string, patch: Partial<WalletInput>): Result {
  if (!d.wallets.some((w) => w.id === id)) return fail('That wallet no longer exists.');

  // Changing a wallet's currency is only allowed when every account already in
  // it is in that currency. Otherwise the change would strand the others: the
  // wallet would show one currency while holding a different one, and the
  // account screens would disagree with the total.
  //
  // An investment wallet is exempt: its currency is the one it *reports* in, and
  // its accounts are allowed to be in others, so moving the reporting currency
  // strands nothing — every figure on the wallet and its pie is converted from
  // each account's own currency anyway.
  if (patch.currency !== undefined) {
    if (!isKnownCurrency(patch.currency)) return fail('Pick a currency for the wallet.');
    const wallet = d.wallets.find((w) => w.id === id);
    const offCurrency = d.accounts.filter((a) => a.walletId === id && a.currency !== patch.currency);
    if (!wallet?.investment && offCurrency.length > 0) {
      return fail(
        `This wallet still holds ${offCurrency.length} account${offCurrency.length === 1 ? '' : 's'} in another currency. Move or delete them first.`,
      );
    }
  }

  return done({
    ...d,
    wallets: d.wallets.map((w) => {
      if (w.id !== id) return w;
      const next: Wallet = {
        ...w,
        name: patch.name !== undefined ? patch.name.trim() || w.name : w.name,
        emoji: patch.emoji !== undefined && isText(patch.emoji) ? patch.emoji : w.emoji,
        tint: patch.tint !== undefined && isText(patch.tint) ? patch.tint : w.tint,
        note: patch.note !== undefined ? patch.note.trim() : w.note,
        currency: patch.currency !== undefined ? patch.currency : w.currency,
      };
      if (patch.investment !== undefined) {
        // An investment wallet is flagged, not a separate type; clearing the
        // flag has to remove the key rather than set it false, so the stored
        // shape stays as it was for a plain wallet.
        if (patch.investment) next.investment = true;
        else delete next.investment;
      }
      return next;
    }),
  });
}

/** Delete a wallet, but never the money inside it.

    A wallet is a group. Deleting one that still holds accounts would take those
    accounts — and their balances — out of the app with no warning, so the
    refusal names the reason and leaves the caller to move them first. */
export function deleteWallet(d: LoadedData, id: string): Result {
  if (!d.wallets.some((w) => w.id === id)) return fail('That wallet no longer exists.');
  const held = d.accounts.filter((a) => a.walletId === id);
  if (held.length > 0) {
    return fail(
      `This wallet still has ${held.length} account${held.length === 1 ? '' : 's'}. Move or delete them first.`,
    );
  }
  return done({ ...d, wallets: d.wallets.filter((w) => w.id !== id) });
}

/* ---------------- accounts ---------------- */

export interface AccountInput {
  walletId: string;
  name: string;
  emoji: string;
  type: AccountType;
  currency: CurrencyCode;
  balance?: number;
  /** Kept out of every total. Absent means counted. */
  excluded?: boolean;
}

/** Refuse an account whose currency does not match its wallet's.

    A plain wallet holds exactly one currency, so admitting another would
    contradict it the moment the account was saved — and would leave the wallet
    showing one currency while holding an account in another.

    An investment wallet is the carve-out: it may hold accounts in several
    currencies, because a broker account is routinely funded in more than one —
    a US position held from a sterling account, a euro fund beside it. The
    wallet's own currency is what its total and pie are *reported* in, and each
    account keeps its own currency for its own balance. */
function currencyMismatch(d: LoadedData, walletId: string, currency: CurrencyCode): string | null {
  const wallet = d.wallets.find((w) => w.id === walletId);
  if (!wallet) return null;
  if (wallet.investment) return null;
  if (wallet.currency !== currency) {
    return `That wallet holds only ${wallet.currency}. Add the account to a ${currency} wallet, or change the wallet's currency.`;
  }
  return null;
}

export function addAccount(d: LoadedData, input: AccountInput): Result {
  if (!d.wallets.some((w) => w.id === input.walletId)) return fail('That wallet does not exist.');
  if (!isText(input.name)) return fail('Give the account a name.');
  if (!isKnownCurrency(input.currency)) return fail('That is not a currency Allfold recognises.');
  const mismatch = currencyMismatch(d, input.walletId, input.currency);
  if (mismatch) return fail(mismatch);
  const account: Account = {
    id: newId('a'),
    walletId: input.walletId,
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '🏦',
    type: input.type,
    currency: input.currency,
    // Rounded to the currency: a balance is an amount of money, and a yen has no
    // hundredths. Stored unrounded it survived in memory but came back changed
    // from the next load, because the store writes it in minor units.
    balance: isNum(input.balance) ? adjust(input.balance, 0, input.currency) : 0,
  };
  if (input.excluded) account.excluded = true;
  return done({ ...d, accounts: [...d.accounts, account] });
}

/** Add an account in a currency, creating the wallet it needs first.

    A wallet holds exactly one currency and an account follows its wallet, so an
    account in a currency with no wallet yet needs a wallet to exist before it
    can. Doing that as two mutations means the second can be abandoned — the user
    creates the wallet, then backs out — and, worse, an account editor opened for
    a walletless currency falls back to whatever wallet is first in the dataset,
    which is how an AED account was created inside the GBP wallet. This does both
    in one step, so the wallet the account lands in is always one in its own
    currency and can never be a different one.

    `walletId` names an existing wallet to use; leave it out and one in
    `currency` is created. A `walletId` in the wrong currency is refused rather
    than honoured, because honouring it is the bug this exists to prevent. */
export function addAccountWithWallet(
  d: LoadedData,
  input: Omit<AccountInput, 'walletId'> & { walletId?: string },
): Result {
  // Checked before any wallet is made, so a refused account leaves nothing
  // behind — not even the wallet it would have needed.
  if (!isKnownCurrency(input.currency)) return fail('That is not a currency Allfold recognises.');
  if (!isText(input.name)) return fail('Give the account a name.');

  if (input.walletId) return addAccount(d, { ...input, walletId: input.walletId });

  const existing = d.wallets.find((w) => w.currency === input.currency);
  if (existing) return addAccount(d, { ...input, walletId: existing.id });

  const wallet: Wallet = {
    id: newId('w'),
    name: `${nameFor(input.currency)} wallet`,
    emoji: flagFor(input.currency),
    tint: '#2f6bff',
    note: '',
    currency: input.currency,
  };
  return addAccount({ ...d, wallets: [...d.wallets, wallet] }, { ...input, walletId: wallet.id });
}

/** Change an account's details. The currency is deliberately not editable: the
    balance is a plain number, so changing the currency would silently re-read
    the same figure as a different amount of money. */
export interface AccountPatch {
  walletId?: string;
  name?: string;
  emoji?: string;
  type?: AccountType;
  balance?: number;
  /** Kept out of every total. A `false` brings it back in; `undefined` leaves it
      as it was. */
  excluded?: boolean;
}

export function updateAccount(d: LoadedData, id: string, patch: AccountPatch): Result {
  const account = d.accounts.find((a) => a.id === id);
  if (!account) return fail('That account no longer exists.');
  if (patch.walletId !== undefined && !d.wallets.some((w) => w.id === patch.walletId)) {
    return fail('That wallet does not exist.');
  }
  // Moving an account into a wallet in another currency is refused for the same
  // reason adding one is: the wallet would hold two currencies.
  if (patch.walletId !== undefined && patch.walletId !== account.walletId) {
    const mismatch = currencyMismatch(d, patch.walletId, account.currency);
    if (mismatch) return fail(mismatch);
  }
  if (patch.balance !== undefined && !isNum(patch.balance)) return fail('Enter the balance as a number.');
  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === id
        ? applyExcluded(
            {
              ...a,
              walletId: patch.walletId ?? a.walletId,
              name: patch.name !== undefined ? patch.name.trim() || a.name : a.name,
              emoji: patch.emoji !== undefined && isText(patch.emoji) ? patch.emoji : a.emoji,
              type: patch.type ?? a.type,
              balance: patch.balance !== undefined ? adjust(patch.balance, 0, a.currency) : a.balance,
            },
            patch.excluded,
          )
        : a,
    ),
  });
}

/** Delete an account and everything that only existed inside it.

    Its transactions, its holdings and any transfer with a leg in it have no
    meaning without the account — a transaction is booked against one, a holding
    sits in one, a transfer moves between two — so leaving them behind would put
    rows in the store that no screen could resolve. They go with it. A transfer
    whose *other* leg is in a surviving account goes too: keeping half a transfer
    would move one balance without the other. */
export function deleteAccount(d: LoadedData, id: string): Result {
  if (!d.accounts.some((a) => a.id === id)) return fail('That account no longer exists.');
  return done({
    ...d,
    accounts: d.accounts.filter((a) => a.id !== id),
    transactions: d.transactions.filter((t) => t.accountId !== id),
    holdings: d.holdings.filter((h) => h.accountId !== id),
    transfers: d.transfers.filter((t) => t.fromAccountId !== id && t.toAccountId !== id),
  });
}

/** Remove a currency and everything filed in it.

    A ledger tab is the only door to its accounts, so a currency removed while it
    still holds money has to take the money with it — leaving the records behind
    would hide them and leave every total short. The confirm that guards this
    lives in the screen; the cascade lives here, because a screen is not a guard.

    Wallets go with the currency they are pinned to, unless another currency's
    account still sits inside one (an investment wallet may hold several). Budgets
    are per category and carry no currency, so they are untouched. */
export function deleteCurrency(d: LoadedData, cur: CurrencyCode): Result {
  const accounts = new Set(d.accounts.filter((a) => a.currency === cur).map((a) => a.id));
  if (accounts.size === 0) return fail('That currency has no accounts.');
  const holdings = new Set(d.holdings.filter((h) => accounts.has(h.accountId)).map((h) => h.id));
  const goals = new Set((d.goals ?? []).filter((g) => g.currency === cur).map((g) => g.id));
  const keepsOtherCurrency = (walletId: string) =>
    d.accounts.some((a) => a.walletId === walletId && a.currency !== cur);
  return done({
    ...d,
    wallets: d.wallets.filter((w) => w.currency !== cur || keepsOtherCurrency(w.id)),
    accounts: d.accounts.filter((a) => !accounts.has(a.id)),
    transactions: d.transactions.filter((t) => !accounts.has(t.accountId)),
    holdings: d.holdings.filter((h) => !holdings.has(h.id)),
    transfers: d.transfers.filter((t) => !accounts.has(t.fromAccountId) && !accounts.has(t.toAccountId)),
    trades: d.trades.filter((t) => !holdings.has(t.holdingId)),
    planned: (d.planned ?? []).filter((x) => x.currency !== cur),
    invoices: (d.invoices ?? []).filter((x) => x.currency !== cur),
    goals: (d.goals ?? []).filter((g) => !goals.has(g.id)),
    goalContributions: (d.goalContributions ?? []).filter((c) => !goals.has(c.goalId)),
  });
}

/* ---------------- holdings ---------------- */

export interface HoldingInput {
  accountId: string;
  type: HoldingType;
  symbol: string;
  name: string;
  qty: number;
  avg: number;
  price: number;
  currency: CurrencyCode;
  /** The industry, for the sector view of the allocation pie. Optional: a
      hand-entered instrument has no catalogue entry to take one from. */
  sector?: string;
  /** Where the instrument trades (`LSE`, `NASDAQ`). Optional for the same reason
      as `sector`: a hand-entered instrument has no catalogue entry. */
  exchange?: string;
  /** The share of its pie this holding is meant to be, in percent. Optional, and
      absent means an even split — see logic/pie.ts. */
  targetWeight?: number;
  /** The terms of a fixed deposit or treasury bill. Required for those types,
      ignored for the rest: a quoted instrument has no principal or maturity. */
  term?: Term;
  /** The annual rate a fund or money-market line pays, in percent. Optional, and
      only kept for an income type. */
  rate?: number;
  /** How that rate is quoted — AER, gross, and so on. */
  rateType?: RateType;
  /** The date income began accruing. Optional. */
  rateStart?: string;
  /** How often the income is posted to the account. Absent means not posted. */
  autoPost?: AutoPostFrequency;
  /** Kept out of every total. Absent means counted. */
  excluded?: boolean;
  /** The user-recorded payment date for the next dividend, `YYYY-MM-DD`. The
      feed carries none, so this is the user's own fact; `null`/absent leaves it
      unrecorded. */
  dividendPayDate?: string | null;
  /** The user's reminder for the holding's next dividend. `null`/absent means no
      reminder. */
  dividendReminder?: DividendReminder | null;
}

/** A fixed-term type must carry terms that make sense: a principal above zero, a
    face value that is not less than the principal (a term does not lose money),
    and a maturity after the start. Returns a message, or null when the terms are
    usable. */
function checkTerm(type: HoldingType, term: Term | undefined): string | null {
  if (!TERM_TYPES.includes(type)) return null;
  if (!term) return 'Enter the deposit terms.';
  if (!isNum(term.principal) || term.principal <= 0) return 'Enter a principal greater than zero.';
  if (!isNum(term.faceValue) || term.faceValue < term.principal) {
    return 'The face value cannot be less than the principal.';
  }
  if (!isText(term.start) || !isText(term.maturity)) return 'Enter both the start and maturity dates.';
  if (term.maturity <= term.start) return 'The maturity date must be after the start date.';
  if (term.rate !== undefined && (!isNum(term.rate) || term.rate < 0)) {
    return 'Enter a rate of zero or more.';
  }
  if (term.rateType !== undefined && !RATE_TYPES.includes(term.rateType)) {
    return 'That is not a rate type Allfold recognises.';
  }
  if (term.autoPost !== undefined && !AUTO_POST_FREQUENCIES.includes(term.autoPost)) {
    return 'That is not an interest frequency Allfold recognises.';
  }
  return null;
}

/** An income rate must make sense when given: a rate of zero or more, a known
    rate type, a readable start date, and a known posting frequency. Returns a
    message, or null. Only called for the types that carry a rate. */
function checkIncome(rate?: number, rateType?: RateType, rateStart?: string, autoPost?: AutoPostFrequency): string | null {
  if (rate !== undefined && (!isNum(rate) || rate < 0)) return 'Enter a rate of zero or more.';
  if (rateType !== undefined && !RATE_TYPES.includes(rateType)) return 'That is not a rate type Allfold recognises.';
  if (rateStart !== undefined && !isText(rateStart)) return 'That start date is not one Allfold can read.';
  if (autoPost !== undefined && !AUTO_POST_FREQUENCIES.includes(autoPost)) {
    return 'That is not an interest frequency Allfold recognises.';
  }
  return null;
}

/** A readable `YYYY-MM-DD` date, as the dividend fields require. */
const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The dividend fields must be readable when given: a payment date in
    `YYYY-MM-DD`, and a reminder naming an event's ex-date with a lead time the
    app offers. `null` is a clear, not a value, so it is not validated. Returns a
    message, or null. */
function checkDividend(payDate?: string | null, reminder?: DividendReminder | null): string | null {
  if (payDate !== undefined && payDate !== null && !isYmd(payDate)) {
    return 'That payment date is not one Allfold can read.';
  }
  if (reminder !== undefined && reminder !== null) {
    if (!isYmd(reminder.exDate)) return 'That ex-dividend date is not one Allfold can read.';
    if (!LEAD_TIMES.includes(reminder.lead)) return 'That is not a reminder time Allfold recognises.';
  }
  return null;
}

export function addHolding(d: LoadedData, input: HoldingInput): Result {
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  // A position belongs in an investment account. Allowing it in a current
  // account would fold a share price into a cash balance.
  if (account.type !== 'Investment') return fail('Holdings belong in an investment account.');
  // A quoted instrument is found by its ticker. A fixed-term investment and a
  // **mutual fund** are not tickered — the deposit is named and the fund is
  // entered by the amount put in — so with no symbol given, the name becomes one,
  // since the rest of the app keys a holding on its symbol.
  const symbol = input.symbol.trim() || (hasSymbol(input.type) ? '' : input.name.trim());
  if (!isText(symbol)) return fail('Pick an instrument first.');
  if (!isNum(input.qty) || input.qty <= 0) return fail('Enter a quantity greater than zero.');
  if (!isNum(input.avg) || input.avg < 0) return fail('Enter a valid average price.');
  if (!isNum(input.price) || input.price < 0) return fail('Enter a valid price.');
  if (!isKnownCurrency(input.currency)) return fail('That is not a currency Allfold recognises.');
  if (input.targetWeight !== undefined && (!isNum(input.targetWeight) || input.targetWeight < 0)) {
    return fail('A target weight must be zero or more.');
  }
  const termError = checkTerm(input.type, input.term);
  if (termError) return fail(termError);
  const incomeError = isIncomeType(input.type)
    ? checkIncome(input.rate, input.rateType, input.rateStart, input.autoPost)
    : null;
  if (incomeError) return fail(incomeError);
  const dividendError = checkDividend(input.dividendPayDate, input.dividendReminder);
  if (dividendError) return fail(dividendError);

  const holding: Holding = {
    id: newId('h'),
    accountId: input.accountId,
    type: input.type,
    symbol: symbol.toUpperCase(),
    name: input.name.trim() || symbol.toUpperCase(),
    qty: input.qty,
    avg: input.avg,
    price: input.price,
    currency: input.currency,
  };
  if (isText(input.sector)) holding.sector = input.sector.trim();
  if (isText(input.exchange)) holding.exchange = input.exchange.trim();
  if (input.targetWeight !== undefined) holding.targetWeight = input.targetWeight;
  // Only a fixed-term type carries terms. A quoted instrument that arrives with
  // a stray `term` would otherwise accrue, which would be wrong for a share.
  if (isTermType(input.type) && input.term) holding.term = input.term;
  // Only an income type carries a rate: a stock has no yield to record, and
  // storing one would show a figure the user never entered.
  if (isIncomeType(input.type)) {
    if (input.rate !== undefined) holding.rate = input.rate;
    if (input.rateType !== undefined) holding.rateType = input.rateType;
    if (isText(input.rateStart)) holding.rateStart = input.rateStart;
    if (input.autoPost !== undefined) holding.autoPost = input.autoPost;
  }
  if (input.excluded) holding.excluded = true;
  if (input.dividendPayDate != null) holding.dividendPayDate = input.dividendPayDate;
  if (input.dividendReminder != null) holding.dividendReminder = input.dividendReminder;
  return done({ ...d, holdings: [...d.holdings, holding] });
}

export interface HoldingPatch {
  qty?: number;
  avg?: number;
  price?: number;
  name?: string;
  term?: Term;
  /** The income rate and its labelling, for a fund or money-market holding. A
      `null` clears the field rather than leaving a stale figure behind. A change
      to `rate` is dated to `asOf`, so it applies from that day on and leaves the
      interest already posted for earlier periods exactly as it was. */
  rate?: number | null;
  rateType?: RateType | null;
  rateStart?: string | null;
  autoPost?: AutoPostFrequency | null;
  /** Kept out of every total. `false` brings it back in; `undefined` leaves it. */
  excluded?: boolean;
  /** The user-recorded dividend payment date. A `null` clears it; `undefined`
      leaves it as it was. */
  dividendPayDate?: string | null;
  /** The reminder for the holding's next dividend. A `null` clears it;
      `undefined` leaves it as it was. */
  dividendReminder?: DividendReminder | null;
}

/** The day a patch is applied on, so a rate change can be dated, and the fallback
    start a holding with no `rateStart` accrues from. Omitted, a rate change
    applies to the whole span — the behaviour a test or a backfill wants. */
export interface HoldingPatchOptions {
  asOf?: string;
  fallbackStart?: string;
}

/** What the caller can add to a rollover beyond the user's choices.

    `asOf` is the store's day, so a rollover cannot be dated into the future.
    `rate` is a rate the user renewed at — absent means the old rate carries
    over, and when given it is written to the new term only, never the old. */
export interface RolloverOptions {
  asOf?: string;
  rate?: number;
  /** The length the new term should run, in days (91, 182, 365, or a custom
      count). Omitted means "the same length as the old term". */
  days?: number;
}

export function updateHolding(d: LoadedData, id: string, patch: HoldingPatch, opts: HoldingPatchOptions = {}): Result {
  const target = d.holdings.find((h) => h.id === id);
  if (!target) return fail('That holding no longer exists.');
  if (patch.qty !== undefined && (!isNum(patch.qty) || patch.qty <= 0)) {
    return fail('Enter a quantity greater than zero.');
  }
  if (patch.avg !== undefined && (!isNum(patch.avg) || patch.avg < 0)) return fail('Enter a valid average price.');
  if (patch.price !== undefined && (!isNum(patch.price) || patch.price < 0)) return fail('Enter a valid price.');
  if (patch.term !== undefined && isTermType(target.type)) {
    const termError = checkTerm(target.type, patch.term);
    if (termError) return fail(termError);
  }
  const income = isIncomeType(target.type);
  const incomeError = income
    ? checkIncome(
        patch.rate ?? undefined,
        patch.rateType ?? undefined,
        patch.rateStart ?? undefined,
        patch.autoPost ?? undefined,
      )
    : null;
  if (incomeError) return fail(incomeError);
  const dividendError = checkDividend(patch.dividendPayDate, patch.dividendReminder);
  if (dividendError) return fail(dividendError);
  const setTerm = patch.term !== undefined && isTermType(target.type);
  // A `null` patch clears the field; `undefined` leaves it as it was. Applied
  // field by field so a screen can change the rate without touching the rest.
  // A rate change is folded into the schedule dated to `asOf`, so it applies from
  // that day on and the interest already posted for earlier periods is untouched.
  const setIncome = (h: Holding): Holding => {
    if (!income) return h;
    const next = { ...h };
    if (patch.rateStart === null) delete next.rateStart; else if (patch.rateStart !== undefined) next.rateStart = patch.rateStart;
    if (patch.rate === null) {
      delete next.rate;
      delete next.rateChanges;
    } else if (patch.rate !== undefined) {
      const folded = recordRateChange(next, patch.rate, opts.asOf, opts.fallbackStart);
      next.rate = folded.rate;
      if (folded.rateChanges !== undefined) next.rateChanges = folded.rateChanges;
    }
    if (patch.rateType === null) delete next.rateType; else if (patch.rateType !== undefined) next.rateType = patch.rateType;
    if (patch.autoPost === null) delete next.autoPost; else if (patch.autoPost !== undefined) next.autoPost = patch.autoPost;
    return next;
  };
  // The dividend fields follow the same null-clears rule. A `null` removes the
  // key rather than writing an empty string, so an absent field and a cleared one
  // are the same thing — the card reads "not recorded" either way.
  const setDividend = (h: Holding): Holding => {
    const next = { ...h };
    if (patch.dividendPayDate === null) delete next.dividendPayDate;
    else if (patch.dividendPayDate !== undefined) next.dividendPayDate = patch.dividendPayDate;
    if (patch.dividendReminder === null) delete next.dividendReminder;
    else if (patch.dividendReminder !== undefined) next.dividendReminder = patch.dividendReminder;
    return next;
  };
  return done({
    ...d,
    holdings: d.holdings.map((h) =>
      h.id === id
        ? applyExcluded(
            setDividend(
              setIncome({
                ...h,
                qty: patch.qty ?? h.qty,
                avg: patch.avg ?? h.avg,
                price: patch.price ?? h.price,
                name: patch.name !== undefined ? patch.name.trim() || h.name : h.name,
                ...(setTerm ? { term: patch.term } : {}),
              }),
            ),
            patch.excluded,
          )
        : h,
    ),
  });
}

export function deleteHolding(d: LoadedData, id: string): Result {
  if (!d.holdings.some((h) => h.id === id)) return fail('That holding no longer exists.');
  // The trades go with it. A trade names a holding, so leaving them behind would
  // be a history of something the app can no longer show.
  return done({
    ...d,
    holdings: d.holdings.filter((h) => h.id !== id),
    trades: (d.trades ?? []).filter((t) => t.holdingId !== id),
  });
}

/** Post any interest a fixed-term holding has earned but not yet had entered,
    and reconcile what was already posted against the holding's current schedule.

    The schedule is the term's own (see logic/interest.ts). Each due date is
    posted as a transaction keyed `<holdingId>:<date>`, so a date already posted
    is skipped and reopening the app never double-pays. Nothing is posted before
    the first period has run, and nothing past maturity.

    Reconciling matters because the schedule can change under entries already
    written: switching a fund from daily to monthly, or correcting its rate or
    start date, leaves the old entries behind and they no longer describe the
    holding. So this rebuilds the holding's automatic entries to match the
    schedule as it now stands — a date no longer due is removed (and its amount
    given back to the account's balance), and a date still due but now worth a
    different amount is rewritten in place. Only entries keyed to *this* holding
    are touched; the user's own transactions are never disturbed.

    The dataset is returned unchanged — the same reference — when the entries
    already match, so a caller can tell "nothing happened" from "changed" and not
    write to storage on every open. */
export function postDueInterest(d: LoadedData, holdingId: string, asOf: string, fallbackStart: string): Result {
  const holding = d.holdings.find((h) => h.id === holdingId);
  if (!holding) return done(d);
  // The entry is in the account's currency, so the interest is rounded to that
  // currency's minor unit — a yen has no sub-unit to post.
  const currency = d.accounts.find((a) => a.id === holding.accountId)?.currency;
  if (!currency) return done(d);

  // What the schedule says should be there now, keyed the same way the entries
  // are. A frequency change rebuilds this from scratch, so stale entries fall out.
  // The holding's own trades go in, so a fund that was topped up pays the earlier
  // postings on the smaller sum and only the later ones on the larger — a deposit
  // does not restate the months before it.
  const plan = planForHolding(holding, fallbackStart, d.trades ?? []);
  const schedule = plan ? postingsDue(plan, asOf) : [];
  const want = new Map<string, number>();
  for (let i = 0; i < schedule.length; i++) {
    const date = schedule[i];
    const periodStart = i === 0 ? plan!.start : schedule[i - 1];
    const amount = fromMinor(toMinor(interestForPeriod(plan!, periodStart, date), currency), currency);
    // A rounding to zero (a tiny principal, a very short period) is not worth an
    // entry that would move nothing.
    if (amount > 0) want.set(`${holdingId}:${date}`, amount);
  }

  // The holding's own automatic entries, by key. Only these are candidates for
  // removal or rewrite; a `auto` key belonging to another holding is left alone.
  const mine = d.transactions.filter((t) => t.auto && t.auto.startsWith(`${holdingId}:`));
  const have = new Map(mine.map((t) => [t.auto as string, t]));

  const toRemove = mine.filter((t) => !want.has(t.auto as string));
  const toAdd = [...want].filter(([key]) => !have.has(key));
  const toFix = [...want].filter(([key, amount]) => {
    const t = have.get(key);
    return t !== undefined && t.amount !== amount;
  });
  if (!toRemove.length && !toAdd.length && !toFix.length) return done(d);

  let acc = d;
  // Remove first, so a rewrite is a clean delete-then-add and the balance stays
  // exact (the old amount is credited back before the new one is taken).
  for (const t of toRemove) {
    const r = deleteTransaction(acc, t.id);
    if (r.ok) acc = r.data;
  }
  for (const [key] of toFix) {
    const r = deleteTransaction(acc, have.get(key)!.id);
    if (r.ok) acc = r.data;
  }
  for (const [key, amount] of [...toAdd, ...toFix]) {
    const date = key.slice(holdingId.length + 1);
    const r = addTransaction(acc, {
      accountId: holding.accountId,
      date,
      amount,
      cat: categoryId('Interest'),
      payee: `Interest · ${holding.name}`,
      auto: key,
    });
    if (r.ok) acc = r.data;
  }
  return done(acc);
}

/* ---------------- pies ---------------- */

/** One slice of a pie being created: the instrument, and its target share. */
export interface PieSliceInput {
  type: HoldingType;
  symbol: string;
  name: string;
  currency: CurrencyCode;
  sector?: string;
  /** Share of the pie, in percent. */
  targetWeight: number;
}

export interface PieInput {
  name: string;
  emoji?: string;
  tint?: string;
  note?: string;
  /** The pie's currency. A pie is an investment wallet, and a wallet is one
      currency, so this is the wallet's — the instruments inside may still be in
      others and are converted for the weights. */
  currency: CurrencyCode;
  /** The account the slices sit in. Created with the pie when absent, so a pie
      is never a wallet with no way to hold anything. */
  accountId?: string;
  slices: PieSliceInput[];
}

/** Create a pie: the investment wallet, the account that holds its slices, and
    the slices themselves, in one mutation.

    One mutation rather than four, for the same reason `addAccountWithWallet` is
    one: a half-built pie is a wallet with no account, or an account with no
    holdings, and the user is left to work out which piece is missing. Either the
    whole pie exists or nothing changed.

    The slices are created **unfunded** — quantity zero, so value zero. A pie is
    a target mix; funding it is the user recording trades against it. Creating it
    with quantities would be inventing positions and money the user never put in,
    which is the one thing this app must never do.

    `targetsBalanced` is enforced here rather than only in the editor: a pie whose
    targets do not sum to 100 cannot be rebalanced, and a refused save is better
    than a pie that silently cannot do the thing it exists for. */
export function createPie(d: LoadedData, input: PieInput): Result {
  if (!isText(input.name)) return fail('Give the pie a name.');
  if (!isKnownCurrency(input.currency)) return fail('Pick a currency for the pie.');
  if (input.slices.length === 0) return fail('A pie needs at least one holding.');
  for (const s of input.slices) {
    if (!isText(s.symbol)) return fail('Every slice needs an instrument.');
    if (s.type !== 'Stock') {
      return fail('A pie is a stock mix — every slice has to be a Stock. ETFs, funds, money market and crypto live in the wallet beside the pie.');
    }
    if (!isKnownCurrency(s.currency)) return fail('That is not a currency Allfold recognises.');
    if (!isNum(s.targetWeight) || s.targetWeight < 0) {
      return fail('Every target weight must be zero or more.');
    }
  }
  if (!targetsBalanced(input.slices.map((s) => s.targetWeight))) {
    const sum = targetsSum(input.slices.map((s) => s.targetWeight));
    return fail(`The target weights add up to ${sum}%, not 100%. Adjust them and try again.`);
  }

  const wallet: Wallet = {
    id: newId('w'),
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '📈',
    tint: isText(input.tint) ? input.tint : '#2f6bff',
    note: input.note?.trim() ?? '',
    currency: input.currency,
    investment: true,
  };

  // The account is named after the pie, so a user with three pies can tell the
  // accounts apart in the Invest tab's holdings list.
  const account: Account = {
    id: newId('a'),
    walletId: wallet.id,
    name: `${wallet.name} account`,
    emoji: '📈',
    type: 'Investment',
    currency: input.currency,
    balance: 0,
  };

  const holdings: Holding[] = input.slices.map((s) => {
    const h: Holding = {
      id: newId('h'),
      accountId: account.id,
      type: s.type,
      symbol: s.symbol.trim().toUpperCase(),
      name: s.name.trim() || s.symbol.trim().toUpperCase(),
      qty: 0,
      avg: 0,
      price: 0,
      currency: s.currency,
      targetWeight: s.targetWeight,
    };
    if (isText(s.sector)) h.sector = s.sector.trim();
    return h;
  });

  return done({
    ...d,
    wallets: [...d.wallets, wallet],
    accounts: [...d.accounts, account],
    holdings: [...d.holdings, ...holdings],
  });
}

/** Set the target weights of a pie's slices, by holding id.

    A whole set at once, not one holding at a time: the weights are a *mix*, and
    the thing that matters about them is that they sum to 100. Saving them
    individually would mean passing through states that do not sum to 100, which
    is exactly the state `targetsBalanced` exists to refuse. The editor collects
    every field and saves once, so the pie is never half-weighted.

    Refuses a set that does not sum to 100 rather than normalising it: the user
    typed those figures, and moving one to make the arithmetic work would change
    a number they chose. */
export function setPieTargets(d: LoadedData, weights: Record<string, number>): Result {
  const ids = Object.keys(weights);
  if (ids.length === 0) return fail('Add at least one holding to weight.');

  const missing = ids.filter((id) => !d.holdings.some((h) => h.id === id));
  if (missing.length > 0) return fail('One of those holdings no longer exists.');

  // A pie is a stock mix, so a weight can only land on a Stock. Weighing an ETF
  // and then not seeing it in the pie would be a silent no-op, which is worse
  // than a refusal that says why.
  const notStock = ids.filter((id) => d.holdings.find((h) => h.id === id)?.type !== 'Stock');
  if (notStock.length > 0) {
    return fail('Only Stock holdings can be weighted — a pie is a stock mix. ETFs, funds, money market and crypto sit beside the pie.');
  }

  const values = ids.map((id) => weights[id]);
  if (values.some((w) => !isNum(w) || w < 0)) return fail('Every target weight must be zero or more.');
  if (!targetsBalanced(values)) {
    return fail(`The target weights add up to ${targetsSum(values)}%, not 100%. Adjust them and try again.`);
  }

  return done({
    ...d,
    holdings: d.holdings.map((h) =>
      weights[h.id] !== undefined ? { ...h, targetWeight: weights[h.id] } : h,
    ),
  });
}

/* ---------------- trades ---------------- */

/** What the trade editor collects. A buy may open a new position (`instrument`)
    or add to one already held (`holdingId`); a sell always names a holding. */
export interface TradeInput {
  accountId: string;
  /** The position being added to or sold from. Omitted on a buy that opens a
      new position, where `instrument` names what is being bought. */
  holdingId?: string;
  /** The instrument to open a position in. Ignored when `holdingId` is set. */
  instrument?: {
    type: HoldingType;
    symbol: string;
    name: string;
    currency: CurrencyCode;
    sector?: string;
    /** Where it trades (`LSE`, `NASDAQ`). Recorded so the position knows its
        venue, which is what tells two same-ticker listings apart. */
    exchange?: string;
  };
  date: string;
  side: TradeSide;
  qty: number;
  /** Price per unit, in the instrument's currency. */
  price: number;
  /** Commission, in the account's currency. */
  fee?: number;
  /** The broker's FX conversion fee, in the account's currency. Charged on a
      cross-currency trade, on top of any commission, and moves the cash with the
      rest of the cost. Omitted or 0 when nothing was converted. */
  fxFee?: number;
  /** Instrument currency -> account currency, at the time of the trade. 1 when
      they match. Passed in rather than read from a rate table, so this stays
      pure and the rate used is the one the user saw. */
  fxRate?: number;
  note?: string;
}

/** Record a trade: move the cash, move the position, keep the history.

    The three effects of one trade, and why each is done the way it is:

    - **Cash** moves in the *account's* currency, because that is where the money
      sits. A USD stock bought in a GBP account converts at the trade's rate, so
      the account's cash drops by the sterling cost, not the dollar cost. The
      figure is stored on the trade, so a later rate change cannot rewrite it.
    - **Position**: a buy raises the quantity and re-averages the cost (the
      commission is *not* folded into the average — it is a cost of trading, not
      a cost of the share, and folding it in would overstate the break-even
      price). A sell lowers the quantity and keeps the average, realising a gain
      on an average-cost basis. A sell of everything removes the holding, since a
      zero-unit position is not a position.
    - **History**: the trade is appended, so the position has a past.

    Refusals are returned, so a refused trade leaves the dataset untouched. */
export function recordTrade(d: LoadedData, input: TradeInput): Result {
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  if (account.type !== 'Investment') return fail('Trades belong in an investment account.');
  if (!isText(input.date)) return fail('Pick a date for this entry.');
  if (input.side !== 'Buy' && input.side !== 'Sell') return fail('A trade is a buy or a sell.');
  if (!isNum(input.qty) || input.qty <= 0) return fail('Enter a quantity greater than zero.');
  if (!isNum(input.price) || input.price < 0) return fail('Enter a valid price.');
  const fee = input.fee ?? 0;
  if (!isNum(fee) || fee < 0) return fail('Enter a valid fee.');
  const extraFxFee = input.fxFee ?? 0;
  if (!isNum(extraFxFee) || extraFxFee < 0) return fail('Enter a valid conversion fee.');
  const fxRate = input.fxRate ?? 1;
  if (!isNum(fxRate) || fxRate <= 0) return fail('Enter an exchange rate greater than zero.');

  const existing = input.holdingId
    ? d.holdings.find((h) => h.id === input.holdingId)
    : undefined;
  if (input.holdingId && !existing) return fail('That holding no longer exists.');

  // A holding belongs to the account it was bought in; selling it through
  // another account would move cash from one ledger against a position in
  // another, which is the type of mismatch the app refuses elsewhere.
  if (existing && existing.accountId !== input.accountId) {
    return fail('That holding belongs to a different account.');
  }

  const instrument = input.instrument;
  if (!existing && !instrument) return fail('Pick an instrument first.');
  const currency = existing?.currency ?? instrument!.currency;
  if (!isKnownCurrency(currency)) return fail('That is not a currency Allfold recognises.');
  if (!existing && !isText(instrument!.symbol)) return fail('Pick an instrument first.');

  const gross = input.qty * input.price * fxRate;
  // A buy takes cash and a sell adds it; the charges always reduce cash, so they
  // are subtracted on a buy and on a sell alike. The FX conversion fee sits
  // beside the commission rather than inside it, so the two can be told apart.
  const charges = fee + extraFxFee;
  const cash = input.side === 'Buy' ? -(gross + charges) : gross - charges;

  if (input.side === 'Sell') {
    if (!existing) return fail('You do not hold any of this, so there is nothing to sell.');
    if (input.qty > existing.qty + 1e-9) {
      return fail(`You only hold ${existing.qty} of ${existing.symbol}.`);
    }
  }

  const holdingId = existing?.id ?? newId('h');
  const holdings = existing
    ? d.holdings.map((h) => {
        if (h.id !== existing.id) return h;
        if (input.side === 'Buy') {
          const qty = h.qty + input.qty;
          // Weighted average of what was already paid and what is being paid now.
          const avg = (h.qty * h.avg + input.qty * input.price) / qty;
          return { ...h, qty, avg, price: input.price };
        }
        const qty = h.qty - input.qty;
        return { ...h, qty };
      })
    : [
        ...d.holdings,
        {
          id: holdingId,
          accountId: account.id,
          type: instrument!.type,
          symbol: instrument!.symbol.trim().toUpperCase(),
          name: instrument!.name.trim() || instrument!.symbol.trim().toUpperCase(),
          qty: input.qty,
          avg: input.price,
          price: input.price,
          currency,
          ...(instrument!.sector ? { sector: instrument!.sector } : {}),
          ...(instrument!.exchange ? { exchange: instrument!.exchange } : {}),
        } satisfies Holding,
      ];

  // A fully sold position is not a position. Removing it rather than leaving a
  // zero-unit row means every screen that lists holdings stays honest, and the
  // trade history still records what happened.
  const soldOut = input.side === 'Sell' && existing !== undefined && existing.qty - input.qty <= 1e-9;

  const trade: Trade = {
    id: newId('tr'),
    holdingId,
    date: input.date,
    side: input.side,
    qty: input.qty,
    price: input.price,
    currency,
    fee,
    ...(extraFxFee > 0 ? { fxFee: fromMinor(toMinor(extraFxFee, account.currency), account.currency) } : {}),
    fxRate,
    cash: fromMinor(toMinor(cash, account.currency), account.currency),
    ...(input.side === 'Sell' && existing
      // Average-cost basis, converted into the account's currency, with both
      // charges taken off — what the sale actually made.
      ? { realised: fromMinor(
          toMinor((input.price - existing.avg) * input.qty * fxRate - charges, account.currency),
          account.currency,
        ) }
      : {}),
    note: isText(input.note ?? '') ? input.note!.trim() : '',
  };

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, trade.cash, a.currency) } : a,
    ),
    holdings: soldOut ? holdings.filter((h) => h.id !== holdingId) : holdings,
    trades: [trade, ...d.trades],
  });
}

/* ---------------- editing and removing a trade ---------------- */

/** What an edit to a recorded trade may change. The account and the position are
    not here: moving a trade to either would mean rebuilding two positions and two
    balances, and the honest way to do that is to remove the trade and record it
    again where it belongs. */
export interface TradePatch {
  date?: string;
  side?: TradeSide;
  qty?: number;
  price?: number;
  /** Commission, in the account's currency. */
  fee?: number;
  /** A number sets the FX conversion fee; `null` clears it (a same-currency trade
      carries none); `undefined` leaves it as it was. */
  fxFee?: number | null;
  fxRate?: number;
  note?: string;
}

/** The realised gain on each sell, from the running average cost at the time.
    Rebuilt whenever a trade changes, because editing a buy moves the cost basis
    of every sell after it. Display-only: it never moves a balance. */
function realisedBySell(
  trades: Trade[],
  opening: { units: number; cost: number },
  accountCurrency: CurrencyCode,
): Map<string, number> {
  const out = new Map<string, number>();
  let units = opening.units > 1e-9 ? opening.units : 0;
  let cost = opening.units > 1e-9 ? opening.cost : 0;
  for (const t of tradesOldestFirst(trades)) {
    if (t.side === 'Buy') {
      units += t.qty;
      cost += t.qty * t.price;
      continue;
    }
    const avg = units > 0 ? cost / units : 0;
    const charges = t.fee + (t.fxFee ?? 0);
    const gain = (t.price - avg) * t.qty * t.fxRate - charges;
    out.set(t.id, fromMinor(toMinor(gain, accountCurrency), accountCurrency));
    if (units > 0) {
      const sold = Math.min(t.qty, units);
      cost -= (cost / units) * sold;
      units -= sold;
    }
  }
  return out;
}

/** Put a holding's stored position and its sells' realised gains back in step
    with a changed set of trades. A position left with nothing is removed, exactly
    as a full sell removes it. */
function refreshPosition(
  d: LoadedData,
  holding: Holding,
  allTrades: Trade[],
  opening: { units: number; cost: number },
  accountCurrency: CurrencyCode,
): { holdings: Holding[]; trades: Trade[] } {
  const own = allTrades.filter((t) => t.holdingId === holding.id);
  const rebuilt = replayTrades(own, opening);
  const holdings =
    rebuilt.units > 1e-9
      ? d.holdings.map((h) =>
          h.id === holding.id ? { ...h, qty: rebuilt.units, avg: rebuilt.cost / rebuilt.units } : h,
        )
      : d.holdings.filter((h) => h.id !== holding.id);
  const realised = realisedBySell(own, opening, accountCurrency);
  const trades = allTrades.map((t) => {
    if (t.holdingId !== holding.id) return t;
    const r = realised.get(t.id);
    if (r === undefined) {
      if (t.realised === undefined) return t;
      const { realised: _cleared, ...rest } = t;
      return rest;
    }
    return { ...t, realised: r };
  });
  return { holdings, trades };
}

/** Change a recorded trade, moving the cash and the position to match.

    A trade's cash is a stored, signed figure on the account, so the edit applies
    the *difference* — the old cash comes back and the new goes out, the same
    reverse-then-apply rule a transaction edit uses. The holding's stored
    `qty`/`avg` is rebuilt from its trades, and each sell's realised gain is
    recomputed, because moving a buy moves the cost basis of everything after it. */
export function editTrade(d: LoadedData, id: string, patch: TradePatch): Result {
  const all = d.trades ?? [];
  const before = all.find((t) => t.id === id);
  if (!before) return fail('That trade no longer exists.');
  const holding = d.holdings.find((h) => h.id === before.holdingId);
  if (!holding) return fail('That trade’s position no longer exists.');
  const account = d.accounts.find((a) => a.id === holding.accountId);
  if (!account) return fail('That account no longer exists.');

  const after: Trade = {
    ...before,
    date: patch.date ?? before.date,
    side: patch.side ?? before.side,
    qty: patch.qty ?? before.qty,
    price: patch.price ?? before.price,
    fee: patch.fee ?? before.fee,
    fxRate: patch.fxRate ?? before.fxRate,
    note: patch.note !== undefined ? patch.note.trim() : before.note,
  };
  if (patch.fxFee !== undefined) {
    if (patch.fxFee === null) delete after.fxFee;
    else after.fxFee = patch.fxFee;
  }

  if (!isText(after.date)) return fail('Pick a date for this entry.');
  if (after.side !== 'Buy' && after.side !== 'Sell') return fail('A trade is a buy or a sell.');
  if (!isNum(after.qty) || after.qty <= 0) return fail('Enter a quantity greater than zero.');
  if (!isNum(after.price) || after.price < 0) return fail('Enter a valid price.');
  if (!isNum(after.fee) || after.fee < 0) return fail('Enter a valid fee.');
  if (after.fxFee !== undefined && (!isNum(after.fxFee) || after.fxFee < 0)) {
    return fail('Enter a valid conversion fee.');
  }
  if (!isNum(after.fxRate) || after.fxRate <= 0) {
    return fail('Enter an exchange rate greater than zero.');
  }

  const opening = positionOpening(holding, all.filter((t) => t.holdingId === holding.id));
  if (after.side === 'Sell') {
    const available = unitsBeforeTrade(all, opening, id);
    if (after.qty > available + 1e-9) {
      return fail(`You only hold ${available} of ${holding.symbol} before this sale.`);
    }
  }

  const gross = after.qty * after.price * after.fxRate;
  const charges = after.fee + (after.fxFee ?? 0);
  after.cash = fromMinor(
    toMinor(after.side === 'Buy' ? -(gross + charges) : gross - charges, account.currency),
    account.currency,
  );

  const allTrades = all.map((t) => (t.id === id ? after : t));
  const { holdings, trades } = refreshPosition(d, holding, allTrades, opening, account.currency);

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id
        ? { ...a, balance: adjust(a.balance, after.cash - before.cash, a.currency) }
        : a,
    ),
    holdings,
    trades,
  });
}

/** Remove a recorded trade, giving the cash back and rebuilding the position. */
export function deleteTrade(d: LoadedData, id: string): Result {
  const all = d.trades ?? [];
  const trade = all.find((t) => t.id === id);
  if (!trade) return fail('That trade no longer exists.');
  const holding = d.holdings.find((h) => h.id === trade.holdingId);
  const account = holding ? d.accounts.find((a) => a.id === holding.accountId) : undefined;

  const allTrades = all.filter((t) => t.id !== id);
  const opening = holding
    ? positionOpening(holding, all.filter((t) => t.holdingId === holding.id))
    : { units: 0, cost: 0 };
  const { holdings, trades } =
    holding && account
      ? refreshPosition(d, holding, allTrades, opening, account.currency)
      : { holdings: d.holdings, trades: allTrades };

  return done({
    ...d,
    accounts: account
      ? d.accounts.map((a) =>
          a.id === account.id ? { ...a, balance: adjust(a.balance, -trade.cash, a.currency) } : a,
        )
      : d.accounts,
    holdings,
    trades,
  });
}

/* ---------------- categories ---------------- */

export interface CategoryInput {
  name: string;
  emoji: string;
  color: string;
  /** The category to nest this one under. Omitted means top-level. */
  parentId?: string;
}

/** Compare category names the way a person reads them: case- and
    space-insensitive, so "Food" and " food " are the same name. */
function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Where a duplicate would clash: among siblings, not everywhere.

    Two categories under different parents may share a name — "Coffee" under
    both Food & Dining and Work is a real distinction — but two with the same
    name under the same parent are the same thing twice, which is the mistake
    worth catching. `undefined`/null parent means the top level. */
function duplicateSibling(
  d: LoadedData,
  name: string,
  parentId: string | null | undefined,
  excludeId?: string,
): Category | undefined {
  const parent = parentId ?? null;
  return d.categories.find(
    (c) =>
      c.id !== excludeId &&
      !c.deleted &&
      (c.parentId ?? null) === parent &&
      sameName(c.name, name),
  );
}

/** The refusal to show when the name is taken, naming the parent when there is
    one so the message says *where* the clash is, not just that there is one. */
function duplicateMessage(d: LoadedData, clash: Category): string {
  const parent = clash.parentId ? d.categories.find((c) => c.id === clash.parentId) : undefined;
  return parent
    ? `"${clash.name}" already exists under ${parent.name}.`
    : `"${clash.name}" already exists.`;
}

export function addCategory(d: LoadedData, input: CategoryInput): Result {
  if (!isText(input.name)) return fail('Give the category a name.');
  // Nesting may be any depth, so a parent that is itself a child is fine. The
  // only things worth refusing are a parent that is missing or deleted — the
  // first would strand the label, the second would file money under a tombstone.
  if (input.parentId !== undefined) {
    const parent = d.categories.find((c) => c.id === input.parentId);
    if (!parent) return fail('That parent category does not exist.');
    if (parent.deleted) return fail('That parent category is deleted. Restore it first.');
  }
  const clash = duplicateSibling(d, input.name, input.parentId);
  if (clash) return fail(duplicateMessage(d, clash));
  const cat: Category = {
    id: newId('c'),
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '🏷️',
    color: isText(input.color) ? input.color : '#2f6bff',
  };
  if (input.parentId) cat.parentId = input.parentId;
  return done({ ...d, categories: [...d.categories, cat] });
}

/** A patch for an existing category. `parentId` is widened to allow `null`,
    which means "move it back to the top level" — omitting the key entirely means
    "leave it where it is", and the two are not the same. */
export interface CategoryPatch extends Omit<Partial<CategoryInput>, 'parentId'> {
  parentId?: string | null;
}

export function updateCategory(d: LoadedData, id: string, patch: CategoryPatch): Result {
  const existing = d.categories.find((c) => c.id === id);
  if (!existing) return fail('That category no longer exists.');

  // Moving and renaming are checked together against the destination: the name
  // must be free among the siblings it will end up with, not the ones it has now.
  if ('parentId' in patch || patch.name !== undefined) {
    const destParent = 'parentId' in patch ? (patch.parentId ?? null) : existing.parentId;
    const destName = patch.name !== undefined ? patch.name : existing.name;
    if (isText(destName)) {
      const clash = duplicateSibling(d, destName, destParent, id);
      if (clash) return fail(duplicateMessage(d, clash));
    }
  }

  if (patch.parentId) {
    if (patch.parentId === id) return fail('A category cannot be its own parent.');
    const parent = d.categories.find((c) => c.id === patch.parentId);
    if (!parent) return fail('That parent category does not exist.');
    if (parent.deleted) return fail('That parent category is deleted. Restore it first.');
    // Moving a category under one of its own descendants would make a loop, so
    // the whole subtree is barred as a destination — not just the category
    // itself. Nesting to any depth is otherwise allowed.
    if (descendantIds(d.categories, id).has(patch.parentId)) {
      return fail('A category cannot be moved under one of its own subcategories.');
    }
  }

  return done({
    ...d,
    categories: d.categories.map((c) => {
      if (c.id !== id) return c;
      const next: Category = {
        ...c,
        name: patch.name !== undefined ? patch.name.trim() || c.name : c.name,
        emoji: patch.emoji !== undefined && isText(patch.emoji) ? patch.emoji : c.emoji,
        color: patch.color !== undefined && isText(patch.color) ? patch.color : c.color,
      };
      if (patch.parentId !== undefined) {
        // Omit the key rather than store `undefined`: a present-but-undefined
        // field is not the same as an absent one, and the store round-trips.
        if (patch.parentId) next.parentId = patch.parentId;
        else delete next.parentId;
      }
      return next;
    }),
  });
}

/** Delete a category.

    Deleting a label is not deleting the money, and it is not deleting the
    history either. A transaction keeps the label it was filed under, so that
    the row still reads "Coffee" and not a category the user never chose. What
    "delete" means, then, is: stop offering this label for new money.

    So a category that transactions (or a planned payment) still name is kept as
    a **tombstone** — marked `deleted`, hidden from every picker, and shown
    greyed with a "Deleted" tag wherever its transactions appear. It can be
    restored, or purged for good (`purgeCategory`), which is the only path that
    re-points the transactions and drops the label.

    A category nothing refers to is simply removed, as before — there is no
    history to preserve, so a tombstone would only be clutter.

    Deleting a category takes its whole subtree, and any budget that pointed at
    one of them: the sheet asks before it does ("Delete X and everything under
    it?"), because the one thing this can cost is a limit the user set. */
export function deleteCategory(d: LoadedData, id: string): Result {
  const cat = d.categories.find((c) => c.id === id);
  if (!cat) return fail('That category no longer exists.');
  if (cat.deleted) return fail('This category is already in the bin.');

  // The whole subtree goes with it: a subcategory is a finer label for the same
  // money, so leaving one behind under a deleted parent would leave a label
  // nothing can reach. The confirm that says so lives on the sheet.
  const tree = new Set([id, ...descendantIds(d.categories, id)]);

  // A budget is a limit on one label; when the label goes, so does the limit.
  const budgets = d.budgets.filter((b) => !tree.has(b.cat));

  const used = new Set<string>();
  for (const t of d.transactions) if (tree.has(t.cat)) used.add(t.cat);
  for (const p of d.planned) if (tree.has(p.cat)) used.add(p.cat);

  const categories = d.categories.flatMap((c) => {
    if (!tree.has(c.id)) return [c];
    // Nothing names it: drop the label outright. Something does: keep it as a
    // tombstone, so the history still reads what it was filed under.
    return used.has(c.id) ? [{ ...c, deleted: true }] : [];
  });

  return done({ ...d, categories, budgets });
}

/** Bring a deleted category back into use. Its transactions never moved, so
    there is nothing to re-point — clearing the flag is the whole operation. */
export function restoreCategory(d: LoadedData, id: string): Result {
  const cat = d.categories.find((c) => c.id === id);
  if (!cat) return fail('That category no longer exists.');
  if (!cat.deleted) return fail('This category is not in the bin.');
  return done({
    ...d,
    categories: d.categories.map((c) => {
      if (c.id !== id) return c;
      const next = { ...c };
      delete next.deleted;
      return next;
    }),
  });
}

/** Drop a deleted category for good, re-pointing everything that named it.

    This is the old "delete and re-point" behaviour, now reached only from a
    tombstone and only when the user asks for it. Every transaction is moved to
    the category's parent when it has one (the child's spending rolls up to where
    it belongs), otherwise to the first surviving *live* category — a tombstone is
    not a destination, so a deleted category is never chosen as the fallback.

    Refused only when there is nothing to re-point to: the last live category,
    with transactions still using it. */
export function purgeCategory(d: LoadedData, id: string): Result {
  const cat = d.categories.find((c) => c.id === id);
  if (!cat) return fail('That category no longer exists.');
  if (!cat.deleted) return fail('Delete the category before removing it for good.');

  const rest = d.categories.filter((c) => c.id !== id);
  const live = rest.filter((c) => !c.deleted);
  const fallback = (cat.parentId && live.some((c) => c.id === cat.parentId)
    ? cat.parentId
    : live[0]?.id) ?? null;

  const usedByTx = d.transactions.some((t) => t.cat === id);
  const usedByPlanned = d.planned.some((p) => p.cat === id);
  if ((usedByTx || usedByPlanned) && !fallback) {
    return fail('This is the last live category, and transactions still use it. Add another first.');
  }

  return done({
    ...d,
    categories: rest,
    transactions: fallback
      ? d.transactions.map((t) => (t.cat === id ? { ...t, cat: fallback } : t))
      : d.transactions,
    planned: fallback
      ? d.planned.map((p) => (p.cat === id ? { ...p, cat: fallback } : p))
      : d.planned,
  });
}

/* ---------------- budgets ---------------- */

/** Set a category's monthly limit, adding the budget if there is not one yet.

    Only the limit is set. `spent` is a figure the app already tracks per
    currency, and recomputing it here from the transactions would compare spend
    across currencies against a limit that is in one — so it is left alone. */
export function setBudget(d: LoadedData, cat: string, limit: number): Result {
  if (!d.categories.some((c) => c.id === cat)) return fail('That category does not exist.');
  if (!isNum(limit) || limit < 0) return fail('Enter a valid limit.');

  const existing = d.budgets.find((b) => b.cat === cat);
  if (existing) {
    return done({
      ...d,
      budgets: d.budgets.map((b) => (b.cat === cat ? { ...b, limit } : b)),
    });
  }
  const budget: Budget = { id: newId('b'), cat, limit, spent: 0 };
  return done({ ...d, budgets: [...d.budgets, budget] });
}

/** Remove a budget. */
export function deleteBudget(d: LoadedData, cat: string): Result {
  if (!d.budgets.some((b) => b.cat === cat)) return fail('There is no budget for that category.');
  return done({ ...d, budgets: d.budgets.filter((b) => b.cat !== cat) });
}

/** Pause a budget, from `day`.

    A paused budget is not being tracked: it keeps its limit and its history but
    stops counting towards the screen's totals and stops raising amber and red
    notices, because a cap the user has stepped away from is not one they are
    failing to meet. The pause is recorded as a span with an open end, so the
    day it started is a fact the history can show later. */
export function pauseBudget(d: LoadedData, id: string, day: string): Result {
  const b = d.budgets.find((x) => x.id === id);
  if (!b) return fail('That budget no longer exists.');
  if (b.pausedAt) return fail('That budget is already paused.');
  if (!isText(day)) return fail('A date is needed.');
  const pauses = [...(b.pauses ?? []), { from: day }];
  return done({
    ...d,
    budgets: d.budgets.map((x) => (x.id === id ? { ...x, pausedAt: day, pauses } : x)),
  });
}

/** Start tracking a paused budget again, from `day`.

    The open span is closed rather than removed, so the history keeps both ends
    of every pause. A resume can never precede the pause it closes — a clock that
    moved back, or a day typed wrong, would otherwise make a negative span — so
    an earlier day is pinned to the pause itself. */
export function resumeBudget(d: LoadedData, id: string, day: string): Result {
  const b = d.budgets.find((x) => x.id === id);
  if (!b) return fail('That budget no longer exists.');
  if (!b.pausedAt) return fail('That budget is not paused.');
  if (!isText(day)) return fail('A date is needed.');
  const end = day < b.pausedAt ? b.pausedAt : day;
  const pauses = (b.pauses ?? []).map((p, i, all) => (i === all.length - 1 && !p.to ? { ...p, to: end } : p));
  return done({
    ...d,
    budgets: d.budgets.map((x) => {
      if (x.id !== id) return x;
      const next: Budget = { ...x, pauses };
      delete next.pausedAt;
      return next;
    }),
  });
}

/** Pause a goal, from `day`.

    The mirror of `pauseBudget`: a paused goal is not being chased. It keeps its
    target, its date and every top-up — the money already put in is a fact — but
    it stops raising "you missed a month" and stops asking for a monthly figure,
    because a target the user has stepped away from is not one they are failing
    to meet. The pause is recorded as a span with an open end, so the day it
    started is a fact the history can show later. */
export function pauseGoal(d: LoadedData, id: string, day: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (g.pausedAt) return fail('That goal is already paused.');
  if (!isText(day)) return fail('A date is needed.');
  const pauses = [...(g.pauses ?? []), { from: day }];
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => (x.id === id ? { ...x, pausedAt: day, pauses } : x)),
  });
}

/** Start chasing a paused goal again, from `day`.

    The open span is closed rather than removed, so the history keeps both ends
    of every pause. A resume can never precede the pause it closes, so an earlier
    day is pinned to the pause itself — the same rule a budget's resume follows. */
export function resumeGoal(d: LoadedData, id: string, day: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.pausedAt) return fail('That goal is not paused.');
  if (!isText(day)) return fail('A date is needed.');
  const end = day < g.pausedAt ? g.pausedAt : day;
  const pauses = (g.pauses ?? []).map((p, i, all) =>
    i === all.length - 1 && !p.to ? { ...p, to: end } : p,
  );
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => {
      if (x.id !== id) return x;
      const next: Goal = { ...x, pauses };
      delete next.pausedAt;
      return next;
    }),
  });
}

/* ---------------- shared goals ----------------

   A shared goal's pause is per person. Yours writes `shared.mePausedAt` and never
   `Goal.pausedAt`, because pausing your side must not close the goal, move the
   target or stop the other person chasing it — that is the whole point of the
   feature. Their side is written by sync, not by you: no mutation here can move
   another person's flag, so "she paused" is never something you can do to her. */

/** Make a personal goal shared. A shared goal is the same goal with people on
    it: the target, the currency and every top-up so far stay exactly where they
    are, because sharing must not move a finish line the owner already set.

    Refused on a goal that is already shared (there is nothing to do) and on one
    that is already reached — a goal nobody can add to is not one to invite
    somebody into. */
export function shareGoal(d: LoadedData, id: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (g.shared) return fail('That goal is already shared.');
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) =>
      x.id === id ? { ...x, shared: { people: [], invite: newInviteCode() } } : x,
    ),
  });
}

/** Join a goal from an invite someone sent.

    The goal is created here, from the link's own description, because the sender
    and the joiner have no shared store yet: the invite *is* the source. Two
    refusals matter — a goal already carrying this code (joining twice would put
    the same goal in the list twice) and a link whose fields will not validate
    (the payload comes from a stranger's URL). The sender becomes the one other
    person, so their name shows on the split from the first top-up. */
export function joinGoal(d: LoadedData, invite: Invite, created: string): Result {
  const already = (d.goals ?? []).some((g) => g.shared?.invite === invite.code);
  if (already) return fail('You are already on this goal.');
  const input: GoalInput = {
    name: invite.goal.name,
    emoji: invite.goal.emoji ?? '🎯',
    target: invite.goal.target,
    currency: invite.goal.currency,
    due: invite.goal.due,
    created,
    ...(invite.goal.debt ? { debt: invite.goal.debt } : {}),
    shared: {
      invite: invite.code,
      people: invite.goal.from ? [{ name: invite.goal.from }] : [],
    },
  };
  return addGoal(d, input);
}

/** Give a shared goal an invite code if it has none.

    A goal shared before invite links existed has no code, and there is no other
    moment to make one: the link has to exist before the first person is asked
    to join. Idempotent, so the screen can call it on mount and forget about it. */
export function ensureGoalInvite(d: LoadedData, id: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (g.shared.invite) return done(d);
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) =>
      x.id === id ? { ...x, shared: { ...x.shared!, invite: newInviteCode() } } : x,
    ),
  });
}

/** Pause *your* side of a shared goal from `day`. */
export function pauseMySide(d: LoadedData, id: string, day: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (g.shared.mePausedAt) return fail('Your side is already paused.');
  if (!isText(day)) return fail('A date is needed.');
  const pauses = [...(g.pauses ?? []), { from: day }];
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) =>
      x.id === id ? { ...x, pauses, shared: { ...x.shared!, mePausedAt: day } } : x,
    ),
  });
}

/** Start your side again from `day`. The open span is closed, never removed, so
    the history keeps both ends — the same rule a personal goal's resume follows. */
export function resumeMySide(d: LoadedData, id: string, day: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (!g.shared.mePausedAt) return fail('Your side is not paused.');
  if (!isText(day)) return fail('A date is needed.');
  const end = day < g.shared.mePausedAt ? g.shared.mePausedAt : day;
  const pauses = (g.pauses ?? []).map((p, i, all) =>
    i === all.length - 1 && !p.to ? { ...p, to: end } : p,
  );
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => {
      if (x.id !== id) return x;
      const shared: GoalShared = { ...x.shared! };
      delete shared.mePausedAt;
      return { ...x, pauses, shared };
    }),
  });
}

/** Set what *you* mean to put in each month. `null` clears it.

    Only your own figure: the others' are theirs, and a mutation that could set
    them would let one person promise another person's money. Zero is treated as
    "not said", so the key is dropped rather than stored as a figure nothing
    means. */
export function setMyMonthly(d: LoadedData, id: string, amount: number | null): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
    return fail('Enter an amount of zero or more.');
  }
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => {
      if (x.id !== id) return x;
      const shared: GoalShared = { ...x.shared! };
      if (amount === null || amount === 0) delete shared.meMonthly;
      else shared.meMonthly = amount;
      return { ...x, shared };
    }),
  });
}

/** Leave a shared goal from `day`.

    Leaving is not pausing. A pause says "I am still on this, just not now" and is
    reversible; leaving says "I am out", so the goal is the others' to finish and
    your row reads as left. What does *not* happen is the money: every top-up you
    made stays counted, because it went in. There is no mutation that removes it —
    the only way to take money out of a goal is to delete the top-up itself, which
    the top-up list already offers.

    A leaver is not paused as well: leaving clears `mePausedAt` and closes any open
    pause span, or the goal would report someone as both out and resting. */
export function leaveGoal(d: LoadedData, id: string, day: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (g.shared.meLeftAt) return fail('You have already left this goal.');
  if (!isText(day)) return fail('A date is needed.');
  const pauses = (g.pauses ?? []).map((p, i, all) =>
    i === all.length - 1 && !p.to ? { ...p, to: day } : p,
  );
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => {
      if (x.id !== id) return x;
      const shared: GoalShared = { ...x.shared!, meLeftAt: day };
      delete shared.mePausedAt;
      return { ...x, pauses, shared };
    }),
  });
}

/** Come back to a shared goal. Nothing is restored but your place: the monthly
    figure you set is still yours, because leaving never cleared it — a leaver
    simply stops counting towards what the goal asks for. */
export function rejoinGoal(d: LoadedData, id: string): Result {
  const g = (d.goals ?? []).find((x) => x.id === id);
  if (!g) return fail('That goal no longer exists.');
  if (!g.shared) return fail('That goal is not shared.');
  if (!g.shared.meLeftAt) return fail('You are still on this goal.');
  return done({
    ...d,
    goals: (d.goals ?? []).map((x) => {
      if (x.id !== id) return x;
      const shared: GoalShared = { ...x.shared! };
      delete shared.meLeftAt;
      return { ...x, shared };
    }),
  });
}

/* ---------------- planned payments ---------------- */

export interface PlannedInput {
  payee: string;
  amount: number;
  currency: CurrencyCode;
  cat: string;
  next: string;
  freq: string;
  /** `out` (a bill), `in` (income) or `transfer` (between the user's accounts).
      Absent on a plan written before kinds existed: the sign of `amount` then
      says which, exactly as it did. */
  kind?: PlannedKind;
  /** The account the money leaves (`out`), lands in (`in`), or leaves for a
      `transfer`. Optional so a plan can be recorded before an account exists —
      confirming it is what insists on one. */
  accountId?: string;
  toAccountId?: string;
}

export interface PlannedPatch extends Partial<PlannedInput> {}

const FREQS: readonly string[] = PLANNED_FREQS;

/** The date a plan's original amount is dated from — before any change could
    have been made. */
const EARLIEST_DAY = '0000-01-01';

/** A planned payment's fields, checked once for both add and edit.

    The amount may be negative (money out) or positive (money in), but never
    zero: a payment of nothing is not a payment. The date is kept as typed — the
    app never reinterprets "when" — and the frequency must be one of the offered
    ones, so the forecast can reason about it. */
function plannedFields(d: LoadedData, input: PlannedInput): { ok: true; fields: PlannedInput } | { ok: false; error: string } {
  const kind: PlannedKind = input.kind ?? (input.amount < 0 ? 'out' : 'in');
  if (!isText(input.payee)) return { ok: false, error: 'A payee is needed.' };
  // A transfer has no direction of its own, so its amount is a size: negative
  // would say "the reverse transfer", which is the same move the other way.
  if (kind === 'transfer' && (!isNum(input.amount) || input.amount <= 0)) {
    return { ok: false, error: 'Enter an amount greater than zero.' };
  }
  if (!isNum(input.amount) || input.amount === 0) return { ok: false, error: 'Enter an amount.' };
  if (!isKnownCurrency(input.currency)) return { ok: false, error: 'Pick a currency.' };
  // A transfer moves money between the user's own accounts; a category would
  // label money that has not left their hands.
  if (kind !== 'transfer' && !d.categories.some((c) => c.id === input.cat)) {
    return { ok: false, error: 'Pick a category.' };
  }
  if (!isText(input.next)) return { ok: false, error: 'A due date is needed.' };
  if (!FREQS.includes(input.freq)) return { ok: false, error: 'Pick how often it repeats.' };
  if (input.kind && input.kind !== 'out' && input.kind !== 'in' && input.kind !== 'transfer') {
    return { ok: false, error: 'Pick what this payment does.' };
  }
  const account = input.accountId ? d.accounts.find((a) => a.id === input.accountId) : undefined;
  if (input.accountId && !account) return { ok: false, error: 'That account does not exist.' };
  if (kind === 'transfer') {
    const to = input.toAccountId ? d.accounts.find((a) => a.id === input.toAccountId) : undefined;
    if (input.toAccountId && !to) return { ok: false, error: 'That account does not exist.' };
    if (account && to && account.id === to.id) return { ok: false, error: 'Pick two different accounts.' };
  }
  return {
    ok: true,
    fields: {
      payee: input.payee.trim(),
      amount: kind === 'transfer' ? Math.abs(input.amount) : input.amount,
      currency: input.currency,
      cat: kind === 'transfer' ? '' : input.cat,
      next: input.next.trim(),
      freq: input.freq,
      kind,
      ...(input.accountId ? { accountId: input.accountId } : {}),
      ...(kind === 'transfer' && input.toAccountId ? { toAccountId: input.toAccountId } : {}),
    },
  };
}

/** Add a planned payment — money expected to move, out or in, on a date. */
export function addPlanned(d: LoadedData, input: PlannedInput): Result {
  const checked = plannedFields(d, input);
  if (!checked.ok) return fail(checked.error);
  const payment: Planned = { id: newId('p'), ...checked.fields };
  return done({ ...d, planned: [payment, ...d.planned] });
}

/** Change a planned payment. */
export function editPlanned(d: LoadedData, id: string, patch: PlannedPatch, on?: string): Result {
  const before = d.planned.find((p) => p.id === id);
  if (!before) return fail('That planned payment no longer exists.');
  const checked = plannedFields(d, { ...before, ...patch });
  if (!checked.ok) return fail(checked.error);
  // A changed amount starts from the day it was changed. The old figure is
  // written down so the months already owed keep it — rewriting `amount` alone
  // would restate every past occurrence at the new price.
  const changedAmount = checked.fields.amount !== before.amount;
  const amountChanges =
    changedAmount && on
      ? before.amountChanges?.length
        ? [...before.amountChanges, { on, amount: checked.fields.amount }]
        : // The first change also writes down what the figure was *before* it,
          // dated from the beginning: without a baseline, every occurrence older
          // than the change would read at the new amount, which is exactly the
          // history this field exists to protect.
          [{ on: EARLIEST_DAY, amount: before.amount }, { on, amount: checked.fields.amount }]
      : before.amountChanges;
  return done({
    ...d,
    planned: d.planned.map((p) =>
      p.id === id
        ? {
            ...p,
            ...checked.fields,
            ...(amountChanges?.length ? { amountChanges } : {}),
            // A plan that is no longer a transfer keeps no destination, and one
            // that has just become one drops the category it no longer has.
            ...(checked.fields.kind === 'transfer' ? { toAccountId: checked.fields.toAccountId } : { toAccountId: undefined }),
          }
        : p,
    ),
  });
}

/** Remove a planned payment. */
export function deletePlanned(d: LoadedData, id: string): Result {
  if (!d.planned.some((p) => p.id === id)) return fail('That planned payment no longer exists.');
  return done({ ...d, planned: d.planned.filter((p) => p.id !== id) });
}

/** Close one occurrence and move the plan on.

    `next` advances by one period from the occurrence's own date, never from
    today: a rent settled three weeks late still moves the schedule on by a
    month from the 1st, or the plan would drift a little further behind every
    time the user was slow. */
function settlePlan(
  d: LoadedData,
  id: string,
  date: string,
  status: 'confirmed' | 'dismissed' | 'moved',
  amount: number,
  to?: string,
  toAmount?: number,
): Result {
  const p = d.planned.find((x) => x.id === id);
  if (!p) return fail('That planned payment no longer exists.');
  // A one-off is finished by its single settlement: there is no next occurrence
  // to step to, so the plan closes (`unused`) and stops appearing as due.
  const once = p.freq === 'Once';
  const next = to ?? (once ? date : stepPlannedDate(date, p.freq));
  return done({
    ...d,
    planned: d.planned.map((x) =>
      x.id === id
        ? {
            ...x,
            next,
            ...(once ? { unused: true } : {}),
            settled: [
              ...(x.settled ?? []),
              { date, status, amount, ...(to ? { to } : {}), ...(toAmount !== undefined ? { toAmount } : {}) },
            ],
          }
        : x,
    ),
  });
}

/** Record the oldest open occurrence as paid.

    This is the whole point of a plan: the money really moved, so it becomes a
    transaction (or a transfer, for a transfer plan) dated the day it was **due**
    — not the day the user got round to tapping. A cross-currency transfer cannot
    know what arrives until it does, so `arrive` is what the user accepted; it is
    stored as the fact and never re-derived from the market rate. */
export function confirmPlanned(d: LoadedData, id: string, on: string, arrive?: number): Result {
  const p = d.planned.find((x) => x.id === id);
  if (!p) return fail('That planned payment no longer exists.');
  // Paying early is the same act, done sooner: with nothing overdue the page
  // confirms the next occurrence rather than refusing.
  const open = plannedOpen(p, on);
  const nextDue = plannedNextDue(p, on);
  const occ = open[0] ?? { date: nextDue, amount: amountAt(p, nextDue), count: 1 };
  const kind: PlannedKind = p.kind ?? (p.amount < 0 ? 'out' : 'in');

  if (kind === 'transfer') {
    if (!p.accountId) return fail('Pick the account this pays from.');
    if (!p.toAccountId) return fail('Pick the account this pays into.');
    const from = d.accounts.find((a) => a.id === p.accountId);
    const to = d.accounts.find((a) => a.id === p.toAccountId);
    if (!from || !to) return fail('That account does not exist.');
    const cross = from.currency !== to.currency;
    if (cross && (!isNum(arrive) || arrive <= 0)) return fail('Enter what arrives.');
    const posted = addTransfer(d, {
      date: occ.date,
      fromAccountId: from.id,
      toAccountId: to.id,
      fromAmount: Math.abs(occ.amount),
      toAmount: cross ? (arrive as number) : occ.amount,
      note: p.payee,
    });
    if (!posted.ok) return posted;
    return settlePlan(posted.data, id, occ.date, 'confirmed', occ.amount, undefined, cross ? (arrive as number) : undefined);
  }

  if (!p.accountId) return fail(kind === 'out' ? 'Pick the account this pays from.' : 'Pick the account this pays into.');
  const account = d.accounts.find((a) => a.id === p.accountId);
  if (!account) return fail('That account does not exist.');
  // The sign comes from the kind, not from the stored figure: a plan recorded
  // before kinds existed may carry either sign, and an "out" must always leave.
  const magnitude = Math.abs(occ.amount);
  const posted = addTransaction(d, {
    accountId: account.id,
    date: occ.date,
    amount: kind === 'out' ? -magnitude : magnitude,
    cat: p.cat,
    payee: p.payee,
  });
  if (!posted.ok) return posted;
  return settlePlan(posted.data, id, occ.date, 'confirmed', occ.amount);
}

/** Close an occurrence nobody is going to pay.

    `all` closes every overdue occurrence at once — the menu offers it exactly
    when more than one is open, so clearing three forgotten months is one tap
    rather than three. Nothing moves: a dismissed occurrence is a month that did
    not happen, and inventing a transaction for it would put money in the ledger
    that never left the account. */
export function dismissPlanned(d: LoadedData, id: string, on: string, all = false): Result {
  const p = d.planned.find((x) => x.id === id);
  if (!p) return fail('That planned payment no longer exists.');
  const open = plannedOpen(p, on);
  if (!open.length) return fail('Nothing is overdue on this plan.');
  if (!all) return settlePlan(d, id, open[0].date, 'dismissed', open[0].amount);
  // Every open date closes, and the plan resumes at the first one that is not
  // overdue — otherwise dismissing the backlog would leave `next` in the past.
  const after = plannedNextDue(p, on);
  return done({
    ...d,
    planned: d.planned.map((x) =>
      x.id === id
        ? {
            ...x,
            next: after,
            settled: [
              ...(x.settled ?? []),
              ...open.map((o) => ({ date: o.date, status: 'dismissed' as const, amount: o.amount })),
            ],
          }
        : x,
    ),
  });
}

/** Move the oldest open occurrence to the next date the plan already falls on.

    Not a date picker: the choice the user is making is "this one belongs with
    next month's", and sending it anywhere else would leave a gap in the
    schedule. The occurrence keeps its own amount, so a month postponed across an
    amount change still carries the figure it was due at. */
export function postponePlanned(d: LoadedData, id: string, on: string): Result {
  const p = d.planned.find((x) => x.id === id);
  if (!p) return fail('That planned payment no longer exists.');
  const open = plannedOpen(p, on);
  const occ = open[0] ?? { date: p.next, amount: amountAt(p, p.next), count: 1 };
  return settlePlan(d, id, occ.date, 'moved', occ.amount, stepPlannedDate(occ.date, p.freq));
}

/* ---------------- invoices ---------------- */

export interface InvoiceInput {
  payee: string;
  amount: number;
  currency: CurrencyCode;
  direction?: InvoiceDirection;
  due: string;
  note: string;
  details?: InvoiceDetails;
}

export interface InvoicePatch extends Partial<InvoiceInput> {}

/** An invoice's fields, checked once for both add and edit.

    The amount must be positive in both directions: it is the size of the debt,
    and `direction` says which way it runs — `'in'` is money owed to you, `'out'`
    is money you owe someone else. A negative amount is refused rather than read
    as "out", because one sign convention plus one direction field is unambiguous,
    while two ways of saying the same thing can disagree. Zero is refused because
    a debt of nothing is not a debt. The due date is kept as typed; the app never
    reinterprets "when". */
function invoiceFields(input: InvoiceInput): { ok: true; fields: InvoiceInput } | { ok: false; error: string } {
  if (!isText(input.payee)) return { ok: false, error: 'A name is needed.' };
  if (!isNum(input.amount) || input.amount <= 0) return { ok: false, error: 'Enter an amount greater than zero.' };
  if (!isKnownCurrency(input.currency)) return { ok: false, error: 'Pick a currency.' };
  if (input.direction !== undefined && input.direction !== 'in' && input.direction !== 'out') {
    return { ok: false, error: 'Pick whether you receive or pay.' };
  }
  if (!isText(input.due)) return { ok: false, error: 'A due date is needed.' };
  return {
    ok: true,
    fields: {
      payee: input.payee.trim(),
      amount: input.amount,
      currency: input.currency,
      // `'in'` is the default, so it is stored as no direction at all — one shape
      // for "money owed to you" whether it was chosen or defaulted.
      ...(input.direction === 'out' ? { direction: 'out' as const } : {}),
      due: input.due.trim(),
      note: typeof input.note === 'string' ? input.note.trim() : '',
      // Always present, even as `undefined`: an edit that clears the last detail
      // must overwrite the stored block, and a spread merge only clears a key the
      // patch actually carries. A simple invoice keeps this `undefined`, which the
      // store writes as no key at all.
      details: cleanInvoiceDetails(input.details),
    },
  };
}

/** Record money someone owes you. */
export function addInvoice(d: LoadedData, input: InvoiceInput): Result {
  const checked = invoiceFields(input);
  if (!checked.ok) return fail(checked.error);
  const invoice: Invoice = { id: newId('inv'), ...checked.fields };
  return done({ ...d, invoices: [invoice, ...d.invoices] });
}

/** Change an invoice. An edit does not settle it: `paid` is untouched, so
    correcting a name or an amount cannot accidentally mark it paid. */
export function editInvoice(d: LoadedData, id: string, patch: InvoicePatch): Result {
  const before = d.invoices.find((i) => i.id === id);
  if (!before) return fail('That invoice no longer exists.');
  const checked = invoiceFields({ ...before, ...patch });
  if (!checked.ok) return fail(checked.error);
  return done({
    ...d,
    invoices: d.invoices.map((i) => (i.id === id ? applyInvoiceFields(i, checked.fields) : i)),
  });
}

/** Apply checked fields to a stored invoice, **dropping** `direction` when the
    result is incoming.

    The merge cannot be a plain spread. `invoiceFields` omits `direction` for
    `'in'` — that is what keeps an incoming invoice's stored form unchanged — so
    `{ ...before, ...fields }` would leave a stale `'out'` in place and the
    toggle could never be switched back to incoming. The key has to be deleted,
    not overwritten, the same way `applyExcluded` clears `excluded`. */
function applyInvoiceFields(before: Invoice, fields: InvoiceInput): Invoice {
  const next: Invoice = { ...before, ...fields };
  if (fields.direction !== 'out') delete next.direction;
  return next;
}

/** Mark an invoice paid, or clear the mark to put it back to owed.

    `date` is the day it was settled. Passing nothing clears it, which is how a
    mis-tap is undone — the alternative, a separate "unmark" that guesses the
    date, would store a settlement day the user never chose. */
export function settleInvoice(d: LoadedData, id: string, date?: string): Result {
  const before = d.invoices.find((i) => i.id === id);
  if (!before) return fail('That invoice no longer exists.');
  if (date !== undefined && !isText(date)) return fail('Pick a date for this entry.');
  return done({
    ...d,
    invoices: d.invoices.map((i) => {
      if (i.id !== id) return i;
      if (date === undefined) {
        const { paid, ...rest } = i;
        return rest;
      }
      return { ...i, paid: date.trim() };
    }),
  });
}

/** Remove an invoice. */
export function deleteInvoice(d: LoadedData, id: string): Result {
  if (!d.invoices.some((i) => i.id === id)) return fail('That invoice no longer exists.');
  return done({ ...d, invoices: d.invoices.filter((i) => i.id !== id) });
}

/* ---------------- savings goals ---------------- */

/** The people on a shared goal, as an editor hands them in. `id` is carried back
    for a person who already exists, so their top-ups keep pointing at them; a
    new person gets one here. A blank row is not a person and is dropped, which is
    how "remove everyone" becomes a personal goal again. */
export interface GoalSharedInput {
  meMonthly?: number;
  /** Your own pause day. Carried through an edit so correcting a figure cannot
      quietly resume your side. */
  mePausedAt?: string;
  /** Your own leaving day. Carried through an edit for the same reason. */
  meLeftAt?: string;
  /** The invite code, when one already exists. Absent on a goal shared before
      links existed — `sharedFields` makes one rather than leaving it unreachable. */
  invite?: string;
  people: { id?: string; name: string; monthly?: number; pausedAt?: string; leftAt?: string }[];
}

export interface GoalInput {
  name: string;
  emoji: string;
  target: number;
  currency: CurrencyCode;
  due: string;
  note?: string;
  /** Absent or empty means a personal goal. An existing `Goal`'s own `shared`
      is accepted too, so an edit can spread the record it is correcting. */
  shared?: GoalSharedInput | GoalShared;
  /** ISO date the goal was created. Passed in by the caller, never read from the
      clock here — the mutation layer stays free of the current time so a test can
      pin it. Defaults to the due date's year when absent is not offered: the
      caller always has "today". */
  created: string;
  /** Present on a debt. Absent on a savings goal, which is every goal that is
      not a debt. */
  debt?: DebtTerms;
}

export interface GoalPatch extends Partial<Omit<GoalInput, 'created'>> {}

export interface DebtPaymentInput {
  debtId: string;
  /** The account the money left. It must be in the debt's currency: a payment is
      a real movement, and paying a GBP debt from a EUR account would need a rate
      nobody entered. */
  accountId: string;
  date: string;
  /** A positive amount. The transaction it books is negative. */
  amount: number;
}

/** Record a payment against a debt.

    The payment *is* the transaction: it is booked as an expense in the account
    it came from, carrying `debtId`, and the debt's balance comes down because
    the ledger says it did. One record, so the account and the debt cannot
    disagree — and deleting the entry in the account puts the debt's balance back.

    It is refused when it would pay more than is owed: the extra would vanish
    (a debt cannot go negative) and the account would still be short of it, so
    the figure is wrong and the app says so rather than swallowing the
    difference. */
export function recordDebtPayment(d: LoadedData, input: DebtPaymentInput): Result {
  const goal = d.goals.find((g) => g.id === input.debtId);
  if (!goal) return fail('That debt no longer exists.');
  if (!goal.debt) return fail('That goal is not a debt.');
  if (goal.pausedAt !== undefined) {
    return fail('This debt is paused. Resume it before recording a payment.');
  }
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  if (account.currency !== goal.currency) {
    return fail(`Pay this debt from a ${goal.currency} account.`);
  }
  if (!isNum(input.amount) || input.amount <= 0) {
    return fail('Enter a payment greater than zero.');
  }
  if (!isText(input.date)) return fail('Pick a date for this payment.');
  // The balance only counts payments from the day the debt was entered, so an
  // earlier date would move the cash and leave the debt untouched.
  if (input.date < goal.created) return fail('Pick a date on or after the debt started.');
  const owed = debtFigures(goal, debtPayments(d.transactions, goal.id), input.date).owed;
  if (input.amount > owed + 0.005) return fail('That is more than this debt owes.');

  return addTransaction(d, {
    accountId: account.id,
    date: input.date,
    amount: -input.amount,
    // A payment has no budget category of its own, so it books as an
    // uncategorised expense named after the debt. The debt is the label.
    cat: '',
    payee: goal.name,
    debtId: goal.id,
  });
}

/** A goal's fields, checked once for both add and edit.

    A target of zero or less is refused: a goal to save nothing is not a goal.
    The name is required so a row can say what it is. The currency must be one the
    app knows, or its amount could never be shown. The due date is kept as typed;
    the app never reinterprets "when". */
/** A shared goal's people, cleaned once for both add and edit.

    A name is what a row is labelled with, so a person with no name is dropped
    rather than kept as a row nothing can say. Two people of the same name on one
    goal are refused — a shared goal shows whose top-up is whose, and two "Ada"s
    would make that unreadable. A monthly amount of zero is "not said", so the key
    is dropped instead of stored as a figure of nothing. */
function sharedFields(
  input: GoalSharedInput | GoalShared | undefined,
): { ok: true; shared?: GoalShared } | { ok: false; error: string } {
  if (!input) return { ok: true };
  const people: GoalPerson[] = [];
  for (const raw of input.people) {
    const name = (raw.name ?? '').trim();
    if (!name) continue;
    if (people.some((p) => sameName(p.name, name))) {
      return { ok: false, error: `${name} is already on this goal.` };
    }
    const person: GoalPerson = { id: raw.id ?? newId('person'), name };
    if (isNum(raw.monthly) && raw.monthly > 0) person.monthly = raw.monthly;
    if (raw.pausedAt) person.pausedAt = raw.pausedAt;
    if (raw.leftAt) person.leftAt = raw.leftAt;
    people.push(person);
  }
  // An invite code makes a goal shared on its own: a goal can be shared before
  // anyone has joined, and that state has to survive an edit or the link dies.
  const invite = isInviteCode(input.invite ?? '') ? (input.invite ?? '').toUpperCase() : undefined;
  if (people.length === 0 && !invite) return { ok: true };
  const shared: GoalShared = { people, invite: invite ?? newInviteCode() };
  if (isNum(input.meMonthly) && input.meMonthly > 0) shared.meMonthly = input.meMonthly;
  if (input.mePausedAt) shared.mePausedAt = input.mePausedAt;
  if (input.meLeftAt) shared.meLeftAt = input.meLeftAt;
  return { ok: true, shared };
}

/** A goal's fields after cleaning: `note` is always a string and `shared` is the
    stored shape, so the two callers can build a `Goal` without re-cleaning. */
type CleanGoalFields = Omit<GoalInput, 'shared' | 'note'> & { note: string; shared?: GoalShared };

/** A debt's terms, checked once for both add and edit.

    A rate is a percentage, so it may be zero (a debt that gains no interest is
    a real thing the form offers) but not negative, and not above 1000 — a typo
    of an extra digit is a wrong answer, not a rich debtor. The period is a day
    count: zero means "never", and anything past a year is not a schedule anyone
    means. The planned payment may be zero, because a debt entered with no plan
    still tracks its balance; the frequency must be one the app knows, or the
    schedule has no dates. */
function debtFields(terms: DebtTerms): { ok: true; terms: DebtTerms } | { ok: false; error: string } {
  if (!isNum(terms.rate) || terms.rate < 0 || terms.rate > 1000) {
    return { ok: false, error: 'Enter a rate between 0 and 1000.' };
  }
  if (!RATE_TYPES.includes(terms.rateType)) return { ok: false, error: 'Pick a rate type.' };
  if (!isNum(terms.everyDays) || terms.everyDays < 0 || terms.everyDays > 366) {
    return { ok: false, error: 'Interest is added every 1 to 366 days.' };
  }
  if (!isNum(terms.payment) || terms.payment < 0) {
    return { ok: false, error: 'Enter a payment of zero or more.' };
  }
  if (!(DEBT_FREQUENCIES as readonly string[]).includes(terms.frequency)) {
    return { ok: false, error: 'Pick how often you pay.' };
  }
  return {
    ok: true,
    terms: {
      rate: terms.rate,
      rateType: terms.rateType,
      everyDays: Math.round(terms.everyDays),
      payment: terms.payment,
      frequency: terms.frequency,
    },
  };
}

/** A strict YYYY-MM-DD calendar date: the regex alone accepts 2026-02-31. */
function isRealYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function goalFields(input: GoalInput): { ok: true; fields: CleanGoalFields } | { ok: false; error: string } {
  if (!isText(input.name)) return { ok: false, error: 'Give the goal a name.' };
  if (!isNum(input.target) || input.target <= 0) {
    return { ok: false, error: 'Enter a target greater than zero.' };
  }
  if (!isKnownCurrency(input.currency)) return { ok: false, error: 'Pick a currency.' };
  if (!isText(input.due) || !isRealYmd(input.due.trim())) {
    return { ok: false, error: 'Pick a real target date.' };
  }
  if (!isText(input.created) || !isRealYmd(input.created.trim())) {
    return { ok: false, error: 'A start date is needed.' };
  }
  // A goal or debt cannot be due before it began: the wheel already bounds new
  // picks, and this is the same guard at the trust boundary. An overdue date
  // after `created` stays valid, so editing an old goal is not blocked.
  if (input.due.trim() < input.created.trim()) {
    return { ok: false, error: 'Pick a target date on or after the start date.' };
  }
  const shared = sharedFields(input.shared);
  if (!shared.ok) return shared;
  const debt = input.debt ? debtFields(input.debt) : undefined;
  if (debt && !debt.ok) return debt;
  return {
    ok: true,
    fields: {
      shared: shared.shared,
      ...(debt && debt.ok ? { debt: debt.terms } : {}),
      name: input.name.trim(),
      emoji: input.emoji && input.emoji.length > 0 ? input.emoji : '🎯',
      target: input.target,
      currency: input.currency,
      due: input.due.trim(),
      note: typeof input.note === 'string' ? input.note.trim() : '',
      created: input.created.trim(),
    },
  };
}

/** Add a savings goal. */
export function addGoal(d: LoadedData, input: GoalInput): Result {
  const checked = goalFields(input);
  if (!checked.ok) return fail(checked.error);
  const goal: Goal = {
    id: newId('goal'),
    name: checked.fields.name,
    emoji: checked.fields.emoji,
    target: checked.fields.target,
    currency: checked.fields.currency,
    due: checked.fields.due,
    created: checked.fields.created,
    ...(checked.fields.note ? { note: checked.fields.note } : {}),
    ...(checked.fields.shared ? { shared: checked.fields.shared } : {}),
    ...(checked.fields.debt ? { debt: checked.fields.debt } : {}),
  };
  return done({ ...d, goals: [goal, ...d.goals] });
}

/** Change a goal. `created` is left alone: correcting a name or a target must not
    move the day the goal began, which the missed-month reminder reads. */
export function editGoal(d: LoadedData, id: string, patch: GoalPatch): Result {
  const before = d.goals.find((g) => g.id === id);
  if (!before) return fail('That goal no longer exists.');
  const checked = goalFields({ ...before, ...patch });
  if (!checked.ok) return fail(checked.error);
  const next: Goal = {
    id: before.id,
    name: checked.fields.name,
    emoji: checked.fields.emoji,
    target: checked.fields.target,
    currency: checked.fields.currency,
    due: checked.fields.due,
    created: before.created,
  };
  // A cleared note must be *removed*, not left as an empty string, so "no note"
  // is one shape whichever way it was reached.
  if (checked.fields.note) next.note = checked.fields.note;
  // An edit corrects a figure; it must not un-pause a goal or drop its history.
  if (before.pauses !== undefined && before.pauses.length > 0) next.pauses = before.pauses;
  if (before.pausedAt !== undefined) next.pausedAt = before.pausedAt;
  // A debt's terms are corrected, not invented: a patch that carries no debt
  // leaves the terms as they were, so editing a name cannot turn a debt into a
  // savings goal.
  if (checked.fields.debt) next.debt = checked.fields.debt;
  else if (before.debt) next.debt = before.debt;
  if (checked.fields.shared) {
    next.shared = checked.fields.shared;
    // A goal paused as a personal goal keeps *your* pause when it becomes shared:
    // the day moves to the person, and the goal's own flag is dropped, because a
    // shared goal is never paused as a whole.
    if (next.pausedAt !== undefined && next.shared.mePausedAt === undefined) {
      next.shared.mePausedAt = next.pausedAt;
      delete next.pausedAt;
    }
  }
  return done({ ...d, goals: d.goals.map((g) => (g.id === id ? next : g)) });
}

/** Remove a goal, taking its top-ups with it. A contribution with no goal has no
    currency to be shown in, so half a goal would be a figure of no currency —
    the same rule a transfer's legs follow. */
export function deleteGoal(d: LoadedData, id: string): Result {
  if (!d.goals.some((g) => g.id === id)) return fail('That goal no longer exists.');
  return done({
    ...d,
    goals: d.goals.filter((g) => g.id !== id),
    goalContributions: d.goalContributions.filter((c) => c.goalId !== id),
  });
}

export interface GoalContributionInput {
  goalId: string;
  amount: number;
  date: string;
  /** Whose money it is: a person on a shared goal, absent for your own. */
  by?: string;
}

/** Add a top-up to a goal. The amount must be positive: a contribution is money
    put *in*, and taking money out is a different action the feature does not
    offer — a negative amount here would quietly reduce a goal with no record
    that it was a withdrawal. */
export function addGoalContribution(d: LoadedData, input: GoalContributionInput): Result {
  const goal = d.goals.find((g) => g.id === input.goalId);
  if (!goal) return fail('That goal no longer exists.');
  if (!isNum(input.amount) || input.amount <= 0) {
    return fail('Enter an amount greater than zero.');
  }
  if (!isText(input.date)) return fail('Pick a date for this top-up.');
  // A `by` that is not on the goal would attribute money to nobody, and the
  // slice would vanish from the split while still counting in the total.
  if (input.by !== undefined && !goal.shared?.people.some((p) => p.id === input.by)) {
    return fail('That person is not on this goal.');
  }
  const contribution: GoalContribution = {
    id: newId('gc'),
    goalId: input.goalId,
    amount: input.amount,
    date: input.date.trim(),
  };
  if (input.by) contribution.by = input.by;
  return done({ ...d, goalContributions: [...d.goalContributions, contribution] });
}

export interface GoalWithdrawalInput {
  goalId: string;
  amount: number;
  date: string;
}

/** Take money back out of a goal.

    A withdrawal is written as a contribution with a negative amount rather than
    a second list: a goal's saved total is the sum of its contributions, so one
    list and one sum cannot drift apart, and the ledger draws money in and money
    out on the same rail. It is always your own money — there is no `by`, because
    taking someone else's side out of a shared goal is not a thing one person can
    do on their own. */
export function withdrawFromGoal(d: LoadedData, input: GoalWithdrawalInput): Result {
  const goal = d.goals.find((g) => g.id === input.goalId);
  if (!goal) return fail('That goal no longer exists.');
  if (!isNum(input.amount) || input.amount <= 0) return fail('Enter an amount greater than zero.');
  if (!isText(input.date)) return fail('Pick a date for this withdrawal.');
  const saved = d.goalContributions
    .filter((c) => c.goalId === input.goalId && !c.by)
    .reduce((sum, c) => sum + c.amount, 0);
  if (input.amount > saved) {
    return fail(`You have ${saved.toFixed(2)} of your own in this goal, so that much cannot come out.`);
  }
  const contribution: GoalContribution = {
    id: newId('gc'),
    goalId: input.goalId,
    amount: -input.amount,
    date: input.date.trim(),
  };
  return done({ ...d, goalContributions: [...d.goalContributions, contribution] });
}

/** Remove a top-up. A goal's saved total is the sum of these, so removing one
    takes that amount back out of the goal — exactly the figure it added. */
export function deleteGoalContribution(d: LoadedData, id: string): Result {
  if (!d.goalContributions.some((c) => c.id === id)) {
    return fail('That top-up no longer exists.');
  }
  return done({ ...d, goalContributions: d.goalContributions.filter((c) => c.id !== id) });
}

/* ------------------------------------------------------------- maturity ----- */

/** The holding and its account, or the reason there is nothing to mature. A
    maturity is only meaningful on a fixed-term holding that has not been closed
    — a share has no date to reach. */
/** Interest the automatic poster has already credited to cash for this term.
    It is the sum of the term's own `auto` entries, which are keyed
    `${holdingId}:${date}`. A term with posting off has none. */
function postedInterest(d: LoadedData, holdingId: string): number {
  return d.transactions
    .filter((t) => t.auto && t.auto.startsWith(`${holdingId}:`))
    .reduce((sum, t) => sum + t.amount, 0);
}

function termFor(d: LoadedData, id: string): { holding: Holding; account: Account } | string {
  const holding = d.holdings.find((h) => h.id === id);
  if (!holding) return 'That investment no longer exists.';
  if (!holding.term) return 'That investment is not a fixed term, so it has no maturity.';
  if (hasMatured(holding.term)) return 'That term has already been closed.';
  const account = d.accounts.find((a) => a.id === holding.accountId);
  if (!account) return 'That investment is not in an account.';
  return { holding, account };
}

/** Redeem a matured fixed term: the money goes back to its account.

    The principal returns as the user's own cash — it was never income — and only
    the interest is booked as an income entry, because that is the only new money
    the term produced. Booking the whole face value as income would report a
    £10,450 gain on a £10,000 deposit.

    The account balance takes the **face value**, not the principal: the interest
    is real cash too, and the income entry is the record of it, not a second
    movement. The holding is marked redeemed rather than deleted, so its history
    stays readable and it cannot be redeemed twice. */
export function redeemTerm(d: LoadedData, id: string, date: string): Result {
  const found = termFor(d, id);
  if (typeof found === 'string') return fail(found);
  if (!isText(date)) return fail('Pick the date the money came back.');
  const { holding, account } = found;
  const term = holding.term!;
  // The mutation is clock-free, so the caller's date is the fact — and it must
  // not be before maturity. Redeeming early would credit interest the term has
  // not earned yet, as if the bank had paid it out.
  if (!termIsDue(term, date.trim())) return fail('That term has not matured yet.');
  const split = redeemSplit(term, postedInterest(d, holding.id));

  // The interest is income, and it is filed under the same category the app uses
  // for interest so a report shows it there rather than as an uncategorised gain.
  const interestCat = d.categories.find((c) => !c.deleted && /^interest$/i.test(c.name.trim()))?.id
    ?? d.categories.find((c) => !c.deleted)?.id
    ?? 'uncategorised';

  // The principal is the user's own money coming back, so it is not income —
  // but it *is* a movement, and a balance that jumps £10,000 with nothing in
  // the ledger explaining it reads as a bug. It is booked as an internal
  // entry: shown in the account's list, excluded from every income and
  // spending figure. The interest above is the only part that is new money.
  const principalCat = d.categories.find((c) => !c.deleted && /^investments?$/i.test(c.name.trim()))?.id
    ?? '';

  // The payee leads with what happened, not with the term's name: a row's label
  // is one truncated line, and "91 day Fixed deposit — cashed out" cuts at
  // "…deposit", which left the principal and the interest rows reading alike.
  const entries: Transaction[] = [];
  if (split.principal !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: date.trim(),
      amount: split.principal,
      cat: principalCat,
      payee: `Cashed out — ${holding.name}`,
      auto: `maturity:${holding.id}:principal`,
      internal: true,
    });
  }
  if (split.interest !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: date.trim(),
      amount: split.interest,
      cat: interestCat,
      payee: `Interest · ${holding.name}`,
      auto: `maturity:${holding.id}`,
    });
  }

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, split.total, a.currency) } : a,
    ),
    transactions: [...entries, ...d.transactions],
    holdings: d.holdings.map((h) =>
      h.id === id ? { ...h, term: { ...term, redeemed: date.trim() } } : h,
    ),
  });
}

/** Take a term's money back before it matures.

    The mirror of `redeemTerm`, and deliberately a separate mutation: a matured
    term pays its whole face value, while breaking one early pays only what it has
    earned so far, less whatever penalty the product charges for leaving. The
    penalty is a percentage **of the deposit**, taken off the money that comes
    back — a fee on the capital, which can be larger than the interest the term
    earned, so an early exit can return less than went in. See `withdrawSplit`.

    The account takes the deposit plus the interest, less the charge; the interest
    is booked as income, because that is the only new money. The term is marked
    redeemed, so it stops counting as a position and cannot be withdrawn twice,
    and it carries the penalty it paid so its own record can say what happened. */
export function withdrawTerm(d: LoadedData, id: string, date: string, penalty: number | Penalty = 0): Result {
  const found = termFor(d, id);
  if (typeof found === 'string') return fail(found);
  if (!isText(date)) return fail('Pick the date the money came back.');
  const { holding, account } = found;
  const term = holding.term!;
  const day = date.trim();
  // Before maturity by definition — a matured term is cashed out, and that is
  // the one path that pays the whole face value.
  if (termIsDue(term, day)) return fail('That term has matured — cash it out instead.');
  const elapsed = daysBetween(term.start, day);
  if (elapsed === undefined || elapsed < 0) {
    return fail('Pick a date on or after the term started.');
  }
  const charge = typeof penalty === 'number' ? { base: 'deposit' as const, value: penalty } : penalty;
  if (!isNum(charge.value) || charge.value < 0) {
    return fail(charge.base === 'amount' ? 'Enter the penalty as an amount.' : 'Enter the penalty as a percentage between 0 and 100.');
  }
  if (charge.base !== 'amount' && charge.value > 100) {
    return fail('Enter the penalty as a percentage between 0 and 100.');
  }
  const paid = postedInterest(d, holding.id);
  const split = withdrawSplit(term, day, charge, paid);

  const catFor = (re: RegExp) => d.categories.find((c) => !c.deleted && re.test(c.name.trim()))?.id;
  const interestCat = catFor(/^interest$/i) ?? d.categories.find((c) => !c.deleted)?.id ?? 'uncategorised';
  // A penalty is a charge, not a smaller gain: it gets its own entry under the
  // fees category, so the ledger shows the interest earned and the charge paid
  // rather than one netted figure that hides both.
  const penaltyCat = catFor(/^investment fees?$/i) ?? catFor(/\bfees?\b/i) ?? interestCat;

  // The principal comes back as the user's own cash, so it is an internal
  // movement like the maturity one: in the ledger, out of the totals.
  const principalCat = catFor(/^investments?$/i) ?? '';

  const entries: Transaction[] = [];
  if (split.principal !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: day,
      amount: split.principal,
      cat: principalCat,
      payee: `Withdrawn — ${holding.name}`,
      auto: `withdrawal:${holding.id}:principal`,
      internal: true,
    });
  }
  if (split.held !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: day,
      amount: split.held,
      cat: interestCat,
      payee: `Interest · ${holding.name}`,
      auto: `withdrawal:${holding.id}`,
    });
  }
  if (split.penalty !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: day,
      amount: -split.penalty,
      cat: penaltyCat,
      payee: `Penalty · ${holding.name}`,
      auto: `withdrawal:${holding.id}:penalty`,
    });
  }
  // Interest already paid that the term had not earned by this day — an upfront
  // (discounted) deposit — goes back as its own charge, so the ledger shows what
  // was earned, what leaving cost, and what the bank recovered, never one netted
  // figure that hides all three.
  if (split.clawback !== 0) {
    entries.push({
      id: newId('t'),
      accountId: account.id,
      date: day,
      amount: -split.clawback,
      cat: penaltyCat,
      payee: `Interest taken back · ${holding.name}`,
      auto: `withdrawal:${holding.id}:clawback`,
    });
  }

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, split.total, a.currency) } : a,
    ),
    transactions: [...entries, ...d.transactions],
    holdings: d.holdings.map((h) =>
      h.id === id
        ? {
            ...h,
            term: {
              ...term,
              redeemed: day,
              penalty: split.penalty,
              paid,
              ...(split.clawback !== 0 ? { clawback: split.clawback } : {}),
            },
          }
        : h,
    ),
  });
}

/** Roll a matured term into a new one.

    `basis` decides whether the interest compounds into the new principal or is
    paid out to the account first. Either way the old term is closed and a new
    holding is created carrying the proceeds, so the position does not silently
    vanish from the portfolio on the day it matures.

    The new holding is a fresh record with its own id: a rolled-over term is a
    new contract, and keeping one record would lose the old term's dates and
    rate. The old term stores `rolledInto` so the two read as one story. */
export function rolloverTermInto(
  d: LoadedData,
  id: string,
  date: string,
  basis: RolloverBasis,
  opts: RolloverOptions = {},
): Result {
  const found = termFor(d, id);
  if (typeof found === 'string') return fail(found);
  if (!isText(date)) return fail('Pick the date of the rollover.');
  if (basis !== 'principal' && basis !== 'principal+interest' && basis !== 'interest') {
    return fail('Choose what to roll over.');
  }
  const { holding, account } = found;
  const term = holding.term!;
  if (!termIsDue(term, date.trim())) return fail('That term has not matured yet.');
  // A rollover is a thing that has happened, so it cannot be dated ahead of the
  // day the user is recording it. `asOf` is the store's day rather than the wall
  // clock, so this stays testable and a screen and its tests agree.
  if (opts.asOf !== undefined && date.trim() > opts.asOf) {
    return fail('That day is in the future — pick the day the money rolled over.');
  }
  if (opts.days !== undefined && (!isNum(opts.days) || opts.days <= 0)) {
    return fail('Enter how long the new term should run, in days.');
  }
  if (opts.rate !== undefined && (!isNum(opts.rate) || opts.rate < 0)) {
    return fail('Enter a rate of zero or more, or leave it blank to keep the old one.');
  }
  const roll = rolloverTerm(term, basis, date.trim(), postedInterest(d, holding.id), opts.days);
  if (roll.principal <= 0) {
    // Rolling only the interest has nothing to carry when the term earned none —
    // a term that broke even or lost money. Said plainly rather than as a bare
    // "nothing left", because the principal is still there; it is the gain that
    // is not.
    return fail(
      basis === 'interest' && roll.interest <= 0
        ? 'This term earned no interest to roll over. Roll the principal instead.'
        : 'There is nothing left to roll over.',
    );
  }

  const interestCat = d.categories.find((c) => !c.deleted && /^interest$/i.test(c.name.trim()))?.id
    ?? d.categories.find((c) => !c.deleted)?.id
    ?? 'uncategorised';

  // The rate carries over unless the user renews at a different one. The new
  // term is a fresh record, so a new rate is written there alone — the old
  // term keeps the rate it earned at, and nothing about its history moves.
  // `opts.rate` is the user's own figure; when they leave it blank the old rate
  // stands, which is the common case (the bank renewed the same product).
  const carriedRate = opts.rate ?? termRate(term) ?? 0;
  const nextRate = opts.rate ?? term.rate;
  // The successor is named by its own length, not the old term's name. A
  // renewal that changes the duration is a different product, and copying
  // "Maturing Fixed Deposit" forward left two indistinguishable rows in the
  // invest list.
  const nextDays = termLengthDays({ principal: 0, faceValue: 0, start: roll.start, maturity: roll.maturity }) ?? 0;
  const next: Holding = {
    ...holding,
    id: newId('h'),
    name: nextDays > 0 ? termDaysName(holding.type, nextDays) : holding.name,
    term: {
      principal: roll.principal,
      faceValue: faceValueFromRate(roll.principal, carriedRate, roll.start, roll.maturity),
      start: roll.start,
      maturity: roll.maturity,
      // The backlink, so the term the user now holds can say where it came
      // from. `rolledInto` on the old term points forward; without this the
      // successor had no idea it was a renewal.
      rolledFrom: holding.id,
      ...(nextRate !== undefined ? { rate: nextRate } : {}),
      ...(term.rateType !== undefined ? { rateType: term.rateType } : {}),
    },
  };

  const payout = roll.payout > 0
    ? [{
        id: newId('t'),
        accountId: account.id,
        date: date.trim(),
        amount: roll.payout,
        cat: interestCat,
        payee: `Interest · ${holding.name}`,
        auto: `rollover:${holding.id}`,
      } satisfies Transaction]
    : [];

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, roll.payout, a.currency) } : a,
    ),
    transactions: [...payout, ...d.transactions],
    holdings: [
      ...d.holdings.map((h) =>
        h.id === id ? { ...h, term: { ...term, rolledInto: next.id } } : h,
      ),
      next,
    ],
  });
}
