/* Allfold — one holding, opened.

   Ported from the prototype's screenHolding. The centrepiece is the break-even
   card, and it is worth explaining because it is the opposite of what most
   portfolio apps show.

   Most apps show you the gain or loss you already have. That is history. The
   question a person actually asks is "what has to happen for me to get back to
   even?" — which is a different number, and on a losing position it is a much
   larger percentage than the loss looks. A position down 20% needs +25% to
   recover. Showing that plainly is more useful than the loss, so it leads.

   The direction flips with the position: a losing holding says what the price
   must rise by, a winning one says how far it can fall before it is a loss. */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Figure, MaybeHidden, SectionHead } from '../ui/components';
import { Sparkline } from '../ui/charts';
import { useApp } from '../state/AppState';
import { holdingCost, holdingValue } from '../logic/finance';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

export function HoldingScreen({ id }: { id: string }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const h = data.holdings.find((x) => x.id === id);
  if (!h) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That holding no longer exists.</Text>
      </View>
    );
  }

  const value = holdingValue(h);
  const cost = holdingCost(h);
  const gain = value - cost;
  const up = gain >= 0;
  const account = data.accounts.find((a) => a.id === h.accountId);

  // Break-even: the price at which value equals cost is exactly the average paid.
  const breakEvenPrice = h.avg;
  const needRise = h.price > 0 ? (breakEvenPrice / h.price - 1) * 100 : 0;
  const needValue = cost - value;
  const canFall = h.price > 0 ? (h.price / breakEvenPrice - 1) * 100 : 0;
  const per1pct = value * 0.01;

  // A representative curve. The demo has no real history, so this is drawn from
  // the average cost to the current price and is labelled as indicative.
  const curve = [1, 1.01, 1.005, 1.03, 1.02, 1.05, 1.04, 1.07, 1.06, 1.09, 1.085, 1.11, 1.1, 1.12].map(
    (x) => x * h.avg,
  );

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <Text style={[s.label, { color: p.text2 }]}>
          {h.kind.toUpperCase()} · {h.currency}
        </Text>
        <Figure text={figure(value, h.currency, ROW_ROOM)} style={[s.big, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit />
        <MaybeHidden><Text style={[s.pctline, { color: up ? p.pos : p.neg }]}>
          {up ? '▲' : '▼'} {figure(Math.abs(gain), h.currency, ROW_ROOM)} ({((value / cost - 1) * 100).toFixed(2)}%) all time
        </Text></MaybeHidden>
        <View style={{ marginTop: 10 }}>
          <Sparkline points={curve} up={up} />
        </View>
        <Text style={[s.indicator, { color: p.text3 }]}>
          Indicative curve — live price history needs a market-data provider.
        </Text>
      </Card>

      <Card>
        <View style={s.beHead}>
          <Text style={[s.beTitle, { color: p.text }]}>BREAK-EVEN</Text>
          <Text style={[s.beLink, { color: p.text2 }]}>
            {up ? 'already in profit' : 'what the market must do'}
          </Text>
        </View>

        <View style={s.beHero}>
          <Text style={[s.beLabel, { color: p.text2 }]}>
            {up ? 'Price can fall by' : 'The price must rise by'}
          </Text>
          <Figure
            text={up ? `${canFall.toFixed(2)}%` : `+${needRise.toFixed(2)}%`}
            numberOfLines={1}
            style={[s.beBig, { color: up ? p.pos : p.neg }]}
          />
          <Text style={[s.beSub, { color: p.text2 }]}>
            {up ? (
              'before you start losing money'
            ) : (
              <>
                to get your{' '}
                <Figure text={figure(Math.abs(gain), h.currency, ROW_ROOM)} style={s.beSub} /> back
              </>
            )}
          </Text>
        </View>

        <Stat
          title="Price needed"
          subNode={
            <Text style={[s.statSub, { color: p.text2 }]}>
              now <Figure text={figure(h.price, h.currency, ROW_ROOM)} style={s.statSub} /> · you
              paid <Figure text={figure(h.avg, h.currency, ROW_ROOM)} style={s.statSub} />
            </Text>
          }
          value={figure(breakEvenPrice, h.currency, ROW_ROOM)}
        />
        {!up ? (
          <Stat
            title="Money to recover"
            sub="the loss you are sitting on"
            value={figure(needValue, h.currency, ROW_ROOM)}
            valueColor={p.neg}
          />
        ) : (
          <Stat
            title="Cushion above break-even"
            sub="profit you would give back first"
            value={figure(value - cost, h.currency, ROW_ROOM)}
            valueColor={p.pos}
          />
        )}
        <Stat
          title="Each 1% the price moves"
          sub="changes the position by"
          value={figure(per1pct, h.currency, ROW_ROOM)}
        />
        <Stat title="Break-even value" sub="your original cost" value={figure(cost, h.currency, ROW_ROOM)} last />
      </Card>

      <Card>
        <Stat
          title="Current price"
          sub="Demo price — live feed not connected"
          value={figure(h.price, h.currency, ROW_ROOM)}
        />
        <Stat title="Average price paid" value={figure(h.avg, h.currency, ROW_ROOM)} />
        <Stat title="Quantity" value={String(h.qty)} />
        <Stat title="Total cost" value={figure(cost, h.currency, ROW_ROOM)} />
        <Stat title="Account" value={account?.name ?? '—'} last />
      </Card>
    </ScrollView>
  );
}

function Stat({
  title,
  sub,
  subNode,
  value,
  valueColor,
  last,
}: {
  title: string;
  sub?: string;
  /** A sub-line that contains figures. Passed as nodes so each amount blurs on
      its own; a plain string would leave the numbers legible. */
  subNode?: React.ReactNode;
  value: string;
  valueColor?: string;
  last?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}>
      <View style={s.statMeta}>
        <Text style={[s.statTitle, { color: p.text }]}>{title}</Text>
        {subNode ?? (sub ? <Text style={[s.statSub, { color: p.text2 }]}>{sub}</Text> : null)}
      </View>
      <Figure text={value} numberOfLines={1} style={[s.statValue, { color: valueColor ?? p.text }]} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  label: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  big: { fontSize: 30, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 4 },
  pctline: { fontSize: type.small, fontFamily: font.bold, marginTop: 5 },
  indicator: { fontSize: type.tiny, marginTop: 4 },
  beHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  beTitle: { fontSize: 14, fontFamily: font.bold, letterSpacing: 0.2 },
  beLink: { fontSize: type.label },
  beHero: { alignItems: 'center', paddingTop: 10, paddingBottom: 14 },
  beLabel: { fontSize: type.label, marginBottom: 4 },
  beBig: { fontSize: type.beBig, fontFamily: font.bold, letterSpacing: -1.4 },
  beSub: { fontSize: type.label, marginTop: 4, textAlign: 'center' },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 13,
  },
  statMeta: { flex: 1, minWidth: 0 },
  statTitle: { fontSize: 14, fontFamily: font.bold },
  statSub: { fontSize: type.label, marginTop: 2 },
  statValue: { fontSize: 14, fontFamily: font.bold, maxWidth: '52%', textAlign: 'right' },
});
