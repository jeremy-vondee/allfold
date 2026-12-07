/* Allfold — one currency's ledger.

   Ported from the prototype's screenCurrency. This is the screen that makes the
   "each currency is its own book" idea concrete: only this currency's accounts
   and transactions, nothing converted, nothing mixed in from another currency. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Figure, MaybeHidden, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { AmountText } from './WalletsScreen';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { currencyInfo, CURRENCY_CODES, currencyPickerOrder } from '../data/currencies';
import { accountValues, categoryById, categoryName, currencyAccounts, currencyTotals, txInRange, periodRange } from '../logic/finance';
import { figure, fmt, HERO_ROOM, ROW_ROOM } from '../logic/money';
import type { CurrencyCode } from '../types';
import { Text, TextInput } from '../ui/Text';

export function CurrencyScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  // Two special ids, both meaning "pick a currency" rather than "show one".
  // __add__ adds a ledger; __primary__ changes which currency the app leads
  // with. They share a picker because the choice is the same list; only what
  // happens on tap differs.
  if (id === '__add__') return <CurrencyPicker mode="add" />;
  if (id === '__primary__') return <CurrencyPicker mode="primary" />;

  const cur = id as CurrencyCode;
  const info = currencyInfo(cur);
  // Dated to the app's own day, never the demo's (see WalletsScreen).
  const totals = currencyTotals(data, cur, data.today);
  const accounts = currencyAccounts(data, cur);
  // Every account's worth, grouped once. Reading `accountValue` per row rebuilt
  // the counted-holdings set on each call (O(accounts x holdings)), a freeze the
  // DOM-node budget cannot see because the row count stays low.
  const worth = accountValues(data);
  const tx = txInRange(data, periodRange('This month'), cur);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <Text style={[s.label, { color: p.text2 }]}>
          {info?.flag} {cur} · {info?.name}
        </Text>
        <Figure text={figure(totals.value, cur, HERO_ROOM)} style={[s.big, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit />
        {/* A ledger's figure is cash *plus* the investments held in it — the
            same `value` the Wallets tab's combined view shows for this currency,
            and the same total the account rows below add up to. Leading with the
            cash balance alone made the ledger read £21,479 against a £52,732
            combined-view row. The cash and the invested part are named beneath,
            so the one figure is never a mystery. */}
        {totals.invested > 0 ? (
          <MaybeHidden><Text style={[s.monthCell, { color: p.text2, marginTop: 6 }]}>
            {figure(totals.balance, cur, ROW_ROOM)} cash · {figure(totals.invested, cur, ROW_ROOM)} invested
          </Text></MaybeHidden>
        ) : null}
        <View style={s.monthRow}>
          <MaybeHidden><Text style={[s.monthCell, { color: p.pos }]}>+{figure(totals.income, cur, ROW_ROOM)} in</Text></MaybeHidden>
          <MaybeHidden><Text style={[s.monthCell, { color: p.neg }]}>-{figure(totals.expense, cur, ROW_ROOM)} out</Text></MaybeHidden>
          <MaybeHidden><Text style={[s.monthCell, { color: totals.net >= 0 ? p.pos : p.neg }]}>
            {totals.net >= 0 ? '+' : '-'}
            {figure(Math.abs(totals.net), cur, ROW_ROOM)} net
          </Text></MaybeHidden>
        </View>
        <Text style={[s.note, { color: p.text3 }]}>
          This ledger holds only {cur}: every account and amount here is {cur}, and
          nothing is mixed with another currency. A holding priced abroad is
          converted into {cur} for the total above.
        </Text>
      </Card>

      <SectionHead
        title={`ACCOUNTS IN ${cur}`}
        action="+ Add"
        onAction={() => nav.push({ name: 'editAccount', id: `new::${cur}` })}
      />
      <Card>
        {accounts.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>No {cur} accounts yet.</Text>
        ) : (
          <CappedList
            items={accounts}
            moreLabel="account"
            render={(a, i) => (
              <Row
                key={a.id}
                last={i === accounts.length - 1}
                onPress={() => nav.push({ name: 'account', id: a.id })}
                avatar={<Avatar label={a.emoji} />}
                title={a.name}
                subtitle={`${a.type} · ${a.currency}`}
                // What the account is *worth* — cash plus holdings — not its
                // stored balance, which is only the uninvested cash. The row and
                // the account's own screen read the same `accountValue`, so a
                // funded account no longer reads as nearly empty here.
                amount={<AmountText text={figure(worth.get(a.id) ?? 0, cur, ROW_ROOM)} />}
                right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
              />
            )}
          />
        )}
      </Card>

      <SectionHead
        title="THIS MONTH"
        action="+ Add"
        onAction={() => {
          const first = accounts[0];
          if (first) nav.push({ name: 'editTransaction', id: `new:${first.id}` });
          else nav.push({ name: 'editTransaction', id: `new::${cur}` });
        }}
      />
      <Card>
        {tx.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>Nothing in this currency this month.</Text>
        ) : (
          <CappedList
            items={tx}
            moreLabel="transaction"
            render={(t, i) => {
              const c = categoryById(data, t.cat);
              return (
                <Row
                  key={t.id}
                  last={i === tx.length - 1}
                  onPress={() => nav.push({ name: 'editTransaction', id: t.id })}
                  avatar={<Avatar label={c.emoji} />}
                  title={t.payee}
                  subtitle={`${categoryName(data, t.cat)} · ${t.date}`}
                  amount={
                    <Figure text={figure(t.amount, cur, ROW_ROOM)}
                      numberOfLines={1}
                      style={{
                        fontSize: type.body,
                        fontFamily: font.bold,
                        color: t.amount < 0 ? p.neg : p.pos,
                        fontVariant: ['tabular-nums'],
                      }}
                     />
                  }
                />
              );
            }}
          />
        )}
      </Card>

      {/* Making this the primary currency is offered here rather than only in
          Settings, because this is the screen where you are actually looking at
          the currency you would want to lead with. */}
      {cur === app.primaryCurrency ? (
        <Text style={[s.primaryNote, { color: p.text3 }]}>
          {cur} is your primary currency. New figures lead with it.
        </Text>
      ) : (
        <Pressable onPress={() => app.setPrimaryCurrency(cur)} style={s.primaryBtn}>
          <Text style={[s.primaryText, { color: p.accent }]}>Make {cur} my primary currency</Text>
        </Pressable>
      )}

      {app.activeCurrencies.length > 1 ? (
        <Pressable onPress={() => app.removeCurrency(cur)} style={s.removeBtn}>
          <Text style={[s.removeText, { color: p.neg }]}>Remove {cur} ledger</Text>
        </Pressable>
      ) : null}
    </PullToRefresh>
  );
}

