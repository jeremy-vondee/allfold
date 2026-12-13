/* Allfold — Invest.

   Ported from the prototype's screenInvest: portfolio value, a performance line,
   the allocation donut, holdings grouped by symbol, and top movers.

   Two things are honest rather than impressive here. The performance line is
   marked indicative, because without a price history there is nothing real to
   draw. And the movers list always shows gainers *and* losers, so red is
   visible — a list that only ever shows winners is a sales pitch, not a
   portfolio.

   Live quotes, when the feed is on, flow through the finance helpers: the hero,
   the allocation and the rows all value each holding at its quote and fall back
   to the stored price when the feed has nothing for that symbol. The freshness
   line under the hero says which of the two is on screen, because a delayed
   figure presented as live is the mistake this app exists not to make. */

import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Chip, Empty, Figure, MaybeHidden, Row, SectionHead, Toggle } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, PortfolioCurve, TYPE_COLORS, SECTOR_COLORS, type Part } from '../ui/charts';
import { logoUrl } from '../logic/logos';
import { sentenceCase } from '../logic/text';
import { termListRows } from '../logic/mature';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import {
  allocationByType, allocationBySector, holdingCost, holdingDayChangePct, holdingPrice,
  holdingValue, holdingsByType, investPrerequisite, pctChange, perfWindowStart, pieSlicesForWallet,
  countedHoldings, pickCurve, recordedSeries, ymd, type PerfRange,
  portfolioCost, portfolioDayChange, portfolioValue, walletHasPie, PERF_RANGES } from '../logic/finance';
