/* Allfold — the add sheet.

   The centre button of the tab bar opens this. Ported from the prototype's
   sheetAdd and sheetInstrument: a transaction form, and a searchable instrument
   picker for adding a stock, ETF, fund, money market or crypto position.

   The instrument search is a local catalogue. It is not a live market search —
   that needs a provider with a key. The results say so, so nobody mistakes a
   demo catalogue for a real quote lookup. */

import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useReducedMotion } from '../ui/a11y';
import { Avatar, Chip, Figure, Row } from '../ui/components';
import { TickerBadge } from './InvestScreen';
import { capitalise } from '../ui/forms';
import { useApp } from '../state/AppState';
import { INSTRUMENTS, LOGO_SYMBOLS } from '../data/demo';
import { figure, ROW_ROOM } from '../logic/money';
import { fxBetween, ymd } from '../logic/finance';
import { decimalsFor } from '../data/currencies';
import { Text, TextInput } from '../ui/Text';
import { useNav } from '../state/nav';

type Mode = 'transaction' | 'transfer' | 'instrument';
/** The entry kind shown as one row of chips at the top of the sheet. Expense,
    Income and Transfer are the same idea — a movement of money — so they sit
    together rather than being split across two tabs. */
type Kind = 'Expense' | 'Income' | 'Transfer';

