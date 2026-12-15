/* Allfold — the editors.

   Phase 3: the user shapes their own app. One sheet per type of thing — an
   account, a wallet, a category, a holding, a transaction — each of which adds
   when given no id and edits when given one. That is deliberate: "add account"
   and "edit account" are the same form, so they cannot drift apart in what they
   allow.

   Every sheet calls a mutation on AppState, which returns a refusal or nothing.
   A refusal is shown in place, so a rule (a wallet still holds accounts, a
   category is still in use) explains itself rather than the button doing nothing. */

import { useEffect, useRef, useState } from 'react';

import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import type { AccountType, AutoPostFrequency, CurrencyCode, HoldingType, Instrument, RateType, Term } from '../types';
import { AUTO_POST_FREQUENCIES, RATE_TYPES } from '../types';
import { ACCOUNT_ICONS, WALLET_ICONS } from '../data/icons';
import { remainingTemplates } from '../data/walletTemplates';
import { fxBetween, transferDestination, ymd, positionOpening, unitsBeforeTrade } from '../logic/finance';
import { figure, ROW_ROOM, transferFromAmount, transferToAmount } from '../logic/money';
import { INSTRUMENTS } from '../data/demo';
import { suggestInstruments } from '../logic/catalogue';
import { searchSymbols, fetchPriceOn, priceOf } from '../logic/quotes';
import { priceOnDay } from '../logic/historyFetch';
import { fxOn } from '../logic/rates';
import { resolveSize, resolvePosition, reconcilePosition, derivePrice, fxFee, qtyText, type SizeAnchor, type PositionAnchor } from '../logic/orderSize';
import {
  daysBetween, faceValueFromRate, pricePctFromFaceValue, rateFromFaceValue,
  termAccruedValue, termInterest, termPricePct, termRate,
} from '../logic/term';
import { accruedInterest, dailyInterest, recordRateChange, type InterestPlan } from '../logic/interest';
import { QUOTED_TYPES, hasSector, hasSymbol, holdingLabel, instrumentFields, typeTitleCase, unitNoun } from '../logic/instrumentFields';
import { TYPE_LABELS, typeLabel } from '../logic/instrumentFields';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { errorFor } from '../logic/fieldError';
import {
  Button, CategoryField, Choice, DateField, DeleteButton, Field, FieldGroup, IconPicker, ListPicker, Notice, Sheet,
  TextField, currencyChoiceOptions, currencyOptions,
} from '../ui/forms';
import { Text } from '../ui/Text';
import { Row, Toggle } from '../ui/components';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { font, type } from '../ui/theme';

const ACCOUNT_TYPES: readonly AccountType[] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];

const WALLET_TINTS = ['#2f6bff', '#12a150', '#7b5cff', '#00c805', '#f5a524', '#ff6b9d', '#00b8d9', '#e5484d'];

/** The types a hand-entered instrument can be. The same set the catalogue uses
    and the same set the allocation pie groups by, so a hand-entered holding
    lands in a real slice rather than an "Other" bucket. The last two are
    fixed-term investments rather than quoted instruments — see logic/term.ts. */
export const HOLDING_TYPES: readonly HoldingType[] = [
  'Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity', 'Fixed deposit', 'Treasury bill',
];

/** A money figure to 2dp, as a number. Used where a derived amount is put back
    into a text field, so it reads "500" rather than "499.9999999". */
const round2 = (v: number): number => Math.round(v * 100) / 100;

/** The instrument-type field, shared by the holding and trade editors, and the
    add sheet's picker. A dropdown rather than a row of chips: the list now runs
    to seven types, and a dropdown scales to the next one without wrapping onto
    three lines. The lead glyph separates the quoted instruments from the
    fixed-term ones at a glance.

    The labels are the plain names a person uses; the values are the stored types.
    "Fund" is stored, shown as "Mutual fund", so the wording can change without a
    migration of every saved holding. */
export { TYPE_LABELS };

/** How an auto-post frequency reads in a sentence: "added daily", "added
    monthly". One place, so the fixed-term editor and the income editor say the
    same thing. */
const FREQ_LABELS: Record<AutoPostFrequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

const FREQ_PHRASES: Record<AutoPostFrequency, string> = {
  daily: 'each day',
  weekly: 'each week',
  monthly: 'each month',
  yearly: 'each year',
};

/** A distinct glyph per type. Two glyphs for seven types (one for the quoted
    instruments, one for the fixed-term ones) made the dropdown read as two
    choices, not seven; a share and a coin looked identical. Shared by the
    editor's type picker and the add sheet's catalogue filter, so they agree. */
export const TYPE_ICONS: Record<HoldingType, string> = {
  Stock: '📈',
  ETF: '🧺',
  Fund: '🏛️',
  'Money market': '💵',
  Crypto: '🪙',
  Commodity: '🛢️',
  'Fixed deposit': '🏦',
  'Treasury bill': '🧾',
};

