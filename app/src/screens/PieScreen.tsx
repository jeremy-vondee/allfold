/* Allfold — one pie, opened.

   Trading 212's pie screen, which is the whole point of the feature: a pie is a
   group of holdings with a *target* mix, and the thing worth showing is the gap
   between that target and what is actually held. Set a pie 60/40 and a year
   later one slice has run and the other has not, so the real mix is 72/28. This
   screen is where that shows.

   Two tabs, as Trading 212 has them:

   - **Overview** — the value, how well the pie matches its target, the ring, and
     the trades it would take to get back to target.
   - **Holdings** — every slice with its target, its actual weight and the drift
     between them, which is the table the whole feature exists to produce.

   The rebalance list is **advisory**. Nothing on this screen trades; it computes
   the buys and sells and the user records them. Auto-executing trades is the
   type of feature where a bug spends real money, so the app shows the moves and
   lets a person make them — the same way it shows a rate rather than acting on
   one. See `rebalanceMoves` in logic/pie.ts.

   A pie copied from a template starts *unfunded*: every slice is worth nothing.
   That is not a badly balanced pie — there is no mix yet to be right or wrong
   about — so the screen says "not funded" rather than scoring it 0, which would
   read as "as wrong as possible" and is the opposite of the truth. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import {
  Avatar, Card, CappedList, Chip, Empty, Figure, Hero, HeroAmount, HeroLabel, HeroRow,
  MaybeHidden, Row, SectionHead,
} from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';

import { Donut, Legend, CHART_COLORS, type Part } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { pieSlicesForWallet, walletHasPie } from '../logic/finance';
import { sentenceCase } from '../logic/text';
import {
  balanceScore, byTargetWeight, isFunded, pieValue, rebalanceMoves, targetsBalanced,
} from '../logic/pie';
import { conv, figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

export function PieScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const [tab, setTab] = useState<'overview' | 'holdings'>('overview');

  const wallet = data.wallets.find((w) => w.id === id);
  if (!wallet) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That pie no longer exists.</Text>
      </View>
    );
  }

  // A wallet with no target weights is not a pie. Nothing should link here in
  // that case, but a route can be deep-linked or left stale, and a screen that
  // pretended a plain investment wallet was a pie would show a target mix that
  // does not exist. Say so and offer the way to make one.
  if (!walletHasPie(data, id)) {
    return (
      <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
        <SectionHead title="NOT A PIE YET" />
        <Card>
          <Empty
            title="This wallet has no target mix"
            hint="A pie is a group of stocks with a target mix. Give this wallet one and its stocks become slices you can weigh and rebalance."
            action="Start a pie"
            onAction={() => nav.push({ name: 'editPie', id: 'new' })}
          />
          <Row
            last
            onPress={() => nav.push({ name: 'wallet', id })}
            avatar={<Avatar label={wallet.emoji} />}
            title={`Open ${wallet.name}`}
            subtitle="The wallet's accounts and holdings"
          />
        </Card>
      </PullToRefresh>
    );
  }

  const slices = pieSlicesForWallet(data, id);
  const sliceIds = new Set(slices.map((sl) => sl.holdingId));
  const value = pieValue(slices);
  const funded = isFunded(slices);
  const score = balanceScore(slices);
  const balanced = targetsBalanced(slices.map((s) => s.target));
  const moves = balanced ? rebalanceMoves(slices) : [];
  // What the pie cost: the sum of what its holdings cost, in the pie's currency.
  // A cross-currency slice is converted at today's rate, the same way its value
  // is, so cost and value are measured in one currency.
  const cost = data.holdings
    .filter((h) => sliceIds.has(h.id))
    .reduce(
      (sum, h) => sum + conv(h.qty * h.avg, h.currency, wallet.currency, data.rates.gbpPerUnit),
      0,
    );

  // The ring is the pie's own mix, drawn in the order the holdings list uses
  // (heaviest target first) so a slice is in the same place in both tabs.
  const ordered = byTargetWeight(slices);
  const parts: Part[] = ordered.map((sl, i) => ({
    name: sl.symbol,
    value: sl.value,
    color: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const scoreTone = !funded ? p.text2 : score >= 9 ? p.pos : score >= 6 ? p.warn : p.neg;

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>{`${wallet.name} · ${wallet.currency}`}</HeroLabel>
        <HeroAmount text={heroStr(value, wallet.currency)} />
        <HeroRow
          cells={[
            ['Holdings', String(slices.length), undefined],
            ['Match', funded ? `${score.toFixed(1)}/10` : '—', funded ? (score >= 6 ? 'pos' : 'neg') : undefined],
            ['Cost', heroStr(cost, wallet.currency), undefined],
          ]}
        />
        <Text style={s.note}>
          {slices.length === 0
            ? 'A pie is a stock mix. Add a Stock holding to this wallet and it becomes a slice.'
            : funded
              ? 'A pie shows the gap between the mix you want and the mix you hold. Only stocks are slices.'
              : 'This pie has no money in it yet. Record a buy against a holding to fund it.'}
        </Text>
      </Hero>

      <View style={s.seg}>
        <Chip label="Overview" on={tab === 'overview'} onPress={() => setTab('overview')} />
        <Chip label="Holdings" on={tab === 'holdings'} onPress={() => setTab('holdings')} />
      </View>

      {tab === 'overview' ? (
        <>
          <Card>
            <View style={s.cardHead}>
              <Text style={[s.cardTitle, { color: p.text }]}>{sentenceCase('BALANCE')}</Text>
              <Text style={[s.cardLink, { color: p.text2 }]}>
                {!funded ? 'not funded' : score >= 9 ? 'on target' : 'drifting'}
              </Text>
            </View>
            <View style={s.scoreRow}>
              <Figure
                text={funded ? score.toFixed(1) : '—'}
                numberOfLines={1}
                style={[s.score, { color: scoreTone }]}
              />
              <Text style={[s.scoreSub, { color: p.text2 }]}>out of 10</Text>
            </View>
            <Text style={[s.note2, { color: p.text3 }]}>
              Ten minus the total drift, so a perfect match scores 10 and a pie as
              wrong as it can be scores 0.
            </Text>
            {!balanced ? (
              <Text style={[s.warnNote, { color: p.warn }]}>
                This pie's target weights do not add up to 100%, so there is no mix
                to rebalance to. Set them from the Holdings tab.
              </Text>
            ) : null}
          </Card>

          <Card>
            <View style={s.cardHead}>
              <Text style={[s.cardTitle, { color: p.text }]}>{sentenceCase('THE PIE')}</Text>
              <Text style={[s.cardLink, { color: p.text2 }]}>by target weight</Text>
            </View>
            {slices.length === 0 ? (
              <Empty title="No stock slices yet" hint="A pie is a stock mix. Add a Stock holding to this wallet to start one." />
            ) : (
              <View style={s.donutWrap}>
                <Donut parts={parts} centerValue={figure(value, wallet.currency, HERO_ROOM)} centerLabel="total" />
                <Legend parts={parts} stacked />
              </View>
            )}
          </Card>

          <SectionHead title="REBALANCE" />
          <Card>
            {!balanced ? (
              <Empty
                title="Targets do not add up"
                hint="Fix the target weights first — a pie that does not sum to 100 has nothing to rebalance to."
                action="Set weights"
                onAction={() => nav.push({ name: 'editPie', id: wallet.id })}
              />
            ) : !funded ? (
              <Empty
                title="Nothing to rebalance"
                hint="There is no money in this pie yet, so there is nothing to move."
                action="Add a holding"
                onAction={() => nav.push({ name: 'editHolding', id: 'new' })}
              />
            ) : moves.length === 0 ? (
              <Empty
                title="On target"
                hint="Every slice is within a pound of its target weight. Nothing to do."
              />
            ) : (
              moves.map((m, i) => (
                <Row
                  key={m.holdingId}
                  last={i === moves.length - 1}
                  title={`${m.side} ${m.symbol}`}
                  subtitle={m.side === 'Buy' ? 'under its target — buy to close the gap' : 'over its target — sell to close the gap'}
                  amount={
                    <Figure
                      text={`${m.side === 'Buy' ? '+' : '−'}${figure(m.amount, wallet.currency, ROW_ROOM)}`}
                      style={{ fontSize: type.body, fontFamily: font.bold, color: m.side === 'Buy' ? p.pos : p.neg }}
                    />
                  }
                />
              ))
            )}
            {balanced && funded && moves.length > 0 ? (
              <Text style={[s.note2, { color: p.text3, marginTop: 16 }]}>
                Suggestions only — the app never trades for you. Record the buys and
                sells from a holding's screen.
              </Text>
            ) : null}
          </Card>
        </>
      ) : (
        <>
          <SectionHead
            title="SLICES"
            action="Set weights"
            onAction={() => nav.push({ name: 'editPie', id: wallet.id })}
          />

          {/* The table the feature exists for: what each slice is meant to be,
              what it is, and the gap. Target and actual side by side, because a
              drift figure on its own says nothing. */}
          <Card>
            {slices.length === 0 ? (
              <Empty
                title="No stock slices yet"
                hint="A pie is a stock mix — only Stock holdings are slices. Add one to this wallet to start weighting them."
                action="Add a holding"
                onAction={() => nav.push({ name: 'editHolding', id: 'new' })}
              />
            ) : (
              <>
                <View style={s.thead}>
                  <Text style={[s.th, s.thName, { color: p.text2 }]}>{sentenceCase('SLICE')}</Text>
                  <Text style={[s.th, { color: p.text2 }]}>{sentenceCase('TARGET')}</Text>
                  <Text style={[s.th, { color: p.text2 }]}>{sentenceCase('ACTUAL')}</Text>
                  <Text style={[s.th, s.thDrift, { color: p.text2 }]}>{sentenceCase('DRIFT')}</Text>
                </View>
                <CappedList
                  items={ordered}
                  moreLabel="slice"
                  render={(sl, i) => (
                    <Row
                      key={sl.holdingId}
                      last={i === ordered.length - 1}
                      onPress={() => nav.push({ name: 'holding', id: sl.holdingId })}
                      avatar={<Avatar label={sl.symbol.slice(0, 2)} mono />}
                      title={sl.symbol}
                      subtitle={sl.name}
                      amount={
                        <View style={s.cells}>
                          <MaybeHidden>
                            <Text style={[s.cell, { color: p.text }]}>{sl.target.toFixed(2)}%</Text>
                          </MaybeHidden>
                          <MaybeHidden>
                            <Text style={[s.cell, { color: p.text }]}>{funded ? `${sl.actual.toFixed(2)}%` : '—'}</Text>
                          </MaybeHidden>
                          <MaybeHidden>
                            <Text style={[s.cell, s.cellDrift, { color: driftTone(sl.drift, funded, p) }]}>
                              {!funded ? '—' : `${sl.drift >= 0 ? '+' : ''}${sl.drift.toFixed(2)}`}
                            </Text>
                          </MaybeHidden>
                        </View>
                      }
                    />
                  )}
                />
              </>
            )}
          </Card>

          <Text style={[s.note2, { color: p.text3, paddingHorizontal: 2 }]}>
            Drift is actual minus target, in percentage points. Positive means the
            slice has grown past its target and is a candidate to sell down.
          </Text>
        </>
      )}

      <SectionHead title="PIE" />
      <Card>
        <Row
          onPress={() => nav.push({ name: 'wallet', id: wallet.id })}
          avatar={<Avatar label={wallet.emoji} />}
          title="Open as a wallet"
          subtitle="Its accounts, cash and total"
          amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Open</Text>}
        />
        <Row
          onPress={() => nav.push({ name: 'editPie', id: wallet.id })}
          avatar={<Avatar label="⚖️" />}
          title="Set target weights"
          subtitle="What each slice is meant to be"
          amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Edit</Text>}
        />
        <Row
          last
          onPress={() => nav.push({ name: 'editHolding', id: `new:${sliceAccountId(data, id) ?? ''}` })}
          avatar={<Avatar label="＋" />}
          title="Add a holding to this pie"
          subtitle="A new slice, unfunded until you buy"
          amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Add</Text>}
        />
      </Card>
    </PullToRefresh>
  );
}