export function AddSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState<Mode>('transaction');
  const [kind, setKind] = useState<Kind>('Expense');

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

  return (
    <Modal visible transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose}>
        <Pressable
          style={[s.sheet, { backgroundColor: p.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[s.grab, { backgroundColor: p.surface3 }]} />

          <View style={s.modeRow}>
            <Chip
              label="Transaction"
              on={mode !== 'instrument'}
              onPress={showTransaction}
            />
            <Chip label="Investment" on={mode === 'instrument'} onPress={() => setMode('instrument')} />
          </View>

          {mode === 'transaction' ? (
            <ScrollView style={s.sheetScroll} keyboardShouldPersistTaps="handled">
              <TransactionForm kind={kind === 'Transfer' ? 'Expense' : kind} onKind={pickKind} onClose={onClose} />
            </ScrollView>
          ) : mode === 'transfer' ? (
            <ScrollView style={s.sheetScroll} keyboardShouldPersistTaps="handled">
              <TransferForm kind={kind} onKind={pickKind} onClose={onClose} />
            </ScrollView>
          ) : (
            <InstrumentPicker onClose={onClose} />
          )}
        </Pressable>
      </Pressable>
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

  const [accountId, setAccountId] = useState<string | null>(null);
  const [cat, setCat] = useState(data.categories[0]?.id ?? '');
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [saved, setSaved] = useState(false);

  const parsed = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const signed = kind === 'Expense' ? -parsed : parsed;

  // Every account, in one list. There used to be a currency row above this that
  // narrowed the list first, which meant two taps to reach an account and a
  // currency chip that did nothing on its own. The account is the thing the
  // transaction is booked against, so it carries its own currency on the chip
  // and the currency row is gone.
  const accounts = data.accounts;
  const chosen = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null;
  const cur = chosen?.currency ?? app.primaryCurrency;
  const canSave = valid && chosen !== null;

  const save = () => {
    if (!canSave || !chosen) return;
    app.addTransaction({
      accountId: chosen.id,
      date: ymd(data.today),
      amount: signed,
      cat,
      payee: payee.trim() || (kind === 'Expense' ? 'Expense' : 'Income'),
    });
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

      <Field label="Account">
        <View style={s.chips}>
          {accounts.map((a) => (
            <Chip
              key={a.id}
              label={`${a.emoji} ${a.name} (${a.currency})`}
              on={chosen?.id === a.id}
              onPress={() => setAccountId(a.id)}
            />
          ))}
        </View>
        {accounts.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>
            No accounts yet. Add one in Wallets first, then come back to record a
            transaction against it.
          </Text>
        ) : null}
      </Field>

      <Field label="Category">
        <View style={s.chips}>
          {data.categories.map((c) => (
            <Chip key={c.id} label={`${c.emoji} ${c.name}`} on={cat === c.id} onPress={() => setCat(c.id)} />
          ))}
        </View>
      </Field>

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

      <Button label={saved ? 'Saved — add another' : 'Save transaction'} onPress={save} disabled={!canSave} />
      <Button label="Close" ghost onPress={onClose} />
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
  // The destination is chosen in two steps — wallet first, then the account
  // inside it — because an account name alone is ambiguous once you hold several
  // in different wallets.
  const [toWallet, setToWallet] = useState(
    data.accounts.find((a) => a.id !== first)?.walletId ?? data.wallets[0]?.id ?? '',
  );
  // Start on an account other than the source, so the form never opens on the
  // same account twice.
  const [to, setTo] = useState(data.accounts.find((a) => a.id !== first)?.id ?? '');
  const [amount, setAmount] = useState('');
  const [arrives, setArrives] = useState('');
  // Until the user edits the arriving figure it tracks the market rate; after
  // that their number is the achieved fact and the rate stops driving it.
  const [arrivesTouched, setArrivesTouched] = useState(false);
  const [saved, setSaved] = useState(false);

  const fromAccount = data.accounts.find((a) => a.id === from);
  const toAccount = data.accounts.find((a) => a.id === to);
  const crossCurrency = !!fromAccount && !!toAccount && fromAccount.currency !== toAccount.currency;

  const fx = fromAccount && toAccount
    ? fxBetween(data.rates, fromAccount.currency, toAccount.currency)
    : 1;

  const parsedFrom = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const parsedTo = Number.parseFloat(arrives.replace(/[^0-9.]/g, ''));
  const validFrom = Number.isFinite(parsedFrom) && parsedFrom > 0;
  const canSave = validFrom && !!fromAccount && !!toAccount && from !== to
    && (!crossCurrency || (Number.isFinite(parsedTo) && parsedTo > 0));

  const toAccountChoices = data.accounts.filter((a) => a.walletId === toWallet && a.id !== from);

  // Which currencies each wallet holds. Shown on the wallet chips so a wallet
  // that can receive a foreign currency is visible before it is picked — the
  // same reason the account chips carry their currency. Joined with a comma: the
  // currencies are a list, and "GBP AED" reads as one odd label where "GBP, AED"
  // reads as two.
  const currenciesIn = (walletId: string) =>
    [...new Set(data.accounts.filter((a) => a.walletId === walletId).map((a) => a.currency))].join(', ');

  // A transfer needs two accounts, and the destination currency may be one the
  // user keeps but has no account in yet. Rather than refuse the save with no way
  // forward, offer to create the account that is missing — prefilled with the
  // currency that is missing, when there is one.
  const nav = useNav();
  const destWallet = data.wallets.find((w) => w.id === toWallet);
  const missingCurrency =
    app.activeCurrencies.find((c) => !data.accounts.some((a) => a.currency === c)) ??
    destWallet?.currency ??
    app.primaryCurrency;
  const openNewAccount = () => {
    const wallet = destWallet ?? data.wallets[0];
    if (!wallet) {
      // No wallet to put it in either: create the wallet first, then the account.
      nav.push({ name: 'editWallet', id: `new::${missingCurrency}` });
      return;
    }
    nav.push({ name: 'editAccount', id: `new:${wallet.id}:${missingCurrency}` });
  };

  const impliedTo = (fromAmount: number): string => {
    if (!toAccount) return '';
    return (fromAmount * fx).toFixed(decimalsFor(toAccount.currency));
  };

  const impliedFrom = (toAmount: number): string => {
    if (!fromAccount || !fx) return '';
    return (toAmount / fx).toFixed(decimalsFor(fromAccount.currency));
  };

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
    app.addTransfer({
      date: ymd(data.today),
      fromAccountId: from,
      toAccountId: to,
      fromAmount: parsedFrom,
      toAmount: crossCurrency ? parsedTo : parsedFrom,
      note: '',
    });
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
          <View style={s.chips}>
            {data.accounts.map((a) => (
              <Chip
                key={a.id}
                label={`${a.emoji} ${a.name} (${a.currency})`}
                on={from === a.id}
                onPress={() => {
                  setFrom(a.id);
                  setArrivesTouched(false);
                  if (a.id === to) {
                    const next = data.accounts.find((x) => x.id !== a.id);
                    setTo(next?.id ?? '');
                    setToWallet(next?.walletId ?? '');
                  }
                }}
              />
            ))}
          </View>
        )}
      </Field>

      <Field label="To wallet">
        {data.wallets.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>
            No wallets yet. A transfer needs somewhere to land.
          </Text>
        ) : (
          <View style={s.chips}>
            {data.wallets.map((w) => (
              <Chip
                key={w.id}
                label={`${w.emoji} ${w.name} · ${currenciesIn(w.id)}`}
                on={toWallet === w.id}
                onPress={() => {
                  setToWallet(w.id);
                  setArrivesTouched(false);
                  // Follow the wallet to its first usable account, so the next
                  // step never sits on a stale account from the previous wallet.
                  setTo(data.accounts.find((a) => a.walletId === w.id && a.id !== from)?.id ?? '');
                }}
              />
            ))}
          </View>
        )}
      </Field>

      <Field label="To account">
        {toAccountChoices.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>
            {data.accounts.length === 0
              ? 'Add an account to send money to.'
              : 'That wallet has no other account to receive the money.'}
          </Text>
        ) : (
          <View style={s.chips}>
            {toAccountChoices.map((a) => (
              <Chip
                key={a.id}
                label={`${a.emoji} ${a.name} (${a.currency})`}
                on={to === a.id}
                onPress={() => {
                  setTo(a.id);
                  setArrivesTouched(false);
                }}
              />
            ))}
          </View>
        )}
      </Field>

      {/* The way out of the dead end. A user who keeps a currency but has no
          account in it cannot transfer into it; rather than a disabled Save and
          no explanation, offer the account that is missing. */}
      {toAccountChoices.length === 0 || data.accounts.length === 0 ? (
        <Button
          label={
            data.accounts.length === 0
              ? `Add an account${missingCurrency ? ` in ${missingCurrency}` : ''}`
              : `Add an account in ${missingCurrency}`
          }
          onPress={openNewAccount}
          ghost
        />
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

      <Button label={saved ? 'Saved — add another' : 'Save transfer'} onPress={save} disabled={!canSave} />
      <Button label="Close" ghost onPress={onClose} />
    </>
  );
}