import { balanceScore, isFunded, pieValue } from '../logic/pie';
import { historyValueSeries, samplePoints, type DailyClose } from '../logic/history';
import { holdingLabel } from '../logic/instrumentFields';
import { figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { DEFAULT_MARKET_PROXY } from '../logic/quotes';
import { Text } from '../ui/Text';

export function InvestScreen() {
  const app = useApp();
  const t = useT();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const [group, setGroup] = useState<'Type' | 'Sector'>('Type');
  // Performance and allocation answer two halves of one question — how the
  // portfolio has done, and what it is made of — so they share one card with a
  // toggle rather than stacking two cards and pushing the holdings list down.
  const [view, setView] = useState<'Performance' | 'Allocation'>('Performance');

  const value = portfolioValue(data);
  const cost = portfolioCost(data);
  const day = portfolioDayChange(data);

  // The list, grouped by what each holding is. The order is by value, so the
  // largest exposure leads, and every holding lands in the group for its type.
  // A chain of renewed terms is one product, so it is one row: the term the
  // money is in now. Listing every term in the chain said the user held three
  // deposits when they held one that had been renewed twice.
  const groups = holdingsByType({ ...data, holdings: termListRows(data.holdings) });

  // A holding needs an investment account, and an account needs a wallet. On a
  // fresh install there are none of either, so a plain "Add a holding" button
  // lands on a dead end that names the missing step without offering it. Point
  // the button at whichever prerequisite is missing, and pre-fill what we can.
  const needs = investPrerequisite(data);
  const addHolding = () => {
    if (needs === 'wallet') return nav.push({ name: 'editWallet', id: 'new:::Investment' });
    if (needs === 'account') return nav.push({ name: 'editAccount', id: 'new:::Investment' });
    return nav.push({ name: 'editHolding', id: 'new' });
  };
  const addLabel =
    needs === 'wallet' ? 'Add a wallet'
      : needs === 'account' ? 'Add an investment account'
        : 'Add a holding';
  const emptyHint =
    needs === 'wallet'
      ? 'Investments live in their own wallet. Add one to start tracking holdings.'
      : needs === 'account'
        ? 'A holding needs an investment account to sit in. Add one, then add holdings to it.'
        : 'Add a stock, ETF, fund or coin to start tracking it.';

  // The allocation pie. By type it answers "what am I exposed to", by sector
  // "which industries" — the Trading 212 split. Grouping by individual holding
  // was a third option and is gone: with a handful of positions the pie and the
  // holdings list below it say the same thing twice, so the ring is left to
  // answer a question the list cannot.
  const allocation =
    group === 'Type' ? allocationByType(data, TYPE_COLORS)
      : allocationBySector(data, SECTOR_COLORS);
  const parts: Part[] = allocation.map((a) => ({ name: a.name, value: a.value, color: a.color }));

  const hasDay = day !== undefined;
  const total = data.holdings.length;

  // With live quotes the movers are today's moves, which is what a tracker is
  // for. Only holdings the feed actually gave a day figure for can be ranked:
  // a holding without one is not a 0% mover, it is unknown, and padding the
  // list with zeros would bury the real moves. If none has a day figure, the
  // list falls back to all-time and the card says so.
  const rankOf = (h: (typeof data.holdings)[number]) =>
    hasDay ? holdingDayChangePct(data, h) ?? 0 : pctChange(holdingValue(h, holdingPrice(data, h).price), holdingCost(h));
  const rankable = hasDay ? data.holdings.filter((h) => holdingDayChangePct(data, h) !== undefined) : data.holdings;
  const ranked = [...rankable].sort((a, b) => rankOf(b) - rankOf(a));
  const movers = ranked.length <= 4 ? ranked : [...ranked.slice(0, 2), ...ranked.slice(-2)];

  // The performance curve is reconstructed from what the app actually recorded
  // — each trade's price at its date, a fixed-term's accrual, today's price —
  // and plots the *value* over time, with the money put in (the cost) drawn as a
  // muted rule beneath it. The gap between the two lines is the profit or loss
  // at each point, and the two lines end on the hero's value and cost. A gain
  // line (value − cost) was tried first and starts at nothing, which flattens the
  // whole curve against the final spike; the value pair shows both what was
  // invested and what it became. See performanceSeries.
  // The window the curve is drawn over. `MAX` is every recorded change; the
  // named spans and a custom count trim it from the left, keeping the value the
  // portfolio held on the day the window opened so the line does not begin with a
  // gap it never had.
  const [range, setRange] = useState<PerfRange>('1D');
  const from = perfWindowStart(range, data.today);
  /* The real thing when the feed gave it: one point per trading day from the
     exchange's own closes, and today at five-minute granularity for the 1D
     window — a daily series holds only two prints for a day, which draws as a
     straight line rather than a day's trading. The reconstructed curve is the
     fallback, and it is the only curve the web build can draw: Yahoo sends no
     CORS header, so a browser cannot read the history even though the phone
     can.

     Memoised on the data and not on the window: tapping a range chip re-filters
     a series that has not changed, rather than revaluing thirteen holdings over
     two hundred and fifty days for every tap. */
  const bagFor = (r: PerfRange) =>
    r === '1D'
      ? app.intraday
      : r === '1W'
        ? app.week
        : r === '1M'
          ? app.month
          : r === '3M'
            ? app.quarter
            : r === 'MAX'
              ? app.historyAll
              : app.history;
  // Ask only for a window whose bars are not already in hand: a chip whose data
  // has arrived answers at once rather than starting a storage read behind the
  // highlight.
  useEffect(() => {
    if (!bagFor(range)) app.loadHistorySpan(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);
  /* The fine series when it has arrived, the daily one otherwise: a window whose
     bars are still loading (or whose fetch failed) must draw the market's shape,
     not the trade-only staircase it falls back to with no closes at all. */
  const closes = bagFor(range) ?? app.history;
  /* Units held on each date a trade moved them, per ticker. Without this the
     curve prices *today's* position back through the whole window, so a
     portfolio built by buying over a year reads flat instead of climbing — the
     shape of the account, not the shape of the market. */
  const tradeUnits = useMemo(() => {
    const map: Record<string, { date: string; qty: number; paid: number }[]> = {};
    for (const h of countedHoldings(data)) {
      const trades = (data.trades ?? [])
        .filter((t) => t.holdingId === h.id)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (trades.length === 0) continue;
      let held = 0;
      let paid = 0;
      map[h.symbol] = trades.map((t) => {
        const cash = t.qty * t.price + (t.fee ?? 0);
        if (t.side === 'Sell') {
          held -= t.qty;
          paid -= cash;
        } else {
          held += t.qty;
          paid += cash;
        }
        return { date: t.date, qty: held, paid };
      });
    }
    return map;
  }, [data]);
  const valueSeries = (closesMap: Record<string, DailyClose[]> | null) =>
    closesMap
      ? historyValueSeries(
          countedHoldings(data).map((h) => ({
            symbol: h.symbol,
            qty: h.qty,
            price: h.price,
            currency: h.currency,
            units: tradeUnits[h.symbol],
          })),
          closesMap,
          app.displayCurrency,
          data.rates,
          ymd(data.today),
        )
      : null;
  const marketFine = useMemo(() => valueSeries(closes), [closes, data, app.displayCurrency, tradeUnits]);
  const marketDaily = useMemo(
    () => valueSeries(app.history),
    [app.history, data, app.displayCurrency, tradeUnits],
  );
  const rebuilt = useMemo(() => recordedSeries(app.snapshots, data), [app.snapshots, data]);
  /* Which series the chart draws, best first: the window's own bars, then the
     daily closes, then the curve rebuilt from trades. `pickCurve` is the one
     rule, shared with a holding's own page, so the two cannot disagree about
     what the past looked like — see `logic/finance.ts`. */
  const live = useMemo(
    () => pickCurve([marketFine, marketDaily, rebuilt], from),
    [marketFine, marketDaily, rebuilt, from],
  );
  const points = useMemo(() => samplePoints(live, 140), [live]);
  const curve = useMemo(() => points.map((pt) => pt.value), [points]);


  // The pies: investment wallets the user has actually given a target mix.
  // Listed above the flat holdings list because a pie is the *group* a holding
  // belongs to, and a portfolio that is run as pies should lead with them. An
  // investment wallet with no targets is not a pie and is not listed — its
  // holdings still appear in the list below, so a position in no pie is never
  // hidden.
  const pies = data.wallets.filter((w) => walletHasPie(data, w.id));
  const pieRows = pies.map((w) => {
    const slices = pieSlicesForWallet(data, w.id);
    return {
      wallet: w,
      slices,
      value: pieValue(slices),
      funded: isFunded(slices),
      score: balanceScore(slices),
    };
  });

  /* Two figures, and they belong to the window on the chip.

     The gain is how far the portfolio moved across the span the curve covers —
     the end value less the value at the span's first point — and the return is
     that move over the money at work when the span began. So 1W reports the week
     and MAX reports everything, and the two figures always describe the line
     drawn directly beneath them. The cost basis is deliberately not the base: a
     buy raises the value without being a gain, and the first point already
     carries every contribution made before it. */
  const firstPoint = points.length > 0 ? points[0] : null;
  /* Gain is the change in *profit*, not in the account: a deposit raises the
     value and is not a gain, so each point carries the cash invested as at its
     date and the gain is `(value - cost)` now less `(value - cost)` then. The
     return divides by the money at work when the span began plus anything paid
     in since — a 3M window with a big buy mid-span is not a 900% return. */
  const startValue = firstPoint ? firstPoint.value : value;
  const startCost = firstPoint ? firstPoint.cost : cost;
  const dayGain = typeof day === 'number' ? day : value - cost;
  const gainThen = startValue - startCost;
  const windowGain = range === '1D' ? dayGain : value - cost - gainThen;
  const base = range === '1D' ? value - dayGain : startValue + Math.max(0, cost - startCost);
  const returnPct = base > 0 ? (windowGain / base) * 100 : 0;
  /* The first label names the span the figures cover, the second is always the
     return on it — the pair a trading app puts under the value. */
  const SPAN_LABELS: Partial<Record<PerfRange, string>> = {
    '1D': t('i.last24h'),
    '1W': 'LAST 1W',
    '1M': 'LAST 1M',
    '3M': 'LAST 3M',
    YTD: 'YEAR TO DATE',
    '1Y': 'LAST 1Y',
    MAX: 'ALL TIME',
  };
  const gainLabel = SPAN_LABELS[range] ?? 'GAIN';
  const returnLabel = t('i.rateOfReturn');
  const cells: [string, string, number][] = [
    [gainLabel, heroStr(windowGain, app.displayCurrency), windowGain],
    [returnLabel, `${returnPct.toFixed(1)}%`, returnPct],
  ];

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      {/* One card: the value, the two moves that explain it, the toggle, the
          curve, and the range chips along the foot. */}
      <Card>
        <Text style={[s.pvLabel, { color: p.text2 }]}>{sentenceCase(t('i.accountValue'))}</Text>
        <Figure text={heroStr(value, app.displayCurrency)} style={[s.pvValue, { color: p.text }]} />
        <View style={s.pvRow}>
          {cells.map(([label, cell, tone]) => (
            <View key={label} style={s.pvCell2}>
              <Text style={[s.pvCellLabel, { color: p.text2 }]}>{sentenceCase(label)}</Text>
              <View style={s.pvCellValueRow}>
                <Text style={[s.pvArrow, { color: tone >= 0 ? p.pos : p.neg }]}>
                  {tone >= 0 ? '↗' : '↘'}
                </Text>
                <Figure
                  text={cell}
                  style={[s.pvCellValue, { color: tone >= 0 ? p.pos : p.neg }]}
                />
              </View>
            </View>
          ))}
        </View>
        {/* Performance and allocation in one card, switched by a toggle. They are
          the two readings of the same thing — how it has done, and what it is —
          and stacking them cost the holdings list half a screen for no gain.

          The card's two switches sit at different levels on purpose. The
          Performance/Allocation chips are the card's identity, so they sit in
          the header. Type/Sector only mean anything inside the Allocation view
          and only change the donut, so they sit on the donut, centred over the
          chart they redraw — not in the header, where they would crowd the view
          switch and read as peers of it.

          The gain lives once, in the body, under its own label. It used to be
          repeated in the header beside the chips, where a bare "+£2,358.94"
          landed next to the Allocation chip with nothing to say what it was. */}
        <View style={s.cardHead}>
          <View style={s.seg}>
            {(['Performance', 'Allocation'] as const).map((v) => (
              <Chip
                key={v}
                dense
                label={v === 'Performance' ? t('i.performance') : t('i.allocation')}
                on={view === v}
                onPress={() => setView(v)}
              />
            ))}
          </View>
        </View>

        {total === 0 ? (
          <Empty title={t('i.nothingYet')} hint={t('i.nothingYetHint')} />
        ) : view === 'Allocation' ? (
          <View style={s.donutWrap}>
            <View style={s.donutSeg}>
              {(['Type', 'Sector'] as const).map((g) => (
                <Chip key={g} dense label={g} on={group === g} onPress={() => setGroup(g)} />
              ))}
            </View>
            <Donut parts={parts} centerValue={figure(value, app.displayCurrency, HERO_ROOM)} centerLabel="total" />
            <Legend parts={parts} stacked />
          </View>
        ) : (
          <View style={s.perfWrap}>
            {curve.length < 2 ? (
              <Text style={[s.note, { color: p.text3, paddingVertical: 18 }]}>
                No chart for this window yet. Its bars fill in when the feed answers.
              </Text>
            ) : (
              /* One line, the value. The cost rule under it was drawn in grey and
                 read as a stray mark on the short windows, where the two series
                 sit on top of each other. */
              <PortfolioCurve points={curve} />
            )}
            {/* Seven windows, spread across the card's foot: the same shape a
                trading app uses, and the row reads as one control rather than a
                set of buttons — only the chosen one is filled. They are outside
                the "has a curve" branch on purpose: a window with no bars yet
                must not unmount the chips that were just tapped. */}
            <View style={s.rangeRow}>
              {PERF_RANGES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRange(r)}
                  accessibilityRole="button"
                  accessibilityLabel={`Range ${r}`}
                  accessibilityState={{ selected: range === r }}
                  style={[s.rangeChip, range === r && { backgroundColor: p.surface3 }]}
                >
                  <Text
                    style={[
                      s.rangeText,
                      {
                        color: range === r ? p.text : p.text2,
                        fontFamily: range === r ? font.bold : font.medium,
                      },
                    ]}
                  >
                    {r}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </Card>

      <SectionHead
        title={t('i.pies')}
        action={t('i.newPie')}
        onAction={() => nav.push({ name: 'editPie', id: 'new' })}
      />

      {/* Pies first, because they are the shape of the portfolio. A pie row
          carries the three figures that decide whether it needs attention: what
          it is worth, how well it matches its target, and how many slices are in
          it. The match is blank rather than zero when the pie is unfunded — see
          logic/pie.ts, `balanceScore`. */}
      <Card>
        {pieRows.length === 0 ? (
          <Empty
            title={t('i.noPies')}
            hint={t('i.noPiesHint')}
            action={t('i.newPie')}
            onAction={() => nav.push({ name: 'editPie', id: 'new' })}
          />
        ) : (
          pieRows.map((row, i) => (
            <Row
              key={row.wallet.id}
              last={i === pieRows.length - 1}
              onPress={() => nav.push({ name: 'pie', id: row.wallet.id })}
              avatar={<Avatar label={row.wallet.emoji} />}
              title={row.wallet.name}
              subtitle={
                row.funded
                  ? `${row.slices.length} ${row.slices.length === 1 ? 'slice' : 'slices'} · ${row.score.toFixed(1)}/10 on target`
                  : `${row.slices.length} ${row.slices.length === 1 ? 'slice' : 'slices'} · not funded yet`
              }
              accessibilityLabel={`${row.wallet.name}, ${row.funded ? 'open pie' : 'open pie, not funded'}`}
              amount={
                row.funded
                  ? <AmountText text={figure(row.value, row.wallet.currency, ROW_ROOM)} />
                  : <MaybeHidden><Text style={{ color: p.text3, fontSize: type.label }}>—</Text></MaybeHidden>
              }
            />
          ))
        )}
      </Card>

      <SectionHead
        title={t('i.addOrTrade')}
        action={t('i.addAction')}
        onAction={addHolding}
      />

      {/* Two doors into the same editor, named for what the user came to do. The
          editor opens with the search field focused, so "find an investment" is a
          real search, not a form they have to notice the field in. Recording a
          trade is the thing that makes a position move, so it sits beside it. */}
      <Card>
        <Row
          onPress={addHolding}
          avatar={<View style={[s.tradeIcon, { backgroundColor: p.accentSoft }]}><Text style={{ fontSize: 18 }}>🔍</Text></View>}
          title={t('i.findInvestment')}
          subtitle={
            app.quotesEnabled
              ? t('i.searchHint')
              : 'Search the built-in list — turn on live prices for the whole market'
          }
          accessibilityLabel={t('a.findInvestment')}
          amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>{t('i.search')}</Text>}
        />
        {data.holdings.length > 0 ? (
          <Row
            last
            onPress={() => nav.push({ name: 'editTrade', id: 'new' })}
            avatar={<View style={[s.tradeIcon, { backgroundColor: p.accentSoft }]}><Text style={{ fontSize: 18 }}>↔️</Text></View>}
            title={t('i.recordTrade')}
            subtitle={t('i.tradeHint')}
            amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>{t('i.open')}</Text>}
          />
        ) : null}
      </Card>

      <SectionHead title={t('i.byHolding')} action={t('i.addAction')} onAction={addHolding} />

      {/* The holdings, grouped by what each one is and separated into its own
          card, so the list reads as the shape of the portfolio rather than one
          undifferentiated run of rows. The group heading carries the group's
          total, so the biggest exposure is legible without adding the rows up. */}
      {total === 0 ? (
        <Card>
          <Empty
            title={t('i.noHoldings')}
            hint={emptyHint}
            action={addLabel}
            onAction={addHolding}
          />
        </Card>
      ) : (
        groups.map((g) => (
          <View key={g.type} style={s.group}>
            <SectionHead
              title={g.label.toUpperCase()}
              level={3}
              meta={figure(g.value, app.displayCurrency, ROW_ROOM)}
            />
            <Card>
              <CappedList
                items={g.holdings}
                moreLabel="holding"
                render={(h, i) => {
                const priced = holdingPrice(data, h);
                const v = holdingValue(h, priced.price);
                const c = holdingCost(h);
                const gain = v - c;
                const dPct = holdingDayChangePct(data, h);
                const account = data.accounts.find((a) => a.id === h.accountId);
                return (
                  <Row
                    key={h.id}
                    last={i === g.holdings.length - 1}
                    onPress={() => nav.push({ name: 'holding', id: h.id })}
                    avatar={<TickerBadge symbol={holdingLabel(h)} ticker={h.symbol} exchange={h.exchange} />}
                    title={holdingLabel(h)}
                    subtitle={[holdingLabel(h) !== h.name ? h.name : null, account?.name].filter(Boolean).join(' · ')}
                    amount={<AmountText text={figure(v, h.currency, ROW_ROOM)} dim={h.excluded} />}
                    amountSub={
                      <MaybeHidden><Text style={{ fontSize: type.tiny, color: (dPct ?? gain) >= 0 ? p.pos : p.neg, marginTop: 2 }}>
                        {dPct !== undefined
                          ? `${dPct >= 0 ? '+' : ''}${dPct.toFixed(2)}% today`
                          : `${gain >= 0 ? '+' : ''}${figure(gain, h.currency, ROW_ROOM)} · ${pctChange(v, c) >= 0 ? '+' : ''}${pctChange(v, c).toFixed(1)}%`}
                      </Text></MaybeHidden>
                    }
                    right={
                      <View style={s.rowRight}>
                        {priced.live ? <LiveDot /> : null}
                        <Toggle
                          on={!h.excluded}
                          onPress={() => app.updateHolding(h.id, { excluded: !h.excluded })}
                          accessibilityLabel={`Include ${holdingLabel(h)} in totals`}
                        />
                      </View>
                    }
                  />
                );
                }}
              />
            </Card>
          </View>
        ))
      )}

      {/* The heading is the promise. With live prices this is today's moves and
          changes every time the feed does. Without them it can only rank the gain
          since purchase, which is a fixed figure — so it says so instead of
          calling itself "top movers" and looking stuck. */}
      <SectionHead title={hasDay ? 'MOVERS TODAY' : 'ALL-TIME MOVERS'} meta={hasDay ? undefined : 'no live prices'} />

      <Card>
        {!hasDay ? (
          <Text style={{ color: p.text2, fontSize: type.small, paddingHorizontal: metric.pad, paddingBottom: 10 }}>
            Ranked by gain since you bought, because no live price has arrived. Today's moves
            need the price feed.
          </Text>
        ) : null}
        {movers.map((h, i) => {
          const r = rankOf(h);
          return (
            <Row
              key={h.id}
              last={i === movers.length - 1}
              onPress={() => nav.push({ name: 'holding', id: h.id })}
              avatar={<TickerBadge symbol={holdingLabel(h)} ticker={h.symbol} exchange={h.exchange} />}
              title={holdingLabel(h)}
              subtitle={holdingLabel(h) !== h.name ? h.name : undefined}
              amount={
                <Figure
                  text={`${r >= 0 ? '+' : ''}${r.toFixed(2)}%`}
                  style={{ fontSize: type.body, fontFamily: font.bold, color: r >= 0 ? p.pos : p.neg }}
                />
              }
            />
          );
        })}
      </Card>

    </PullToRefresh>
  );
}

/** A small dot marking a row priced from the live feed rather than storage. A
    quiet signal, not a badge: it says the figure is current, not that it is
    good. */
function LiveDot() {
  const { palette: p } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.pos }} />
    </View>
  );
}

