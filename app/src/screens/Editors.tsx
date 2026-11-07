/* Allfold — the editors.

   Phase 3: the user shapes their own app. One sheet per kind of thing — an
   account, a wallet, a category, a holding, a transaction — each of which adds
   when given no id and edits when given one. That is deliberate: "add account"
   and "edit account" are the same form, so they cannot drift apart in what they
   allow.

   Every sheet calls a mutation on AppState, which returns a refusal or nothing.
   A refusal is shown in place, so a rule (a wallet still holds accounts, a
   category is still in use) explains itself rather than the button doing nothing. */

import React, { useEffect, useState } from 'react';

import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import type { Account, AccountType, Category, CurrencyCode, Holding, Instrument, Transaction, Wallet } from '../types';
import { ALL_CURRENCIES, currencyInfo } from '../data/currencies';
import { ymd } from '../logic/finance';
import { fromMinor, toMinor } from '../logic/money';
import { INSTRUMENTS } from '../data/demo';
import { searchSymbols } from '../logic/quotes';
import { useTheme } from '../ui/ThemeProvider';
import {
  Button, Choice, DeleteButton, EmojiField, Field, Notice, Sheet, TextField,
} from '../ui/forms';
import { Text } from '../ui/Text';
import { StyleSheet, View } from 'react-native';
import { font, type } from '../ui/theme';

const ACCOUNT_TYPES: readonly AccountType[] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];

const ACCOUNT_EMOJI = ['🏦', '💳', '💵', '🪙', '📈', '🟠', '🟣', '🔵', '💠', '🏛️', '🎟️', '💰'];
const WALLET_EMOJI = ['💼', '💳', '🏦', '✈️', '🎯', '🏠', '📈', '🛒', '🎁', '💰'];
const CATEGORY_EMOJI = ['🍽️', '🛒', '🚇', '💡', '🛍️', '💊', '📺', '🏠', '✈️', '🎁', '💷', '🏷️'];
const WALLET_TINTS = ['#2f6bff', '#12a150', '#7b5cff', '#00c805', '#f5a524', '#ff6b9d', '#00b8d9', '#e5484d'];

/** The ISO codes offered by the currency picker, in a sensible order. */
function currencyChoices(): readonly { value: CurrencyCode; label: string }[] {
  return ALL_CURRENCIES.map((c) => ({ value: c, label: c }));
}

/* ---------------- account ---------------- */