/** The first account in the pie, so "Add a holding" lands in the right one. */
function sliceAccountId(data: ReturnType<typeof useApp>['data'], walletId: string): string | undefined {
  return data.accounts.find((a) => a.walletId === walletId)?.id;
}

/** The drift colour. A slice within a quarter of a point of target is neutral —
    colouring it green or red would make ordinary market noise look like a
    signal. An unfunded pie has no drift to colour. */
function driftTone(drift: number, funded: boolean, p: { pos: string; neg: string; text2: string }): string {
  if (!funded) return p.text2;
  if (Math.abs(drift) < 0.25) return p.text2;
  return drift > 0 ? p.pos : p.neg;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 160 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  note: { color: 'rgba(255,255,255,.75)', fontSize: type.label, marginTop: 8 },
  seg: { flexDirection: 'row', gap: 8, paddingBottom: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardTitle: { fontSize: type.small, fontFamily: font.bold },
  cardLink: { fontSize: type.label },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 8 },
  score: { fontSize: type.beBig, fontFamily: font.bold, letterSpacing: -1.2 },
  scoreSub: { fontSize: type.label },
  note2: { fontSize: type.tiny, marginTop: 8 },
  warnNote: { fontSize: type.label, marginTop: 16 },
  donutWrap: { alignItems: 'center', marginTop: 16 },
  thead: { flexDirection: 'row', alignItems: 'center', paddingBottom: 8 },
  th: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.4, width: 62, textAlign: 'right' },
  thName: { flex: 1, textAlign: 'left' },
  thDrift: { width: 56 },
  cells: { flexDirection: 'row', alignItems: 'center' },
  cell: { fontSize: type.label, fontFamily: font.bold, width: 62, textAlign: 'right' },
  cellDrift: { width: 56 },
});