/** The currency picker: all 166 national currencies, searchable.

    Ordered popular-first rather than alphabetically, so the picker opens on the
    currencies people actually want instead of "AED, AFN, ALL…". Filtering keeps
    that order, so the list does not reshuffle as the user types. */
function CurrencyPicker({ mode }: { mode: 'add' | 'primary' }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const [q, setQ] = useState('');

  // Every currency, not the first 60. A `.slice(0, 60)` used to cap this, which
  // cut the list off mid-alphabet and made the count line read "60 of 166
  // currencies" — so a currency past the 60th could not be added at all, and
  // nothing said why. 166 rows is nothing for a ScrollView.
  const needle = q.trim().toLowerCase();
  const matches = currencyPickerOrder().filter((c) => {
    const info = currencyInfo(c);
    if (!needle) return true;
    return (
      c.toLowerCase().includes(needle) || (info?.name.toLowerCase().includes(needle) ?? false)
    );
  });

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
      <PullToRefresh onRefresh={app.refreshAll} contentContainerStyle={s.content}>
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
            const isPrimary = app.primaryCurrency === c;
            const current = mode === 'primary' ? isPrimary : added;
            return (
              <Row
                key={c}
                last={i === matches.length - 1}
                onPress={() => {
                  if (mode === 'primary') {
                    app.setPrimaryCurrency(c);
                    nav.back();
                    return;
                  }
                  // Add mode keeps the picker open: adding one currency used to
                  // close it, so the second tap landed on the screen behind and
                  // was lost — the user added one currency and thought they had
                  // added several. The row shows "added" in place, and the app
                  // bar's back button is the way out.
                  app.addCurrency(c);
                }}
                avatar={<Avatar label={info?.flag ?? '🏳️'} />}
                title={`${c} · ${info?.name ?? c}`}
                // A sample amount, so the row shows the symbol and where it sits
                // as well as the currency's own decimal count. "$1,234.50",
                // "¥1,235", "KWD 1,234.500".
                subtitle={fmt(1234.5, c)}
                amount={
                  current ? (
                    <Text style={{ color: p.pos, fontSize: type.label }}>
                      {mode === 'primary' ? 'current' : 'added'}
                    </Text>
                  ) : undefined
                }
              />
            );
          })}
        </Card>
      </PullToRefresh>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  label: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  big: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 4 },
  monthRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  monthCell: { fontSize: type.label, fontFamily: font.bold },
  note: { fontSize: type.tiny, marginTop: 10 },
  hint: { fontSize: type.label },
  chev: { fontSize: 18 },
  primaryBtn: { alignItems: 'center', paddingVertical: 14 },
  primaryText: { fontSize: type.body, fontFamily: font.bold },
  primaryNote: { fontSize: type.label, textAlign: 'center', paddingVertical: 14, paddingHorizontal: 12 },
  removeBtn: { alignItems: 'center', paddingVertical: 14 },
  removeText: { fontSize: type.body, fontFamily: font.bold },
  searchWrap: { paddingHorizontal: metric.pad, paddingTop: 8 },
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