export function AccountEditor({
  id,
  walletId,
  currency: currencyPrefill,
}: {
  id?: string;
  walletId?: string;
  /** Opened from a currency ledger: pre-select that currency. */
  currency?: string;
}) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.accounts.find((a) => a.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '🏦');
  const [accType, setAccType] = useState<AccountType>(existing?.type ?? 'Bank');
  const [currency, setCurrency] = useState<CurrencyCode>(
    existing?.currency ?? (currencyPrefill as CurrencyCode | undefined) ?? app.primaryCurrency,
  );
  const [wallet, setWallet] = useState(existing?.walletId ?? walletId ?? app.data.wallets[0]?.id ?? '');
  const [balance, setBalance] = useState(existing ? String(existing.balance) : '0');
  const [error, setError] = useState<string | null>(null);

  const walletChoices = app.data.wallets.map((w) => ({ value: w.id, label: `${w.emoji} ${w.name}` }));

  const save = () => {
    const parsed = Number.parseFloat(balance.replace(/[^0-9.\-]/g, ''));
    const result = existing
      ? app.updateAccount(existing.id, {
          name, emoji, type: accType, walletId: wallet,
          balance: Number.isFinite(parsed) ? parsed : existing.balance,
        })
      : app.addAccount({
          walletId: wallet, name, emoji, type: accType, currency,
          balance: Number.isFinite(parsed) ? parsed : 0,
        });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteAccount(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit account' : 'Add account'}
      subtitle={
        existing
          ? 'The balance is what you say it is; transactions move it from here.'
          : 'A place money actually sits. Its balance is in one currency.'
      }
    >
      <Field label="Name">
        <TextField value={name} onChangeText={setName} placeholder="e.g. Monzo Current" autoFocus={!existing} />
      </Field>

      <Field label="Icon">
        <EmojiField value={emoji} onChange={setEmoji} choices={ACCOUNT_EMOJI} />
      </Field>

      <Field label="Type">
        <Choice
          options={ACCOUNT_TYPES.map((t) => ({ value: t, label: t }))}
          value={accType}
          onChange={setAccType}
        />
      </Field>

      <Field label="Wallet">
        <Choice options={walletChoices} value={wallet} onChange={setWallet} />
      </Field>

      {existing ? (
        <Field label="Currency">
          <Text style={[s.locked, { color: p.text2 }]}>
            {existing.currency} — fixed. Changing it would re-read the same number as a
            different amount of money. Add a new account for another currency.
          </Text>
        </Field>
      ) : (
        <Field label="Currency">
          <Choice options={currencyChoices()} value={currency} onChange={setCurrency} />
        </Field>
      )}

      <Field label={existing ? 'Balance' : 'Starting balance'}>
        <TextField value={balance} onChangeText={setBalance} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? 'Save changes' : 'Add account'} onPress={save} />
      {existing ? <DeleteButton label="Delete account" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- wallet ---------------- */

export function WalletEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.wallets.find((w) => w.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '💼');
  const [tint, setTint] = useState(existing?.tint ?? '#2f6bff');
  const [note, setNote] = useState(existing?.note ?? '');
  const [investment, setInvestment] = useState(!!existing?.investment);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const result = existing
      ? app.updateWallet(existing.id, { name, emoji, tint, note, investment })
      : app.addWallet({ name, emoji, tint, note, investment });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteWallet(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit wallet' : 'Add wallet'}
      subtitle="A wallet groups accounts and shows one converted total."
    >
      <Field label="Name">
        <TextField value={name} onChangeText={setName} placeholder="e.g. Travel" autoFocus={!existing} />
      </Field>

      <Field label="Icon">
        <EmojiField value={emoji} onChange={setEmoji} choices={WALLET_EMOJI} />
      </Field>

      <Field label="Colour">
        <View style={s.swatches}>
          {WALLET_TINTS.map((c) => (
            <View
              key={c}
              onTouchEnd={() => setTint(c)}
              style={[
                s.swatch,
                { backgroundColor: c, borderColor: tint === c ? p.text : 'transparent' },
              ]}
            />
          ))}
        </View>
        <Text style={[s.locked, { color: p.text2 }]}>Tap a colour.</Text>
      </Field>

      <Field label="Note">
        <TextField value={note} onChangeText={setNote} placeholder="optional" />
      </Field>

      <Field label="Kind">
        <Choice
          options={[
            { value: 'no', label: 'Everyday' },
            { value: 'yes', label: 'Investments' },
          ]}
          value={investment ? 'yes' : 'no'}
          onChange={(v) => setInvestment(v === 'yes')}
        />
        <Text style={[s.locked, { color: p.text2 }]}>
          Investment wallets live in the Invest tab and hold holdings.
        </Text>
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? 'Save changes' : 'Add wallet'} onPress={save} />
      {existing ? <DeleteButton label="Delete wallet" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- category ---------------- */

export function CategoryEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.categories.find((c) => c.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '🏷️');
  const [color, setColor] = useState(existing?.color ?? '#2f6bff');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const result = existing
      ? app.updateCategory(existing.id, { name, emoji, color })
      : app.addCategory({ name, emoji, color });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteCategory(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit category' : 'Add category'}
      subtitle="Categories group transactions, and budgets are set against them."
    >
      <Field label="Name">
        <TextField value={name} onChangeText={setName} placeholder="e.g. Coffee" autoFocus={!existing} />
      </Field>

      <Field label="Icon">
        <EmojiField value={emoji} onChange={setEmoji} choices={CATEGORY_EMOJI} />
      </Field>

      <Field label="Colour">
        <View style={s.swatches}>
          {WALLET_TINTS.map((c) => (
            <View
              key={c}
              onTouchEnd={() => setColor(c)}
              style={[
                s.swatch,
                { backgroundColor: c, borderColor: color === c ? p.text : 'transparent' },
              ]}
            />
          ))}
        </View>
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? 'Save changes' : 'Add category'} onPress={save} />
      {existing ? <DeleteButton label="Delete category" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- transaction ---------------- */

export function TransactionEditor({
  id,
  accountId,
  currency,
}: {
  id?: string;
  accountId?: string;
  /** The ledger this transaction belongs to. When set, only accounts in this
      currency are offered, so a transaction can never be moved across ledgers. */
  currency?: CurrencyCode;
}) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.transactions.find((t) => t.id === id) : undefined;

  // The currency in play: the transaction's own account when editing, the
  // parent account when adding, or the ledger the editor was opened from.
  const contextCur =
    (existing && app.data.accounts.find((a) => a.id === existing.accountId)?.currency) ??
    (accountId && app.data.accounts.find((a) => a.id === accountId)?.currency) ??
    currency;

  // Only this ledger's accounts. A GBP transaction must not be reassigned to a
  // naira account, which would silently reinterpret the amount.
  const eligible = contextCur
    ? app.data.accounts.filter((a) => a.currency === contextCur)
    : app.data.accounts;

  const firstEligible = eligible[0]?.id ?? app.data.accounts[0]?.id ?? '';
  const [accId, setAccId] = useState(existing?.accountId ?? accountId ?? firstEligible);
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [kind, setKind] = useState<'Expense' | 'Income'>(
    existing && existing.amount > 0 ? 'Income' : 'Expense',
  );
  const [cat, setCat] = useState(existing?.cat ?? app.data.categories[0]?.id ?? '');
  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [date, setDate] = useState(existing?.date ?? ymd(app.data.today));
  const [error, setError] = useState<string | null>(null);

  const account = app.data.accounts.find((a) => a.id === accId);
  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const signed = kind === 'Expense' ? -parsed : parsed;

  const accountChoices = eligible.map((a) => ({
    value: a.id,
    label: `${a.emoji} ${a.name} (${a.currency})`,
  }));

  const save = () => {
    if (!valid) {
      setError('Enter an amount greater than zero.');
      return;
    }
    const result = existing
      ? app.editTransaction(existing.id, { accountId: accId, amount: signed, cat, payee, date })
      : app.addTransaction({ accountId: accId, amount: signed, cat, payee, date });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteTransaction(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit transaction' : 'Add transaction'}
      subtitle="The account balance moves by the difference when you save."
    >
      <Field label="Type">
        <Choice
          options={[
            { value: 'Expense', label: 'Expense' },
            { value: 'Income', label: 'Income' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </Field>

      <Field label="Amount">
        <TextField value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" autoFocus={!existing} />
      </Field>

      <Field label={contextCur ? `Account · ${contextCur} only` : 'Account'}>
        <Choice options={accountChoices} value={accId} onChange={setAccId} />
        <Text style={[s.locked, { color: p.text2 }]}>
          {contextCur
            ? `This ledger holds only ${contextCur}. Accounts in other currencies are not offered.`
            : account
              ? `In ${account.currency}.`
              : ''}
        </Text>
      </Field>

      <Field label="Category">
        <Choice
          options={app.data.categories.map((c) => ({ value: c.id, label: `${c.emoji} ${c.name}` }))}
          value={cat}
          onChange={setCat}
        />
      </Field>

      <Field label="Payee">
        <TextField value={payee} onChangeText={setPayee} placeholder={kind === 'Expense' ? 'e.g. Tesco' : 'e.g. Salary'} />
      </Field>

      <Field label="Date">
        <TextField value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? 'Save changes' : 'Add transaction'} onPress={save} disabled={!valid} />
      {existing ? <DeleteButton label="Delete transaction" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- holding ---------------- */

export function HoldingEditor({ id, accountId }: { id?: string; accountId?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.holdings.find((h) => h.id === id) : undefined;

  // Investment accounts only: a position in a current account would fold a
  // share price into a cash balance, which the mutation layer also refuses.
  const investAccounts = app.data.accounts.filter((a) => a.type === 'Investment');

  const [accId, setAccId] = useState(existing?.accountId ?? accountId ?? investAccounts[0]?.id ?? '');
  const [pick, setPick] = useState<Instrument | null>(null);
  const [q, setQ] = useState('');
  const [qty, setQty] = useState(existing ? String(existing.qty) : '');
  const [avg, setAvg] = useState(existing ? String(existing.avg) : '');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  const [error, setError] = useState<string | null>(null);

  // Search results. With the live feed on this is the provider's catalogue,
  // which is the whole market; with it off it is the small built-in list, so the
  // screen still works with no key and no network. A provider failure falls back
  // to the list rather than showing an empty sheet.
  const [results, setResults] = useState<Instrument[]>([]);
  const [searching, setSearching] = useState(false);

  const needle = q.trim();
  useEffect(() => {
    if (!needle) {
      setResults([]);
      setSearching(false);
      return;
    }
    // Filter the built-in list straight away, so something shows even while the
    // provider call is in flight.
    const local = INSTRUMENTS.filter(
      (i) => i.symbol.toLowerCase().includes(needle.toLowerCase()) || i.name.toLowerCase().includes(needle.toLowerCase()),
    ).slice(0, 8);
    setResults(local);

    if (!app.quotesEnabled) return;
    let cancelled = false;
    setSearching(true);
    // Debounced: a search per keystroke would burn a rate-limited free tier.
    const t = setTimeout(() => {
      searchSymbols(needle, app.settings.quoteKey)
        .then((found) => {
          if (cancelled) return;
          // The provider's list first, then any local match it did not return.
          const seen = new Set(found.map((i) => `${i.symbol}:${i.exchange}`));
          setResults([...found.slice(0, 12), ...local.filter((i) => !seen.has(`${i.symbol}:${i.exchange}`))]);
        })
        .catch(() => {
          /* keep the local matches already shown */
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [needle, app.quotesEnabled, app.settings.quoteKey]);

  const picked = pick;

  const num = (s: string) => {
    const v = Number.parseFloat(s.replace(/[^0-9.]/g, ''));
    return Number.isFinite(v) ? v : NaN;
  };

  const save = () => {
    const qv = num(qty);
    const av = num(avg);
    const pv = num(price);
    const result = existing
      ? app.updateHolding(existing.id, { qty: qv, avg: av, price: pv })
      : app.addHolding({
          accountId: accId,
          kind: picked?.kind ?? 'Stock',
          symbol: picked?.symbol ?? '',
          name: picked?.name ?? '',
          qty: qv,
          avg: av,
          price: pv,
          currency: picked?.currency ?? app.primaryCurrency,
        });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteHolding(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  if (investAccounts.length === 0) {
    return (
      <Sheet onClose={() => nav.back()} title="Add holding">
        <Text style={[s.locked, { color: p.text2 }]}>
          You need an investment account first. Add one, or set an account's type to
          Investment.
        </Text>
        <Button label="Close" variant="ghost" onPress={() => nav.back()} />
      </Sheet>
    );
  }

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit holding' : 'Add holding'}
      subtitle="A position in an instrument. Prices are what you enter until a quote feed is connected."
    >
      {existing ? (
        <Field label="Instrument">
          <Text style={[s.locked, { color: p.text2 }]}>
            {existing.symbol} · {existing.name} ({existing.kind}, {existing.currency})
          </Text>
        </Field>
      ) : (
        <>
          <Field label="Search">
            <TextField value={q} onChangeText={setQ} placeholder="Symbol or name" autoCapitalize="characters" autoFocus />
          </Field>
          {results.length > 0 ? (
            <Field label={searching ? 'Results · searching the market…' : 'Results'}>
              <Choice
                options={results.map((i) => ({
                  value: `${i.symbol}:${i.exchange}`,
                  label: `${i.symbol} · ${i.name} · ${i.exchange}`,
                }))}
                value={pick ? `${pick.symbol}:${pick.exchange}` : ''}
                onChange={(key) => setPick(results.find((i) => `${i.symbol}:${i.exchange}` === key) ?? null)}
              />
            </Field>
          ) : needle ? (
            <Text style={[s.locked, { color: p.text2 }]}>Nothing matches "{q}".</Text>
          ) : null}
          {picked ? (
            <Field label="Selected">
              <Text style={[s.locked, { color: p.text2 }]}>
                {picked.symbol} · {picked.name} ({picked.kind}, {picked.currency}, {picked.exchange})
              </Text>
            </Field>
          ) : null}
          <Field label="Account">
            <Choice
              options={investAccounts.map((a) => ({ value: a.id, label: `${a.emoji} ${a.name}` }))}
              value={accId}
              onChange={setAccId}
            />
          </Field>
        </>
      )}

      <Field label="Quantity">
        <TextField value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="e.g. 10" />
      </Field>

      <Field label="Average price paid">
        <TextField value={avg} onChangeText={setAvg} keyboardType="decimal-pad" placeholder="e.g. 12.50" />
      </Field>

      <Field label="Current price">
        <TextField value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="e.g. 14.00" />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add holding'}
        onPress={save}
        disabled={!existing && !pick}
      />
      {existing ? <DeleteButton label="Delete holding" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/** A price to 2dp, used where a raw figure would show float noise. */
export function money2(v: number): string {
  return (Math.round(v * 100) / 100).toFixed(2);
}

const s = StyleSheet.create({
  locked: { fontSize: type.label, marginTop: 6 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 34, height: 34, borderRadius: 10, borderWidth: 3 },
});
