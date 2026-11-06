/* Allfold — Invest screen.

   Investments are a separate wallet section, as asked: holdings rather than
   cash. Three things on one screen:

   - the portfolio value and its gain, converted to the display currency
   - an allocation pie by holding
   - the holdings themselves, grouped by account, each with its own currency

   The pie is drawn with plain views rather than a chart library. A pie is arcs,
   and an arc is a rotated half-circle, so it needs no dependency — which keeps
   the app free of third-party scripts, as the brief requires. */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { theme } from '../ui/theme';
import { Amount, Badge, Card, Empty, Pill, SectionTitle, TapRow } from '../ui/components';
import { RateNote } from './WalletsScreen';
import { useApp } from '../state/AppState';
import {
  holdingCost, holdingValue, holdingsOf, pctChange, portfolioCost, portfolioValue,
} from '../logic/finance';
import { conv, fmt, heroFigure, signFmt } from '../logic/money';
import { InstrumentSearch } from './InstrumentSearch';
import type { Holding } from '../types';

/** Colours for the pie, in order. Enough for a typical portfolio; a larger one
    cycles, which is honest about there being a limit. */
const PIE_COLORS = [
  '#2f6bff', '#22c55e', '#f59e0b', '#a855f7', '#ec4899',
  '#06b6d4', '#f7931a', '#84cc16', '#ef4444', '#8b5cf6',
];

