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
import { Avatar, Chip, Figure, Row } from '../ui/components';
import { TickerBadge } from './InvestScreen';
import { capitalise } from '../ui/forms';
import { useApp } from '../state/AppState';
import { INSTRUMENTS, LOGO_SYMBOLS } from '../data/demo';
import { figure, ROW_ROOM } from '../logic/money';
import { ymd } from '../logic/finance';
import { Text, TextInput } from '../ui/Text';

type Mode = 'transaction' | 'instrument';

export function AddSheet({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const [mode, setMode] = useState<Mode>('transaction');

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose}>
        <Pressable
          style={[s.sheet, { backgroundColor: p.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[s.grab, { backgroundColor: p.surface3 }]} />

          <View style={s.modeRow}>
            <Chip label="Transaction" on={mode === 'transaction'} onPress={() => setMode('transaction')} />
            <Chip label="Investment" on={mode === 'instrument'} onPress={() => setMode('instrument')} />
          </View>

          {mode === 'transaction' ? (
            <ScrollView style={s.sheetScroll} keyboardShouldPersistTaps="handled">
              <TransactionForm onClose={onClose} />
            </ScrollView>
          ) : (
            <InstrumentPicker onClose={onClose} />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function TransactionForm({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const [kind, setKind] = useState<'Expense' | 'Income'>('Expense');
  const [currency, setCurrency] = useState(app.primaryCurrency);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [cat, setCat] = useState(data.categories[0]?.id ?? '');
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [saved, setSaved] = useState(false);

  const parsed = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const signed = kind === 'Expense' ? -parsed : parsed;

  const accounts = data.accounts.filter((a) => a.currency === currency);
  // Keep the chosen account valid as the currency changes: a GBP account is not
  // an account to book a USD amount against.
  const chosen = accounts.find((a) => a.id === accountId) ?? accounts[0] ?? null;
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
        <Chip label="Expense" on={kind === 'Expense'} onPress={() => setKind('Expense')} />
        <Chip label="Income" on={kind === 'Income'} onPress={() => setKind('Income')} />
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
        <View style={s.chips}>
          {app.activeCurrencies.map((c) => (
            <Chip key={c} label={c} on={currency === c} onPress={() => setCurrency(c)} />
          ))}
        </View>
      </Field>

      <Field label="Account">
        <View style={s.chips}>
          {accounts.map((a) => (
            <Chip
              key={a.id}
              label={`${a.emoji} ${a.name}`}
              on={chosen?.id === a.id}
              onPress={() => setAccountId(a.id)}
            />
          ))}
        </View>
        {accounts.length === 0 ? (
          <Text style={[s.sub, { color: p.text2 }]}>No {currency} accounts.</Text>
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
        <Figure text={valid ? figure(signed, currency, ROW_ROOM) : '—'}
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
