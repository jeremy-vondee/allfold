/* Allfold — a wallet, opened.

   Ported from the prototype's screenWallet. The rule that shapes this screen:
   a wallet can hold accounts in several currencies, and their balances are never
   added together. So one currency is shown at a time, with a chip row to switch,
   and the other currencies are listed separately below rather than blended in. */

import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import {
  Avatar, Card, Chip, Figure, Hero, HeroAmount, HeroLabel, Row, SectionHead,
} from '../ui/components';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, CHART_COLORS, type Part } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { currencyInfo } from '../data/currencies';
import { holdingValue, holdingsOf, pctChange } from '../logic/finance';
import { figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

export function WalletScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const wallet = data.wallets.find((w) => w.id === id);
  const [picked, setPicked] = useState<string | null>(null);

  if (!wallet) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That wallet no longer exists.</Text>
      </View>
    );
  }

  const all = data.accounts.filter((a) => a.walletId === id);
  const currencies = [...new Set(all.map((a) => a.currency))];

  // Which currency is on screen. Defaults to the first, and a currency that is
  // not in this wallet cannot be selected — so the figure always matches a real
  // set of accounts.
  const cur = picked && currencies.includes(picked) ? picked : currencies[0] ?? 'GBP';
  const list = all.filter((a) => a.currency === cur);
  const total = list.reduce((sum, a) => sum + a.balance, 0);

  // The donut: by instrument kind for an investment wallet, by account otherwise.
  const parts: Part[] = wallet.investment
    ? allocationByKind(data)
    : list.map((a, i) => ({
        name: a.name,
        value: Math.abs(a.balance),
        color: CHART_COLORS[i % CHART_COLORS.length],
      }));

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>{`${wallet.name.toUpperCase()} · ${cur}`}</HeroLabel>
        <HeroAmount text={figure(total, cur, HERO_ROOM)} />
        <Text style={s.note}>{wallet.note}</Text>
      </Hero>

      <SectionHead
        title="THIS WALLET"
        action="Edit"
        onAction={() => nav.push({ name: 'editWallet', id: wallet.id })}
      />

      {currencies.length > 1 ? (
        <>
          <SectionHead title="CURRENCY IN THIS WALLET" />
          <View style={s.chips}>
            {currencies.map((c) => {
              const sum = all.filter((a) => a.currency === c).reduce((t, a) => t + a.balance, 0);
              return (
                <Chip
                  key={c}
                  on={c === cur}
                  onPress={() => setPicked(c)}
                  label={`${currencyInfo(c)?.flag ?? ''} ${figure(sum, c, ROW_ROOM)}`}
                  labelNode={
                    <Text style={chipLabel(c === cur, p)}>
                      {currencyInfo(c)?.flag ?? ''}{' '}
                      <Figure text={figure(sum, c, ROW_ROOM)} style={chipLabel(c === cur, p)} />
                    </Text>
                  }
                />
              );
            })}
          </View>
          <Text style={[s.hint, { color: p.text2 }]}>
            Each currency is shown on its own. Totals are never added across currencies.
          </Text>
        </>
      ) : null}

      <Card>
        <View style={s.donutWrap}>
          <Donut parts={parts} centerValue={figure(total, cur, HERO_ROOM)} centerLabel="total" />
          <Legend parts={parts} />
        </View>
      </Card>

      <SectionHead title={`ACCOUNTS IN ${cur}`} />
      <Card>
        {list.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>No {cur} accounts in this wallet.</Text>
        ) : (
          list.map((a, i) => (
            <Row
              key={a.id}
              last={i === list.length - 1}
              onPress={() => nav.push({ name: 'account', id: a.id })}
              avatar={<Avatar label={a.emoji} />}
              title={a.name}
              subtitle={`${a.type} · ${a.currency}`}
              amount={<AmountText text={figure(a.balance, cur, ROW_ROOM)} />}
              right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            />
          ))
        )}
        <Row
          last
          onPress={() => nav.push({ name: 'editAccount', id: `new:${wallet.id}` })}
          avatar={<Avatar label="＋" />}
          title="Add an account"
          subtitle={`A place money sits, in one currency`}
          right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
        />
      </Card>

      {all.length > list.length ? (
        <>
          <SectionHead title="ALSO IN THIS WALLET" />
          <Card>
            {currencies
              .filter((c) => c !== cur)
              .map((c, i, arr) => {
                const sum = all.filter((a) => a.currency === c).reduce((t, a) => t + a.balance, 0);
                const n = all.filter((a) => a.currency === c).length;
                return (
                  <Row
                    key={c}
                    last={i === arr.length - 1}
                    onPress={() => setPicked(c)}
                    avatar={<Avatar label={currencyInfo(c)?.flag ?? c} />}
                    title={c}
                    subtitle={`${n} ${n === 1 ? 'account' : 'accounts'}`}
                    amount={<AmountText text={figure(sum, c, ROW_ROOM)} />}
                    right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                  />
                );
              })}
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}

/** Portfolio split by instrument kind, converted to one currency so the arcs add
    up. The holdings themselves stay in their own currency. */
function allocationByKind(data: ReturnType<typeof useApp>['data']): Part[] {
  const byKind: Record<string, number> = {};
  for (const h of data.holdings) {
    const value = holdingValue(h) * (data.rates.gbpPerUnit[h.currency] ?? 1);
    byKind[h.kind] = (byKind[h.kind] ?? 0) + value;
  }
  const colors: Record<string, string> = {
    Stock: '#2f6bff', ETF: '#00c805', Fund: '#7b5cff',
    'Money market': '#00b8d9', Crypto: '#f5a524', Bond: '#e5484d',
  };
  return Object.entries(byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, value]) => ({ name: kind, value, color: colors[kind] ?? '#98a2b3' }));
}

/** The label style a Chip uses internally, so a chip whose text contains a
    figure can render that figure with the same type as the rest of the label. */
function chipLabel(on: boolean, p: { accentInk: string; text2: string }) {
  return { fontSize: type.small, fontFamily: font.bold, color: on ? p.accentInk : p.text2 };
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  note: { color: 'rgba(255,255,255,.75)', fontSize: type.label, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  hint: { fontSize: type.label, marginTop: 6 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  chev: { fontSize: 18 },
});