export function InvestScreen() {
  const { data, ratesAge, ratesAreStale, refreshRates } = useApp();
  const [searching, setSearching] = useState(false);

  const investWallets = data.wallets.filter((w) => w.investment);
  const value = portfolioValue(data);
  const cost = portfolioCost(data);
  const gain = value - cost;
  const gainPct = pctChange(value, cost);

  const hero = heroFigure(value, data.displayCurrency, false);

  // Slices, largest first, so the pie reads from the biggest holding.
  const slices = useMemo(() => {
    return data.holdings
      .map((h, i) => ({
        id: h.id,
        label: h.symbol,
        name: h.name,
        // Converted for the one figure; the holding itself keeps its currency.
        value: conv(holdingValue(h), h.currency, data.displayCurrency, data.rates.gbpPerUnit),
        color: PIE_COLORS[i % PIE_COLORS.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [data]);

  if (searching) {
    return <InstrumentSearch onClose={() => setSearching(false)} />;
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} stickyHeaderIndices={[0]}>
      <View style={s.header}>
        <Text style={s.headerTitle}>Invest</Text>
        <Pressable onPress={() => setSearching(true)} hitSlop={12}>
          <Text style={s.headerAction}>🔍 Add</Text>
        </Pressable>
      </View>

      <Card style={s.hero}>
        <Text style={s.heroLabel}>Portfolio value</Text>
        <Amount text={hero.shown} size={theme.font.hero} bold />
        {hero.abbreviated ? <Text style={s.heroExact}>{hero.full}</Text> : null}
        <View style={s.gainRow}>
          <Text style={[s.gain, { color: gain >= 0 ? theme.color.positive : theme.color.negative }]}>
            {signFmt(gain, data.displayCurrency)} ({gainPct >= 0 ? '+' : ''}
            {gainPct.toFixed(1)}%)
          </Text>
          <Text style={s.gainLabel}>all time</Text>
        </View>
        <RateNote age={ratesAge} stale={ratesAreStale} onRetry={refreshRates} />
      </Card>

      <SectionTitle>Allocation</SectionTitle>
      <Card>
        {slices.length === 0 ? (
          <Empty title="No holdings yet" hint="Search for a stock or ETF to add one." />
        ) : (
          <>
            <View style={s.pieRow}>
              <Pie slices={slices.map((x) => ({ value: x.value, color: x.color }))} />
              <View style={s.legend}>
                {slices.slice(0, 6).map((x) => (
                  <View key={x.id} style={s.legendItem}>
                    <View style={[s.swatch, { backgroundColor: x.color }]} />
                    <Text style={s.legendLabel} numberOfLines={1}>
                      {x.label}
                    </Text>
                    <Text style={s.legendPct}>{value ? ((x.value / value) * 100).toFixed(0) : '0'}%</Text>
                  </View>
                ))}
                {slices.length > 6 ? (
                  <Text style={s.legendMore}>+{slices.length - 6} more</Text>
                ) : null}
              </View>
            </View>
          </>
        )}
      </Card>

      {investWallets.map((w) => {
        const accounts = data.accounts.filter((a) => a.walletId === w.id);
        return (
          <View key={w.id}>
            <SectionTitle
              right={<Text style={s.sectionHint}>{w.name}</Text>}
            >
              Holdings
            </SectionTitle>
            {accounts.map((a) => {
              const hs = holdingsOf(data, a.id);
              if (hs.length === 0) return null;
              return (
                <Card key={a.id} style={s.accountCard}>
                  <View style={s.accountHead}>
                    <Badge label={a.emoji} tint={w.tint} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.accountName}>{a.name}</Text>
                      <Text style={s.accountSub}>
                        {hs.length} {hs.length === 1 ? 'position' : 'positions'}
                      </Text>
                    </View>
                    <Amount
                      text={fmt(
                        hs.reduce(
                          (sum, h) => sum + conv(holdingValue(h), h.currency, data.displayCurrency, data.rates.gbpPerUnit),
                          0,
                        ),
                        data.displayCurrency,
                      )}
                      bold
                    />
                  </View>
                  {hs.map((h) => (
                    <HoldingRow key={h.id} holding={h} />
                  ))}
                </Card>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}

/** One position: what it is worth, and what it has gained or lost.

    The gain is computed in the holding's own currency, then converted for
    display — never by subtracting a converted value from an unconverted one. */
function HoldingRow({ holding }: { holding: Holding }) {
  const { data } = useApp();
  const value = holdingValue(holding);
  const cost = holdingCost(holding);
  const gain = value - cost;
  const gainPct = pctChange(value, cost);

  return (
    <TapRow style={s.holdingRow}>
      <Badge label={holding.symbol.slice(0, 2)} size={34} />
      <View style={s.holdingMain}>
        <Text style={s.holdingSymbol}>
          {holding.symbol} <Text style={s.holdingKind}>{holding.kind}</Text>
        </Text>
        <Text style={s.holdingName} numberOfLines={1}>
          {holding.name}
        </Text>
      </View>
      <View style={s.holdingRight}>
        <Amount text={fmt(value, holding.currency)} />
        <Text
          style={[
            s.holdingGain,
            { color: gain >= 0 ? theme.color.positive : theme.color.negative },
          ]}
        >
          {gain >= 0 ? '+' : ''}
          {gainPct.toFixed(1)}%
        </Text>
      </View>
    </TapRow>
  );
}

/** A pie, drawn as rotated half-discs.

    Each slice is a half-circle rotated to its start angle and clipped by the
    next slice on top. No SVG and no chart library, which keeps the app free of
    third-party code. */
function Pie({ slices, size = 116 }: { slices: { value: number; color: string }[]; size?: number }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) return <View style={[s.pie, { width: size, height: size, borderRadius: size / 2 }]} />;

  let angle = 0;
  return (
    <View style={[s.pie, { width: size, height: size, borderRadius: size / 2 }]}>
      {slices.map((slice, i) => {
        const sweep = (slice.value / total) * 360;
        const start = angle;
        angle += sweep;
        // A slice of 180° or more cannot be drawn as one half-disc, so it is
        // drawn as a full disc with the remainder on top. Anything near a
        // single-holding portfolio hits this.
        const isFull = sweep >= 180;
        return (
          <View
            key={i}
            style={[
              s.sliceWrap,
              {
                width: size,
                height: size,
                transform: [{ rotate: `${start - 90}deg` }],
              },
            ]}
          >
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: size / 2,
                height: size,
                borderTopLeftRadius: size / 2,
                borderBottomLeftRadius: size / 2,
                backgroundColor: slice.color,
                transform: [{ scaleX: isFull ? 2 : 1 }],
              }}
            />
          </View>
        );
      })}
      <View style={[s.pieHole, { width: size * 0.46, height: size * 0.46, borderRadius: size * 0.23 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(4), paddingBottom: theme.space(12) },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.space(3),
    backgroundColor: theme.color.bg,
  },
  headerTitle: { color: theme.color.text, fontSize: theme.font.title, fontWeight: '700' },
  headerAction: { color: theme.color.accent, fontSize: theme.font.body, fontWeight: '600' },
  hero: { gap: theme.space(1) },
  heroLabel: { color: theme.color.textMuted, fontSize: theme.font.small, fontWeight: '600' },
  heroExact: { color: theme.color.textFaint, fontSize: theme.font.small },
  gainRow: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space(2) },
  gain: { fontSize: theme.font.body, fontWeight: '700' },
  gainLabel: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  sectionHint: { color: theme.color.textFaint, fontSize: theme.font.small },
  pieRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space(4) },
  pie: { overflow: 'hidden', backgroundColor: theme.color.surfaceHigh },
  sliceWrap: { position: 'absolute' },
  pieHole: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -1,
    backgroundColor: theme.color.surface,
  },
  legend: { flex: 1, gap: theme.space(1) },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: theme.space(2) },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendLabel: { color: theme.color.text, fontSize: theme.font.small, flex: 1 },
  legendPct: { color: theme.color.textMuted, fontSize: theme.font.small, fontVariant: ['tabular-nums'] },
  legendMore: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  accountCard: { marginBottom: theme.space(3), padding: theme.space(2) },
  accountHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(3),
    paddingHorizontal: theme.space(2),
    paddingVertical: theme.space(2),
  },
  accountName: { color: theme.color.text, fontSize: theme.font.body, fontWeight: '600' },
  accountSub: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  holdingRow: { paddingHorizontal: theme.space(2) },
  holdingMain: { flex: 1, gap: 1 },
  holdingSymbol: { color: theme.color.text, fontSize: theme.font.body, fontWeight: '600' },
  holdingKind: { color: theme.color.textFaint, fontSize: theme.font.tiny, fontWeight: '400' },
  holdingName: { color: theme.color.textMuted, fontSize: theme.font.tiny },
  holdingRight: { alignItems: 'flex-end' },
  holdingGain: { fontSize: theme.font.tiny, fontWeight: '700' },
});