function TypePicker({ value, onChange, types = HOLDING_TYPES }: {
  value: HoldingType;
  onChange: (k: HoldingType) => void;
  /** The types to offer. A trade is a unit-price buy or sell, so its form
      offers only the quoted types; the holding form offers all seven. */
  types?: readonly HoldingType[];
}) {
  const t = useT();
  return (
    <ListPicker
      options={types.map((k) => ({
        value: k,
        label: typeLabel(k),
        lead: TYPE_ICONS[k],
      }))}
      value={value}
      onChange={(v) => onChange(v as HoldingType)}
      placeholder={t('e.pickType')}
      searchPlaceholder={t('q.searchTypes')}
      accessibilityLabel={t('a.instrumentType')}
      searchable={false}
    />
  );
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
  const t = useT();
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
  const [wallet, setWallet] = useState(() => {
    if (existing?.walletId) return existing.walletId;
    if (walletId) return walletId;
    // A new account opens on a wallet in its own currency when one exists, and
    // on no wallet when none does — the mutation then creates one. It must not
    // fall back to the first wallet in the dataset, which may hold a different
    // currency and is what let an AED account be saved into the GBP wallet.
    const wanted = (currencyPrefill as CurrencyCode | undefined) ?? app.primaryCurrency;
    return app.data.wallets.find((w) => w.currency === wanted)?.id ?? '';
  });
  const [balance, setBalance] = useState(existing ? String(existing.balance) : '0');
  const [excluded, setExcluded] = useState(!!existing?.excluded);
  const [error, setError] = useState<string | null>(null);

  // Only the currencies the user keeps, plus the one this account is already in
  // (when editing), so the picker never offers a ledger they do not have.
  const currencyChoices = [...new Set([
    ...app.activeCurrencies,
    ...(existing ? [existing.currency] : []),
    currency,
  ])];

  // The wallets this account could go into, given its currency. A plain wallet
  // only accepts its own currency; an investment wallet accepts any, because it
  // is the one wallet allowed to hold several — a euro fund and a sterling
  // position can share it. So the list is the currency's own wallets, plus every
  // investment wallet.
  const walletsForCurrency = app.data.wallets.filter(
    (w) => w.currency === currency || w.investment,
  );

  const save = () => {
    const parsed = Number.parseFloat(balance.replace(/[^0-9.\-]/g, ''));
    const value = Number.isFinite(parsed) ? parsed : 0;
    // A new account carries its currency explicitly and lets the mutation find or
    // create the wallet for it. That is what stops the wallet falling back to the
    // first in the dataset — the path that put an AED account in the GBP wallet.
    // An existing account is edited in place, so its wallet stays authoritative.
    const result = existing
      ? app.updateAccount(existing.id, {
          name, emoji, type: accType, walletId: wallet,
          balance: Number.isFinite(parsed) ? parsed : existing.balance,
          excluded,
        })
      : app.addAccountWithWallet({
          walletId: wallet || undefined,
          name, emoji, type: accType, currency,
          balance: value,
          excluded,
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
      title={existing ? t('x.editAccount') : t('x.addAccount')}
      subtitle={
        existing
          ? 'The balance is what you say it is; transactions move it from here.'
          : 'A place money actually sits. Its balance is in one currency.'
      }
    >
      <Field label={t('e.name')} error={errorFor(error, 'name')}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder={t('e.nameAccountPh')}
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      <Field label={t('e.icon')}>
        <IconPicker value={emoji} onChange={setEmoji} suggested={ACCOUNT_ICONS} />
      </Field>

      <Field label={t('e.type')}>
        <ListPicker
          options={ACCOUNT_TYPES.map((t) => ({ value: t, label: t }))}
          value={accType}
          onChange={(v) => setAccType(v as AccountType)}
          placeholder={t('e.pickType')}
          accessibilityLabel={t('a.accountType')}
          searchable={false}
        />
      </Field>

      <Field label={t('e.currency')}>
        {existing ? (
          <Text style={[s.locked, { color: p.text2 }]}>
            {`${existing.currency} — fixed. Changing it would re-read the same number as a different amount of money. Add a new account for another currency.`}
          </Text>
        ) : (
          <ListPicker
            options={currencyChoiceOptions(currencyChoices)}
            value={currency}
            onChange={(c) => {
              setCurrency(c as CurrencyCode);
              // The wallet follows the currency: a wallet holds exactly one, so
              // a wallet of the old currency can no longer receive this account.
              setWallet(app.data.wallets.find((w) => w.currency === c)?.id ?? '');
            }}
            placeholder={t('e.pickCurrency')}
            searchPlaceholder={t('q.searchCurrencies')}
            accessibilityLabel={t('e.currency')}
          />
        )}
      </Field>

      <Field label={t('e.wallet')}>
        <ListPicker
          options={[
            ...(existing || walletsForCurrency.length
              ? []
              : [{ value: '', label: `➕ New ${currency} wallet` }]),
            ...walletsForCurrency.map((w) => ({
              value: w.id,
              label: `${w.emoji} ${w.name} (${w.investment ? 'investments' : w.currency})`,
            })),
          ]}
          value={wallet}
          onChange={(v) => {
            setWallet(v);
            // Following a plain wallet adopts its currency, so the form cannot be
            // left offering a currency the wallet will refuse. An investment
            // wallet takes any currency, so the choice stays the user's.
            const next = app.data.wallets.find((w) => w.id === v);
            if (next && !next.investment) setCurrency(next.currency);
          }}
          placeholder={t('e.pickWallet')}
          accessibilityLabel={t('e.wallet')}
        />
        {!existing && !wallet ? (
          <Text style={[s.locked, { color: p.text2 }]}>
            {`No ${currency} wallet yet. Saving creates one named "${currency} wallet" and puts this account in it.`}
          </Text>
        ) : null}
      </Field>

      <Field label={existing ? t('x.balance') : t('x.startBalance')} error={errorFor(error, 'balance')}>
        <TextField
          value={balance}
          onChangeText={setBalance}
          money={currency}
          placeholder="0.00"
          invalid={Boolean(errorFor(error, 'balance'))}
        />
      </Field>

      <Field label={t('e.includeTotals')}>
        <View style={s.toggleRow}>
          <Text style={[s.toggleHint, { color: p.text2 }]}>
            {excluded ? 'Left out of totals — still listed.' : 'Counted in totals.'}
          </Text>
          <Toggle on={!excluded} onPress={() => setExcluded((v) => !v)} accessibilityLabel={t('e.includeTotals')} />
        </View>
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button label={existing ? t('x.saveChanges') : t('x.addAccount')} onPress={save} />
      {existing ? <DeleteButton label={t('e.deleteAccount')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- wallet ---------------- */

export function WalletEditor({ id, type, currency: currencyPrefill }: { id?: string; type?: string; currency?: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.wallets.find((w) => w.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '💼');
  const [tint, setTint] = useState(existing?.tint ?? '#2f6bff');
  const [note, setNote] = useState(existing?.note ?? '');
  const [investment, setInvestment] = useState(existing ? !!existing.investment : type === 'Investment');
  // Every wallet has one currency. A wallet that operates in one currency uses
  // only that currency, so the picker is a fact about the wallet, not a
  // preference — there is no "any currency".
  const [currency, setCurrency] = useState<CurrencyCode>(
    existing?.currency ??
      (currencyPrefill as CurrencyCode | undefined) ??
      (type && type !== 'Investment' ? (type as CurrencyCode) : app.primaryCurrency),
  );
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const patch = { name, emoji, tint, note, investment, currency };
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
      title={existing ? t('x.editWallet') : t('x.addWallet')}
      subtitle={t('e.walletSub')}
    >
      <Field label={t('e.name')} error={errorFor(error, 'name')}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder={t('e.nameWalletPh')}
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      {/* A blank form asks the user to invent a name, an icon, a colour and a
          note before they can save. Picking a template fills all four with a
          wallet for the job; every field stays editable afterwards. A dropdown,
          not a card of chips — it holds the name, the icon, the tint and the note,
          which is too much to read as a chip, and the icon picker above already
          works this way. Only offered on a new wallet, and only for names not
          already taken. */}
      {!existing ? (
        <Field label={t('e.startFrom')}>
          <ListPicker
            options={remainingTemplates(app.data.wallets.map((w) => w.name)).map((t) => ({
              value: t.name,
              label: t.name,
              hint: t.note,
              lead: t.emoji,
            }))}
            value={name}
            onChange={(v) => {
              const t = remainingTemplates(app.data.wallets.map((w) => w.name)).find((x) => x.name === v);
              if (!t) return;
              setName(t.name);
              setEmoji(t.emoji);
              setTint(t.tint);
              setNote(t.note);
              setInvestment(!!t.investment);
            }}
            placeholder={t('e.chooseTemplate')}
            accessibilityLabel={t('a.startFromTemplate')}
            searchable={false}
          />
        </Field>
      ) : null}

      <Field label={t('e.icon')}>
        <IconPicker value={emoji} onChange={setEmoji} suggested={WALLET_ICONS} />
      </Field>

      <Field label={t('e.colour')}>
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
        <Text style={[s.locked, { color: p.text2 }]}>{t('e.tapColour')}</Text>
      </Field>

      <Field label={t('e.note')}>
        <TextField value={note} onChangeText={setNote} placeholder={t('e.optional')} />
      </Field>

      <Field label={t('e.currency')}>
        <ListPicker
          options={currencyOptions()}
          value={currency || app.primaryCurrency}
          onChange={(v) => setCurrency(v as CurrencyCode)}
          placeholder={t('e.pickCurrency')}
          searchPlaceholder={t('q.searchCurrencies')}
          accessibilityLabel={t('a.walletCurrency')}
        />
        <Text style={[s.locked, { color: p.text2 }]}>
          {`This wallet holds ${currency || app.primaryCurrency} accounts only, and its total is an exact ${currency || app.primaryCurrency} sum.`}
        </Text>
      </Field>

      <Field label={t('e.type')}>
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

      <Button label={existing ? t('x.saveChanges') : t('x.addWallet')} onPress={save} />
      {existing ? <DeleteButton label={t('e.deleteWallet')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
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
  const t = useT();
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
  const [type, setType] = useState<'Expense' | 'Income'>(
    existing && existing.amount > 0 ? 'Income' : 'Expense',
  );
  const [cat, setCat] = useState(existing?.cat ?? app.data.categories.find((c) => !c.deleted)?.id ?? '');
  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [date, setDate] = useState(existing?.date ?? ymd(app.data.today));
  const [error, setError] = useState<string | null>(null);

  const account = app.data.accounts.find((a) => a.id === accId);
  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const signed = type === 'Expense' ? -parsed : parsed;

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
      title={existing ? t('x.editTransaction') : t('x.addTransaction')}
      subtitle={t('e.txSub')}
    >
      <Field label={t('e.type')}>
        <Choice
          options={[
            { value: 'Expense', label: 'Expense' },
            { value: 'Income', label: 'Income' },
          ]}
          value={type}
          onChange={setType}
        />
      </Field>

      <Field label={t('e.amount')} error={errorFor(error, 'amount')}>
        <TextField
          value={amount}
          onChangeText={setAmount}
          money={contextCur}
          placeholder="0.00"
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      <Field label={contextCur ? `Account · ${contextCur} only` : 'Account'} error={errorFor(error, 'account')}>
        <ListPicker
          options={accountChoices}
          value={accId}
          onChange={setAccId}
          placeholder={t('e.pickAccount')}
          searchPlaceholder={t('q.searchAccounts')}
          accessibilityLabel={t('e.account')}
          invalid={Boolean(errorFor(error, 'account'))}
        />
        <Text style={[s.locked, { color: p.text2 }]}>
          {contextCur
            ? `This ledger holds only ${contextCur}. Accounts in other currencies are not offered.`
            : account
              ? `In ${account.currency}.`
              : ''}
        </Text>
      </Field>

      <CategoryField categories={app.data.categories} value={cat} onChange={setCat} />

      <Field label={t('e.payee')}>
        <TextField value={payee} onChangeText={setPayee} placeholder={type === 'Expense' ? 'e.g. Tesco' : 'e.g. Salary'} />
      </Field>

      <Field label={t('e.date')}>
        <DateField
          value={date}
          onChange={setDate}
          accessibilityLabel={t('e.date')}
          maxYear={app.data.today.getFullYear() + 1}
        />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? t('x.saveChanges') : t('x.addTransaction')}
        onPress={save}
        disabled={!valid}
        hint={valid ? undefined : 'Enter an amount greater than zero.'}
      />
      {existing ? <DeleteButton label={t('e.deleteTx')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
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
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? (app.data.transfers ?? []).find((t) => t.id === id) : undefined;

  const first = app.data.accounts[0]?.id ?? '';
  const [from, setFrom] = useState(existing?.fromAccountId ?? fromAccountId ?? first);
  const firstFrom = app.data.accounts.find((a) => a.id === (existing?.fromAccountId ?? fromAccountId ?? first));
  // The destination starts on an account in the source's own currency when one
  // exists, so the form never opens on a cross-currency pair by accident.
  const initialTo =
    existing?.toAccountId
    ?? app.data.accounts.find((a) => a.id !== firstFrom?.id && a.currency === firstFrom?.currency)?.id
    ?? app.data.accounts.find((a) => a.id !== (fromAccountId ?? first))?.id ?? '';
  // The destination is chosen in currency, then wallet, then the account inside
  // it — a wallet alone cannot express "a currency I have no wallet in yet".
  const [toCurrency, setToCurrency] = useState<CurrencyCode | null>(
    existing ? (app.data.accounts.find((a) => a.id === initialTo)?.currency ?? null) : null,
  );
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

  // The one place that decides where a transfer can land, shared with the add
  // sheet, so the rule is not re-derived in the UI.
  const destCurrency = toCurrency ?? fromAccount?.currency ?? '';
  const dest = transferDestination(app.data, from, destCurrency, toWallet);
  const destCurrencyChoices = [...new Set([
    ...(fromAccount ? [fromAccount.currency] : []),
    ...app.activeCurrencies,
    ...app.data.accounts.map((a) => a.currency),
  ])];
  const walletChoices = dest.wallets.map((w) => ({ value: w.id, label: `${w.emoji} ${w.name}` }));
  // Only accounts in the chosen wallet and currency, minus the source: an
  // account cannot be its own counterpart, and one of another currency can never
  // be the destination of this transfer.
  const toAccountChoices = dest.accounts.map((a) => ({
    value: a.id,
    label: `${a.emoji} ${a.name} (${a.currency})`,
  }));

  /** Move the destination to a currency and clear anything that no longer fits. */
  const chooseDestCurrency = (c: CurrencyCode) => {
    const next = transferDestination(app.data, from, c);
    setToCurrency(c);
    setArrivesTouched(false);
    setToWallet(next.wallets[0]?.id ?? '');
    setTo(next.accounts[0]?.id ?? '');
  };

  /** The arriving figure the rate implies, or the source figure when the user
      types the destination instead. The arithmetic is `money.ts`'s, so both
      transfer editors round the same way. */
  const impliedTo = (fromAmount: number): string =>
    toAccount ? transferToAmount(fromAmount, toAccount.currency, fx) : '';

  const impliedFrom = (toAmount: number): string =>
    fromAccount ? transferFromAmount(toAmount, fromAccount.currency, fx) : '';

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
      title={existing ? t('x.editTransfer') : t('x.addTransfer')}
      subtitle={t('e.transferSub')}
    >
      {existing ? (
        <Field label={t('e.fromTo')}>
          <Text style={[s.locked, { color: p.text2 }]}>
            {fromAccount?.name ?? '—'} → {toAccount?.name ?? '—'}. Delete and record it again to
            move a transfer to different accounts.
          </Text>
        </Field>
      ) : (
        <>
          <Field label={t('e.from')}>
            <ListPicker
              options={accountChoices}
              value={from}
              onChange={(v) => {
                setFrom(v);
                setArrivesTouched(false);
                if (toCurrency) {
                  // Keep the chosen destination currency; drop a destination
                  // account that no longer fits, or was the new source.
                  const ok = app.data.accounts.find(
                    (x) => x.id === to && x.id !== v && x.currency === toCurrency,
                  );
                  if (!ok) {
                    const w = app.data.wallets.find((x) => x.currency === toCurrency);
                    setToWallet(w?.id ?? '');
                    setTo(app.data.accounts.find((x) => x.walletId === w?.id && x.currency === toCurrency && x.id !== v)?.id ?? '');
                  }
                } else {
                  // No explicit choice: the destination follows the source.
                  const next = app.data.accounts.find((x) => x.id !== v && x.currency === app.data.accounts.find((a) => a.id === v)?.currency)
                    ?? app.data.accounts.find((x) => x.id !== v);
                  setTo(next?.id ?? '');
                  setToWallet(next?.walletId ?? '');
                }
              }}
              placeholder={t('e.pickAccount')}
              searchPlaceholder={t('q.searchAccounts')}
              accessibilityLabel={t('a.fromAccount')}
            />
          </Field>

          {/* The currency before the wallet. A transfer can land in any currency
              the user keeps, not only one that already has a wallet — otherwise a
              currency with no wallet yet is invisible and the money has nowhere
              to go. */}
          <Field label={t('e.toCurrency')}>
            <ListPicker
              options={currencyChoiceOptions(destCurrencyChoices)}
              value={destCurrency}
              onChange={chooseDestCurrency}
              placeholder={t('e.pickCurrency')}
              searchPlaceholder={t('q.searchCurrencies')}
              accessibilityLabel={t('a.destCurrency')}
            />
          </Field>

          {dest.wallets.length ? (
            <Field label={t('e.toWallet')}>
              <ListPicker
                options={walletChoices}
                value={toWallet}
                searchable={false}
                onChange={(v) => {
                  setToWallet(v);
                  setArrivesTouched(false);
                  // Follow the wallet to its first usable account, so the next
                  // step never sits on a stale account from the previous wallet.
                  setTo(app.data.accounts.find((a) => a.walletId === v && a.currency === destCurrency && a.id !== from)?.id ?? '');
                }}
                placeholder={t('e.pickWallet')}
                accessibilityLabel={t('a.destWallet')}
              />
            </Field>
          ) : null}

          <Field label={t('e.toAccount')}>
            <ListPicker
              options={toAccountChoices}
              value={to}
              searchable={false}
              onChange={(v) => {
                setTo(v);
                setArrivesTouched(false);
              }}
              placeholder={t('e.pickAccount')}
              searchPlaceholder={t('q.searchAccounts')}
              accessibilityLabel={t('a.destAccount')}
            />
            {toAccountChoices.length === 0 ? (
              <Text style={[s.locked, { color: p.text2 }]}>
                {dest.needsWallet
                  ? `You have no ${destCurrency} wallet yet. Add one, and an account in it, before sending.`
                  : `That wallet has no other ${destCurrency} account to receive the money.`}
              </Text>
            ) : null}
          </Field>
        </>
      )}

      <Field label={fromAccount ? `Amount · ${fromAccount.currency}` : 'Amount'} error={errorFor(error, 'amount')}>
        <TextField
          value={amount}
          onChangeText={onAmountChange}
          money={fromAccount?.currency ?? app.primaryCurrency}
          placeholder="0.00"
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      {crossCurrency ? (
        <Field label={toAccount ? `Arrives · ${toAccount.currency}` : 'Arrives'} error={errorFor(error, 'arrives') || errorFor(error, 'amount')}>
          <TextField
            value={arrives}
            onChangeText={onArrivesChange}
            money={toAccount?.currency ?? app.primaryCurrency}
            placeholder="0.00"
            invalid={Boolean(errorFor(error, 'arrives') || errorFor(error, 'amount'))}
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
                At the market rate: 1 {fromAccount?.currency} = {fx.toFixed(4)}{' '}
                {toAccount?.currency} ({app.ratesAge}). Edit it if your bank delivered
                something different.
              </>
            )}
          </Text>
        </Field>
      ) : null}

      <Field label={t('e.date')} error={errorFor(error, 'date')}>
        <DateField
          value={date}
          onChange={setDate}
          accessibilityLabel={t('e.date')}
          maxYear={app.data.today.getFullYear() + 1}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

      <Field label={t('e.note')}>
        <TextField value={note} onChangeText={setNote} placeholder={t('e.optional')} />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? t('x.saveChanges') : t('x.addTransfer')}
        onPress={save}
        disabled={!valid}
        hint={
          valid
            ? undefined
            : crossCurrency && !(Number.isFinite(parsedTo) && parsedTo > 0)
              ? 'Enter what arrives in the other account.'
              : 'Enter an amount greater than zero.'
        }
      />
      {existing ? <DeleteButton label={t('e.deleteTransfer')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- holding ---------------- */

export function HoldingEditor({ id, accountId, symbol, type: typePrefill, offMarket }: {
  id?: string;
  accountId?: string;
  symbol?: string;
  /** A type to start the hand-entry on, when the caller already knows it — the
      add sheet's off-market door opens straight on the type the user picked. */
  type?: HoldingType;
  /** Opened as an off-market entry: start in the hand-entry fields rather than
      the catalogue search, because the caller has said the thing is not listed. */
  offMarket?: boolean;
}) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.holdings.find((h) => h.id === id) : undefined;

  // Investment accounts only: a position in a current account would fold a
  // share price into a cash balance, which the mutation layer also refuses.
  const investAccounts = app.data.accounts.filter((a) => a.type === 'Investment');

  // A symbol from the caller (the add sheet's picker) is a catalogue hit, so it
  // arrives already chosen: the search box is filled with it and the instrument
  // is the match. The user lands on the quantity and price, not on re-finding
  // the thing they just tapped.
  const preset = !existing && symbol
    ? INSTRUMENTS.find((i) => i.symbol === symbol) ?? null
    : null;

  const [accId, setAccId] = useState(existing?.accountId ?? accountId ?? investAccounts[0]?.id ?? '');
  const [pick, setPick] = useState<Instrument | null>(preset);
  const [q, setQ] = useState(preset?.symbol ?? '');
  const [qty, setQty] = useState(existing ? qtyText(existing.qty) : '');
  const [avg, setAvg] = useState(existing ? String(existing.avg) : '');
  const [price, setPrice] = useState(existing ? String(existing.price) : '');
  // The figure people actually think in: "I put £500 in". Typing it works out the
  // quantity and the average paid from whichever of them the user also gave, and
  // typing a quantity or an average works out the amount — the same coupling the
  // trade form uses, but over the cost basis (amount = quantity × average paid),
  // not the trade's own price, because a holding has a cost and a market value at
  // once and it is the cost that the amount has to agree with. An existing holding
  // arrives with its own amount reconstructed from quantity × average.
  const [amount, setAmount] = useState(
    existing ? String(round2(existing.qty * existing.avg)) : '',
  );
  const [anchor, setAnchor] = useState<PositionAnchor>('amount');
  const [excluded, setExcluded] = useState(!!existing?.excluded);
  const [error, setError] = useState<string | null>(null);
  // Entering an instrument by hand. The search is a catalogue, and a catalogue is
  // never complete: a small fund, a private holding, a bond the provider does not
  // carry. Without this the only way to track one was to pick a wrong instrument
  // and rename it. Opened by the "Enter it by hand" button, and by the add
  // sheet's off-market entry, which is the same door.
  const [manual, setManual] = useState(!!offMarket);
  const [mSymbol, setMSymbol] = useState('');
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState<HoldingType>(typePrefill ?? 'Stock');
  const [mCurrency, setMCurrency] = useState<CurrencyCode>(app.primaryCurrency as CurrencyCode);
  const [mSector, setMSector] = useState('');
  // The terms of a fixed deposit or treasury bill, when the type is one of those.
  // Kept apart from the quantity and price fields because a fixed-term investment
  // has neither: it has a principal in and a face value out, over a run of dates.
  const [tPrincipal, setTPrincipal] = useState(existing?.term ? String(existing.term.principal) : '');
  const [tFace, setTFace] = useState(existing?.term ? String(existing.term.faceValue) : '');
  const [tStart, setTStart] = useState(existing?.term?.start ?? ymd(app.data.today));
  const [tMaturity, setTMaturity] = useState(existing?.term?.maturity ?? '');
  const [tRate, setTRate] = useState(
    existing?.term?.rate !== undefined ? String(existing.term.rate) : '',
  );
  // A treasury bill is sold at a discount, not a rate, so it carries the price it
  // was bought at (as a percent of face). Fixed deposits do not use it. An
  // existing bill arrives with its discount reconstructed from its own terms.
  const [tPrice, setTPrice] = useState(() => {
    if (existing?.term && existing.type === 'Treasury bill') {
      const pct = termPricePct(existing.term);
      return pct !== undefined ? String(round2(pct)) : '';
    }
    return '';
  });
  // Which of the coupled term figures the user last typed: the rate (deposit) or
  // the discount (bill), against the face value. The same idea as the transfer's
  // "arrivesTouched" — the side they entered wins, and the other follows.
  const [tAnchor, setTAnchor] = useState<'face' | 'terms'>('face');
  // How the deposit's rate is quoted, and whether its interest is posted
  // automatically. Kept with the term so the holding screen and the posted
  // entries agree about the same figures.
  const [tRateType, setTRateType] = useState<RateType>(existing?.term?.rateType ?? 'AER');
  const [tAutoPost, setTAutoPost] = useState<AutoPostFrequency | undefined>(existing?.term?.autoPost);
  // A fund or money-market line earns a yield rather than only moving with a
  // quote. The rate and its labelling are held here, apart from the fixed-term
  // fields, because these types have no principal or maturity.
  const [incRate, setIncRate] = useState(existing?.rate !== undefined ? String(existing.rate) : '');
  const [incRateType, setIncRateType] = useState<RateType>(existing?.rateType ?? 'AER');
  const [incStart, setIncStart] = useState(existing?.rateStart ?? ymd(app.data.today));
  // A fund or money-market line earns income, so its interest is always posted on
  // a schedule — there is no "off". A new one posts daily; an existing one keeps
  // the frequency it was saved with, falling back to daily for one saved before a
  // frequency was required.
  const [incAutoPost, setIncAutoPost] = useState<AutoPostFrequency>(existing?.autoPost ?? 'daily');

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
    const local = suggestInstruments(INSTRUMENTS, needle);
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

  // What the form will save as the instrument. Either a catalogue hit or, when
  // the user is entering one by hand, the fields they typed. One value, so the
  // save path below does not have to know which door was used.
  //
  // A fixed-term investment is not quoted, so it has no ticker: a name alone is
  // enough, and the symbol falls back to the name so the holding still has the
  // identifier the rest of the app keys on. Everything else still needs both.
  const manualName = mName.trim();
  const manualSymbol = mSymbol.trim() || (hasSymbol(mType) ? '' : manualName);
  // The sector is only read back for a type that has one: a sector typed while
  // the type was Stock is not carried onto a coin the user then switched to,
  // because the field is not shown and the value would be a leftover.
  const manualSector = hasSector(mType) ? mSector.trim() : '';
  const manualInstrument: Instrument | null =
    manual && manualSymbol && manualName
      ? {
          symbol: manualSymbol.toUpperCase(),
          name: manualName,
          type: mType,
          currency: mCurrency,
          exchange: 'By hand',
          sector: manualSector || undefined,
        }
      : null;
  const picked = manual ? manualInstrument : pick;

  // The hand-entry autocomplete. The catalogue is not complete, but most things
  // people type are in it, and typing a symbol by hand when the catalogue already
  // knows it is the friction this removes: a match is offered under the fields
  // and one tap fills the symbol, the name, the type, the sector and the currency.
  // It reads the same catalogue and the same ranking as the search box, so a
  // symbol sorts the same in both.
  const manualNeedle = mSymbol.trim() || mName.trim();
  const manualSuggestions = manual
    ? suggestInstruments(INSTRUMENTS, manualNeedle, 5)
      .filter((i) => i.symbol !== manualSymbol.toUpperCase() || i.name !== manualName)
    : [];
  const useSuggestion = (i: Instrument) => {
    setMSymbol(i.symbol);
    setMName(i.name);
    setMType(i.type);
    setMCurrency(i.currency);
    setMSector(i.sector ?? '');
  };

  const num = (s: string) => {
    const v = Number.parseFloat(s.replace(/[^0-9.]/g, ''));
    return Number.isFinite(v) ? v : NaN;
  };

  // A fixed-term investment is a different shape of thing, so the form changes
  // shape with it: the terms replace the quantity and price. `termMode` is driven
  // by the type — the one on a catalogue hit, or the one chosen by hand — so it
  // is never a separate switch the user could leave disagreeing with the type.
  // In hand-entry the typed type counts even before a symbol is filled in, so
  // "add a fixed deposit" lands on the deposit fields rather than on the sizing
  // fields the user would then have to leave.
  const activeType: HoldingType = existing?.type ?? picked?.type ?? (manual ? mType : 'Stock');
  // The form's shape follows the type, decided in one place: a fixed-term
  // investment shows its terms, a fund or money-market line earns a rate, and
  // only an equity shows a Sector. Reading the rule here rather than gating each
  // field by hand is what keeps the shape honest as types are added.
  const fields = instrumentFields(activeType);
  const termMode = fields.terms;
  // The autocomplete block, one element used under whichever field is being
  // typed in. Null for a fixed-term investment, which is named rather than
  // listed, so there is no catalogue to match it against.
  const catalogueMatches =
    !termMode && manualSuggestions.length > 0 ? (
      <Field label={t('e.matches')}>
        <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {manualSuggestions.map((i) => (
            <Row
              key={`${i.symbol}:${i.exchange}`}
              onPress={() => useSuggestion(i)}
              title={`${i.symbol} · ${i.name}`}
              subtitle={`${typeLabel(i.type)} · ${i.currency} · ${i.exchange}`}
              accessibilityLabel={`Use ${i.symbol}, ${i.name}`}
            />
          ))}
        </ScrollView>
      </Field>
    ) : null;
  // A fund or money-market line earns income: it gets a rate and a posting
  // schedule, but keeps its quantity and price because it is still a quoted
  // position. This is the second door onto the same interest machinery.
  const incomeMode = fields.income;
  const incRateV = num(incRate);
  // The principal the rate is measured on, and a live preview of what it earns.
  // A unit-priced income type (a money-market line) is sized by quantity × average
  // paid; a mutual fund is entered by the amount invested. The same figures the
  // save path builds, so the preview and the saved holding agree.
  const incPrincipal = fields.units ? num(qty) * num(avg) : num(amount);
  const incPlan: InterestPlan | undefined = (() => {
    if (!(incomeMode && Number.isFinite(incRateV) && Number.isFinite(incPrincipal) && incPrincipal > 0)) return undefined;
    // Editing a holding whose rate is being changed: the preview carries the same
    // forward-only schedule the save will write, so a past period still reads at
    // the rate it had and the two never disagree.
    const today = ymd(app.data.today);
    const schedule =
      existing && existing.rate !== incRateV
        ? recordRateChange({ ...existing, rateStart: incStart }, incRateV, today, `${app.data.today.getFullYear()}-01-01`).rateChanges
        : existing?.rateChanges;
    return {
      principal: incPrincipal,
      rate: incRateV,
      ...(schedule && schedule.length ? { rateChanges: schedule } : {}),
      start: incStart,
      autoPost: incAutoPost,
      // Editing a fund that was topped up, the preview reads its history so the
      // accrued figure matches the holding screen rather than assuming a single
      // principal for the whole span.
      ...(existing ? { trades: (app.data.trades ?? []).filter((t) => t.holdingId === existing.id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) } : {}),
    };
  })();
  const termCurrency: CurrencyCode = existing?.currency ?? picked?.currency ?? (app.primaryCurrency as CurrencyCode);
  const tPrincipalV = num(tPrincipal);
  const tFaceV = num(tFace);
  const tRateV = num(tRate);
  const tPriceV = num(tPrice);
  // A treasury bill is priced by its discount, a fixed deposit by its rate. Both
  // couple to the face value, but the second figure differs.
  const bill = activeType === 'Treasury bill';
  // The face value the form will save: the side the user typed wins and the other
  // follows. Type a rate (a deposit) or a discount (a bill) and the face value is
  // worked out; type the face value and the rate or discount is. One value, so the
  // preview and the save agree.
  const faceFromRate = Number.isFinite(tPrincipalV) && tPrincipalV > 0
    ? bill
      ? Number.isFinite(tPriceV) && tPriceV > 0
        ? (tPrincipalV * 100) / tPriceV
        : NaN
      : Number.isFinite(tRateV)
        ? faceValueFromRate(tPrincipalV, tRateV, tStart, tMaturity)
        : NaN
    : NaN;
  const derivedFace = tAnchor === 'terms' && Number.isFinite(faceFromRate)
    ? faceFromRate
    : Number.isFinite(tFaceV) && tFaceV > 0
      ? tFaceV
      : faceFromRate;
  // The annual rate the term reports: the one the user gave, or one derived from
  // the money and the dates — so a bill entered by its discount still shows a
  // yield, and a deposit entered by its maturity amount still shows its rate.
  const storedRate = Number.isFinite(tRateV)
    ? tRateV
    : Number.isFinite(tPrincipalV) && Number.isFinite(derivedFace)
      ? rateFromFaceValue(tPrincipalV, derivedFace, tStart, tMaturity)
      : undefined;
  const builtTerm: Term | undefined =
    termMode && Number.isFinite(tPrincipalV) && Number.isFinite(derivedFace)
      ? {
          principal: tPrincipalV,
          faceValue: derivedFace,
          start: tStart,
          maturity: tMaturity,
          ...(storedRate !== undefined && Number.isFinite(storedRate) ? { rate: storedRate } : {}),
          ...(Number.isFinite(tRateV) ? { rateType: tRateType } : {}),
          ...(tAutoPost ? { autoPost: tAutoPost } : {}),
        }
      : undefined;
  // What the position is worth today, so the user sees the interest accrued so
  // far — not the face value it has not reached yet.
  const todayIso = ymd(app.data.today);
  const termNowValue = builtTerm ? termAccruedValue(builtTerm, todayIso) : NaN;
  const termGain = builtTerm ? termInterest(builtTerm) : NaN;
  const termSpanDays = builtTerm ? daysBetween(builtTerm.start, builtTerm.maturity) : undefined;

  // The four sizing fields, kept consistent as the user types. The coupling is
  // over the cost basis: the amount, the quantity and the average paid, of which
  // the one the user is fixing (the anchor) stays and one other follows. The
  // current price is left alone — it is what the position is worth, not what it
  // cost, so it never moves the amount. `reconcilePosition` finishes the job at
  // save, filling any figure still blank.
  const onAmount = (v: string) => {
    const next = resolvePosition({ amount: v, qty, avg, price }, 'amount');
    setAnchor('amount');
    setAmount(next.amount);
    setQty(next.qty);
    setAvg(next.avg);
    setPrice(next.price);
  };
  const onQty = (v: string) => {
    const next = resolvePosition({ amount, qty: v, avg, price }, 'qty');
    setAnchor('qty');
    setAmount(next.amount);
    setQty(next.qty);
    setAvg(next.avg);
    setPrice(next.price);
  };
  // The average paid is its own anchor, not the quantity's twin: with a quantity
  // it re-derives the amount, and with an amount it re-derives the quantity, so
  // "I paid £12.50 for 40" and "£500 at £12.50" both settle.
  const onAvg = (v: string) => {
    const next = resolvePosition({ amount, qty, avg: v, price }, 'avg');
    setAnchor('avg');
    setAmount(next.amount);
    setQty(next.qty);
    setAvg(next.avg);
    setPrice(next.price);
  };
  const onPrice = (v: string) => {
    const next = resolvePosition({ amount, qty, avg, price: v }, anchor);
    setAmount(next.amount);
    setQty(next.qty);
    setAvg(next.avg);
    setPrice(next.price);
  };

  // The term figures are coupled the same way the sizing fields are: the box the
  // user edits is the anchor and the other follows. Editing the rate (a deposit)
  // or the discount (a bill) grows the face value; editing the face value works
  // the rate or discount back. The principal is independent — it is the amount in.
  const onTermFace = (v: string) => {
    setTAnchor('face');
    setTFace(v);
    const fv = num(v);
    if (!Number.isFinite(fv) || fv <= 0 || !Number.isFinite(tPrincipalV) || tPrincipalV <= 0) return;
    if (bill) {
      const pct = pricePctFromFaceValue(tPrincipalV, fv);
      if (pct !== undefined) setTPrice(String(round2(pct)));
    } else {
      const r = rateFromFaceValue(tPrincipalV, fv, tStart, tMaturity);
      if (r !== undefined) setTRate(String(round2(r)));
    }
  };

  const onTermTerms = (v: string) => {
    setTAnchor('terms');
    if (bill) setTPrice(v);
    else setTRate(v);
    // The coupled half has to be written back into its box, or the form only
    // works one way: typing the rate would move the stored value but leave the
    // face field looking untouched.
    setTFace(faceFromTermsString(v, tStart, tMaturity));
  };

  // The face value worked out from a just-typed rate (a deposit) or discount (a
  // bill), over a run of dates, as text. `v` is passed in rather than read from
  // state because the caller is handling the change that sets it.
  const faceFromTermsString = (v: string, start: string, maturity: string): string => {
    if (!Number.isFinite(tPrincipalV) || tPrincipalV <= 0) return '';
    const t = num(v);
    if (!Number.isFinite(t) || t <= 0) return '';
    if (bill) return String(round2((tPrincipalV * 100) / t));
    const fv = faceValueFromRate(tPrincipalV, t, start, maturity);
    return Number.isFinite(fv) ? String(round2(fv)) : '';
  };

  // The face value as text for a given date range, or '' when it cannot be worked
  // out. Kept as a helper so the two date handlers stay identical.
  const faceFromRateString = (start: string, maturity: string): string =>
    faceFromTermsString(bill ? tPrice : tRate, start, maturity);

  // Moving either date changes the years, so the derived side is restated even
  // though the user did not retype it — the same reason the transfer recomputes
  // the arriving amount when the rate moves.
  const onTermStart = (v: string) => {
    setTStart(v);
    if (tAnchor === 'terms') setTFace(faceFromRateString(v, tMaturity));
  };
  const onTermMaturity = (v: string) => {
    setTMaturity(v);
    if (tAnchor === 'terms') setTFace(faceFromRateString(tStart, v));
  };

  const save = () => {
    // A fixed-term investment is one whole thing, not units: the sizing boxes
    // are not on screen at all, so `reconcilePosition` — which reads the amount,
    // quantity and two prices and refuses when the amount is missing — must not
    // run for a term. Running it anyway is what made every save of a fixed
    // deposit or treasury bill fail with "Enter the amount invested", on a form
    // with no amount box to fill.
    /* A blank current price and a live quote: the quote is what the amount
       divides into, so "I put £500 in" of a £50 share is ten shares rather than
       one unit at £500. A hand-entered instrument has no quote, so it keeps the
       single-unit shape. */
    const quoted = picked?.symbol ? priceOf(app.data.quotes ?? null, picked.symbol, 0).price : 0;
    const rec = termMode
      ? ({ ok: true as const, qty: 1, avg: NaN, price: NaN })
      : reconcilePosition({ amount, qty, avg, price }, quoted);
    if (!rec.ok) {
      setError(rec.error);
      return;
    }
    const principal = Number.isFinite(tPrincipalV) ? tPrincipalV : NaN;
    const result = existing
      ? app.updateHolding(existing.id, {
          qty: termMode ? existing.qty : rec.qty,
          avg: termMode ? existing.avg : rec.avg,
          price: termMode ? existing.price : rec.price,
          ...(termMode && builtTerm ? { term: builtTerm } : {}),
          excluded,
          // Only an income holding carries a rate; the fields are hidden for
          // everything else, so nothing is written for a stock.
          ...(incomeMode
            ? {
                rate: Number.isFinite(incRateV) ? incRateV : null,
                rateType: incRateType,
                rateStart: incStart,
                autoPost: incAutoPost,
              }
            : {}),
        })
      : app.addHolding({
          accountId: accId,
          type: picked?.type ?? 'Stock',
          symbol: picked?.symbol ?? '',
          name: picked?.name ?? '',
          // A fixed-term investment is one whole thing, not units: it is saved as
          // a single unit whose price is the principal, and its value is accrued
          // from the terms from there on. A quantity is meaningless for a deposit.
          qty: termMode ? 1 : rec.qty,
          avg: termMode ? principal : rec.avg,
          price: termMode ? principal : rec.price,
          currency: picked?.currency ?? app.primaryCurrency,
          sector: picked?.sector,
          excluded,
          ...(termMode && builtTerm ? { term: builtTerm } : {}),
          ...(incomeMode && Number.isFinite(incRateV) ? { rate: incRateV } : {}),
          ...(incomeMode ? { rateType: incRateType, rateStart: incStart, autoPost: incAutoPost } : {}),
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
      <Sheet onClose={() => nav.back()} title={t('e.addHolding')}>
        <Text style={[s.locked, { color: p.text2 }]}>
          You need an investment account first. Add one, or set an account's type to
          Investment.
        </Text>
        <Button label={t('e.close')} variant="ghost" onPress={() => nav.back()} />
      </Sheet>
    );
  }

  // The type is only settled once a catalogue hit is picked or the user is
  // entering one by hand; during the search nothing is chosen yet, so the title
  // stays generic rather than naming the fallback type.
  const titleType = existing?.type ?? picked?.type ?? (manual ? mType : undefined);

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? t('x.editHolding') : titleType ? t('x.addType', { type: typeTitleCase(typeLabel(titleType)) }) : t('e.addHolding')}
      subtitle={
        termMode
          ? 'What went in, what comes out, and the dates between. Its value accrues rather than being quoted.'
          : 'A position in an instrument. Prices are what you enter until a quote feed is connected.'
      }
    >
      {existing ? (
        <FieldGroup label={t('e.theInstrument')}>
          <Field label={t('e.instrument')}>
            <Text style={[s.locked, { color: p.text2 }]}>
              {holdingLabel(existing)}
              {holdingLabel(existing) !== existing.name ? ` · ${existing.name}` : ''} ({existing.type}, {existing.currency})
            </Text>
          </Field>
        </FieldGroup>
      ) : (
        <>
          {/* Search first, by hand second. The search is the fast path and stays
              on screen; the hand-entry fields only appear when the user asks for
              them, so the common case is not buried under five more inputs. */}
          {!manual ? (
            <FieldGroup label={t('e.findIt')}>
              <Field label={t('e.search')}>
                <TextField value={q} onChangeText={setQ} placeholder={t('e.symbolOrName')} autoCapitalize="characters" autoFocus />
              </Field>
              {/* The search only offers the three venues the app prices; saying
                  so here is what stops "no results" reading as "broken". */}
              <Text style={[s.locked, { color: p.text3 }]}>{t('e.markets')}</Text>
              {results.length > 0 ? (
                <Field label={searching ? 'Results · searching the market…' : 'Results'}>
                  <ListPicker
                    options={results.map((i) => ({
                      value: `${i.symbol}:${i.exchange}`,
                      label: `${i.symbol} · ${i.name} · ${i.exchange}`,
                    }))}
                    value={pick ? `${pick.symbol}:${pick.exchange}` : ''}
                    onChange={(key) => setPick(results.find((i) => `${i.symbol}:${i.exchange}` === key) ?? null)}
                    placeholder={t('e.pickResult')}
                    searchPlaceholder={t('q.searchResults')}
                    accessibilityLabel={t('q.searchResults')}
                  />
                </Field>
              ) : needle ? (
                <Text style={[s.locked, { color: p.text2 }]}>Nothing matches "{q}".</Text>
              ) : null}
              {picked ? (
                <Field label={t('e.selected')}>
                  <Text style={[s.locked, { color: p.text2 }]}>
                    {picked.symbol} · {picked.name} ({picked.type}, {picked.currency}, {picked.exchange})
                  </Text>
                </Field>
              ) : null}
              {/* The way out of "the catalogue does not have it". Shown as soon
                  as the search comes back empty — the dead end is the moment the
                  button is wanted, and asking the user to notice a link elsewhere
                  would mean they never find it. */}
              {needle && results.length === 0 ? (
                <Button label={t('e.enterByHand')} onPress={() => setManual(true)} />
              ) : null}
            </FieldGroup>
          ) : (
            <FieldGroup label={t('e.theInstrument')}>
              {/* The type comes first when entering by hand, because it decides
                  the shape of everything below: pick a fixed deposit and the
                  quantity and price give way to a principal, a rate and dates.
                  Buried under the name it read as a stock form with an odd field
                  in it, which is exactly the confusion this order removes. */}
              <Field label={t('e.type')}>
                <TypePicker value={mType} onChange={setMType} />
              </Field>
              {/* A fixed-term investment is named and a mutual fund is entered by
                  the amount put in, so neither is asked for a ticker — a saver
                  knows "I put £500 in the HSBC Global Strategy", not its ticker.
                  The mutation falls back to the name when the symbol is blank, so
                  the holding still has the identifier the app keys on. */}
              {fields.symbol ? (
                <Field label={t('e.symbol')}>
                  <TextField value={mSymbol} onChangeText={setMSymbol} placeholder={t('e.symbolPh')} autoCapitalize="characters" autoFocus />
                </Field>
              ) : null}
              {/* The catalogue autocomplete sits directly under the field being
                  typed in, so a match is in reach rather than below the fold.
                  Its own bounded scroll keeps a long list from pushing the rest
                  of the form down. */}
              {fields.symbol ? catalogueMatches : null}
              <Field label={t('e.name')}>
                <TextField
                  value={mName}
                  onChangeText={setMName}
                  placeholder={termMode ? 'e.g. 1-year Fixed Deposit' : 'e.g. Vanguard S&P 500'}
                  autoFocus={!fields.symbol}
                />
              </Field>
              {/* A fund is entered by its name, so its matches follow the Name
                  field instead of the Symbol one it does not have. */}
              {!fields.symbol ? catalogueMatches : null}
              <Field label={t('e.pricedIn')}>
                <ListPicker
                  options={currencyOptions()}
                  value={mCurrency}
                  onChange={setMCurrency}
                  placeholder={t('e.pickCurrency')}
                  searchPlaceholder={t('q.searchCurrencies')}
                  accessibilityLabel={t('a.instrumentCurrency')}
                />
              </Field>
              {/* The Sector belongs to the instruments that have an industry to
                  file: a share, an ETF and a fund. A coin and a money-market line
                  are not equities, and a fixed-term investment has no slice in
                  the pie at all, so the field is not offered for them — a field
                  with nothing real to put in it just reads as the stock form. */}
              {fields.sector ? (
                <Field label={t('e.sector')}>
                  <TextField value={mSector} onChangeText={setMSector} placeholder={t('e.sectorPh')} />
                </Field>
              ) : null}
              {!termMode ? (
                <Button label={t('e.searchInstead')} variant="ghost" onPress={() => setManual(false)} />
              ) : null}
            </FieldGroup>
          )}
          <FieldGroup label={t('e.whereItLives')}>
            <Field label={t('e.account')}>
              <ListPicker
                options={investAccounts.map((a) => ({ value: a.id, label: `${a.emoji} ${a.name}`, hint: a.currency }))}
                value={accId}
                onChange={setAccId}
                placeholder={t('e.pickAccount')}
                searchPlaceholder={t('q.searchAccounts')}
                accessibilityLabel={t('e.account')}
              />
            </Field>
          </FieldGroup>
        </>
      )}
      {termMode ? (
        <FieldGroup label={t('e.theTerms')}>
          {/* A fixed-term investment has no quantity and no market price. What it
              has is what went in, what comes out, and the dates between. The
              form takes its shape from the type: a fixed deposit is sold by its
              rate, a treasury bill at a discount, and either figure can be
              worked out from the face value and back again. */}
          <Field label={`Principal · ${termCurrency}`} error={errorFor(error, 'principal')}>
            <TextField
              value={tPrincipal}
              onChangeText={setTPrincipal}
              money={termCurrency}
              placeholder={t('e.facePh')}
              invalid={Boolean(errorFor(error, 'principal'))}
            />
          </Field>
          <Field label={t('e.startDate')} error={errorFor(error, 'date')}>
            <DateField
              value={tStart}
              onChange={onTermStart}
              placeholder={t('e.pickStart')}
              accessibilityLabel={t('e.startDate')}
              maxDate={ymd(app.data.today)}
              invalid={Boolean(errorFor(error, 'date'))}
            />
          </Field>
          <Field label={t('e.maturity')} error={errorFor(error, 'date')}>
            <DateField
              value={tMaturity}
              onChange={onTermMaturity}
              placeholder={t('e.pickMaturity')}
              accessibilityLabel={t('e.maturity')}
              maxYear={new Date().getFullYear() + 30}
              minDate={tStart || undefined}
              invalid={Boolean(errorFor(error, 'date'))}
            />
          </Field>
          {bill ? (
            <Field label={t('e.pricePct')}>
              <TextField
                value={tPrice}
                onChangeText={onTermTerms}
                keyboardType="decimal-pad"
                placeholder={t('e.pricePctPh')}
              />
            </Field>
          ) : (
            <Field label={t('e.ratePct')}>
              <TextField
                value={tRate}
                onChangeText={onTermTerms}
                keyboardType="decimal-pad"
                placeholder={t('e.ratePctPh')}
              />
            </Field>
          )}
          <Field label={`Face value at maturity · ${termCurrency}`} error={errorFor(error, 'face')}>
            <TextField
              value={tFace}
              onChangeText={onTermFace}
              invalid={Boolean(errorFor(error, 'face'))}
              money={termCurrency}
              placeholder={bill ? 'Worked out from the purchase price' : 'Worked out from the rate'}
            />
          </Field>
          <Text style={[s.groupHint, { color: p.text3 }]}>
            {bill
              ? 'Type either the purchase price or the face value — the other follows.'
              : 'Type either the rate or the face value — the other follows.'}
          </Text>
          {!bill ? (
            <Field label={t('e.rateType')}>
              <Choice
                options={RATE_TYPES.map((t) => ({ value: t, label: t }))}
                value={tRateType}
                onChange={setTRateType}
              />
            </Field>
          ) : null}
          <Field label={t('e.autoPost')}>
            <Choice
              options={[
                { value: 'off', label: 'No' },
                ...AUTO_POST_FREQUENCIES.map((f) => ({ value: f, label: FREQ_LABELS[f] })),
              ]}
              value={tAutoPost ?? 'off'}
              onChange={(v) => setTAutoPost(v === 'off' ? undefined : (v as AutoPostFrequency))}
            />
          </Field>
          <Text style={[s.groupHint, { color: p.text3 }]}>
            {tAutoPost
              ? `Interest is added to the account ${FREQ_PHRASES[tAutoPost]}, from the start date.`
              : 'The deposit still accrues on the holding screen; nothing is added to the account.'}
          </Text>
          {builtTerm && Number.isFinite(termNowValue) ? (
            <View style={[s.termBox, { backgroundColor: p.surface2, borderColor: p.border }]}>
              <Text style={[s.locked, { color: p.text2 }]}>{t('e.worthToday')}</Text>
              <Text style={[s.termBig, { color: p.text }]}>
                {figure(termNowValue, termCurrency, ROW_ROOM)}
              </Text>
              <Text style={[s.locked, { color: p.text2 }]}>
                {figure(termGain, termCurrency, ROW_ROOM)} interest over{' '}
                {termSpanDays !== undefined ? `${termSpanDays} days` : 'the term'}
                {termRate(builtTerm) !== undefined ? ` · ${termRate(builtTerm)!.toFixed(2)}% a year` : ''}
              </Text>
            </View>
          ) : null}
        </FieldGroup>
      ) : (
        <FieldGroup label={t('e.thePosition')}>
          {/* The amount is the one figure people think in ("I invested £500"),
              so it is always asked for. Beside it, a unit-priced instrument asks
              for the quantity and the prices that size it — fill in either the
              quantity or the average paid and the other follows, and a position
              with only an amount is saved as one unit that cost it. A **mutual
              fund** is the exception: it is entered by the amount alone, because
              a saver knows what they put in, not how many units it bought, so
              the unit fields are not asked for (see logic/instrumentFields.ts).
              The current price is separate — what the position is worth, not what
              it cost. */}
          <Field label={`Amount invested · ${picked?.currency ?? app.primaryCurrency}`}>
            <TextField
              value={amount}
              onChangeText={onAmount}
              money={picked?.currency ?? app.primaryCurrency}
              placeholder={t('e.investedPh')}
            />
          </Field>

          {fields.units ? (
            <>
              <Field label={unitNoun(activeType)}>
                <TextField value={qty} onChangeText={onQty} keyboardType="decimal-pad" placeholder={t('e.qtyPh')} />
              </Field>

              <Field label={t('e.avgPrice')}>
                <TextField value={avg} onChangeText={onAvg} keyboardType="decimal-pad" placeholder={t('e.avgPh')} />
              </Field>

              <Field label={t('e.currentPrice')}>
                <TextField value={price} onChangeText={onPrice} keyboardType="decimal-pad" placeholder={t('e.currentPh')} />
              </Field>
            </>
          ) : null}
        </FieldGroup>
      )}

      {incomeMode ? (
        <FieldGroup label={t('e.theIncome')}>
          {/* A fund or a money-market line is held for its yield, not only for a
              price that may move. The rate the saver was quoted is worth keeping
              and labelling, and the schedule says when its interest lands in the
              account — the same machinery a fixed deposit uses. */}
          <Field label={t('e.ratePct')}>
            <TextField
              value={incRate}
              onChangeText={setIncRate}
              keyboardType="decimal-pad"
              placeholder={t('e.ratePh')}
            />
          </Field>
          <Field label={t('e.rateType')}>
            <Choice
              options={RATE_TYPES.map((t) => ({ value: t, label: t }))}
              value={incRateType}
              onChange={setIncRateType}
            />
          </Field>
          <Field label={t('e.incomeStarted')}>
            <DateField
              value={incStart}
              onChange={setIncStart}
              placeholder={t('e.pickIncomeStart')}
              accessibilityLabel={t('a.incomeStart')}
              maxDate={ymd(app.data.today)}
            />
          </Field>
          <Field label={t('e.autoPost')}>
            <Choice
              options={AUTO_POST_FREQUENCIES.map((f) => ({ value: f, label: FREQ_LABELS[f] }))}
              value={incAutoPost}
              onChange={(v) => setIncAutoPost(v as AutoPostFrequency)}
            />
          </Field>
          {incomeMode && Number.isFinite(incRateV) ? (
            <Text style={[s.locked, { color: p.text2 }]}>
              {`Interest is added to the account ${FREQ_PHRASES[incAutoPost]}, from ${incStart}.`}
            </Text>
          ) : null}
          {/* The calculation itself, before it is saved. The rate and the schedule
              are worth nothing to look at without a figure, and this is the moment
              the user is deciding — so the day's interest and the year's are shown
              here as well as on the holding screen. */}
          {incPlan ? (
            <View style={[s.termBox, { backgroundColor: p.surface2, borderColor: p.border }]}>
              <Text style={[s.locked, { color: p.text2 }]}>{t('e.earnsDay')}</Text>
              <Text style={[s.termBig, { color: p.text }]}>
                {figure(dailyInterest(incPlan, ymd(app.data.today)), termCurrency, ROW_ROOM)}
              </Text>
              <Text style={[s.locked, { color: p.text2 }]}>
                {figure(accruedInterest(incPlan, ymd(app.data.today)), termCurrency, ROW_ROOM)} accrued since {incStart} ·{' '}
                {figure(dailyInterest(incPlan, ymd(app.data.today)) * 365, termCurrency, ROW_ROOM)} a year at {incRateV.toFixed(2)}%
              </Text>
            </View>
          ) : null}
        </FieldGroup>
      ) : null}

      <Field label={t('e.includeTotals')}>
        <View style={s.toggleRow}>
          <Text style={[s.toggleHint, { color: p.text2 }]}>
            {excluded ? 'Left out of totals — still listed.' : 'Counted in totals.'}
          </Text>
          <Toggle on={!excluded} onPress={() => setExcluded((v) => !v)} accessibilityLabel={t('e.includeTotals')} />
        </View>
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? t('x.saveChanges') : t('x.saveHolding')}
        onPress={save}
        disabled={!existing && !picked}
      />
      {existing ? <DeleteButton label={t('e.deleteHolding')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/* ---------------- trade ---------------- */

/** Record a buy or a sell.

    This is the form that makes a position move. A holding on its own is a
    snapshot; a trade is what happened, and it moves the cash in the account as
    well as the units in the position, so the two cannot drift apart.

    The two things the form has to get right, and how it does:

    - **Where the money comes from.** A trade names the account it is booked in,
      and that account's currency is what the cash moves in. When the instrument
      is priced in something else — a US stock in a sterling account — the form
      says so and shows the rate it will use, rather than silently converting.
    - **A sell is bounded by what is held.** The quantity cannot exceed the
      position, and the mutation refuses it too, so a fat-fingered sell cannot
      invent units the user does not own. */
export function TradeEditor({
  accountId,
  holdingId,
  side: sidePrefill,
  tradeId,
}: {
  /** Pre-selected account, from the route. */
  accountId?: string;
  /** Pre-selected position, when opened from a holding. */
  holdingId?: string;
  /** Pre-selected side, so "Sell" from a holding opens on Sell. */
  side?: 'Buy' | 'Sell';
  /** A recorded trade being edited. When set, the account and the position are
      fixed — the trade keeps its place in history — and only the figures move. */
  tradeId?: string;
}) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();

  const investAccounts = app.data.accounts.filter((a) => a.type === 'Investment');
  const preHolding = holdingId ? app.data.holdings.find((h) => h.id === holdingId) : undefined;

  const existingTrade = tradeId ? (app.data.trades ?? []).find((t) => t.id === tradeId) : undefined;
  const editing = existingTrade !== undefined;
  const tradeHolding = existingTrade
    ? app.data.holdings.find((h) => h.id === existingTrade.holdingId)
    : undefined;

  // The edit's starting figures, read off the recorded trade. The amount is the
  // trade's own gross (units × price × rate), not its cash — cash carries the
  // charges, which the form holds in their own fields.
  const seedAmount = existingTrade
    ? String(Number((existingTrade.qty * existingTrade.price * existingTrade.fxRate).toFixed(8)))
    : '';
  const seedPct = (() => {
    if (!existingTrade || existingTrade.fxFee === undefined) return '';
    const gross = existingTrade.qty * existingTrade.price * existingTrade.fxRate;
    return gross > 0 ? String(Number(((existingTrade.fxFee / gross) * 100).toFixed(4))) : '';
  })();

  const [accId, setAccId] = useState(
    existingTrade?.holdingId
      ? tradeHolding?.accountId ?? accountId ?? ''
      : preHolding?.accountId ?? accountId ?? investAccounts[0]?.id ?? '',
  );
  const [side, setSide] = useState<'Buy' | 'Sell'>(existingTrade?.side ?? sidePrefill ?? 'Buy');
  const [pick, setPick] = useState<Instrument | null>(null);
  const [q, setQ] = useState('');
  // Entering an instrument by hand. The search is a catalogue, and a catalogue is
  // never complete: a small fund, a private holding, a bond the provider does not
  // carry. Without this, recording a trade in one meant picking a wrong
  // instrument and renaming it afterwards — or leaving the position out. The
  // holding editor has the same door; this is the form that actually moves money,
  // so the dead end mattered more here.
  const [manual, setManual] = useState(false);
  const [mSymbol, setMSymbol] = useState('');
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState<HoldingType>('Stock');
  const [mCurrency, setMCurrency] = useState<CurrencyCode>(app.primaryCurrency as CurrencyCode);
  const [mSector, setMSector] = useState('');
  const [amount, setAmount] = useState(seedAmount);
  const [qty, setQty] = useState(existingTrade ? qtyText(existingTrade.qty) : '');
  const [price, setPrice] = useState(existingTrade ? String(existingTrade.price) : '');
  /* The figure this form last put in the price box itself. A back-dated trade is
     priced from that day, but only while the box still holds the form's own
     figure: a price the user typed (or a recorded trade's price being corrected)
     is theirs, and a fetch must not quietly replace it. */
  const autoPrice = useRef(existingTrade ? String(existingTrade.price) : '');
  const [fee, setFee] = useState(existingTrade && existingTrade.fee > 0 ? String(existingTrade.fee) : '');
  // Pre-filled from the user's saved default, or left empty so the app is asking
  // for the rate rather than assuming one. The app never invents a fee. An edit
  // starts from the trade's own fee rate.
  const [fxFeePct, setFxFeePct] = useState(() =>
    existingTrade ? seedPct : app.settings.fxFeeRate > 0 ? String(app.settings.fxFeeRate * 100) : '',
  );
  const [saveFxDefault, setSaveFxDefault] = useState(false);
  const [date, setDate] = useState(existingTrade?.date ?? ymd(app.data.today));
  const [note, setNote] = useState(existingTrade?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  // Which of amount/quantity the user is fixing. The price is never the anchor,
  // so correcting it moves the other side of whatever is fixed.
  const [anchor, setAnchor] = useState<SizeAnchor>('amount');
  // The rate actually used for the dated trade, and where it came from, so a
  // back-dated conversion is not silently done at today's rate.
  const [histRate, setHistRate] = useState<number | null>(null);
  const [histNote, setHistNote] = useState<string | null>(null);

  // The positions in the chosen account. A sell picks one of these; a buy either
  // adds to one of them or opens a new one from the search.
  const positions = app.data.holdings.filter((h) => h.accountId === accId);
  const [heldId, setHeldId] = useState(existingTrade?.holdingId ?? preHolding?.id ?? '');

  const [results, setResults] = useState<Instrument[]>([]);
  const [searching, setSearching] = useState(false);

  const account = app.data.accounts.find((a) => a.id === accId);
  const needle = q.trim();
  useEffect(() => {
    if (!needle) {
      setResults([]);
      setSearching(false);
      return;
    }
    const local = suggestInstruments(INSTRUMENTS, needle);
    setResults(local);
    if (!app.quotesEnabled) return;
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      searchSymbols(needle, app.settings.quoteKey)
        .then((found) => {
          if (cancelled) return;
          const seen = new Set(found.map((i) => `${i.symbol}:${i.exchange}`));
          setResults([...found.slice(0, 12), ...local.filter((i) => !seen.has(`${i.symbol}:${i.exchange}`))]);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [needle, app.quotesEnabled, app.settings.quoteKey]);

  const num = (s: string) => {
    const v = Number.parseFloat(s.replace(/[^0-9.]/g, ''));
    return Number.isFinite(v) ? v : NaN;
  };

  // What the trade acts on. A position already held (add to it, or sell from it)
  // is a `Holding`; a new position is an `Instrument`, either a catalogue hit or —
  // when the user is entering one by hand — the fields they typed. One value, so
  // the sizing, the cash preview and the save path do not have to know which door
  // was used.
  const manualInstrument: Instrument | null =
    manual && mName.trim() && (mSymbol.trim() || !hasSymbol(mType))
      ? {
          symbol: (mSymbol.trim() || mName.trim()).toUpperCase(),
          name: mName.trim(),
          type: mType,
          currency: mCurrency,
          exchange: 'By hand',
          // Only an equity carries a sector; a coin or a money-market line has
          // none, so a value typed before the type was switched is not saved.
          sector: hasSector(mType) ? mSector.trim() || undefined : undefined,
        }
      : null;
  const chosen = manual ? manualInstrument : pick;

  // The hand-entry autocomplete, the same as the holding form's: a catalogue
  // match under the fields, one tap to fill the whole instrument. A trade only
  // ever acts on a quoted type, so this never applies to a fixed term.
  const manualNeedle = mSymbol.trim() || mName.trim();
  const manualSuggestions = manual
    ? suggestInstruments(INSTRUMENTS, manualNeedle, 5)
      .filter((i) => i.symbol !== (mSymbol.trim() || mName.trim()).toUpperCase() || i.name !== mName.trim())
    : [];
  const useSuggestion = (i: Instrument) => {
    setMSymbol(i.symbol);
    setMName(i.name);
    setMType(i.type);
    setMCurrency(i.currency);
    setMSector(i.sector ?? '');
  };
  // The autocomplete block, under the Symbol field the user is typing in, with
  // its own bounded scroll so a long list does not push the rest of the form
  // down.
  const catalogueMatches = manualSuggestions.length > 0 ? (
    <Field label={t('e.matches')}>
      <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {manualSuggestions.map((i) => (
          <Row
            key={`${i.symbol}:${i.exchange}`}
            onPress={() => useSuggestion(i)}
            title={`${i.symbol} · ${i.name}`}
            subtitle={`${typeLabel(i.type)} · ${i.currency} · ${i.exchange}`}
            accessibilityLabel={`Use ${i.symbol}, ${i.name}`}
          />
        ))}
      </ScrollView>
    </Field>
  ) : null;

  const held = positions.find((h) => h.id === heldId);
  const currency = held?.currency ?? chosen?.currency ?? account?.currency ?? 'GBP';
  // The type the trade acts on, for the unit label. A sell or a top-up acts on
  // the position held; a new buy on the instrument picked. Read after `held`, so
  // the label says "Shares" for a share and "Units" for a coin.
  const tradeType: HoldingType = held?.type ?? chosen?.type ?? 'Stock';
  const crossCurrency = !!account && currency !== account.currency;
  const fxRate = account ? fxBetween(app.data.rates, currency, account.currency) : 1;
  const targetQty = held?.qty ?? 0;
  // How many units a sell may take. For a new sale that is the position now; for
  // an edited sale it is what the position held *before* that sale, since the
  // recorded sale has already reduced the position.
  const sellCeiling = (() => {
    if (side !== 'Sell' || !held) return targetQty;
    if (!existingTrade || existingTrade.holdingId !== held.id) return targetQty;
    const own = (app.data.trades ?? []).filter((t) => t.holdingId === held.id);
    const opening = positionOpening(held, own);
    return unitsBeforeTrade(app.data.trades ?? [], opening, existingTrade.id);
  })();
  const canSubmit = side === 'Sell' ? !!held : !!held || !!chosen;

  // The rate actually used: the dated one when the feed found one for this
  // trade's day, the live one otherwise. Defined here, before the cash preview,
  // so the preview and the saved trade cannot disagree about the rate.
  const usedRate = histRate ?? fxRate;

  const qv = num(qty);
  const pv = num(price);
  const fv = num(fee) || 0;

  // The FX conversion fee, on the converted amount, when the instrument's
  // currency differs from the account's. The rate is the user's own — taken
  // from their default and editable here — and shown so they see the real cost
  // of a cross-currency trade before saving.
  const converted = Number.isFinite(qv) && Number.isFinite(pv) ? qv * pv * usedRate : 0;
  const fxRatePct = num(fxFeePct);
  const fxRateFraction = fxRatePct !== undefined && fxRatePct >= 0 ? fxRatePct / 100 : 0;
  const conversionFee = crossCurrency ? fxFee(converted, fxRateFraction) : 0;
  const charges = fv + conversionFee;
  const cash = side === 'Buy' ? -(converted + charges) : converted - charges;

  // The three sizing fields, kept consistent as the user types. Each handler
  // records what the user is fixing, then derives what it can.
  //
  // The **price is the reference** on a buy: it is seeded from the market when
  // the form opens, and then the amount and the shares derive from it —
  // `amount = shares × price`. So typing a share count fills the amount in, and
  // typing an amount works the share count out. The price does not move as those
  // two are edited; it is what the market says, not a third free variable.
  //
  // The one exception is a buy with **no** price to reference — nothing in the
  // catalogue or the feed knows it, so the field is blank. There the two figures
  // the user does know (what they spent and how many shares) imply the price.
  //
  // On a **sell** the shares are the fact and the price is the position's own, so
  // the amount follows from the two.
  const onAmount = (v: string) => {
    setAnchor('amount');
    setAmount(v);
    if (side === 'Buy' && !price) {
      const p = derivePrice(v, qty, usedRate);
      if (p) {
        setPrice(p);
        return;
      }
    }
    const next = resolveSize({ amount: v, qty, price }, 'amount', usedRate);
    setQty(next.qty);
    setPrice(next.price);
  };
  const onQty = (v: string) => {
    setAnchor('qty');
    setQty(v);
    if (side === 'Buy' && !price) {
      const p = derivePrice(amount, v, usedRate);
      if (p) {
        setPrice(p);
        return;
      }
    }
    const next = resolveSize({ amount, qty: v, price }, 'qty', usedRate);
    setAmount(next.amount);
    setPrice(next.price);
  };

  const valid =
    !!account && canSubmit && Number.isFinite(qv) && qv > 0 && Number.isFinite(pv) && pv >= 0 &&
    (side === 'Buy' || qv <= sellCeiling + 1e-9);

  // The price is not a field the user types: it is what the market says, or —
  // for a sell with no quote — the price last recorded on the position, which is
  // the app's own fact and stands in for a quote exactly as `Holding.price` does
  // everywhere else. It is *reset* whenever the side, the position or the
  // instrument changes, so the three ways in each start clean:
  //
  //   - a **buy**: the price to buy at, so a share count has something to
  //     multiply — the position's own price when adding to one, else the live
  //     quote, else the position's average, else the catalogue's. A buy with a
  //     blank price cannot turn shares into an amount, which is the whole point
  //     of the field. Left blank only when nothing anywhere knows a price;
  //   - a **sell**: the position's own price, because the price box is gone and
  //     nothing else could supply a figure for the amount to follow;
  //   - a back-dated trade: the feed overwrites it below with that day's price.
  //
  // Resetting rather than only filling a blank matters: switching Buy → Sell on
  // the same sheet would otherwise keep the buy's derived price and sell at it.
  //
  // An **edit** skips this: the trade's own price is the fact being corrected, so
  // re-seeding it from the position would overwrite what the user opened to fix.
  useEffect(() => {
    if (editing) return;
    if (side === 'Sell') {
      const own = held && (held.price || held.avg) > 0 ? String(held.price || held.avg) : '';
      autoPrice.current = own;
      setPrice(own);
      return;
    }
    // The price to buy at: the position's own when adding to one, else the live
    // quote for the chosen instrument. A buy with no price anywhere stays blank.
    const live = chosen?.symbol ? priceOf(app.data.quotes ?? null, chosen.symbol, 0).price : 0;
    const seed = held?.price || held?.avg || live || 0;
    const seeded = seed > 0 ? String(Number(seed.toFixed(4))) : '';
    autoPrice.current = seeded;
    setPrice(seeded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, held?.id, chosen?.symbol, manual]);

  // The date-driven price and rate. When a trade is back-dated, the price from
  // that day is the honest one, so it is fetched and used. The rate for that date
  // is fetched too, so a cross-currency trade converts at the rate that applied
  // rather than today's.
  //
  // Keyed on the date and the chosen instrument, not on every keystroke: one
  // request per date, not one per character, which matters on a rate-limited
  // free tier. Any failure leaves the fields exactly as the user had them.
  //
  // Latest sizing values, read when the fetch resolves: the effect does not
  // re-run on each keystroke, so the fields as they are *now* are what a derived
  // figure must be built from.
  const sizeRef = useRef({ amount, qty, price, anchor, rate: usedRate });
  useEffect(() => {
    sizeRef.current = { amount, qty, price, anchor, rate: usedRate };
  });

  const histSymbol = held?.symbol ?? chosen?.symbol ?? '';
  useEffect(() => {
    setHistRate(null);
    setHistNote(null);
    if (!app.quotesEnabled || !histSymbol) return;
    let cancelled = false;
    (async () => {
      /* The day's own close, from the same history the charts read (the proxy
         answers it, so this needs no key and works on the web build too), and
         Twelve Data's end-of-day as the fallback for a user who has its key.
         Today's quote is the one figure that is certainly wrong for an old day,
         so a feed that cannot say leaves the box alone rather than keeping it. */
      const dated = await priceOnDay(
        {
          symbol: histSymbol,
          exchange: held?.exchange ?? chosen?.exchange,
          currency: held?.currency ?? chosen?.currency ?? mCurrency,
        },
        date,
      ).catch(() => undefined);
      const p = dated ?? (await fetchPriceOn(histSymbol, date, app.settings.quoteKey).catch(() => undefined));
      if (cancelled) return;
      /* Only while the box still holds the form's own figure: a price the user
         typed, or a recorded trade's price being corrected, is not the feed's to
         overwrite. The rate below is still fetched either way. */
      /* A recorded trade's own date is not a request for its price again: opening
         a 2024 buy to correct its fee must not restate what it cost. Only a date
         the user has moved asks the feed for a figure. */
      const dateMoved = !editing || date !== existingTrade?.date;
      if (p !== undefined && dateMoved && sizeRef.current.price === autoPrice.current) {
        const cur = sizeRef.current;
        const next = resolveSize(
          { amount: cur.amount, qty: cur.qty, price: String(p) },
          cur.anchor,
          cur.rate,
        );
        autoPrice.current = next.price;
        setPrice(next.price);
        setAmount(next.amount);
        setQty(next.qty);
        setHistNote(`Price on ${date} from the feed`);
      }
      if (crossCurrency && account) {
        const r = await fxOn(currency, account.currency, date).catch(() => undefined);
        if (cancelled || r === undefined) return;
        setHistRate(r);
        setHistNote((n) => `${n ? `${n} · ` : ''}Rate on ${date}`);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, histSymbol, app.quotesEnabled, app.settings.quoteKey, crossCurrency, currency, account?.currency]);

  // The rate actually used: the dated one when it was found, the live one
  // otherwise. Kept in one place so the cash preview and the saved trade agree.
  const save = () => {
    if (!account || !canSubmit) return;
    // Editing a recorded trade: the account and the position are fixed, so only
    // the figures are patched. The mutation moves the cash by the difference and
    // rebuilds the position from the trades.
    const result = editing
      ? app.editTrade(existingTrade!.id, {
          date,
          side,
          qty: qv,
          price: pv,
          fee: fv,
          fxFee: conversionFee > 0 ? conversionFee : null,
          fxRate: usedRate,
          note,
        })
      : app.recordTrade({
          accountId: account.id,
          holdingId: held?.id,
          instrument: held
            ? undefined
            : {
                type: chosen!.type,
                symbol: chosen!.symbol,
                name: chosen!.name,
                currency: chosen!.currency,
                sector: chosen!.sector,
              },
          date,
          side,
          qty: qv,
          price: pv,
          fee: fv,
          fxFee: conversionFee,
          fxRate: usedRate,
          note,
        });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Remember the fee as the default only if the user asked to, and only when
    // it differs — so a one-off fee does not silently become everyone's.
    if (crossCurrency && saveFxDefault && fxRateFraction !== app.settings.fxFeeRate) {
      app.setSetting('fxFeeRate', fxRateFraction);
    }
    nav.back();
  };

  const remove = () => {
    if (!existingTrade) return;
    const result = app.deleteTrade(existingTrade.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  if (investAccounts.length === 0) {
    return (
      <Sheet onClose={() => nav.back()} title={t('e.recordTrade')}>
        <Text style={[s.locked, { color: p.text2 }]}>
          You need an investment account first. Add one, or set an account's type to
          Investment.
        </Text>
        <Button label={t('e.close')} variant="ghost" onPress={() => nav.back()} />
      </Sheet>
    );
  }

  return (
    <Sheet
      onClose={() => nav.back()}
      title={editing ? 'Edit trade' : 'Record a trade'}
      subtitle={
        editing
          ? 'Correct a recorded buy or sell. The cash and the position follow the new figures.'
          : 'A buy adds to a position and takes cash; a sell reduces it and returns cash.'
      }
    >
      <Field label={t('e.side')}>
        <Choice
          options={[{ value: 'Buy', label: 'Buy' }, { value: 'Sell', label: 'Sell' }]}
          value={side}
          onChange={(v) => {
            setSide(v);
            setError(null);
          }}
        />
      </Field>

      {editing ? (
        <Field label={t('e.position')}>
          <Text style={[s.locked, { color: p.text2 }]}>
            {tradeHolding ? `${tradeHolding.symbol} · ${tradeHolding.name}` : '—'}
          </Text>
        </Field>
      ) : (
      <Field label={t('e.account')}>
        <ListPicker
          options={investAccounts.map((a) => ({ value: a.id, label: `${a.emoji} ${a.name} (${a.currency})` }))}
          value={accId}
          onChange={(v) => {
            setAccId(v);
            setHeldId('');
            setPick(null);
            setError(null);
          }}
          placeholder={t('e.pickAccount')}
          searchPlaceholder={t('q.searchAccounts')}
          accessibilityLabel={t('e.account')}
        />
      </Field>
      )}

      {!editing ? (side === 'Buy' ? (
        <>
          {positions.length > 0 ? (
            <Field label={t('e.addToPosition')}>
              <ListPicker
                options={[
                  { value: '', label: 'Something new' },
                  ...positions.map((h) => ({ value: h.id, label: `${h.symbol} · ${qtyText(h.qty)} held` })),
                ]}
                value={heldId}
                onChange={(v) => {
                  setHeldId(v);
                  setError(null);
                }}
                placeholder={t('e.somethingNew')}
                searchPlaceholder={t('q.searchPositions')}
                accessibilityLabel={t('a.positionToAdd')}
              />
            </Field>
          ) : null}
          {held ? null : manual ? (
            <>
              {/* The catalogue does not have everything — a small fund, a private
                  holding, a bond the provider skips. These fields are the way to
                  record a trade in one anyway. Name and symbol are what make the
                  instrument real; a mutual fund is entered by its amount, so it
                  is named rather than tickered and the Symbol field is left out. */}
              {hasSymbol(mType) ? (
                <Field label={t('e.symbol')}>
                  <TextField value={mSymbol} onChangeText={setMSymbol} placeholder={t('e.symbolPh')} autoCapitalize="characters" autoFocus />
                </Field>
              ) : null}
              {/* The catalogue autocomplete, as on the holding form: a match for
                  what is being typed, one tap to fill the whole instrument. */}
              {catalogueMatches}
              <Field label={t('e.name')}>
                <TextField value={mName} onChangeText={setMName} placeholder={t('e.namePh')} autoFocus={!hasSymbol(mType)} />
              </Field>
              <Field label={t('e.type')}>
                <TypePicker value={mType} onChange={setMType} types={QUOTED_TYPES} />
              </Field>
              <Field label={t('e.pricedIn')}>
                <ListPicker
                  options={currencyOptions()}
                  value={mCurrency}
                  onChange={setMCurrency}
                  placeholder={t('e.pickCurrency')}
                  searchPlaceholder={t('q.searchCurrencies')}
                  accessibilityLabel={t('a.instrumentCurrency')}
                />
              </Field>
              {/* Only an equity is filed under an industry sector. A coin and a
                  money-market line have no industry, so the field is not offered
                  for them — a field with nothing real to put in it reads as the
                  stock form the hand-entry is meant to leave behind. */}
              {hasSector(mType) ? (
                <Field label={t('e.sector')}>
                  <TextField value={mSector} onChangeText={setMSector} placeholder={t('e.sectorPh')} />
                </Field>
              ) : null}
              <Button label={t('e.searchCatalogue')} variant="ghost" onPress={() => setManual(false)} />
            </>
          ) : (
            <>
              <Field label={t('e.instrument')}>
                <TextField
                  value={q}
                  onChangeText={setQ}
                  placeholder={t('e.searchSymbolName')}
                  autoCapitalize="characters"
                />
              </Field>
              {results.length > 0 ? (
                <Field label={searching ? 'Results · searching the market…' : 'Results'}>
                  <ListPicker
                    options={results.map((i) => ({
                      value: `${i.symbol}:${i.exchange}`,
                      label: `${i.symbol} · ${i.name} · ${i.currency}`,
                    }))}
                    value={pick ? `${pick.symbol}:${pick.exchange}` : ''}
                    onChange={(key) => {
                      setPick(results.find((i) => `${i.symbol}:${i.exchange}` === key) ?? null);
                      setError(null);
                    }}
                    placeholder={t('e.pickResult')}
                    searchPlaceholder={t('q.searchResults')}
                    accessibilityLabel={t('q.searchResults')}
                  />
                </Field>
              ) : needle ? (
                <Text style={[s.locked, { color: p.text2 }]}>Nothing matches "{q}".</Text>
              ) : null}
              {pick ? (
                <Field label={t('e.selected')}>
                  <Text style={[s.locked, { color: p.text2 }]}>
                    {pick.symbol} · {pick.name} ({pick.type}, {pick.currency})
                  </Text>
                </Field>
              ) : null}
              {/* The way out of "the catalogue does not have it". Shown whenever
                  a search has been typed and nothing is picked yet, rather than
                  only when the results are empty: the provider's catalogue is a
                  subset of the market, so a search that returns *something* can
                  still be missing the instrument the user holds. Gating it on an
                  empty result would hide the door in exactly the case that needs
                  it. */}
              {needle && !pick ? (
                <Button label={t('e.enterByHand')} onPress={() => setManual(true)} />
              ) : null}
            </>
          )}
        </>
      ) : (
        <Field label={t('e.position')}>
          {positions.length === 0 ? (
            <Text style={[s.locked, { color: p.text2 }]}>
              This account holds nothing to sell yet.
            </Text>
          ) : (
            <ListPicker
              options={positions.map((h) => ({
                value: h.id,
                label: `${h.symbol} · ${qtyText(h.qty)} held`,
              }))}
              value={heldId}
              onChange={(v) => {
                setHeldId(v);
                setError(null);
              }}
              placeholder={t('e.pickPosition')}
              searchPlaceholder={t('q.searchPositions')}
              accessibilityLabel={t('a.positionToSell')}
            />
          )}
        </Field>
      )) : null}

      <Field label={t('e.date')}>
        <DateField
          value={date}
          onChange={setDate}
          accessibilityLabel={t('e.date')}
          maxYear={app.data.today.getFullYear() + 1}
        />
      </Field>

      {/* Three fields that stay consistent: type any two, the third follows.
          The amount is the one people think in ("invest £500"), so it comes
          first and the quantity is worked out from it. */}
      <Field label={`Amount · ${account?.currency ?? 'GBP'}`} error={errorFor(error, 'amount')}>
        <TextField
          value={amount}
          onChangeText={onAmount}
          money={account?.currency ?? app.primaryCurrency}
          placeholder={t('e.investedPh')}
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      <Field label={`${unitNoun(tradeType)}${held ? ` · ${qtyText(held.qty)} held` : ''}`} error={errorFor(error, 'quantity')}>
        <TextField
          value={qty}
          onChangeText={onQty}
          keyboardType="decimal-pad"
          placeholder={t('e.qtyPh')}
          invalid={Boolean(errorFor(error, 'quantity'))}
        />
      </Field>

      {/* The price is what the market sets, not a figure the user chooses, so it
          is read-only here: it is derived from amount ÷ quantity, or filled from
          the feed for a back-dated trade, or seeded from the position's own price
          when the feed is off. Showing it keeps the arithmetic visible — the user
          sees the price their amount and quantity imply — without inviting them
          to type a market figure the app would then treat as fact. */}
      <Field label={`Price per unit · ${currency}`}>
        <Text style={[s.derived, { color: p.text2 }]}>
          {Number.isFinite(pv) && pv > 0 ? figure(pv, currency, ROW_ROOM) : '—'}
        </Text>
      </Field>

      {histNote ? (
        <Text style={[s.locked, { color: p.text2 }]}>{histNote}</Text>
      ) : null}

      <Field label={account ? `Fee · ${account.currency}` : 'Fee'} error={errorFor(error, 'fee')}>
        <TextField
          value={fee}
          onChangeText={setFee}
          money={account?.currency ?? app.primaryCurrency}
          placeholder={t('e.optional')}
          invalid={Boolean(errorFor(error, 'fee'))}
        />
      </Field>

      <Field label={t('e.note')}>
        <TextField value={note} onChangeText={setNote} placeholder={t('e.optional')} />
      </Field>

      {/* A converted trade says so, and at what rate, before it is saved. The
          account's cash moves in its own currency, so a dollar price in a
          sterling account is a sterling cost — never a silent swap. When the
          trade is back-dated the rate is the one for that day, and the line
          says so rather than passing off today's rate as that day's. */}
      {crossCurrency && account ? (
        <View style={[s.convBox, { backgroundColor: p.accentSoft, borderColor: p.accent }]}>
          <Text style={[s.convText, { color: p.text }]}>
            {currency} → {account.currency} · 1 {currency} = {usedRate.toFixed(4)} {account.currency}
          </Text>
          <Text style={[s.convSub, { color: p.text2 }]}>
            {histRate !== null ? `Rate for ${date} · ` : `${app.ratesAge} · `}
            the cash moves in {account.currency}
          </Text>
          {conversionFee > 0 ? (
            <Text style={[s.convSub, { color: p.text2 }]}>
              FX fee {fxRateFraction > 0 ? `${(fxRateFraction * 100).toFixed(2)}% · ` : ''}
              {figure(conversionFee, account.currency, ROW_ROOM)}
            </Text>
          ) : null}
          <View style={[s.fxRow, { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: p.border }]}>
            <Text style={[s.convSub, { color: p.text2, flex: 1 }]}>{t('e.fxFee')}</Text>
            <View style={s.fxInput}>
              <TextField
                value={fxFeePct}
                onChangeText={setFxFeePct}
                keyboardType="decimal-pad"
                placeholder="0"
              />
            </View>
            <Text style={[s.convSub, { color: p.text2 }]}> %</Text>
          </View>
          {/* The app asks for the rate rather than assuming one, so it only offers
              to remember it once the user has actually given it. */}
          {fxRateFraction > 0 ? (
            <View style={s.fxRow}>
              <Text style={[s.convSub, { color: p.text2, flex: 1 }]}>
                Save {fxRatePct ?? 0}% as my default FX fee
              </Text>
              <Switch value={saveFxDefault} onValueChange={setSaveFxDefault} />
            </View>
          ) : (
            <Text style={[s.convSub, { color: p.text3, marginTop: 6 }]}>
              Enter what your provider charges to convert. Set it once in Settings to fill this in
              for every trade.
            </Text>
          )}
        </View>
      ) : null}

      <View style={[s.preview, { backgroundColor: p.surface2, borderColor: p.border }]}>
        <Text style={[s.locked, { color: p.text2 }]}>{t('e.cashImpact')}</Text>
        <Text style={[s.cashBig, { color: cash < 0 ? p.neg : p.pos }]}>
          {account && Number.isFinite(qv) && Number.isFinite(pv)
            ? `${cash < 0 ? '−' : '+'}${figure(Math.abs(cash), account.currency, ROW_ROOM)}`
            : '—'}
        </Text>
      </View>

      {error ? <Notice message={error} /> : null}

      {editing ? <DeleteButton label={t('e.deleteTrade')} onConfirm={remove} /> : null}
      <Button
        label={editing ? t('x.saveTrade') : side === 'Buy' ? t('x.recordBuy') : t('x.recordSell')}
        onPress={save}
        disabled={!valid}
      />
      <Button label={t('e.cancel')} variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  locked: { fontSize: type.label, marginTop: 6 },
  /* A hint paragraph that sits between two fields rather than inside a card.
     `locked` has no bottom margin — inside `termBox` its padding supplies the
     gap — so used between fields it left the next `Field` glued to the text
     below it with a 0px gap. */
  groupHint: { fontSize: type.label, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  derived: { fontSize: type.body, fontFamily: font.bold, paddingVertical: 4 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleHint: { flex: 1, fontSize: type.label, lineHeight: 18 },
  preview: { borderRadius: 10, borderWidth: 1, padding: 16, marginBottom: 14 },
  convBox: { borderRadius: 10, borderWidth: 1, padding: 14, marginBottom: 14 },
  convText: { fontSize: type.body, fontFamily: font.bold },
  convSub: { fontSize: type.tiny, marginTop: 3, lineHeight: 16 },
  fxRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  fxInput: { width: 92 },
  cashBig: { fontSize: type.title, fontFamily: font.bold, marginTop: 4, fontVariant: ['tabular-nums'] },
  termBox: { borderRadius: 10, borderWidth: 1, padding: 16, marginBottom: 14 },
  termBig: { fontSize: type.title, fontFamily: font.bold, marginTop: 4, fontVariant: ['tabular-nums'] },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 34, height: 34, borderRadius: 10, borderWidth: 3 },
});
