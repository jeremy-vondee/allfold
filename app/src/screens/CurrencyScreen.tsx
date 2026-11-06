/* Allfold — one currency's ledger.

   Ported from the prototype's screenCurrency. This is the screen that makes the
   "each currency is its own book" idea concrete: only this currency's accounts
   and transactions, nothing converted, nothing mixed in from another currency. */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Row, SectionHead } from '../ui/components';
import { AmountText } from './WalletsScreen';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { currencyInfo, CURRENCY_CODES } from '../data/currencies';
import { categoryById, currencyAccounts, currencyTotals, txInRange, periodRange } from '../logic/finance';
import { figure, fmt, HERO_ROOM, ROW_ROOM } from '../logic/money';
import type { CurrencyCode } from '../types';
import { Text, TextInput } from '../ui/Text';

export function CurrencyScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  // The special id the "+ Add currency" action pushes. It means "pick a
  // currency", not "show a currency", so it opens the picker instead.
  if (id === '__add__') return <CurrencyPicker />;

  const cur = id as CurrencyCode;
  const info = currencyInfo(cur);
  const totals = currencyTotals(data, cur);
  const accounts = currencyAccounts(data, cur);
  const tx = txInRange(data, periodRange('This month'), cur);

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <Text style={[s.label, { color: p.text2 }]}>
          {info?.flag} {cur} · {info?.name}
        </Text>
        <Text style={[s.big, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {figure(totals.balance, cur, HERO_ROOM)}
        </Text>
        <View style={s.monthRow}>
          <Text style={[s.monthCell, { color: p.pos }]}>+{figure(totals.income, cur, ROW_ROOM)} in</Text>
          <Text style={[s.monthCell, { color: p.neg }]}>-{figure(totals.expense, cur, ROW_ROOM)} out</Text>
          <Text style={[s.monthCell, { color: totals.net >= 0 ? p.pos : p.neg }]}>
            {totals.net >= 0 ? '+' : '-'}
            {figure(Math.abs(totals.net), cur, ROW_ROOM)} net
          </Text>
        </View>
        <Text style={[s.note, { color: p.text3 }]}>
          This ledger holds only {cur}. Amounts here are never converted or mixed with
          another currency.
        </Text>
      </Card>

      <SectionHead title={`ACCOUNTS IN ${cur}`} />
      <Card>
        {accounts.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>No {cur} accounts yet.</Text>
        ) : (
          accounts.map((a, i) => (
            <Row
              key={a.id}
              last={i === accounts.length - 1}
              onPress={() => nav.push({ name: 'account', id: a.id })}
              avatar={<Avatar label={a.emoji} />}
              title={a.name}
              subtitle={`${a.type} · ${a.currency}`}
              amount={<AmountText text={figure(a.balance, cur, ROW_ROOM)} />}
              right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            />
          ))
        )}
      </Card>

      <SectionHead title="THIS MONTH" />
      <Card>
        {tx.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>Nothing in this currency this month.</Text>
        ) : (
          tx.map((t, i) => {
            const c = categoryById(data, t.cat);
            return (
              <Row
                key={t.id}
                last={i === tx.length - 1}
                avatar={<Avatar label={c.emoji} />}
                title={t.payee}
                subtitle={`${c.name} · ${t.date}`}
                amount={
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: type.body,
                      fontFamily: font.bold,
                      color: t.amount < 0 ? p.neg : p.pos,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {figure(t.amount, cur, ROW_ROOM)}
                  </Text>
                }
              />
            );
          })
        )}
      </Card>

      {app.activeCurrencies.length > 1 ? (
        <Pressable onPress={() => app.removeCurrency(cur)} style={s.removeBtn}>
          <Text style={[s.removeText, { color: p.neg }]}>Remove {cur} ledger</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** The currency picker: all 166 national currencies, searchable. */
function CurrencyPicker() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const [q, setQ] = useState('');

  const needle = q.trim().toLowerCase();
  const matches = CURRENCY_CODES.filter((c) => {
    const info = currencyInfo(c);
    if (!needle) return true;
    return (
      c.toLowerCase().includes(needle) || (info?.name.toLowerCase().includes(needle) ?? false)
    );
  }).slice(0, 60);

  return (
    <View style={[s.screen, { backgroundColor: p.bg }]}>
      <View style={s.searchWrap}>
        <View style={[s.search, { backgroundColor: p.surface2, borderColor: p.border }]}>
          <Text style={{ color: p.text3 }}>🔍</Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search a currency or code"
            placeholderTextColor={p.text3}
            style={[s.searchInput, { color: p.text }]}
            autoCapitalize="characters"
          />
        </View>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={[s.count, { color: p.text3 }]}>
          {matches.length} of {CURRENCY_CODES.length} currencies
        </Text>
        {/* Each row shows a sample amount, so the symbol, its placement and the
            currency's own decimal count are all visible before choosing. */}
        <Text style={[s.explainer, { color: p.text3 }]}>
          The amount under each name is a sample. Currencies differ: most use two
          decimals, the yen and won use none, and the dinar uses three. A currency
          is stored and shown in its own units — it is never rounded to match
          another.
        </Text>
        <Card>
          {matches.map((c, i) => {
            const info = currencyInfo(c);
            const added = app.activeCurrencies.includes(c);
            return (
              <Row
                key={c}
                last={i === matches.length - 1}
                onPress={() => {
                  app.addCurrency(c);
                  nav.back();
                }}
                avatar={<Avatar label={info?.flag ?? '🏳️'} />}
                title={`${c} · ${info?.name ?? c}`}
                // A sample amount, so the row shows the symbol and where it sits
                // as well as the currency's own decimal count. "$1,234.50",
                // "¥1,235", "KWD 1,234.500".
                subtitle={fmt(1234.5, c)}
                amount={added ? <Text style={{ color: p.pos, fontSize: type.label }}>added</Text> : undefined}
              />
            );
          })}
        </Card>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  label: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  big: { fontSize: 30, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 4 },
  monthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  monthCell: { fontSize: type.label, fontFamily: font.bold },
  note: { fontSize: type.tiny, marginTop: 10 },
  hint: { fontSize: type.label },
  chev: { fontSize: 18 },
  removeBtn: { alignItems: 'center', paddingVertical: 14 },
  removeText: { fontSize: type.body, fontFamily: font.bold },
  searchWrap: { paddingHorizontal: 16, paddingTop: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: type.body, outlineStyle: 'none' } as never,
  count: { fontSize: type.tiny, marginBottom: 6, paddingHorizontal: 2 },
  explainer: { fontSize: type.tiny, lineHeight: 16, marginBottom: 10, paddingHorizontal: 2 },
});
