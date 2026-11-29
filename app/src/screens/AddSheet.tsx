/* Allfold — the add sheet.

   The centre button of the tab bar opens this. Ported from the prototype's
   sheetAdd and sheetInstrument: a transaction form, and a searchable instrument
   picker for adding a stock, ETF, fund, money market or crypto position.

   The instrument search is a local catalogue. It is not a live market search —
   that needs a provider with a key. The results say so, so nobody mistakes a
   demo catalogue for a real quote lookup. */

import React, { useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Chip, Figure, Row, SaveErrorBanner } from '../ui/components';
import { TickerBadge } from './InvestScreen';
import { KIND_ICONS, KIND_LABELS, HOLDING_KINDS } from './Editors';
import { InvoiceForm } from './InvoiceEditor';
import { Button, capitalise, CategoryField, ListPicker, currencyChoiceOptions, useSheetDrag } from '../ui/forms';
import { useApp } from '../state/AppState';
import { INSTRUMENTS } from '../data/demo';
import { figure, ROW_ROOM, transferFromAmount, transferToAmount } from '../logic/money';
import { isTermKind } from '../logic/term';
import { fxBetween, investPrerequisite, transferDestination, ymd } from '../logic/finance';
import { articleFor } from '../data/currencies';
import { Text, TextInput } from '../ui/Text';
import { useNav } from '../state/nav';
import type { CurrencyCode, HoldingKind, Instrument } from '../types';

export type Mode = 'transaction' | 'transfer' | 'instrument' | 'invoice';
/** The entry kind shown as one row of chips at the top of the sheet. Expense,
    Income and Transfer are the same idea — a movement of money — so they sit
    together rather than being split across two tabs. */
type Kind = 'Expense' | 'Income' | 'Transfer';

/** The mode a route id names, for the sheet to open on. The id is `''` for the
    transaction form and the mode's own name otherwise, so a sheet pushed over
    and popped back returns to the form the user was in. */
export function modeFromRouteId(id: string): Mode {
  return id === 'instrument' || id === 'transfer' || id === 'invoice' ? id : 'transaction';
}

/** The route id that names a mode — the inverse of `modeFromRouteId`. */
export function routeIdForMode(mode: Mode): string {
  return mode === 'transaction' ? '' : mode;
}

