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

import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Chip, Empty, Figure, MaybeHidden, Row, SectionHead, Toggle } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button, Choice, Sheet, TextField } from '../ui/forms';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, Sparkline, KIND_COLORS, SECTOR_COLORS, type Part } from '../ui/charts';
import { logoUrl } from '../logic/logos';
import { termListRows } from '../logic/mature';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import {
  allocationByKind, allocationBySector, holdingCost, holdingDayChangePct, holdingPrice,
  holdingValue, holdingsByKind, investPrerequisite, pctChange, perfWindowStart, performanceSeries, pieSlicesForWallet,
  portfolioCost, seriesWindow, type PerfCustom, type PerfRange,
  portfolioDayChange, portfolioDayChangePct, portfolioValue, walletHasPie,
} from '../logic/finance';
import { balanceScore, isFunded, pieValue } from '../logic/pie';
import { holdingLabel } from '../logic/instrumentFields';
import { figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { DEFAULT_MARKET_PROXY, DELAY_NOTE } from '../logic/quotes';
import { Text } from '../ui/Text';

export function InvestScreen() {
  const app = useApp();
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
  const pl = value - cost;
  const up = pl >= 0;
  const day = portfolioDayChange(data);
  const dayPct = portfolioDayChangePct(data);

  // The list, grouped by what each holding is. The order is by value, so the
  // largest exposure leads, and every holding lands in the group for its kind.
  // A chain of renewed terms is one product, so it is one row: the term the
  // money is in now. Listing every term in the chain said the user held three
  // deposits when they held one that had been renewed twice.
  const groups = holdingsByKind({ ...data, holdings: termListRows(data.holdings) });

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

  // The allocation pie. By kind it answers "what am I exposed to", by sector
  // "which industries" — the Trading 212 split. Grouping by individual holding
  // was a third option and is gone: with a handful of positions the pie and the
  // holdings list below it say the same thing twice, so the ring is left to
  // answer a question the list cannot.
  const allocation =
    group === 'Type' ? allocationByKind(data, KIND_COLORS)
      : allocationBySector(data, SECTOR_COLORS);
  const parts: Part[] = allocation.map((a) => ({ name: a.name, value: a.value, color: a.color }));

  const hasDay = day !== undefined;
  // A quote can be live for some holdings and not others (a small LSE listing
  // often has none), so "priced live" is a per-holding fact, not a setting. The
  // note below says which, rather than claiming the whole portfolio is live.
  const liveCount = data.holdings.filter((h) => holdingPrice(data, h).live).length;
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
  const [range, setRange] = useState<PerfRange>('MAX');
  const [custom, setCustom] = useState<PerfCustom>({ count: 6, unit: 'm' });
  const [customOpen, setCustomOpen] = useState(false);
  const [countText, setCountText] = useState('6');
  const [unit, setUnit] = useState<PerfCustom['unit']>('m');
  const series = seriesWindow(performanceSeries(data), perfWindowStart(range, data.today, custom));
  const curve = series.map((pt) => pt.value);
  const costCurve = series.map((pt) => pt.cost);
  const customLabel = `${custom.count}${custom.unit.toUpperCase()}`;

  // What the freshness line should say. An error leads only when there is no
  // usable batch: a rejected key or a rate-limited feed otherwise looks exactly
  // like "still loading", and the user waits for a figure that is never coming.
  // With a previous batch still on screen the prices are shown and their age is
  // the honest thing to say, so the error does not overwrite that.
  const priceNote = !app.quotesEnabled
    ? 'Prices are the ones you entered. Turn on live prices in Settings to track the market.'
    : app.quotesError && liveCount === 0
      ? `Live prices could not be fetched — ${app.quotesError}. Showing the prices you entered.`
      : liveCount === 0
        ? app.loadingQuotes
          ? 'Fetching live prices… showing the prices you entered for now.'
          : 'Live prices are on, but no quote has come back yet. Showing the prices you entered.'
        : liveCount === total
          ? `Live prices · ${app.quotesSource} · ${app.quotesAge}. ${DELAY_NOTE}`
          : `${liveCount} of ${total} holdings priced live · ${app.quotesSource} · ${app.quotesAge}. ${DELAY_NOTE} The rest show the price you entered.`;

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

  const cells: [string, string, 'pos' | 'neg' | undefined][] = [
    hasDay
      ? ['Today', `${(day ?? 0) >= 0 ? '+' : ''}${heroStr(day ?? 0, app.displayCurrency)}`, (day ?? 0) >= 0 ? 'pos' : 'neg']
      : ['Total P/L', `${up ? '+' : ''}${heroStr(pl, app.displayCurrency)}`, up ? 'pos' : 'neg'],
    hasDay
      ? ['Today %', `${(dayPct ?? 0) >= 0 ? '+' : ''}${(dayPct ?? 0).toFixed(2)}%`, (dayPct ?? 0) >= 0 ? 'pos' : 'neg']
      : ['Return', `${pctChange(value, cost) >= 0 ? '+' : ''}${pctChange(value, cost).toFixed(1)}%`, up ? 'pos' : 'neg'],
    ['Cost', heroStr(cost, app.displayCurrency), undefined],
  ];

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      {/* One card, not two. The portfolio value, the move and the curve that
          explains it are one reading of one thing, so they share a surface: two
          stacked panels cost the holdings list half a screen and made the figure
          and its own chart look like unrelated cards. */}
      <Card>
        <Text style={[s.pvLabel, { color: p.text3 }]}>PORTFOLIO VALUE</Text>
        <Figure text={heroStr(value, app.displayCurrency)} style={[s.pvValue, { color: p.text }]} />
        <View style={s.pvRow}>
          {cells.map(([label, cell, tone]) => (
            <View key={label} style={s.pvCell}>
              <Text style={[s.pvCellLabel, { color: p.text3 }]}>{label}</Text>
              <Figure
                text={cell}
                style={[s.pvCellValue, { color: tone === 'pos' ? p.pos : tone === 'neg' ? p.neg : p.text }]}
              />
            </View>
          ))}
        </View>
        <Pressable
          onPress={app.quotesEnabled ? app.refreshQuotes : undefined}
          disabled={!app.quotesEnabled}
          style={s.noteRow}
        >
          <Text style={[s.note, s.noteInline, { color: p.text3 }]}>{priceNote}</Text>
          {app.quotesEnabled ? (
            <Text style={[s.refreshLink, { color: p.accent }]}>
              {app.loadingQuotes ? 'Refreshing…' : 'Tap to refresh'}
            </Text>
          ) : null}
        </Pressable>

        <View style={[s.divider, { backgroundColor: p.border }]} />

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
              <Chip key={v} label={v} on={view === v} onPress={() => setView(v)} />
            ))}
          </View>
        </View>

        {total === 0 ? (
          <Empty title="Nothing to show yet" hint="Add a holding to see its performance and split." />
        ) : view === 'Allocation' ? (
          <View style={s.donutWrap}>
            <View style={s.donutSeg}>
              {(['Type', 'Sector'] as const).map((g) => (
                <Chip key={g} label={g} on={group === g} onPress={() => setGroup(g)} />
              ))}
            </View>
            <Donut parts={parts} centerValue={figure(value, app.displayCurrency, HERO_ROOM)} centerLabel="total" />
            <Legend parts={parts} stacked />
          </View>
        ) : curve.length < 2 ? (
          <View style={s.perfWrap}>
            <Text style={[s.note, { color: p.text3 }]}>
              No recorded history yet. Add a holding with a trade and its value over time is rebuilt here.
            </Text>
          </View>
        ) : (
          <View style={s.perfWrap}>
            <View style={s.perfHead}>
              {/* Not "PORTFOLIO VALUE" again: the card's own heading is two
                  lines up, and repeating it made the curve look like a second
                  card with its own total. This is the change over the window. */}
              <Text style={[s.perfLabel, { color: p.text2 }]}>CHANGE</Text>
              <MaybeHidden>
                <Text style={[s.perfValue, { color: up ? p.pos : p.neg }]}>
                  {up ? '+' : ''}{figure(pl, app.displayCurrency, ROW_ROOM)}
                </Text>
              </MaybeHidden>
            </View>
            <View style={s.rangeRow}>
              <View style={{ flex: 1 }}>
                <Choice
                  compact
                  options={[
                    { value: '1D' as PerfRange, label: '1D' },
                    { value: '1W' as PerfRange, label: '1W' },
                    { value: '1M' as PerfRange, label: '1M' },
                    { value: '1Y' as PerfRange, label: '1Y' },
                    { value: 'MAX' as PerfRange, label: 'MAX' },
                    ...(range === 'CUSTOM' ? [{ value: 'CUSTOM' as PerfRange, label: customLabel }] : []),
                  ]}
                  value={range}
                  onChange={setRange}
                />
              </View>
              <Pressable
                onPress={() => setCustomOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Choose a custom period"
                style={[s.rangeGear, { borderColor: range === 'CUSTOM' ? p.accent : p.border }]}
              >
                <Text style={{ color: range === 'CUSTOM' ? p.accent : p.text2, fontSize: 16 }}>⚙</Text>
              </Pressable>
            </View>
            <Sparkline points={curve} compare={costCurve} />
            <View style={s.perfLegend}>
              <Text style={[s.perfLegendItem, { color: up ? p.pos : p.neg }]}>— value</Text>
              <Text style={[s.perfLegendItem, { color: p.text3 }]}>— cost</Text>
            </View>
            <Text style={[s.note, { color: p.text3 }]}>
              Rebuilt from the prices recorded on your trades, a fixed term's accrual, and today's price — the free
              feed returns no price history, so between trades the last known price is held flat.
            </Text>
          </View>
        )}
      </Card>

      <SectionHead
        title="PIES"
        action="+ New pie"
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
            title="No pies yet"
            hint="A pie is a group of stocks with a target mix. Copy a ready-made one, then change anything."
            action="New pie"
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
        title="ADD OR TRADE"
        action="+ Add"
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
          title="Find an investment"
          subtitle={
            app.quotesEnabled
              ? 'Search the market by symbol or name'
              : 'Search the built-in list — turn on live prices for the whole market'
          }
          accessibilityLabel="Find an investment"
          amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Search</Text>}
        />
        {data.holdings.length > 0 ? (
          <Row
            last
            onPress={() => nav.push({ name: 'editTrade', id: 'new' })}
            avatar={<View style={[s.tradeIcon, { backgroundColor: p.accentSoft }]}><Text style={{ fontSize: 18 }}>↔️</Text></View>}
            title="Record a trade"
            subtitle="Buy or sell, and the account's cash moves with it"
            amount={<Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Open</Text>}
          />
        ) : null}
      </Card>

      <SectionHead title="BY HOLDING" action="+ Add" onAction={addHolding} />

      {/* The holdings, grouped by what each one is and separated into its own
          card, so the list reads as the shape of the portfolio rather than one
          undifferentiated run of rows. The group heading carries the group's
          total, so the biggest exposure is legible without adding the rows up. */}
      {total === 0 ? (
        <Card>
          <Empty
            title="No holdings yet"
            hint={emptyHint}
            action={addLabel}
            onAction={addHolding}
          />
        </Card>
      ) : (
        groups.map((g) => (
          <View key={g.kind} style={s.group}>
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
                      <MaybeHidden><Text style={{ fontSize: 12, color: (dPct ?? gain) >= 0 ? p.pos : p.neg, marginTop: 2 }}>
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

      {customOpen ? (
        <Sheet
          title="Your own period"
          subtitle="How far back the performance curve reaches."
          onClose={() => setCustomOpen(false)}
        >
          <TextField
            value={countText}
            onChangeText={setCountText}
            keyboardType="number-pad"
            placeholder="6"
            autoFocus
          />
          <Choice
            options={[
              { value: 'd' as PerfCustom['unit'], label: 'Days' },
              { value: 'w' as PerfCustom['unit'], label: 'Weeks' },
              { value: 'm' as PerfCustom['unit'], label: 'Months' },
              { value: 'y' as PerfCustom['unit'], label: 'Years' },
            ]}
            value={unit}
            onChange={setUnit}
          />
          <Button
            label="Use this period"
            onPress={() => {
              const count = Math.max(1, Math.min(10_000, Math.floor(Number(countText) || 1)));
              setCustom({ count, unit });
              setCountText(String(count));
              setRange('CUSTOM');
              setCustomOpen(false);
            }}
          />
        </Sheet>
      ) : null}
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
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 96 },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { fontSize: type.tiny, marginTop: 8 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, marginBottom: 4 },
  rangeGear: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pvLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.6, marginBottom: 2 },
  pvValue: { fontSize: type.hero, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  pvRow: { flexDirection: 'row', gap: 18, marginTop: 10 },
  pvCell: { gap: 2 },
  pvCellLabel: { fontSize: type.tiny },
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
  donutSeg: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  perfWrap: { marginTop: 14 },
  perfHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 2 },
  perfLabel: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  perfValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  perfLegend: { flexDirection: 'row', gap: 12, marginTop: 6 },
  perfLegendItem: { fontSize: type.tiny },
  tradeIcon: { width: 40, height: 40, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', gap: 6 },
  group: { marginBottom: 8 },
});
