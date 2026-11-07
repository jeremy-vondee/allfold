/* Allfold — Invest.

   Ported from the prototype's screenInvest: portfolio value, a performance line,
   the allocation donut, holdings grouped by symbol, and top movers.

   Two things are honest rather than impressive here. The performance line is
   marked indicative, because without a market-data provider there is no real
   price history to draw. And the movers list always shows gainers *and* losers,
   so red is visible — a list that only ever shows winners is a sales pitch, not
   a portfolio. */

import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Figure, Hero, HeroAmount, HeroLabel, HeroRow, MaybeHidden, Row, SectionHead } from '../ui/components';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, Sparkline, KIND_COLORS, type Part } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { holdingCost, holdingValue, portfolioCost, portfolioValue, pctChange } from '../logic/finance';
import { figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

export function InvestScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const [kind, setKind] = useState<string>('All');

  const value = portfolioValue(data);
  const cost = portfolioCost(data);
  const pl = value - cost;
  const up = pl >= 0;

  const kinds = ['All', ...new Set(data.holdings.map((h) => h.kind))];
  const holdings = kind === 'All' ? data.holdings : data.holdings.filter((h) => h.kind === kind);

  const parts: Part[] = Object.entries(
    data.holdings.reduce<Record<string, number>>((acc, h) => {
      acc[h.kind] = (acc[h.kind] ?? 0) + holdingValue(h) * (data.rates.gbpPerUnit[h.currency] ?? 1);
      return acc;
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .map(([name, v]) => ({ name, value: v, color: KIND_COLORS[name] ?? '#98a2b3' }));

  // Best and worst, so both colours appear even with a small portfolio.
  const ranked = [...data.holdings].sort((a, b) => pctChange(holdingValue(b), holdingCost(b)) - pctChange(holdingValue(a), holdingCost(a)));
  const movers = ranked.length <= 4 ? ranked : [...ranked.slice(0, 2), ...ranked.slice(-2)];

  const curve = [100, 101.5, 100.8, 103, 102.4, 105.1, 104.2, 107, 106.3, 108.9, 108.1, 110.4, 109.8, 112.2];

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>PORTFOLIO VALUE</HeroLabel>
        <HeroAmount text={heroStr(value, app.displayCurrency)} />
        <HeroRow
          cells={[
            ['Total P/L', `${up ? '+' : ''}${heroStr(pl, app.displayCurrency)}`, up ? 'pos' : 'neg'],
            ['Return', `${pctChange(value, cost) >= 0 ? '+' : ''}${pctChange(value, cost).toFixed(1)}%`, up ? 'pos' : 'neg'],
            ['Cost', heroStr(cost, app.displayCurrency), undefined],
          ]}
        />
      </Hero>

      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>PERFORMANCE</Text>
          <Text style={[s.cardLink, { color: p.text2 }]}>indicative</Text>
        </View>
        <Sparkline points={curve} up={up} />
        <Text style={[s.note, { color: p.text3 }]}>
          No market-data provider is connected, so this curve is illustrative and not a real
          price history.
        </Text>
      </Card>

      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>ALLOCATION</Text>
        </View>
        <View style={s.donutWrap}>
          <Donut parts={parts} centerValue={figure(value, app.displayCurrency, HERO_ROOM)} centerLabel="total" />
          <Legend parts={parts} />
        </View>
      </Card>

      <SectionHead
        title="BY HOLDING"
        action="+ Add"
        onAction={() => nav.push({ name: 'editHolding', id: 'new' })}
      />

      <View style={s.chips}>
        {kinds.map((k) => (
          <Chip key={k} label={k} on={k === kind} onPress={() => setKind(k)} />
        ))}
      </View>

      <Card>
        {holdings.map((h, i) => {
          const v = holdingValue(h);
          const c = holdingCost(h);
          const g = v - c;
          const account = data.accounts.find((a) => a.id === h.accountId);
          return (
            <Row
              key={h.id}
              last={i === holdings.length - 1}
              onPress={() => nav.push({ name: 'holding', id: h.id })}
              avatar={<TickerBadge symbol={h.symbol} />}
              title={h.symbol}
              subtitle={`${h.name}${account ? ` · ${account.name}` : ''}`}
              amount={<AmountText text={figure(v, h.currency, ROW_ROOM)} />}
              amountSub={
                <MaybeHidden><Text style={{ fontSize: 11, color: g >= 0 ? p.pos : p.neg, marginTop: 2 }}>
                  {g >= 0 ? '+' : ''}
                  {figure(g, h.currency, ROW_ROOM)} · {pctChange(v, c) >= 0 ? '+' : ''}
                  {pctChange(v, c).toFixed(1)}%
                </Text></MaybeHidden>
              }
            />
          );
        })}
      </Card>

      <SectionHead title="TOP MOVERS" />

      <Card>
        {movers.map((h, i) => {
          const r = pctChange(holdingValue(h), holdingCost(h));
          return (
            <Row
              key={h.id}
              last={i === movers.length - 1}
              onPress={() => nav.push({ name: 'holding', id: h.id })}
              avatar={<TickerBadge symbol={h.symbol} />}
              title={h.symbol}
              subtitle={h.name}
              amount={
                <Figure
                  text={`${r >= 0 ? '+' : ''}${r.toFixed(1)}%`}
                  style={{ fontSize: type.body, fontFamily: font.bold, color: r >= 0 ? p.pos : p.neg }}
                />
              }
            />
          );
        })}
      </Card>
    </ScrollView>
  );
}

/** The ticker tile: a monogram. Real logo files exist for some symbols but are
    not bundled here, and a monogram is the honest default — the prototype treats
    it as the common case, not an error. */
export function TickerBadge({ symbol, size = 40 }: { symbol: string; size?: number }) {
  const { palette: p } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        backgroundColor: p.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.28, fontFamily: font.black, color: p.accent, letterSpacing: -0.3 }}>
        {symbol.slice(0, 4)}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardTitle: { fontSize: 14, fontFamily: font.bold, letterSpacing: 0.2 },
  cardLink: { fontSize: type.label },
  note: { fontSize: type.tiny, marginTop: 6 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 10 },
});
