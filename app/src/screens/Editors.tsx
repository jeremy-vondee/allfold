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
import { ALL_CURRENCIES, currencyInfo, decimalsFor } from '../data/currencies';
import { ACCOUNT_ICONS, WALLET_ICONS } from '../data/icons';
import { remainingTemplates } from '../data/walletTemplates';
import { fxBetween, ymd } from '../logic/finance';
import { fromMinor, toMinor } from '../logic/money';
import { INSTRUMENTS } from '../data/demo';
import { searchSymbols } from '../logic/quotes';
import { useTheme } from '../ui/ThemeProvider';
import {
  Button, Choice, DeleteButton, Field, IconPicker, Notice, Sheet, TextField,
} from '../ui/forms';
import { Text } from '../ui/Text';
import { Pressable, StyleSheet, View } from 'react-native';
import { font, type } from '../ui/theme';

const ACCOUNT_TYPES: readonly AccountType[] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];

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
  type: typePrefill,
}: {
  id?: string;
  walletId?: string;
  /** Opened from a currency ledger: pre-select that currency. */
  currency?: string;
  /** Opened from the Invest empty state: pre-select the account type. */
  type?: AccountType;
}) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.accounts.find((a) => a.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '🏦');
  const [accType, setAccType] = useState<AccountType>(existing?.type ?? typePrefill ?? 'Bank');
  const [currency, setCurrency] = useState<CurrencyCode>(
    existing?.currency ?? (currencyPrefill as CurrencyCode | undefined) ?? app.primaryCurrency,
  );
  const [wallet, setWallet] = useState(existing?.walletId ?? walletId ?? app.data.wallets[0]?.id ?? '');
  const [balance, setBalance] = useState(existing ? String(existing.balance) : '0');
  const [error, setError] = useState<string | null>(null);

  const walletChoices = app.data.wallets.map((w) => ({ value: w.id, label: `${w.emoji} ${w.name}` }));
  // A wallet pinned to one currency can only hold that currency, so the picker
  // offers exactly that one rather than letting the save be refused.
  const walletPin = app.data.wallets.find((w) => w.id === wallet)?.currency;
  const addCurrencyChoices = walletPin
    ? [{ value: walletPin, label: walletPin }]
    : currencyChoices();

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
        <IconPicker value={emoji} onChange={setEmoji} suggested={ACCOUNT_ICONS} />
      </Field>

      <Field label="Type">
        <Choice
          options={ACCOUNT_TYPES.map((t) => ({ value: t, label: t }))}
          value={accType}
          onChange={setAccType}
        />
      </Field>

      <Field label="Wallet">
        <Choice
          options={walletChoices}
          value={wallet}
          onChange={(v) => {
            setWallet(v);
            // Following the wallet into a pinned one adopts its currency, so the
            // form cannot be left offering a currency the wallet will refuse.
            const pin = app.data.wallets.find((w) => w.id === v)?.currency;
            if (pin) setCurrency(pin);
          }}
        />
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
          <Choice options={addCurrencyChoices} value={currency} onChange={setCurrency} />
          {walletPin ? (
            <Text style={[s.locked, { color: p.text2 }]}>
              {walletPin} — this wallet is pinned to one currency.
            </Text>
          ) : null}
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