/** The ticker tile: a monogram. Real logo files exist for some symbols but are
    not bundled here, and a monogram is the honest default — the prototype treats
    it as the common case, not an error. */
export function TickerBadge({
  symbol,
  ticker,
  exchange,
  size = 40,
}: {
  /** What the tile reads while there is no logo — the ticker, or a term's name. */
  symbol: string;
  /** The instrument's own ticker, when the label is not it. Defaults to
      `symbol`; a fixed deposit is labelled by its name and has no logo anyway. */
  ticker?: string;
  exchange?: string;
  size?: number;
}) {
  const { palette: p } = useTheme();
  // A logo is decoration: a missing one, or a host that is unreachable, falls
  // back to the monogram rather than leaving a hole where a company should be.
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const uri = broken ? undefined : logoUrl(ticker ?? symbol, exchange, DEFAULT_MARKET_PROXY);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        backgroundColor: p.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {/* The monogram scales with the tile but never drops below the type
          floor: a ticker you cannot read is worse than one that nearly fills
          its tile. It is drawn until a logo has actually arrived, so a slow
          image shows a letter rather than an empty square — and then it goes,
          because a transparent logo laid over its own initials reads as a
          smear, not as a mark. */}
      {loaded && uri ? null : (
        <Text style={{ fontSize: Math.max(type.tiny, size * 0.3), fontFamily: font.black, color: p.accent, letterSpacing: -0.3 }}>
          {symbol.slice(0, 4)}
        </Text>
      )}
      {uri ? (
        <Image
          source={{ uri }}
          style={{ position: 'absolute', width: size, height: size, borderRadius: 7 }}
          resizeMode="contain"
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  // The screen opens with a card, not a `SectionHead`, so the top gap is its own
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  // The divider is gone, so the toggle takes its own gap from the figures above
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 16 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { fontSize: type.tiny, marginTop: 8 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  /* The chip reads 29 tall; its target is 43. The padding and the negative
     margin cancel, so the row's height and the chip's look are unchanged. */
  rangeChip: { paddingHorizontal: 10, paddingVertical: 14, marginVertical: -7, borderRadius: 14 },
  rangeText: { fontSize: type.label },
  rangeGear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  pvLabel: { fontSize: type.small, fontFamily: font.bold, marginBottom: 2 },
  pvValue: { fontSize: type.hero, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  pvRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 26, rowGap: 12, marginTop: 12 },
  pvCell2: { minWidth: '38%' },
  pvCellValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  pvArrow: { fontSize: type.label, fontFamily: font.bold },
  pvCell: { gap: 2 },
  pvCellLabel: { fontSize: type.label, fontFamily: font.bold },
  pvCellValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  // The note is long (holdings priced, source, age, the delay caveat) and its
  // age changes every second, so it must take the free width and wrap. Left to
  // its own width in a `space-between` row it overflowed, and the label pinned to
  // the right edge slid about as the sentence grew and shrank — the twitch.
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  noteInline: { flex: 1, flexShrink: 1 },
  refreshLink: { fontSize: type.tiny, fontFamily: font.bold, marginTop: 8, flexShrink: 0 },
  divider: { height: StyleSheet.hairlineWidth, marginTop: 14 },
  donutWrap: { alignItems: 'center', marginTop: 12 },
  donutSeg: { flexDirection: 'row', gap: 12, marginBottom: 10 },
  perfWrap: { marginTop: 14 },
  perfHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 2 },
  perfLabel: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  perfValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  perfLegend: { flexDirection: 'row', gap: 12, marginTop: 6 },
  perfLegendItem: { fontSize: type.tiny },
  tradeIcon: { width: 40, height: 40, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', gap: 12 },
  group: { marginBottom: 8 },
});