function InstrumentPicker({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<string>('All');

  const kinds = ['All', 'Stock', 'ETF', 'Fund', 'Money market', 'Crypto'];
  const needle = q.trim().toLowerCase();

  const results = INSTRUMENTS.filter((i) => {
    if (kind !== 'All' && i.kind !== kind) return false;
    if (!needle) return true;
    return (
      i.symbol.toLowerCase().includes(needle) ||
      i.name.toLowerCase().includes(needle)
    );
  });

  const held = new Set(app.data.holdings.map((h) => h.symbol));

  return (
    <>
      <Text style={[s.h3, { color: p.text }]}>Add investment</Text>
      <Text style={[s.sub, { color: p.text2 }]}>
        A local catalogue, not a live market search. Connecting a provider is what makes
        prices move.
      </Text>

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

      <View style={s.chips}>
        {kinds.map((k) => (
          <Chip key={k} label={k} on={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>

      <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
        {results.length === 0 ? (
          <Text style={[s.sub, { color: p.text2, paddingVertical: 16 }]}>
            Nothing matches "{q}".
          </Text>
        ) : (
          results.map((i, idx) => (
            <Row
              key={i.symbol}
              last={idx === results.length - 1}
              onPress={onClose}
              avatar={
                <TickerBadge symbol={i.symbol} />
              }
              title={i.symbol}
              subtitle={`${i.name} · ${i.kind} · ${i.currency}`}
              amount={
                held.has(i.symbol) ? (
                  <Text style={{ color: p.pos, fontSize: type.label, fontFamily: font.bold }}>held</Text>
                ) : (
                  <Text style={{ color: p.text3, fontSize: type.label }}>add</Text>
                )
              }
            />
          ))
        )}
      </ScrollView>

      <Button label="Close" ghost onPress={onClose} />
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

function Button({
  label,
  onPress,
  ghost,
  disabled,
}: {
  label: string;
  onPress: () => void;
  ghost?: boolean;
  disabled?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[
        s.btn,
        { backgroundColor: ghost ? p.surface2 : p.accent, borderColor: p.border },
        disabled && s.btnDisabled,
      ]}
    >
      <Text style={{ color: ghost ? p.text : p.accentInk, fontSize: type.body, fontFamily: font.bold }}>
        {label}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    maxHeight: '86%',
  },
  grab: { width: 38, height: 4, borderRadius: 99, alignSelf: 'center', marginTop: 6, marginBottom: 14 },
  // The sheet is capped at 86% of the screen, but a flex child does not shrink
  // to fit by default in React Native (flexShrink is 0, unlike the web). Without
  // this the form simply overran the cap and the lower fields could not be
  // reached; shrinking bounds it so the ScrollView has something to scroll.
  sheetScroll: { flexShrink: 1 },
  h3: { fontSize: type.heading, fontFamily: font.bold, marginBottom: 4 },
  sub: { fontSize: type.label, marginBottom: 10 },
  conv: { fontSize: type.body, fontFamily: font.bold, marginTop: 6 },
  convBox: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 12, marginBottom: 12 },
  convBoxText: { fontSize: type.body, fontFamily: font.bold },
  convBoxSub: { fontSize: type.tiny, marginTop: 3, lineHeight: 15 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: type.label, fontFamily: font.bold, marginBottom: 6 },
  input: {
    width: '100%',
    minHeight: metric.tap,
    paddingHorizontal: 12,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    fontSize: type.body,
  },
  preview: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 14, marginBottom: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: metric.tap,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: type.body, outlineStyle: 'none' } as never,
  btnDisabled: { opacity: 0.4 },
  btn: {
    minHeight: metric.tap,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
});