export function WalletEditor({ id, kind }: { id?: string; kind?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.wallets.find((w) => w.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '💼');
  const [tint, setTint] = useState(existing?.tint ?? '#2f6bff');
  const [note, setNote] = useState(existing?.note ?? '');
  const [investment, setInvestment] = useState(existing ? !!existing.investment : kind === 'Investment');
  // '' means multi-currency. A wallet that operates in one currency uses only
  // that currency, so the picker is a pin, not a preference.
  const [currency, setCurrency] = useState<CurrencyCode | ''>(existing?.currency ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const patch = { name, emoji, tint, note, investment, currency: currency || null };
    const result = existing
      ? app.updateWallet(existing.id, patch)
      : app.addWallet(patch);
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

      {/* A blank form asks the user to invent a name, an icon, a colour and a
          note before they can save. One tap fills all four with a wallet for the
          job; every field stays editable afterwards. Only offered on a new
          wallet, and only for names not already taken. */}
      {!existing ? (
        <Field label="Start from">
          <View style={s.templates}>
            {remainingTemplates(app.data.wallets.map((w) => w.name)).map((t) => (
              <Pressable
                key={t.name}
                onPress={() => {
                  setName(t.name);
                  setEmoji(t.emoji);
                  setTint(t.tint);
                  setNote(t.note);
                  setInvestment(!!t.investment);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Use the ${t.name} wallet template`}
                style={[
                  s.template,
                  {
                    backgroundColor: name === t.name ? p.accentSoft : p.surface2,
                    borderColor: name === t.name ? p.accent : p.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 20 }}>{t.emoji}</Text>
                <Text style={[s.templateName, { color: p.text }]}>{t.name}</Text>
                <Text style={[s.templateNote, { color: p.text2 }]} numberOfLines={1}>
                  {t.note}
                </Text>
              </Pressable>
            ))}
          </View>
        </Field>
      ) : null}

      <Field label="Icon">
        <IconPicker value={emoji} onChange={setEmoji} suggested={WALLET_ICONS} />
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

      <Field label="Currency">
        <Choice
          options={[
            { value: '', label: 'Any currency' },
            ...ALL_CURRENCIES.map((c) => ({ value: c, label: c })),
          ]}
          value={currency}
          onChange={(v) => setCurrency(v as CurrencyCode | '')}
        />
        <Text style={[s.locked, { color: p.text2 }]}>
          {currency
            ? `This wallet holds ${currency} accounts only, and its total is an exact ${currency} sum.`
            : 'Holds accounts of any currency, summed as one converted estimate.'}
        </Text>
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

/* ---------------- transfer ---------------- */

/** Move money from one account to another.

    The one form that spans two accounts. When the two are in different
    currencies the user gives both amounts — what leaves and what arrives — and
    the app records the rate it worked out, rather than guessing from a market
    feed. What actually happened is the fact to keep. */
export function TransferEditor({
  id,
  fromAccountId,
}: {
  id?: string;
  /** The account the money leaves, when adding from inside an account. */
  fromAccountId?: string;
}) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? (app.data.transfers ?? []).find((t) => t.id === id) : undefined;

  const first = app.data.accounts[0]?.id ?? '';
  const [from, setFrom] = useState(existing?.fromAccountId ?? fromAccountId ?? first);
  // The destination starts on the first account that is not the source, so the
  // form never opens on an invalid pair.
  const initialTo =
    existing?.toAccountId ?? app.data.accounts.find((a) => a.id !== (fromAccountId ?? first))?.id ?? '';
  // The destination is chosen in two steps — wallet first, then the account
  // inside it — because an account name alone is ambiguous once you hold several
  // in different wallets.
  const [toWallet, setToWallet] = useState(
    app.data.accounts.find((a) => a.id === initialTo)?.walletId ?? app.data.wallets[0]?.id ?? '',
  );
  const [to, setTo] = useState(initialTo);
  const [amount, setAmount] = useState(existing ? String(existing.fromAmount) : '');
  const [arrives, setArrives] = useState(existing ? String(existing.toAmount) : '');
  const [date, setDate] = useState(existing?.date ?? ymd(app.data.today));
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  // Until the user edits the arriving figure, it tracks the market rate. Once
  // they type, their number is the achieved fact and the rate stops driving it.
  const [arrivesTouched, setArrivesTouched] = useState(!!existing);

  const fromAccount = app.data.accounts.find((a) => a.id === from);
  const toAccount = app.data.accounts.find((a) => a.id === to);
  const crossCurrency = !!fromAccount && !!toAccount && fromAccount.currency !== toAccount.currency;

  const fx = fromAccount && toAccount
    ? fxBetween(app.data.rates, fromAccount.currency, toAccount.currency)
    : 1;

  const parsedFrom = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const parsedTo = Number.parseFloat(arrives.replace(/[^0-9.]/g, ''));
  const validFrom = Number.isFinite(parsedFrom) && parsedFrom > 0;
  // Same currency: one amount, both legs. Different: the arriving figure is
  // needed, and it is offered from the rate rather than demanded blank.
  const valid = validFrom && (!crossCurrency || (Number.isFinite(parsedTo) && parsedTo > 0));

  const accountChoices = app.data.accounts.map((a) => ({
    value: a.id,
    label: `${a.emoji} ${a.name} (${a.currency})`,
  }));

  const walletChoices = app.data.wallets.map((w) => ({ value: w.id, label: `${w.emoji} ${w.name}` }));
  // Only the destination wallet's accounts, minus the source: an account cannot
  // be its own counterpart.
  const toAccountChoices = app.data.accounts
    .filter((a) => a.walletId === toWallet && a.id !== from)
    .map((a) => ({ value: a.id, label: `${a.emoji} ${a.name} (${a.currency})` }));

  /** The arriving figure the live rate implies, to two decimals of that
      currency. Rounded, because that is what actually lands — a bank does not
      deliver 18.918918... dollars. */
  const impliedTo = (fromAmount: number): string => {
    if (!toAccount) return '';
    const digits = decimalsFor(toAccount.currency);
    return (fromAmount * fx).toFixed(digits);
  };

  /** The source figure the arriving amount implies, for when the user types the
      destination instead. */
  const impliedFrom = (toAmount: number): string => {
    if (!fromAccount || !fx) return '';
    const digits = decimalsFor(fromAccount.currency);
    return (toAmount / fx).toFixed(digits);
  };

  const onAmountChange = (v: string) => {
    setAmount(v);

    if (!crossCurrency) {
      setArrives(v);
      return;
    }
    const n = Number.parseFloat(v.replace(/[^0-9.]/g, ''));
    // Keep the destination following the market rate until the user overrides
    // it — once they have, their figure is the fact and is left alone.
    if (!arrivesTouched) setArrives(Number.isFinite(n) && n > 0 ? impliedTo(n) : '');
  };

  const onArrivesChange = (v: string) => {
    setArrives(v);
    setArrivesTouched(true);

    const n = Number.parseFloat(v.replace(/[^0-9.]/g, ''));
    if (crossCurrency && Number.isFinite(n) && n > 0) setAmount(impliedFrom(n));
  };

  const resetToRate = () => {
    setArrivesTouched(false);
    if (Number.isFinite(parsedFrom) && parsedFrom > 0) setArrives(impliedTo(parsedFrom));
  };

  const save = () => {
    if (!valid) {
      setError(crossCurrency ? 'Enter both amounts.' : 'Enter an amount greater than zero.');
      return;
    }
    const toAmount = crossCurrency ? parsedTo : parsedFrom;
    const result = existing
      ? app.editTransfer(existing.id, { date, fromAmount: parsedFrom, toAmount, note })
      : app.addTransfer({ date, fromAccountId: from, toAccountId: to, fromAmount: parsedFrom, toAmount, note });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteTransfer(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit transfer' : 'Add transfer'}
      subtitle="Both balances move together. Nothing leaves the app."
    >
      {existing ? (
        <Field label="From → To">
          <Text style={[s.locked, { color: p.text2 }]}>
            {fromAccount?.name ?? '—'} → {toAccount?.name ?? '—'}. Delete and record it again to
            move a transfer to different accounts.
          </Text>
        </Field>
      ) : (
        <>
          <Field label="From">
            <Choice
              options={accountChoices}
              value={from}
              onChange={(v) => {
                setFrom(v);
                setArrivesTouched(false);
                // Moving the source onto the destination would leave the same
                // account on both sides, which the save refuses anyway.
                if (v === to) {
                  const next = app.data.accounts.find((a) => a.id !== v);
                  setTo(next?.id ?? '');
                  setToWallet(next?.walletId ?? '');
                }
              }}
            />
          </Field>

          <Field label="To wallet">
            <Choice
              options={walletChoices}
              value={toWallet}
              onChange={(v) => {
                setToWallet(v);
                setArrivesTouched(false);
                // Follow the wallet to its first usable account, so the next
                // step never sits on a stale account from the previous wallet.
                setTo(app.data.accounts.find((a) => a.walletId === v && a.id !== from)?.id ?? '');
              }}
            />
          </Field>

          <Field label="To account">
            <Choice
              options={toAccountChoices}
              value={to}
              onChange={(v) => {
                setTo(v);
                setArrivesTouched(false);
              }}
            />
            {toAccountChoices.length === 0 ? (
              <Text style={[s.locked, { color: p.text2 }]}>
                That wallet has no other account to receive the money.
              </Text>
            ) : null}
          </Field>
        </>
      )}

      <Field label={fromAccount ? `Amount · ${fromAccount.currency}` : 'Amount'}>
        <TextField
          value={amount}
          onChangeText={onAmountChange}
          keyboardType="decimal-pad"
          placeholder="0.00"
          autoFocus={!existing}
        />
      </Field>

      {crossCurrency ? (
        <Field label={toAccount ? `Arrives · ${toAccount.currency}` : 'Arrives'}>
          <TextField
            value={arrives}
            onChangeText={onArrivesChange}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <Text style={[s.locked, { color: p.text2 }]}>
            {arrivesTouched ? (
              <>
                Your figure, kept as entered. 1 {fromAccount?.currency} ={' '}
                {fx.toFixed(4)} {toAccount?.currency} at the market rate.{' '}
                <Text
                  style={[s.locked, { color: p.accent }]}
                  onPress={resetToRate}
                >
                  Use the rate
                </Text>
              </>
            ) : (
              <>
                From the live rate: 1 {fromAccount?.currency} = {fx.toFixed(4)}{' '}
                {toAccount?.currency} ({app.ratesAge}). Edit it if your bank delivered
                something different.
              </>
            )}
          </Text>
        </Field>
      ) : null}

      <Field label="Date">
        <TextField value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" />
      </Field>

      <Field label="Note">
        <TextField value={note} onChangeText={setNote} placeholder="optional" />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? 'Save changes' : 'Add transfer'} onPress={save} disabled={!valid} />
      {existing ? <DeleteButton label="Delete transfer" onConfirm={remove} /> : null}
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
  templates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  template: {
    minWidth: 96,
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
  },
  templateName: { fontSize: type.label, fontFamily: font.bold, marginTop: 2 },
  templateNote: { fontSize: 11 },
});