export function AddSheet({ onClose, initialMode = 'transaction' }: { onClose: () => void; initialMode?: Mode }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const drag = useSheetDrag(onClose);
  // The mode is held on the route, not in local state, so that a screen pushed
  // *over* the sheet — the prerequisite account editor, the category manager —
  // and popped back reopens the sheet on the form the user left it on. Local
  // state would reset to the transaction form, because the sheet unmounts while
  // the pushed screen is on top. The kind chip row keeps its own state: it never
  // pushes a screen, so nothing can lose it.
  const mode = initialMode;
  const setMode = (m: Mode) => nav.replace({ name: 'add', id: routeIdForMode(m) });
  const [kind, setKind] = useState<Kind>('Expense');

  // Picking an instrument is the whole point of the sheet's Investment mode, so
  // it hands off to the real holding editor rather than being a catalogue you
  // can only look at. The prerequisite is the same one the Invest tab guards:
  // a holding needs an investment account, and an account needs a wallet, so a
  // fresh install is walked through both instead of landing on a dead end.
  //
  // The sheet is closed **only when it is actually handing off** to the holding
  // editor. When a prerequisite is missing there is nothing to hand off to yet,
  // so the sheet stays on the stack and the prerequisite editor opens over it —
  // saving or cancelling then returns to the sheet the user was working in.
  // Closing it first (which the whole flow used to do) popped the sheet before
  // the prerequisite existed, so creating the account landed the user on the tab
  // behind it with the investment they had just picked gone.
  const pickInstrument = (inst: Instrument) => {
    const needs = investPrerequisite(app.data);
    if (needs === 'wallet') return nav.push({ name: 'editWallet', id: 'new:::Investment' });
    if (needs === 'account') return nav.push({ name: 'editAccount', id: 'new:::Investment' });
    onClose();
    nav.push({ name: 'editHolding', id: `new:::${inst.kind}:${inst.symbol}` });
  };

  // The catalogue is not the whole market. This is the door for anything it does
  // not carry — a private holding, a small fund, a bond the provider skips. It
  // opens the holding editor already in hand-entry, so the user types the thing
  // rather than hunting the catalogue for a near-match to rename. The optional
  // kind seeds the form, so "Add a fixed deposit" lands on the term fields rather
  // than on a stock's sizing fields the user then has to change. Same
  // prerequisite handling as `pickInstrument`: the sheet stays put until the
  // editor it is handing off to can actually open.
  const addOffMarket = (kind?: HoldingKind) => {
    const needs = investPrerequisite(app.data);
    if (needs === 'wallet') return nav.push({ name: 'editWallet', id: 'new:::Investment' });
    if (needs === 'account') return nav.push({ name: 'editAccount', id: 'new:::Investment' });
    onClose();
    nav.push({ name: 'editHolding', id: `new:::${kind ?? ''}::off` });
  };

  // A symbol already held is not a second position to create blindly — the same
  // instrument in two accounts is legitimate, but the common tap is "show me
  // this one". Open the existing holding instead of starting a duplicate.
  const openHolding = (holdingId: string) => {
    onClose();
    nav.push({ name: 'holding', id: holdingId });
  };

  // One row of three: picking Transfer moves the sheet into transfer mode, and
  // picking Expense or Income brings it back. The row is the entry point, so it
  // sits directly beside Expense and Income rather than behind a separate tab.
  const pickKind = (k: Kind) => {
    setKind(k);
    setMode(k === 'Transfer' ? 'transfer' : 'transaction');
  };

  // Leaving transfer mode returns the sheet to Expense, so the top row and the
  // chip row below never disagree about which kind is selected.
  const showTransaction = () => {
    if (kind === 'Transfer') setKind('Expense');
    setMode('transaction');
  };

  // An invoice is not a kind of transaction — it is a debt, entered on its own
  // form with a direction, a due date and optional details. But it is a peer of
  // Transaction and Investment in the row because that is where a user looks for
  // "record something new", so it is a third mode of this sheet rather than a
  // hand-off to a separate screen: the three chips stay on screen and the user
  // can switch between them without losing their place. The form is the same
  // `InvoiceForm` the Budgets screen's own invoice editor wraps.
  const showInvoice = () => setMode('invoice');

  return (
    <Modal visible transparent animationType={drag.reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      {/* Backdrop as a sibling, not a parent — the same reason as `Sheet` in
          ui/forms.tsx: a `Pressable` around a `ScrollView` eats the touch on
          Android and the form only scrolls after several attempts. */}
      <View style={s.host}>
        <Pressable style={s.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <Animated.View
          ref={drag.surfaceRef}
          style={[s.sheet, { backgroundColor: p.surface, transform: [{ translateY: drag.translateY }] }]}
        >
          <View style={s.sheetInner}>
            <View {...(Platform.OS === 'web' ? {} : drag.panHandlers)}>
              <View style={[s.grab, { backgroundColor: p.surface3 }]} />

              <View style={s.modeRow}>
                <Chip
                  label="Transaction"
                  on={mode === 'transaction' || mode === 'transfer'}
                  onPress={showTransaction}
                />
                <Chip label="Investment" on={mode === 'instrument'} onPress={() => setMode('instrument')} />
                <Chip label="Invoice" on={mode === 'invoice'} onPress={showInvoice} />
              </View>
            </View>

            {mode === 'transaction' ? (
              <ScrollView
                style={s.sheetScroll}
                keyboardShouldPersistTaps="handled"
                onScroll={drag.onBodyScroll}
                scrollEventThrottle={16}
                {...(Platform.OS === 'web' ? {} : drag.bodyPanHandlers)}
              >
                <TransactionForm kind={kind === 'Transfer' ? 'Expense' : kind} onKind={pickKind} onClose={onClose} />
              </ScrollView>
            ) : mode === 'transfer' ? (
              <ScrollView
                style={s.sheetScroll}
                keyboardShouldPersistTaps="handled"
                onScroll={drag.onBodyScroll}
                scrollEventThrottle={16}
                {...(Platform.OS === 'web' ? {} : drag.bodyPanHandlers)}
              >
                <TransferForm kind={kind} onKind={pickKind} onClose={onClose} />
              </ScrollView>
            ) : mode === 'invoice' ? (
              <ScrollView
                style={s.sheetScroll}
                keyboardShouldPersistTaps="handled"
                onScroll={drag.onBodyScroll}
                scrollEventThrottle={16}
                {...(Platform.OS === 'web' ? {} : drag.bodyPanHandlers)}
              >
                <InvoiceForm onDone={onClose} />
              </ScrollView>
            ) : (
              <ScrollView
                style={s.sheetScroll}
                keyboardShouldPersistTaps="handled"
                onScroll={drag.onBodyScroll}
                scrollEventThrottle={16}
                {...(Platform.OS === 'web' ? {} : drag.bodyPanHandlers)}
              >
                <InstrumentPicker onClose={onClose} onPick={pickInstrument} onOpen={openHolding} onOffMarket={addOffMarket} />
              </ScrollView>
            )}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function TransactionForm({
  onClose,
  kind,
  onKind,
}: {
  onClose: () => void;
  kind: 'Expense' | 'Income';
  onKind: (k: Kind) => void;
}) {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;
  const nav = useNav();

  const [accountId, setAccountId] = useState<string | null>(null);
  // The currency is chosen before the account, the same way a transfer chooses
  // its destination. An account carries its own currency, so without this step a
  // currency the user keeps but has no account in is unreachable — the form could
  // only offer accounts that already exist, and the way out was to leave, open
  // Wallets, and come back. The account is still what the entry is booked
  // against; the currency row only decides which accounts are on offer.
  const [currency, setCurrency] = useState<CurrencyCode>(
    app.primaryCurrency as CurrencyCode,
  );
  const [cat, setCat] = useState(data.categories.find((c) => !c.deleted)?.id ?? '');
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [saved, setSaved] = useState(false);

  const parsed = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const signed = kind === 'Expense' ? -parsed : parsed;

  // Every currency the user keeps, plus any an account already uses, so a ledger
  // currency is never un-reachable. The chosen one is always present.
  const currencyChoices = [...new Set([
    currency,
    ...app.activeCurrencies,
    ...data.accounts.map((a) => a.currency),
  ])];
  const accounts = data.accounts.filter((a) => a.currency === currency);
  const chosen = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null;
  const cur = chosen?.currency ?? currency;
  const canSave = valid && chosen !== null;

  // The way out of "I keep AED but have no AED account". It opens the account
  // editor with the currency pre-set; saving creates the wallet the account needs,
  // in that same currency, so the entry has somewhere to land. Nothing is created
  // unless the user saves.
  const addAccountHere = () =>
    nav.push({ name: 'editAccount', id: `new::${currency}` });

  const save = () => {
    if (!canSave || !chosen) return;
    const result = app.addTransaction({
      accountId: chosen.id,
      date: ymd(data.today),
      amount: signed,
      cat,
      payee: payee.trim() || (kind === 'Expense' ? 'Expense' : 'Income'),
    });
    // Only clear the form and claim success when the entry was actually written.
    // A refusal — a validation refusal, or a save the device rejected — leaves the
    // form exactly as the user left it, so nothing they typed is lost and the
    // sheet never says "Saved" over a change that did not land.
    if (!result.ok) return;
    setSaved(true);
    setAmount('');
    setPayee('');
  };

  return (
    <>
      <Text style={[s.h3, { color: p.text }]}>Add transaction</Text>
      <Text style={[s.sub, { color: p.text2 }]}>
        Saved to this device. The account balance moves with it.
      </Text>

      {/* The sheet covers the frame, so the frame's save-failure banner is hidden
          while this is open. Draw the same banner here, so a save the device
          refused is seen where the user pressed Save. */}
      <SaveErrorBanner />

      <View style={s.modeRow}>
        <Chip label="Expense" on={kind === 'Expense'} onPress={() => onKind('Expense')} />
        <Chip label="Income" on={kind === 'Income'} onPress={() => onKind('Income')} />
        <Chip label="Transfer" on={false} onPress={() => onKind('Transfer')} />
      </View>

      <Field label="Amount">
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          placeholderTextColor={p.text3}
          keyboardType="decimal-pad"
          style={[s.input, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
        />
      </Field>

      <Field label="Currency">
        <ListPicker
          options={currencyChoiceOptions(currencyChoices)}
          value={currency}
          onChange={(c) => {
            setCurrency(c as CurrencyCode);
            // The account list follows the currency, so the selection must not
            // stay on an account of the previous one.
            setAccountId(null);
          }}
          placeholder="Pick a currency"
          searchPlaceholder="Search currencies"
          accessibilityLabel="Currency"
        />
      </Field>

      <Field label="Account">
        <ListPicker
          options={accounts.map((a) => ({ value: a.id, label: a.name, lead: a.emoji, hint: a.currency }))}
          value={chosen?.id ?? ''}
          onChange={(v) => setAccountId(v)}
          placeholder="Pick an account"
          searchPlaceholder="Search accounts"
          accessibilityLabel="Account"
        />
        {accounts.length === 0 ? (
          <>
            <Text style={[s.sub, { color: p.text2 }]}>
              {data.accounts.length === 0
                ? `No accounts yet. Add one in Wallets first, then come back to record a transaction against it.`
                : `You have no ${currency} account yet. Add one and the entry lands there.`}
            </Text>
            {data.accounts.length > 0 ? (
              <Button
                label={`Add ${articleFor(currency)} ${currency} account`}
                onPress={addAccountHere}
              />
            ) : null}
          </>
        ) : null}
      </Field>

      <CategoryField categories={data.categories} value={cat} onChange={setCat} />

      <Field label="Payee">
        <TextInput
          value={payee}
          onChangeText={(v) => setPayee(capitalise(v))}
          placeholder={kind === 'Expense' ? 'e.g. Tesco' : 'e.g. Salary'}
          placeholderTextColor={p.text3}
          style={[s.input, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
        />
      </Field>

      <View style={[s.preview, { backgroundColor: p.surface2, borderColor: p.border }]}>
        <Text style={[s.sub, { color: p.text2 }]}>Will be recorded as</Text>
        <Figure text={valid ? figure(signed, cur, ROW_ROOM) : '—'}
          style={{
            fontSize: 22,
            fontFamily: font.bold,
            marginTop: 4,
            color: signed < 0 ? p.neg : p.pos,
            fontVariant: ['tabular-nums'],
          }}
         />
      </View>

      <Button
        label={saved ? 'Saved — add another' : 'Save transaction'}
        onPress={save}
        disabled={!canSave}
        hint={
          canSave
            ? undefined
            : chosen === null
              ? `Add an ${cur} account to record this in.`
              : 'Enter an amount greater than zero.'
        }
      />
      <Button label="Close" variant="ghost" onPress={onClose} />
    </>
  );
}

function TransferForm({
  onClose,
  kind,
  onKind,
}: {
  onClose: () => void;
  kind: 'Expense' | 'Income' | 'Transfer';
  onKind: (k: 'Expense' | 'Income' | 'Transfer') => void;
}) {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const first = data.accounts[0]?.id ?? '';
  const [from, setFrom] = useState(first);
  // The destination is chosen in currency, then wallet, then the account inside
  // it — because an account name alone is ambiguous once you hold several in
  // different wallets, and a wallet alone cannot express "a currency I have no
  // wallet in yet".
  // Default to a second account in the source's own currency, so the common
  // same-currency transfer opens ready to save. Falling back to any account
  // would open the form on a different-currency destination, which is a choice
  // the user should make deliberately.
  const firstFrom = data.accounts.find((a) => a.id === first);
  const initialTo = data.accounts.find(
    (a) => a.id !== first && a.currency === firstFrom?.currency,
  ) ?? data.accounts.find((a) => a.id !== first);
  const [toWallet, setToWallet] = useState(initialTo?.walletId ?? '');
  // Start on an account other than the source, so the form never opens on the
  // same account twice.
  const [to, setTo] = useState(initialTo?.id ?? '');
  const [amount, setAmount] = useState('');
  const [arrives, setArrives] = useState('');
  // Until the user edits the arriving figure it tracks the market rate; after
  // that their number is the achieved fact and the rate stops driving it.
  const [arrivesTouched, setArrivesTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  // Which currency the money lands in, chosen before the wallet. It defaults to
  // the source account's currency, so the common same-currency transfer never
  // sees this step. Picking another is how a user reaches a currency they hold
  // but have not yet given a wallet — the old flow could not, because it only
  // ever listed existing wallets and accounts.
  const [toCurrency, setToCurrency] = useState<CurrencyCode | null>(null);
  // The prompt that turns "I want to send AED" into "here is the AED wallet and
  // account you need", so the dead end has a way out.
  const [askCreate, setAskCreate] = useState(false);

  const fromAccount = data.accounts.find((a) => a.id === from);
  const toAccount = data.accounts.find((a) => a.id === to);

  // The destination currency. Until the user picks one it follows the source, so
  // a same-currency transfer needs no extra tap.
  const destCurrency = toCurrency ?? fromAccount?.currency ?? '';
  // The one place that decides where a transfer can land. The UI reads its
  // verdicts rather than re-deriving them, so the rule lives in the logic and is
  // testable without a browser.
  const dest = transferDestination(data, from, destCurrency, toWallet);
  const destCurrencyHasWallet = !dest.needsWallet;

  // Currencies offered in the "to" step: the source's own first, then every
  // active currency, then any an account already uses (so a ledger currency is
  // never un-reachable). Deduped, source first.
  const destCurrencyChoices = [...new Set([
    ...(fromAccount ? [fromAccount.currency] : []),
    ...app.activeCurrencies,
    ...data.accounts.map((a) => a.currency),
  ])];
  // Only wallets in the chosen currency. A wallet holds exactly one, so a GBP
  // wallet is never offered as the destination of an AED transfer.
  const walletChoices = dest.wallets;

  const crossCurrency = !!fromAccount && !!toAccount && fromAccount.currency !== toAccount.currency;

  const fx = fromAccount && toAccount
    ? fxBetween(data.rates, fromAccount.currency, toAccount.currency)
    : 1;

  const parsedFrom = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const parsedTo = Number.parseFloat(arrives.replace(/[^0-9.]/g, ''));
  const validFrom = Number.isFinite(parsedFrom) && parsedFrom > 0;
  const canSave = validFrom && !!fromAccount && !!toAccount && from !== to
    && (!crossCurrency || (Number.isFinite(parsedTo) && parsedTo > 0));

  // Accounts that can receive, from the same helper the wallet list comes from,
  // so a stale wallet selection can never offer an account of the wrong currency.
  const toAccountChoices = dest.accounts;

  // Which currency each wallet holds. Shown on the wallet chips so the currency
  // is visible before the wallet is picked.
  const currenciesIn = (walletId: string) =>
    data.wallets.find((w) => w.id === walletId)?.currency ?? '';

  /** Move the whole destination to a currency, and clear any wallet/account that
      no longer belongs to it. This is what stops a GBP wallet being left selected
      while the money is meant to arrive in AED. */
  const chooseDestCurrency = (c: CurrencyCode) => {
    const next = transferDestination(data, from, c);
    setToCurrency(c);
    setArrivesTouched(false);
    setAskCreate(next.needsWallet || next.needsAccount);
    setToWallet(next.wallets[0]?.id ?? '');
    setTo(next.accounts[0]?.id ?? '');
  };

  // A transfer needs two accounts. The destination account is always in the
  // currency the user chose to send to. Creating it opens the account editor,
  // which will create the wallet it needs — a wallet holds exactly one currency,
  // so offering a different one would create the account the wallet then refuses.
  const nav = useNav();
  const missingCurrency = destCurrency;
  const openNewAccount = () => {
    // No wallet yet? The account editor creates one, so a single step is enough.
    // Passing the currency and no wallet is what keeps the new account out of a
    // wallet of another currency — the bug this replaced.
    const wallet = data.wallets.find((w) => w.currency === missingCurrency);
    nav.push({
      name: 'editAccount',
      id: `new:${wallet?.id ?? ''}:${missingCurrency}`,
    });
  };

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
    if (!arrivesTouched) setArrives(Number.isFinite(n) && n > 0 ? impliedTo(n) : '');
  };

  const onArrivesChange = (v: string) => {
    setArrives(v);
    setArrivesTouched(true);
    const n = Number.parseFloat(v.replace(/[^0-9.]/g, ''));
    if (crossCurrency && Number.isFinite(n) && n > 0) setAmount(impliedFrom(n));
  };

  const save = () => {
    if (!canSave) return;
    const result = app.addTransfer({
      date: ymd(data.today),
      fromAccountId: from,
      toAccountId: to,
      fromAmount: parsedFrom,
      toAmount: crossCurrency ? parsedTo : parsedFrom,
      note: '',
    });
    // As in the transaction form: a refusal leaves the form alone rather than
    // clearing it and reporting a save that did not happen.
    if (!result.ok) return;
    setSaved(true);
    setAmount('');
    setArrives('');
    setArrivesTouched(false);
  };

  return (
    <>
      <Text style={[s.h3, { color: p.text }]}>Add transfer</Text>
      <Text style={[s.sub, { color: p.text2 }]}>
        Money moved between your own accounts. Both balances move together.
      </Text>

      <View style={s.modeRow}>
        <Chip label="Expense" on={kind === 'Expense'} onPress={() => onKind('Expense')} />
        <Chip label="Income" on={kind === 'Income'} onPress={() => onKind('Income')} />
        <Chip label="Transfer" on={kind === 'Transfer'} onPress={() => onKind('Transfer')} />
      </View>

      <Field label="From">
        {data.accounts.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>
            A transfer moves money between two accounts, and there are none yet.
          </Text>
        ) : (
          <ListPicker
            options={data.accounts.map((a) => ({ value: a.id, label: a.name, lead: a.emoji, hint: a.currency }))}
            value={from}
            onChange={(id) => {
              const a = data.accounts.find((x) => x.id === id);
              if (!a) return;
              setFrom(a.id);
              setArrivesTouched(false);
              if (toCurrency) {
                // The user chose a destination currency; keep it, but drop a
                // destination account that no longer fits (or was the source).
                const ok = data.accounts.find(
                  (x) => x.id === to && x.id !== a.id && x.currency === toCurrency,
                );
                if (!ok) {
                  const w = data.wallets.find((x) => x.currency === toCurrency);
                  setToWallet(w?.id ?? '');
                  setTo(data.accounts.find((x) => x.walletId === w?.id && x.currency === toCurrency && x.id !== a.id)?.id ?? '');
                }
              } else {
                // No explicit choice: the destination follows the source, so a
                // same-currency transfer stays the default.
                const next = data.accounts.find((x) => x.id !== a.id && x.currency === a.currency)
                  ?? data.accounts.find((x) => x.id !== a.id);
                setToWallet(next?.walletId ?? '');
                setTo(next?.id ?? '');
              }
            }}
            placeholder="Pick an account"
            searchPlaceholder="Search accounts"
            accessibilityLabel="From account"
          />
        )}
      </Field>

      {/* The currency first. A transfer can land in any currency the user keeps,
          not only one that already has a wallet — otherwise a currency with no
          wallet yet is invisible and the money has nowhere to go. */}
      <Field label="To currency">
        <ListPicker
          options={destCurrencyChoices.map((c) => ({ value: c, label: c }))}
          value={destCurrency}
          onChange={(c) => chooseDestCurrency(c)}
          placeholder="Pick a currency"
          searchPlaceholder="Search currencies"
          accessibilityLabel="To currency"
        />
      </Field>

      {/* Only wallets in the chosen currency. A wallet holds exactly one, so a
          GBP wallet is never offered as the destination of an AED transfer. */}
      {destCurrencyHasWallet ? (
        <Field label="To wallet">
          <ListPicker
            options={walletChoices.map((w) => ({ value: w.id, label: w.name, lead: w.emoji, hint: currenciesIn(w.id) }))}
            value={toWallet}
            onChange={(id) => {
              setToWallet(id);
              setArrivesTouched(false);
              setTo(data.accounts.find((a) => a.walletId === id && a.currency === destCurrency && a.id !== from)?.id ?? '');
            }}
            placeholder="Pick a wallet"
            searchPlaceholder="Search wallets"
            accessibilityLabel="To wallet"
          />
        </Field>
      ) : null}

      <Field label="To account">
        {toAccountChoices.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>
            {data.accounts.length === 0
              ? 'Add an account to send money to.'
              : !destCurrencyHasWallet
                ? `You have no ${destCurrency} wallet yet.`
                : `That wallet has no other ${destCurrency} account to receive the money.`}
          </Text>
        ) : (
          <ListPicker
            options={toAccountChoices.map((a) => ({ value: a.id, label: a.name, lead: a.emoji, hint: a.currency }))}
            value={to}
            onChange={(id) => {
              setTo(id);
              setArrivesTouched(false);
            }}
            placeholder="Pick an account"
            searchPlaceholder="Search accounts"
            accessibilityLabel="To account"
          />
        )}
      </Field>

      {/* A dead end — the destination currency has no account to land in — is
          offered a way out rather than a disabled Save and no explanation. One
          step now: the account editor creates the wallet the account needs, so
          the user never has to make a wallet first and then come back. */}
      {!toAccountChoices.length && data.accounts.length > 0 && (askCreate || !destCurrencyHasWallet) ? (
        <>
          <Button
            label={`Add ${articleFor(destCurrency)} ${destCurrency} account`}
            onPress={openNewAccount}
          />
          <Text style={[s.sub, { color: p.text2, marginTop: 4 }]}>
            {destCurrencyHasWallet
              ? `Add an account in your ${destCurrency} wallet to send this money there.`
              : `You have no ${destCurrency} wallet yet. Saving the account creates one for it. Your ${fromAccount?.currency ?? ''} money stays where it is.`}
          </Text>
        </>
      ) : null}

      {/* The conversion, stated the moment the two sides differ in currency —
          not only after an amount is typed. Without it a cross-currency transfer
          looks identical to a same-currency one until the Arrives field appears
          further down, which is off-screen on a phone. */}
      {crossCurrency && fromAccount && toAccount ? (
        <View style={[s.convBox, { backgroundColor: p.accentSoft, borderColor: p.accent }]}>
          <Text style={[s.convBoxText, { color: p.text }]}>
            {fromAccount.currency} → {toAccount.currency} · 1 {fromAccount.currency} ={' '}
            {fx.toFixed(4)} {toAccount.currency}
          </Text>
          <Text style={[s.convBoxSub, { color: p.text2 }]}>
            {app.ratesAge} · edit the arriving amount if your bank delivered a different rate
          </Text>
        </View>
      ) : null}

      <Field label={fromAccount ? `Amount · ${fromAccount.currency}` : 'Amount'}>
        <TextInput
          value={amount}
          onChangeText={onAmountChange}
          placeholder="0.00"
          placeholderTextColor={p.text3}
          keyboardType="decimal-pad"
          style={[s.input, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
        />
        {/* The live conversion, right where the eye is when typing. */}
        {crossCurrency && fromAccount && toAccount && Number.isFinite(parsedFrom) && parsedFrom > 0 && Number.isFinite(parsedTo) ? (
          <Text style={[s.conv, { color: p.text2 }]}>
            {parsedFrom} {fromAccount.currency} ≈ {arrives} {toAccount.currency}{' '}
            <Text style={{ color: arrivesTouched ? p.text3 : p.accent }}>
              {arrivesTouched ? '· your rate' : '· live rate'}
            </Text>
          </Text>
        ) : null}
      </Field>

      {crossCurrency ? (
        <Field label={toAccount ? `Arrives · ${toAccount.currency}` : 'Arrives'}>
          <TextInput
            value={arrives}
            onChangeText={onArrivesChange}
            placeholder="0.00"
            placeholderTextColor={p.text3}
            keyboardType="decimal-pad"
            style={[s.input, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
          />
          <Text style={[s.sub, { color: p.text2, marginTop: 6 }]}>
            {arrivesTouched
              ? `Your figure, kept as entered. 1 ${fromAccount?.currency} = ${fx.toFixed(4)} ${toAccount?.currency} at the market rate.`
              : `From the live rate: 1 ${fromAccount?.currency} = ${fx.toFixed(4)} ${toAccount?.currency} (${app.ratesAge}). Edit it if your bank delivered something different.`}
          </Text>
        </Field>
      ) : null}

      <Button
        label={saved ? 'Saved — add another' : 'Save transfer'}
        onPress={save}
        disabled={!canSave}
        hint={
          canSave
            ? undefined
            : !fromAccount || !toAccount
              ? 'Pick the account the money leaves and the one it arrives in.'
              : from === to
                ? 'Pick two different accounts.'
                : crossCurrency && !(Number.isFinite(parsedTo) && parsedTo > 0)
                  ? 'Enter what arrives in the other account.'
                  : 'Enter an amount greater than zero.'
        }
      />
      <Button label="Close" variant="ghost" onPress={onClose} />
    </>
  );
}

function InstrumentPicker({ onClose, onPick, onOpen, onOffMarket }: {
  onClose: () => void;
  onPick: (i: Instrument) => void;
  onOpen: (holdingId: string) => void;
  onOffMarket: (kind?: HoldingKind) => void;
}) {
  const app = useApp();
  const { palette: p } = useTheme();
  const [q, setQ] = useState('');
  // No "All kinds" and no default dump of the whole catalogue: the kinds are
  // different shapes of thing (a share, a fund, a deposit) and the first real
  // choice is which one is being added. Until a kind is picked the catalogue
  // stays out of the way, so the list is never a wall of everything at once.
  const [kind, setKind] = useState<string>('');
  const term = isTermKind(kind as HoldingKind);
  const needle = q.trim().toLowerCase();

  const results = INSTRUMENTS.filter((i) => {
    if (i.kind !== kind) return false;
    if (!needle) return true;
    return (
      i.symbol.toLowerCase().includes(needle) ||
      i.name.toLowerCase().includes(needle)
    );
  });

  // Symbol -> the holding that already tracks it. A tap on a held instrument
  // opens it rather than adding a second position by accident.
  const heldBy = new Map(app.data.holdings.map((h) => [h.symbol, h.id]));

  return (
    <>
      <Text style={[s.h3, { color: p.text }]}>Add investment</Text>
      <Text style={[s.sub, { color: p.text2 }]}>
        Choose what you are investing in, then find it. A local catalogue, not a
        live market search.
      </Text>

      <ListPicker
        options={HOLDING_KINDS.map((k) => ({
          value: k,
          label: KIND_LABELS[k],
          lead: KIND_ICONS[k],
        }))}
        value={kind}
        onChange={setKind}
        placeholder="Choose investment"
        searchPlaceholder="Search investments"
        accessibilityLabel="Choose investment"
      />

      {term ? (
        // A deposit or a bill is not quoted, so there is nothing to search for:
        // it is named and its terms typed. Offer that straight away rather than
        // an empty search box.
        <Row
          onPress={() => onOffMarket(kind as HoldingKind)}
          avatar={<Text style={{ fontSize: 22 }}>{KIND_ICONS[kind as HoldingKind]}</Text>}
          title={`Add a ${KIND_LABELS[kind as HoldingKind].toLowerCase()}`}
          subtitle="Not quoted — name it and enter the terms"
          amount={<Text style={{ color: p.text3, fontSize: type.label }}>add</Text>}
        />
      ) : kind ? (
        <>
          <View style={[s.search, { backgroundColor: p.surface2, borderColor: p.border }]}>
            <Text style={{ color: p.text3 }}>🔍</Text>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search symbol or name"
              placeholderTextColor={p.text3}
              autoCapitalize="characters"
              style={[s.searchInput, { color: p.text }]}
            />
          </View>

          <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            {results.length === 0 ? (
              <Text style={[s.sub, { color: p.text2, paddingVertical: 16 }]}>
                {needle
                  ? `Nothing in the catalogue matches "${q}".`
                  : `No ${KIND_LABELS[kind as HoldingKind].toLowerCase()} in the catalogue.`}
              </Text>
            ) : (
              results.map((i, idx) => (
                <Row
                  key={i.symbol}
                  last={idx === results.length - 1}
                  onPress={() => {
                    const existing = heldBy.get(i.symbol);
                    if (existing) onOpen(existing);
                    else onPick(i);
                  }}
                  avatar={<TickerBadge symbol={i.symbol} />}
                  title={i.symbol}
                  subtitle={`${i.name} · ${KIND_LABELS[i.kind]} · ${i.currency}`}
                  amount={
                    heldBy.has(i.symbol) ? (
                      <Text style={{ color: p.pos, fontSize: type.label, fontFamily: font.bold }}>held</Text>
                    ) : (
                      <Text style={{ color: p.text3, fontSize: type.label }}>add</Text>
                    )
                  }
                />
              ))
            )}
          </ScrollView>
        </>
      ) : null}

      {/* The way out of the catalogue. The catalogue is a subset of the market,
          so even a good search can miss the exact thing held — this is always on
          screen, carrying the chosen kind so the form opens in the right shape. */}
      <Button
        label="Not listed? Add it by hand"
        variant="ghost"
        onPress={() => onOffMarket(kind ? (kind as HoldingKind) : undefined)}
      />

      <Button label="Close" variant="ghost" onPress={onClose} />
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.field}>
      <Text style={[s.fieldLabel, { color: p.text2 }]}>{label}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  host: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.45)' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: metric.pad,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '86%',
  },
  grab: { width: 38, height: 4, borderRadius: 99, alignSelf: 'center', marginTop: 6, marginBottom: 16 },
  /* The sheet is capped at 86% height, but a flex child does not shrink to fit by
     default in React Native (flexShrink is 0, unlike the web), so the wrapper that
     holds the header and the scroll must opt in. Without this the wrapper keeps its
     full content height, the inner ScrollView never becomes scrollable, and a form
     taller than the cap pushes its lower fields off the screen. `minHeight: 0` is
     the matching requirement on web, where a flex item will not shrink past its
     content unless the automatic minimum is cleared. */
  sheetInner: { flexShrink: 1, minHeight: 0 },
  // The same shrink-plus-minimum applies to the scroll itself, so the form
  // overruns into a scroll rather than the cap.
  sheetScroll: { flexShrink: 1, minHeight: 0 },
  h3: { fontSize: type.heading, fontFamily: font.bold, marginBottom: 6 },
  sub: { fontSize: type.label, marginBottom: 12 },
  conv: { fontSize: type.body, fontFamily: font.bold, marginTop: 6 },
  convBox: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 14, marginBottom: 14 },
  convBoxText: { fontSize: type.body, fontFamily: font.bold },
  convBoxSub: { fontSize: type.tiny, marginTop: 3, lineHeight: 16 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  field: { marginBottom: 14 },
  fieldLabel: { fontSize: type.label, fontFamily: font.bold, marginBottom: 8 },
  input: {
    width: '100%',
    minHeight: metric.tap,
    paddingHorizontal: 12,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    fontSize: type.body,
  },
  preview: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 16, marginBottom: 14 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: metric.tap,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: type.body, outlineStyle: 'none' } as never,
});
