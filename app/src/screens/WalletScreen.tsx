/* Allfold — a wallet, opened.

   Ported from the prototype's screenWallet. A wallet holds one currency, so
   everything in it adds up exactly: the hero, the accounts and the donut are all
   in the wallet's currency, and nothing is converted or blended. */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import {
  Avatar, Card, Hero, HeroAmount, HeroLabel, Row, SectionHead,
} from '../ui/components';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, CHART_COLORS, type Part } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { walletAllocationByKind } from '../logic/finance';
import { conv, figure, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

/** Instrument-kind colours for a wallet's investment pie, matching the Invest
    screen so a kind is the same colour wherever it appears. */
const INVEST_KIND_COLORS: Record<string, string> = {
  Stock: '#2f6bff', ETF: '#00c805', Fund: '#7b5cff',
  'Money market': '#00b8d9', Crypto: '#f5a524', Bond: '#e5484d',
};

export function WalletScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const wallet = data.wallets.find((w) => w.id === id);

  if (!wallet) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That wallet no longer exists.</Text>
      </View>
    );
  }

  const cur = wallet.currency;
  const list = data.accounts.filter((a) => a.walletId === id);
  const cash = list.reduce((sum, a) => sum + a.balance, 0);

  // The donut, and the figure above it, must describe the same money.
  //
  // A plain wallet holds cash, so its total is the sum of its accounts and each
  // slice is one account. An investment wallet holds *investments*, whose value
  // is the holdings inside it — not the cash balance sitting beside them — so the
  // hero adds the two and the pie splits the holdings by instrument kind, with a
  // slice for any uninvested cash. Everything is valued in the wallet's own
  // currency, so a USD stock in a GBP wallet contributes its sterling value and
  // the arcs close against the hero.
  //
  // The old code drew every holding in the app, converted to the *display*
  // currency — a different number of a different currency than the hero, in a
  // wallet that declares exactly one.
  const parts: Part[] = wallet.investment
    ? walletAllocationByKind(data, id).map((a) => ({
        ...a,
        color: INVEST_KIND_COLORS[a.name] ?? (a.name === 'Cash' ? '#12a150' : '#98a2b3'),
      }))
    : list.map((a, i) => ({
        name: a.name,
        value: Math.abs(a.balance),
        color: CHART_COLORS[i % CHART_COLORS.length],
      }));
  const total = wallet.investment ? parts.reduce((sum, pt) => sum + pt.value, 0) : cash;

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
              last={i === list.length - 1 && !wallet.investment}
              onPress={() => nav.push({ name: 'account', id: a.id })}
              avatar={<Avatar label={a.emoji} />}
              title={a.name}
              subtitle={`${a.type} · ${a.currency}`}
              amount={<AmountText text={figure(a.balance, cur, ROW_ROOM)} />}
              right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            />
          ))
        )}
        {/* An investment wallet is a pie, and the thing you do with a pie is
            check it against its target. That door sits inside the accounts card
            so it is the last row of the wallet's own content, not a section that
            pushes the accounts off the fold. */}
        {wallet.investment ? (
          <Row
            onPress={() => nav.push({ name: 'pie', id: wallet.id })}
            avatar={<Avatar label="⚖️" />}
            title="Open as a pie"
            subtitle="Target mix, drift and the moves to get back on target"
            accessibilityLabel="Open as a pie"
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
          />
        ) : null}
        <Row
          last
          onPress={() => nav.push({ name: 'editAccount', id: `new:${wallet.id}` })}
          avatar={<Avatar label="＋" />}
          title="Add an account"
          subtitle={`A place money sits, in one currency`}
          right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
        />
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  note: { color: 'rgba(255,255,255,.75)', fontSize: type.label, marginTop: 4 },
  hint: { fontSize: type.label, marginTop: 6 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  chev: { fontSize: 18 },
});
