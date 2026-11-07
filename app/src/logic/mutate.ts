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
  Account, AccountType, Budget, Category, Holding, HoldingKind, Instrument,
  Planned, Transaction, Wallet,
} from '../types.ts';
import type { CurrencyCode } from '../types.ts';
import { isKnownCurrency } from '../data/currencies.ts';
import { fromMinor, toMinor } from './money.ts';
import type { LoadedData } from './store.ts';

/** The result of a mutation: the new dataset, or the reason nothing changed. */
export type Result =
  | { ok: true; data: LoadedData }
  | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });
const done = (data: LoadedData): Result => ({ ok: true, data });

/** A fresh id. Prefixed by kind so a stray id in a log says what it names. */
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
}

/** Book a transaction against an account and move that account's balance. */
export function addTransaction(d: LoadedData, input: TransactionInput): Result {
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  if (!isNum(input.amount) || input.amount === 0) return fail('Enter an amount.');
  if (!isText(input.date)) return fail('A date is needed.');

  const tx: Transaction = {
    id: newId('t'),
    accountId: input.accountId,
    date: input.date,
    amount: input.amount,
    cat: input.cat,
    payee: isText(input.payee) ? input.payee.trim() : 'Transaction',
  };

  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === account.id ? { ...a, balance: adjust(a.balance, input.amount, a.currency) } : a,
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

  if (patch.amount !== undefined && (!isNum(patch.amount) || patch.amount === 0)) {
    return fail('Enter an amount.');
  }

  const after: Transaction = {
    ...before,
    accountId: targetId,
    date: patch.date ?? before.date,
    amount: patch.amount ?? before.amount,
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

/* ---------------- wallets ---------------- */

export interface WalletInput {
  name: string;
  emoji: string;
  tint: string;
  note?: string;
  investment?: boolean;
}

export function addWallet(d: LoadedData, input: WalletInput): Result {
  if (!isText(input.name)) return fail('Give the wallet a name.');
  const wallet: Wallet = {
    id: newId('w'),
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '💼',
    tint: isText(input.tint) ? input.tint : '#2f6bff',
    note: input.note?.trim() ?? '',
  };
  if (input.investment) wallet.investment = true;
  return done({ ...d, wallets: [...d.wallets, wallet] });
}

export function updateWallet(d: LoadedData, id: string, patch: Partial<WalletInput>): Result {
  if (!d.wallets.some((w) => w.id === id)) return fail('That wallet no longer exists.');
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
}

export function addAccount(d: LoadedData, input: AccountInput): Result {
  if (!d.wallets.some((w) => w.id === input.walletId)) return fail('That wallet does not exist.');
  if (!isText(input.name)) return fail('Give the account a name.');
  if (!isKnownCurrency(input.currency)) return fail('That currency is not one the app knows.');
  const account: Account = {
    id: newId('a'),
    walletId: input.walletId,
    name: input.name.trim(),
    emoji: isText(input.emoji) ? input.emoji : '🏦',
    type: input.type,
    currency: input.currency,
    balance: isNum(input.balance) ? input.balance : 0,
  };
  return done({ ...d, accounts: [...d.accounts, account] });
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
}

export function updateAccount(d: LoadedData, id: string, patch: AccountPatch): Result {
  const account = d.accounts.find((a) => a.id === id);
  if (!account) return fail('That account no longer exists.');
  if (patch.walletId !== undefined && !d.wallets.some((w) => w.id === patch.walletId)) {
    return fail('That wallet does not exist.');
  }
  if (patch.balance !== undefined && !isNum(patch.balance)) return fail('That balance is not a number.');
  return done({
    ...d,
    accounts: d.accounts.map((a) =>
      a.id === id
        ? {
            ...a,
            walletId: patch.walletId ?? a.walletId,
            name: patch.name !== undefined ? patch.name.trim() || a.name : a.name,
            emoji: patch.emoji !== undefined && isText(patch.emoji) ? patch.emoji : a.emoji,
            type: patch.type ?? a.type,
            balance: patch.balance ?? a.balance,
          }
        : a,
    ),
  });
}

/** Delete an account and everything that only existed inside it.

    Its transactions and its holdings have no meaning without the account — a
    transaction is booked against one, a holding sits in one — so leaving them
    behind would put rows in the store that no screen could resolve. They go with
    it. */
export function deleteAccount(d: LoadedData, id: string): Result {
  if (!d.accounts.some((a) => a.id === id)) return fail('That account no longer exists.');
  return done({
    ...d,
    accounts: d.accounts.filter((a) => a.id !== id),
    transactions: d.transactions.filter((t) => t.accountId !== id),
    holdings: d.holdings.filter((h) => h.accountId !== id),
  });
}

/* ---------------- holdings ---------------- */

export interface HoldingInput {
  accountId: string;
  kind: HoldingKind;
  symbol: string;
  name: string;
  qty: number;
  avg: number;
  price: number;
  currency: CurrencyCode;
}

export function addHolding(d: LoadedData, input: HoldingInput): Result {
  const account = d.accounts.find((a) => a.id === input.accountId);
  if (!account) return fail('That account does not exist.');
  // A position belongs in an investment account. Allowing it in a current
  // account would fold a share price into a cash balance.
  if (account.type !== 'Investment') return fail('Holdings belong in an investment account.');
  if (!isText(input.symbol)) return fail('Pick an instrument first.');
  if (!isNum(input.qty) || input.qty <= 0) return fail('Enter a quantity greater than zero.');
  if (!isNum(input.avg) || input.avg < 0) return fail('Enter a valid average price.');
  if (!isNum(input.price) || input.price < 0) return fail('Enter a valid price.');
  if (!isKnownCurrency(input.currency)) return fail('That currency is not one the app knows.');

  const holding: Holding = {
    id: newId('h'),
    accountId: input.accountId,
    kind: input.kind,
    symbol: input.symbol.trim().toUpperCase(),
    name: input.name.trim() || input.symbol.trim().toUpperCase(),
    qty: input.qty,
    avg: input.avg,
    price: input.price,
    currency: input.currency,
  };
  return done({ ...d, holdings: [...d.holdings, holding] });
}

export interface HoldingPatch {
  qty?: number;
  avg?: number;
  price?: number;
  name?: string;
}

export function updateHolding(d: LoadedData, id: string, patch: HoldingPatch): Result {
  if (!d.holdings.some((h) => h.id === id)) return fail('That holding no longer exists.');
  if (patch.qty !== undefined && (!isNum(patch.qty) || patch.qty <= 0)) {
    return fail('Enter a quantity greater than zero.');
  }
  if (patch.avg !== undefined && (!isNum(patch.avg) || patch.avg < 0)) return fail('Enter a valid average price.');
  if (patch.price !== undefined && (!isNum(patch.price) || patch.price < 0)) return fail('Enter a valid price.');
  return done({
    ...d,
    holdings: d.holdings.map((h) =>
      h.id === id
        ? {
            ...h,
            qty: patch.qty ?? h.qty,
            avg: patch.avg ?? h.avg,
            price: patch.price ?? h.price,
            name: patch.name !== undefined ? patch.name.trim() || h.name : h.name,
          }
        : h,
    ),
  });
}

export function deleteHolding(d: LoadedData, id: string): Result {
  if (!d.holdings.some((h) => h.id === id)) return fail('That holding no longer exists.');
  return done({ ...d, holdings: d.holdings.filter((h) => h.id !== id) });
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
    (c) => c.id !== excludeId && (c.parentId ?? null) === parent && sameName(c.name, name),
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
  // Nesting is one level deep: a subcategory cannot itself have children, or the
  // tree becomes arbitrary and every roll-up has to walk it. A parent that is
  // already a child is therefore refused, not silently flattened.
  if (input.parentId !== undefined) {
    const parent = d.categories.find((c) => c.id === input.parentId);
    if (!parent) return fail('That parent category does not exist.');
    if (parent.parentId) return fail('A subcategory cannot have its own subcategories.');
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
    if (parent.parentId) return fail('A subcategory cannot have its own subcategories.');
    // A category that already has children cannot move under another one: its
    // children would be two levels deep, which this model does not allow.
    if (d.categories.some((c) => c.parentId === id)) {
      return fail('Move its subcategories out first — a subcategory cannot have its own.');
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

/** Delete a category, unless something still points at it.

    A transaction, a budget, and a subcategory all name a category by id.
    Removing one that is still referenced would leave a row whose label cannot
    be looked up — or a subcategory with no parent — so the refusal says what is
    in the way. */
export function deleteCategory(d: LoadedData, id: string): Result {
  if (!d.categories.some((c) => c.id === id)) return fail('That category no longer exists.');
  const children = d.categories.filter((c) => c.parentId === id);
  if (children.length > 0) {
    return fail(
      children.length === 1
        ? '1 subcategory still sits under this. Delete or move it first.'
        : `${children.length} subcategories still sit under this. Delete or move them first.`,
    );
  }
  const used = d.transactions.filter((t) => t.cat === id).length;
  const budgeted = d.budgets.some((b) => b.cat === id);
  if (used > 0 || budgeted) {
    return fail(
      used > 0
        ? `${used} transaction${used === 1 ? '' : 's'} still use this category.`
        : 'A budget still uses this category.',
    );
  }
  return done({ ...d, categories: d.categories.filter((c) => c.id !== id) });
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
