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

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { CappedList, Card, Figure, MaybeHidden, Row, SectionHead, Toggle } from '../ui/components';
import { Button, Choice, DateField, ListPicker, TextField } from '../ui/forms';
import { PullToRefresh } from '../ui/PullToRefresh';
import { PortfolioCurve } from '../ui/charts';
import { Rail, RailDot } from '../ui/Rail';
import { RangeChips } from '../ui/RangeChips';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { holdingCost, holdingDayChange, holdingDayChangePct, holdingPrice, holdingValue, perfWindowLabel, perfWindowStart, pickCurve, postedInterestFor, recordedSeries, windowGainOf, ymd, type PerfRange } from '../logic/finance';
import { sentenceCase } from '../logic/text';
import { prettyDay } from '../logic/budgetPause';
import { historyValueSeries, samplePoints, type DailyClose } from '../logic/history';
import { DELAY_NOTE } from '../logic/quotes';
import { holdingSubtitle } from '../logic/instrumentFields';
import { DIVIDEND_NOTE, latestDividend, nextDividend, payoutFor } from '../logic/dividends';
import { LEAD_TIMES, type LeadTime } from '../logic/notify';
import { customTermDays, daysBetween, termAccruedInterest, termAccruedValue, termInterest, termMatured, termRate } from '../logic/term';
import {
  addDaysIso,
  hasMatured,
  redeemSplit,
  rolloverChoices,
  rolloverChoiceLabel,
  termCashBack,
  termChains,
  termLengthDays,
  withdrawSplit,
  type Penalty,
  type PenaltyBase,
  type RolloverBasis,
} from '../logic/mature';
import { accruedInterest, dailyInterest, incomePlan, isIncomeType, ytdInterest } from '../logic/interest';
import { holdingLabel, paysDividends, unitNoun } from '../logic/instrumentFields';
import { qtyText } from '../logic/orderSize';
import { conv, figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';
import type { Holding, Term } from '../types';

export function HoldingScreen({ id }: { id: string }) {
  const app = useApp();
  const t = useT();
  const { palette: p } = useTheme();
  const nav = useNav();
  const { data } = app;

  const h = data.holdings.find((x) => x.id === id);
  if (!h) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That holding no longer exists.</Text>
      </View>
    );
  }

  const priced = holdingPrice(data, h);
  const value = holdingValue(h, priced.price);
  const cost = holdingCost(h);
  const gain = value - cost;
  const up = gain >= 0;
  const account = data.accounts.find((a) => a.id === h.accountId);
  // A fund or money-market line earns a yield, and its screen has to show the
  // calculation — what it has earned so far and what it earns a day. Without it
  // the rate can be set and the schedule turned on with nothing appearing to
  // happen, which is exactly the "the calculation for daily isn't showing"
  // complaint. Measured from the same plan the poster uses, so the two agree —
  // including the holding's trades, so money added later earns only from its date.
  const plan = isIncomeType(h.type)
    ? incomePlan(h, `${data.today.getFullYear()}-01-01`, data.trades ?? [])
    : undefined;
  const accrued = plan ? accruedInterest(plan, ymd(data.today)) : 0;
  const perDay = plan ? dailyInterest(plan, ymd(data.today)) : 0;
  // The rate's own year-to-date figure — what the quoted rate has earned since
  // the start of the calendar year, or the plan's own start when that is later.
  const ytd = plan ? ytdInterest(plan, ymd(data.today)) : 0;
  const ytdFrom = plan && plan.start > `${data.today.getFullYear()}-01-01` ? plan.start : `${data.today.getFullYear()}-01-01`;

  // A fixed-term investment is not traded and has no market price, so the
  // break-even and price cards below say nothing about it. It gets its own
  // screen: what went in, what accrues, and when it matures.
  if (h.term) {
    return <TermHoldingScreen holding={h} accountName={account?.name} />;
  }
  const day = holdingDayChange(data, h);
  const dayPct = holdingDayChangePct(data, h);
  // Three states, not two: a live quote; the feed is on but has no quote for
  // this symbol (common for a small LSE listing); or the feed is off. Saying
  // "live feed not connected" while the feed is connected and working is a lie
  // the user would catch immediately.
  const priceLabel = priced.live
    ? 'Live price'
    : app.quotesEnabled
      ? 'Your price — no quote for this symbol'
      : 'Demo price — live prices are off';
  const priceSub = priced.live
    ? `${app.quotesSource} · ${app.quotesAge}${priced.marketOpen === false ? ' · market closed' : priced.marketOpen ? ' · market open' : ''}. ${DELAY_NOTE}`
    : app.quotesEnabled
      ? 'The feed has not returned this symbol. The price you entered is used.'
      : 'Turn on live prices in Settings';

  // Break-even: the price at which value equals cost is exactly the average paid.
  const breakEvenPrice = h.avg;
  const needRise = priced.price > 0 ? (breakEvenPrice / priced.price - 1) * 100 : 0;
  const needValue = cost - value;
  const canFall = priced.price > 0 ? (priced.price / breakEvenPrice - 1) * 100 : 0;
  const per1pct = value * 0.01;

  // The trades behind this position, newest first. A holding that was entered
  // directly has none, which is honest: there is no history to show.
  const trades = (data.trades ?? [])
    .filter((t) => t.holdingId === h.id)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  // The interest the app has actually posted to the account for this holding,
  // newest first. The rate and the schedule can be set and the entries written,
  // yet without this the money moves with nothing on the position's own screen to
  // show for it — the "I thought it would show the transaction" complaint. Only
  // the app's own entries are listed (they carry the `auto` key), so the user's
  // own transactions never appear here.
  const posted = data.transactions
    .filter((t) => t.auto !== undefined && t.auto.startsWith(`${h.id}:`))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  /* This holding's value over time. The market's own closes first — the same
     daily series the Invest hero draws, filtered to this one position — and the
     curve rebuilt from the trades only when the feed gave nothing (a hand-entered
     instrument, or the web build, where Yahoo's history is unreadable). Both come
     from one place, so the two screens cannot disagree about the past. */
  const tradeSteps = (data.trades ?? [])
    .filter((tr) => tr.holdingId === h.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const units = tradeSteps.length
    ? (() => {
        let held = 0;
        let paid = 0;
        return tradeSteps.map((tr) => {
          const cash = tr.qty * tr.price + (tr.fee ?? 0);
          if (tr.side === 'Sell') {
            held -= tr.qty;
            paid -= cash;
          } else {
            held += tr.qty;
            paid += cash;
          }
          return { date: tr.date, qty: held, paid };
        });
      })()
    : undefined;
  /* The same windows the portfolio offers, over this one position: the daily
     closes for the long spans and the finer bars for the short ones, filtered to
     the window the user picked. Both screens read one list (PERF_RANGES) and one
     windowing rule (seriesWindow), so they cannot drift. */
  const [range, setRange] = useState<PerfRange>('1D');
  /* The granularity this window needs, and the bag that holds it. All time is
     its own series — a year of daily closes draws the same line for MAX as for
     1Y, which is why the two chips looked like they did nothing — and every
     window falls back to the daily bag while its own bars are on their way. */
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
  /* Ask only for a window whose bars are not already in hand. The tap itself is
     then a state change and nothing else — a chip whose data has arrived answers
     at once, instead of starting a storage read and a refetch behind the
     highlight. */
  useEffect(() => {
    if (!bagFor(range)) app.loadHistorySpan(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);
  const marketSeries = (bag: Record<string, DailyClose[]> | null) =>
    bag
      ? historyValueSeries(
          [{ symbol: h.symbol, qty: h.qty, price: h.price, currency: h.currency, units }],
          bag,
          app.displayCurrency,
          data.rates,
          ymd(data.today),
        )
      : null;
  /* The same chain the portfolio's card uses, in the same order — the window's
     own bars, the daily closes, then the curve rebuilt from trades — so a
     position's page draws the market's shape whenever the account's does, and
     never a single point where the portfolio has a curve. */
  const windowed = pickCurve(
    [
      marketSeries(bagFor(range)),
      marketSeries(app.history),
      recordedSeries(app.snapshots, data, [h]),
    ],
    perfWindowStart(range, data.today),
  );
  /* Sampled like the portfolio's own card: a year of daily closes is 250 path
     segments and an all-time weekly series is several hundred, which is more
     than a phone-width chart can show and every one of them is rebuilt on each
     render. */
  const curve = samplePoints(windowed, 140).map((pt) => pt.value);

  /* The purchase-cost rule the owner asked for on quoted holdings: a grey
     dashed horizontal line at the money put in, in the chart's currency, with
     the first purchase date on its right end. The curve is drawn in the display
     currency, so the cost converts the same way. */
  const costReference =
    ['Stock', 'ETF', 'Commodity', 'Crypto'].includes(h.type) && cost > 0
      ? conv(cost, h.currency, app.displayCurrency, data.rates.gbpPerUnit)
      : undefined;

  const hasCurve = curve.length >= 2;

  /* The change over the window the chips select, so the figure under the hero
     moves when the frame does. Today is the exception: the quote's own day move
     is the honest figure, because a daily series holds only two prints for a
     day. */
  const win = windowGainOf(windowed, gain);
  const useDay = range === '1D' && day !== undefined;
  const windowGain = useDay ? day : win.gain;
  const windowPct = useDay ? (dayPct ?? 0) : win.pct;
  const windowUp = windowGain >= 0;
  /* With no recorded history every window holds the same single point, so the
     figure is the lifetime one whatever chip is lit — and it says so rather than
     claiming a span it cannot measure. */
  const windowLabel = windowed.length < 2 ? 'all time' : perfWindowLabel(range);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <Text style={[s.label, { color: p.text2 }]}>{holdingSubtitle(h)}</Text>
                  <Figure text={figure(value, h.currency, ROW_ROOM)} style={[s.big, { color: up ? p.pos : p.neg }]} numberOfLines={1} adjustsFontSizeToFit />
        <MaybeHidden><Text style={[s.pctline, { color: windowUp ? p.pos : p.neg }]}>
          {windowUp ? '▲' : '▼'} {figure(Math.abs(windowGain), h.currency, ROW_ROOM)} ({windowPct >= 0 ? '+' : ''}{windowPct.toFixed(2)}%) {windowLabel}
        </Text></MaybeHidden>
        {hasCurve ? (
          <View style={{ marginTop: 16 }}>
            <PortfolioCurve points={curve} reference={costReference} />
          </View>
        ) : (
          <Text style={[s.indicator, { color: p.text3, marginTop: 16 }]}>
            {t('holding.noHistory')}
          </Text>
        )}
        {/* The windows are always here, whatever the chosen one can draw. They
            used to live inside the "this window has a curve" branch, so a window
            with no bars yet — the usual case for a window whose fetch has not
            landed — unmounted the chips that had just been tapped: the control
            deleted itself under the finger, which reads as a tap that did
            nothing. */}
        <RangeChips value={range} onChange={setRange} style={s.rangeRow} />
      </Card>

      <Card>
        <View style={s.beHead}>
          <Text style={[s.beTitle, { color: p.text }]}>{sentenceCase('BREAK-EVEN')}</Text>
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
              now <Figure text={figure(priced.price, h.currency, ROW_ROOM)} style={s.statSub} /> · you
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
          title={priceLabel}
          sub={priceSub}
          value={figure(priced.price, h.currency, ROW_ROOM)}
          valueColor={priced.live ? p.text : undefined}
        />
        {day !== undefined ? (
          <Stat
            title="Change today"
            sub="since the previous close"
            value={`${day >= 0 ? '+' : ''}${figure(day, h.currency, ROW_ROOM)}`}
            valueColor={day >= 0 ? p.pos : p.neg}
          />
        ) : null}
        <Stat title="Average price paid" value={figure(h.avg, h.currency, ROW_ROOM)} />
        <Stat title={unitNoun(h.type)} value={qtyText(h.qty)} />
        <Stat title="Total cost" value={figure(cost, h.currency, ROW_ROOM)} />
        {/* The yield the saver was quoted, labelled with how it is quoted — AER,
            APY, gross and the rest — so the figure is not read as a different
            type of rate than the one the statement gave. */}
        {isIncomeType(h.type) && h.rate !== undefined ? (
          <Stat title="Annual rate" sub={h.rateType ?? 'AER'} value={`${h.rate.toFixed(2)}%`} />
        ) : null}
        {/* What the quoted rate has actually earned since 1 January, the frame a
            saver reads a rate in. Shown beside the rate so the two are read
            together: a rate is a promise, this is what it has paid this year. */}
        {plan ? (
          <Stat
            title="Interest this year"
            sub={`since ${ytdFrom}`}
            value={figure(ytd, h.currency, ROW_ROOM)}
            valueColor={ytd > 0 ? p.pos : undefined}
          />
        ) : null}
        {/* The calculation itself: what the position has earned so far, and the
            daily figure. Without this the rate and the schedule can both be set
            with nothing visible to show for them. The accrued line is shown even
            when posting is off, because the position earns on paper either way;
            the posting line says whether that interest has also landed in the
            account. */}
        {plan ? (
          <Stat
            title="Interest accrued"
            sub={`since ${plan.start}`}
            value={figure(accrued, h.currency, ROW_ROOM)}
            valueColor={accrued > 0 ? p.pos : undefined}
          />
        ) : null}
        {plan ? (
          <Stat
            title="Interest per day"
            sub={h.autoPost ? `${figure(perDay * 30, h.currency, ROW_ROOM)} a month` : 'earns on paper — posting is off'}
            value={figure(perDay, h.currency, ROW_ROOM)}
            valueColor={perDay > 0 ? p.pos : undefined}
          />
        ) : null}
        {plan && h.autoPost ? (
          <Stat
            title="Posted to the account"
            sub={h.autoPost === 'daily' ? 'each day' : `each ${h.autoPost.replace('ly', '')}`}
            value={h.autoPost.charAt(0).toUpperCase() + h.autoPost.slice(1)}
          />
        ) : null}
        <Stat title="Account" value={account?.name ?? '—'} last />
      </Card>

      {/* Upcoming events. A dividend is the one thing a share or an ETF pays out
          that is not a price move, and the free feed reports only its ex-date and
          its amount — it carries no payment date. So the card shows what the feed
          does give, the payout for this position, and the payment date *only*
          when the user has recorded one; it never guesses a date and says so
          plainly when it has none. The reminder is per event: a lead time on
          this card's own picker, not the one global setting planned payments
          use, because a dividend the user cares about and one they do not are
          different events. Gated on `paysDividends`, not `type === 'Stock'` — a
          distributing ETF pays one too. */}
      {paysDividends(h.type) ? <DividendCard holding={h} /> : null}

      {/* Buy and sell, right on the position they act on. The trade is what
          moves the quantity and the account's cash together, so it belongs here
          rather than only on the Invest tab. */}
      <Card>
        <View style={s.actions}>
          <Button label="Buy more" style={s.actionBtn} onPress={() => nav.push({ name: 'editTrade', id: `new:${h.accountId}:${h.id}:Buy` })} />
          <Button label="Sell" variant="danger" style={s.actionBtn} onPress={() => nav.push({ name: 'editTrade', id: `new:${h.accountId}:${h.id}:Sell` })} />
        </View>
        {/* A fund or money-market line can carry a yield and a posting schedule,
            and this is the only screen that position appears on. Without this
            door the rate could be set once and never corrected. */}
        {isIncomeType(h.type) ? (
          <View style={[s.actions, { marginTop: 16 }]}>
            <Button label="Edit income" variant="ghost" style={s.actionBtn} onPress={() => nav.push({ name: 'editHolding', id: h.id })} />
          </View>
        ) : null}
      </Card>

      {/* The interest posted to the account for this position, newest first. This
          is the record the rate and the schedule produce, so it belongs on the
          position that earns it — otherwise the money moves and nothing here says
          why. */}
      {posted.length > 0 ? (
        <>
          <SectionHead title="INTEREST POSTED" />
          <Card>
            <Rail>
              <CappedList
                items={posted}
                moreLabel="posting"
                render={(t, i) => (
                  <View
                    key={t.id}
                    style={[
                      s.stop,
                      i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border } : null,
                    ]}
                  >
                    <RailDot
                      last={i === posted.length - 1}
                      line={p.text3}
                      style={{ backgroundColor: p.pos, borderColor: p.pos }}
                    />
                    <View style={s.stopBody}>
                      <Text style={[s.stopDate, { color: p.text }]} numberOfLines={1}>
                        {prettyDay(t.date)}
                      </Text>
                      <Text style={[s.stopSub, { color: p.text2 }]} numberOfLines={1}>
                        {t.payee}
                      </Text>
                    </View>
                    <View style={s.stopRight}>
                      <MaybeHidden>
                        <Text style={{ fontSize: type.body, fontFamily: font.bold, color: p.pos, fontVariant: ['tabular-nums'] }}>
                          {figure(t.amount, account?.currency ?? h.currency, ROW_ROOM)}
                        </Text>
                      </MaybeHidden>
                    </View>
                  </View>
                )}
              />
            </Rail>
          </Card>
        </>
      ) : null}

      {/* The trades behind this position, newest first. A position is what is
          held now; this is how it got there. */}
      {trades.length > 0 ? (
        <>
          <SectionHead title="TRADES" />
          <Card>
            <Rail>
              <CappedList
                items={trades}
                moreLabel="trade"
                render={(t, i) => (
                  <Pressable
                    key={t.id}
                    onPress={() => nav.push({ name: 'editTrade', id: t.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.side} ${t.date}${t.note ? `, ${t.note}` : ''}`}
                    style={[
                      s.stop,
                      i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border } : null,
                    ]}
                  >
                    <RailDot
                      last={i === trades.length - 1}
                      line={p.text3}
                      /* The stop carries the money's direction, the same fact the
                         figure beside it is coloured by: a buy is money out
                         (red, arrow away), a sell is money in (green, arrow in). */
                      icon={t.cash < 0 ? '↗️' : '↙️'}
                      fill={p.surface}
                      style={{ borderColor: t.cash < 0 ? p.neg : p.pos }}
                    />
                    <View style={s.stopBody}>
                      <Text style={[s.stopDate, { color: p.text }]} numberOfLines={1}>
                        {prettyDay(t.date)}
                      </Text>
                      <Text style={[s.stopSub, { color: p.text2 }]} numberOfLines={1}>
                        {`${t.side} · `}
                        <Figure text={figure(t.price, t.currency, ROW_ROOM)} style={s.stopSub} />
                        {t.note ? ` · ${t.note}` : ''}
                      </Text>
                    </View>
                    <View style={s.stopRight}>
                      <MaybeHidden>
                        <Text style={{ fontSize: type.body, fontFamily: font.bold, color: t.cash < 0 ? p.neg : p.pos }}>
                          {t.cash < 0 ? '−' : '+'}
                          {figure(Math.abs(t.cash), account?.currency ?? t.currency, ROW_ROOM)}
                        </Text>
                      </MaybeHidden>
                      {t.realised !== undefined ? (
                        <MaybeHidden>
                          <Text style={{ fontSize: type.tiny, color: t.realised >= 0 ? p.pos : p.neg, marginTop: 2 }}>
                            realised {t.realised >= 0 ? '+' : '−'}
                            {figure(Math.abs(t.realised), account?.currency ?? t.currency, ROW_ROOM)}
                          </Text>
                        </MaybeHidden>
                      ) : t.fxRate !== 1 ? (
                        <Text style={{ fontSize: type.tiny, color: p.text3, marginTop: 2 }}>
                          at {t.fxRate.toFixed(4)} {account?.currency}/{t.currency}
                          {t.fxFee !== undefined
                            ? ` · FX fee ${figure(t.fxFee, account?.currency ?? t.currency, ROW_ROOM)}`
                            : ''}
                        </Text>
                      ) : t.fxFee !== undefined ? (
                        <Text style={{ fontSize: type.tiny, color: p.text3, marginTop: 2 }}>
                          FX fee {figure(t.fxFee, account?.currency ?? t.currency, ROW_ROOM)}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                )}
              />
            </Rail>
          </Card>
        </>
      ) : null}
    </PullToRefresh>
  );
}

/** A fixed deposit or treasury bill, opened.

    A different screen from a quoted position, because it is a different type of
    thing. There is no break-even price — nothing is bought or sold after the
    start — and no day change. What matters is what went in, what it is worth
    today as the interest accrues, and when it matures. */
function TermHoldingScreen({ holding, accountName }: { holding: Holding; accountName?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;
  const term = holding.term!;
  const today = ymd(data.today);
  // A closed term is a record, not a position: it stopped accruing the day it was
  // redeemed or withdrawn, so every figure here is measured to that day — the
  // money moved then, and reporting today's accrual beside "WITHDRAWN EARLY"
  // would put a face value on screen that the account never received.
  const closed = hasMatured(term);
  const withdrawnEarly = closed && term.redeemed !== undefined && term.redeemed < term.maturity;
  const asOf = closed && term.redeemed ? term.redeemed : today;
  const value = withdrawnEarly ? termCashBack(term) : termAccruedValue(term, asOf);
  const interest = termInterest(term);
  const accrued = termAccruedInterest(term, asOf);
  const matured = closed || termMatured(term, today);
  const rate = termRate(term);
  // Measured on the term's own accrual rather than through the interest plan's:
  // a term carries its figures as a principal, a face value and two dates, and a
  // term entered without an annual rate (the demo's second deposit is one) had a
  // plan rate of `undefined`, so this row read 0.00 for a deposit that had earned
  // $86. The two arithmetic paths are identical wherever a rate is present.
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const ytd = Math.round((termAccruedInterest(term, asOf) - termAccruedInterest(term, yearStart)) * 100) / 100;
  const days = daysBetween(term.start, term.maturity);
  const daysToGo = daysBetween(today, term.maturity);
  const progress = days && days > 0 ? Math.min(1, Math.max(0, (days - (daysToGo ?? 0)) / days)) : 0;

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <Text style={[s.label, { color: p.text2 }]}>
          {holding.type} · {holding.currency}
        </Text>
        <Figure text={figure(value, holding.currency, ROW_ROOM)} style={[s.big, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit />
        <Text style={[s.pctline, { color: p.text2 }]}>
          {withdrawnEarly ? 'Withdrawn early' : matured ? 'Matured' : 'Accrued so far'} ·{' '}
          {figure(accrued, holding.currency, ROW_ROOM)} of{' '}
          {figure(interest, holding.currency, ROW_ROOM)} interest
        </Text>
        <View style={[s.bar, { backgroundColor: p.surface3, marginTop: 16 }]}>
          <View style={[s.barFill, { width: `${progress * 100}%`, backgroundColor: p.accent }]} />
        </View>
        <Text style={[s.indicator, { color: p.text3 }]}>
          {holding.name} · {term.start} → {term.maturity}
        </Text>
      </Card>

      {/* The rows are the figures and nothing else. Each used to carry a grey
          hint under its label ("what went in", "simple interest"), which turned a
          table of seven numbers into fourteen lines of text and made the figures
          the quiet half of the card. */}
      <Card>
        <Stat title="Principal" value={figure(term.principal, holding.currency, ROW_ROOM)} />
        <Stat title="Face value at maturity" value={figure(term.faceValue, holding.currency, ROW_ROOM)} />
        <Stat title="Total interest" value={figure(interest, holding.currency, ROW_ROOM)} valueColor={p.pos} />
        <Stat title="Accrued interest" value={figure(accrued, holding.currency, ROW_ROOM)} valueColor={p.pos} />
        {/* The charge for leaving early is money that did not come back, so it is
            a row of its own beside the interest it was taken out of — the same
            pair the ledger carries. */}
        {term.penalty ? (
          <Stat title="Penalty" value={figure(-term.penalty, holding.currency, ROW_ROOM)} valueColor={p.neg} />
        ) : null}
        {/* Interest the bank had already paid that the term had not earned by the
            day it closed — the upfront deposit's other half. Its own row for the
            same reason the penalty has one. */}
        {term.clawback ? (
          <Stat title="Interest taken back" value={figure(-term.clawback, holding.currency, ROW_ROOM)} valueColor={p.neg} />
        ) : null}
        {rate !== undefined ? (
          <Stat title="Annual rate" value={`${rate.toFixed(2)}%`} />
        ) : null}
        {/* What the rate has earned since 1 January (or the term's start, if
            later), capped at maturity — the same year frame the income screen
            shows, so a rate is read with what it has paid this year beside it.
            The window is named by the row's own title, since the hint that used
            to carry the date is gone. */}
        <Stat
          title="Interest this year"
          value={figure(ytd, holding.currency, ROW_ROOM)}
          valueColor={ytd > 0 ? p.pos : undefined}
        />
        <Stat
          title={withdrawnEarly ? 'Withdrawn on' : matured ? 'Matured on' : 'Matures in'}
          value={
            withdrawnEarly && term.redeemed
              ? term.redeemed
              : matured
                ? term.maturity
                : daysToGo !== undefined ? `${daysToGo} days` : '—'
          }
        />
        {days !== undefined ? <Stat title="Term length" value={`${days} days`} /> : null}
        <Stat title="Account" value={accountName ?? '—'} last />
      </Card>

      <TermChainCard holding={holding} />

      {!hasMatured(term) && !matured && today >= term.start ? (
        <WithdrawCard holding={holding} />
      ) : null}

      {matured && !hasMatured(term) ? (
        <MaturityCard holding={holding} />
      ) : null}

      {hasMatured(term) ? <ClosedTermCard holding={holding} /> : null}

      <Card>
        <View style={s.actions}>
          <Button label="Edit terms" variant="ghost" style={s.actionBtn} onPress={() => nav.push({ name: 'editHolding', id: holding.id })} />
        </View>
      </Card>
    </PullToRefresh>
  );
}

/** The chain a term belongs to: what is running under **ACTIVE**, and the terms
    that have finished beneath it under **MATURED**.

    A rollover creates a new holding, so a deposit renewed twice is three rows
    that share nothing but a pair of links. Opening any one of them used to show
    that term alone, with no way to see that it was part of a longer story or
    where the money had been before. This puts the whole chain on one screen, in
    the order the money moved.

    The rows open the term they name, so a record is a way back to its own
    figures rather than a dead label. The current term is listed last under
    ACTIVE — the thing the user is looking at is the top of the chain, and the
    history reads downwards from it. */
function TermChainCard({ holding }: { holding: Holding }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const nav = useNav();
  const chain = termChains(app.data.holdings).find((c) =>
    c.terms.some((h) => h.id === holding.id),
  );
  if (!chain || chain.terms.length < 2) return null;

  const row = (h: { id: string; term: Term }, last: boolean) => {
    const full = app.data.holdings.find((x) => x.id === h.id);
    const label = full ? holdingLabel(full) : h.id;
    const isThis = h.id === holding.id;
    return (
      <Row
        key={h.id}
        last={last}
        onPress={isThis ? undefined : () => nav.push({ name: 'holding', id: h.id })}
        title={label}
        subtitle={`${h.term.start} → ${h.term.maturity}`}
        amount={
          <MaybeHidden>
            <Text style={{ fontSize: type.label, color: p.text2 }}>
              {figure(h.term.faceValue, full?.currency ?? holding.currency, ROW_ROOM)}
            </Text>
          </MaybeHidden>
        }
      />
    );
  };

  return (
    <Card>
      {chain.active ? (
        <>
          <Text style={[s.label, { color: p.text2 }]}>{sentenceCase('ACTIVE')}</Text>
          {row(chain.active, chain.matured.length === 0)}
        </>
      ) : (
        <Text style={[s.pctline, { color: p.text2 }]}>
          This chain has ended — nothing is running now.
        </Text>
      )}
      {chain.matured.length ? (
        <>
          <Text style={[s.label, { color: p.text3, marginTop: chain.active ? 12 : 0 }]}>{sentenceCase('MATURED')}</Text>
          {chain.matured.map((h, i) => row(h, i === chain.matured.length - 1))}
        </>
      ) : null}
    </Card>
  );
}

/** What a closed term shows in place of the maturity card.

    A redeemed or rolled-over term used to leave nothing behind: the card was
    rendered only while the term was open, so tapping Redeem moved the cash and
    then made the screen look exactly as though nothing had happened. The money
    had gone somewhere and the user could not tell where. This says which of the
    two happened, on what day, and — for a rollover — opens the term that
    carries the money on. */
function ClosedTermCard({ holding }: { holding: Holding }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const nav = useNav();
  const term = holding.term!;
  const rolledInto = term.rolledInto
    ? app.data.holdings.find((h) => h.id === term.rolledInto)
    : undefined;

  return (
    <Card>
      <Text style={[s.label, { color: p.text2 }]}>
        {term.redeemed
          ? term.penalty !== undefined || term.clawback !== undefined
            ? 'WITHDRAWN EARLY'
            : 'REDEEMED'
          : 'ROLLED OVER'}
      </Text>
      <Text style={[s.pctline, { color: p.text2 }]}>
        {term.redeemed
          ? term.penalty !== undefined
            ? term.clawback !== undefined
              ? `The money went back to your account on ${term.redeemed}, after a ${figure(term.penalty, holding.currency, ROW_ROOM)} penalty and ${figure(term.clawback, holding.currency, ROW_ROOM)} of interest taken back.`
              : `The money went back to your account on ${term.redeemed}, after a ${figure(term.penalty, holding.currency, ROW_ROOM)} penalty.`
            : term.clawback !== undefined
              ? `The money went back to your account on ${term.redeemed}, after ${figure(term.clawback, holding.currency, ROW_ROOM)} of interest taken back.`
              : `The money went back to your account on ${term.redeemed}.`
          : rolledInto?.term
            ? `Carried into a new term that started ${rolledInto.term.start} and matures ${rolledInto.term.maturity}.`
            : 'Carried into a new term.'}
      </Text>
      {!term.redeemed && rolledInto ? (
        <View style={s.actions}>
          <Button
            label="Open the new term"
            variant="ghost"
            style={s.actionBtn}
            onPress={() => nav.push({ name: 'holding', id: rolledInto.id })}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** The sentinel the "another date" chip stores in `days`. No real term is -1
    days long, so it cannot collide with a length the user picked. */
const CUSTOM = -1;

/** The card a matured term grows: the two things the user can do with the money,
    and nothing else.

    Both actions move real cash, so each asks first rather than acting on the tap
    that revealed it. The split is stated plainly — the principal is the user's
    own money coming back and only the interest is income — because that is the
    one thing a maturity screen can get wrong in a way that silently misreports
    a year's earnings. */
/** Taking a term's money back before it matures.

    A fixed deposit and a treasury bill are the two things here that can be
    broken early: the money is in for a fixed span, and a saver may need it
    sooner. Breaking one is a real cash movement, so it is a two-step action —
    the red button opens the question, and only the confirm moves money.

    The penalty is asked as a yes/no and then a figure, because that is how a
    bank tells you: either there is a charge or there is not, and if there is, it
    is stated one of three ways. A Ghanaian fixed deposit charges a share of the
    **deposit** (and the fee can exceed the interest). A US certificate of deposit
    charges days of **interest**, capped at the interest earned. A fee quoted as
    money — a 1099-INT figure, a bank's own charge — is an **amount**. The three
    chips are those three statements; the same figure means a different sum in
    each, so the field's label names the one in force. */
function WithdrawCard({ holding }: { holding: Holding }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const term = holding.term!;
  const today = ymd(app.data.today);
  const [asking, setAsking] = useState(false);
  const [penalty, setPenalty] = useState<'no' | 'yes'>('no');
  const [base, setBase] = useState<PenaltyBase>('deposit');
  const [figureText, setFigureText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const typed = Number(figureText.trim());
  const value = penalty === 'yes' && Number.isFinite(typed) ? typed : 0;
  const charge: Penalty = { base, value };
  // What the term has already credited, so the preview can show interest being
  // taken back rather than promising it again.
  const split = withdrawSplit(term, today, charge, postedInterestFor(app.data, holding.id));
  const pctBase = base !== 'amount';

  const run = () => {
    if (penalty === 'yes') {
      if (figureText.trim() === '' || !Number.isFinite(typed) || typed < 0) {
        setError(pctBase ? 'Enter the penalty as a percentage between 0 and 100.' : 'Enter the penalty as an amount.');
        return;
      }
      if (pctBase && typed > 100) {
        setError('Enter the penalty as a percentage between 0 and 100.');
        return;
      }
    }
    const r = app.withdrawTerm(holding.id, today, charge);
    if (!r.ok) setError(r.error);
    else setAsking(false);
  };

  return (
    <Card>
      <Text style={[s.label, { color: p.text2 }]}>{sentenceCase('BEFORE IT MATURES')}</Text>
      {asking ? (
        <>
          {/* The block spacing is the rollover form's: an 18px gap with a label
              that pulls 8 of it back, so a label sits 10px above its control.
              Without the wrapper the label's -8 margin puts the chips on top. */}
          <View style={s.rolloverBody}>
            <Text style={[s.label, s.blockLabel, { color: p.text3 }]}>{sentenceCase('IS THERE A PENALTY?')}</Text>
            <Choice
              options={[
                { value: 'no', label: 'No' },
                { value: 'yes', label: 'Yes' },
              ]}
              value={penalty}
              onChange={(v) => {
                setPenalty(v as 'no' | 'yes');
                setError(null);
              }}
            />
            {penalty === 'yes' ? (
              <>
                {/* What the figure is a share of. The three statements are the
                    three ways a bank writes a charge down, and the same number
                    means a different sum in each — so the choice comes before
                    the field, not after it. */}
                <Text style={[s.noteLine, { color: p.text3 }]}>
                  Early withdrawal penalty — money, interest, or amount.
                </Text>
                <Choice
                  options={[
                    { value: 'deposit', label: '% of money' },
                    { value: 'interest', label: '% of interest' },
                    { value: 'amount', label: 'Amount' },
                  ]}
                  value={base}
                  onChange={(v) => {
                    setBase(v as PenaltyBase);
                    setError(null);
                  }}
                />
                <TextField
                  value={figureText}
                  onChangeText={(v) => {
                    setFigureText(v);
                    setError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  money={base === 'amount' ? holding.currency : undefined}
                  accessibilityLabel={pctBase ? 'Penalty percentage' : 'Penalty amount'}
                  invalid={!!error}
                />
              </>
            ) : null}
            <Text style={[s.label, s.blockLabel, { color: p.text3 }]}>{sentenceCase('PAYS BACK')}</Text>
            <Figure text={figure(split.total, holding.currency, ROW_ROOM)} style={[s.big, { color: p.text }]} numberOfLines={1} />
            {/* The headline is what lands in the account, so the line under it
                has to add up to it: the interest shown is what was earned, and
                the penalty is its own term, taken off. Netting the two made the
                charge invisible — the figure above moved and nothing said why. */}
            <Text style={[s.splitLine, { color: p.text2 }]}>
              {figure(split.principal, holding.currency, ROW_ROOM)} your money
              {' · '}
              {figure(split.held, holding.currency, ROW_ROOM)} interest
            </Text>
            {/* A receipt: the two things that make up what you earned, then the
                charge taken off them. It sits on its own line because the three
                figures together run past a phone's width, and the headline above
                is the result of exactly this subtraction. */}
            {split.penalty > 0 ? (
              <Text style={[s.splitLine, { color: p.neg }]}>
                {`− ${figure(split.penalty, holding.currency, ROW_ROOM)} penalty`}
              </Text>
            ) : null}
            {split.clawback > 0 ? (
              <Text style={[s.splitLine, { color: p.neg }]}>
                {`− ${figure(split.clawback, holding.currency, ROW_ROOM)} interest taken back`}
              </Text>
            ) : null}
            {error ? <Text style={[s.pctline, { color: p.neg }]}>{error}</Text> : null}
          </View>
          <View style={s.confirmActions}>
            <Button label="Withdraw now" variant="danger" style={s.confirmBtn} onPress={run} />
            <Button
              label="Cancel"
              variant="dangerOutline"
              style={s.cancelBtn}
              onPress={() => {
                setAsking(false);
                setError(null);
              }}
            />
          </View>
        </>
      ) : (
        <View style={[s.actions, s.maturityActions]}>
          <Button
            label="Withdraw"
            variant="dangerOutline"
            style={s.actionBtn}
            onPress={() => {
              setAsking(true);
              setError(null);
            }}
          />
        </View>
      )}
    </Card>
  );
}

function MaturityCard({ holding }: { holding: Holding }) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const term = holding.term!;
  const split = redeemSplit(term);
  const [ask, setAsk] = useState<'redeem' | 'roll' | null>(null);
  const [basis, setBasis] = useState<RolloverBasis>('principal+interest');
  // Blank means "renew at the old rate", so the common case needs no typing.
  const [rate, setRate] = useState('');
  // Defaults to the maturity date, which is the day the money came back for a
  // term left unrecorded. It is never later than today (the card only shows once
  // the term has matured) and never earlier than the term, so the mutation's own
  // guard cannot refuse the default.
  const [date, setDate] = useState(() => term.maturity);
  // How long the new term runs. `null` means the user has not chosen, so the new
  // term repeats this one's length — the ordinary renewal.
  const [days, setDays] = useState<number | null>(null);
  // The maturity date for the "another date" path, which is a date the user picks
  // rather than a length. Kept apart from `days` so switching back to a chip does
  // not leave a stale date behind.
  const [customMaturity, setCustomMaturity] = useState('');
  const [error, setError] = useState<string | null>(null);

  // A rollover is recorded on a day that has already happened, and it cannot
  // predate the term it replaces. Both are floors on the same picker.
  const today = ymd(app.data.today);
  const oldLength = termLengthDays(term) ?? 365;
  /* A rollover starts the day the old term matured.

     It used to start on a date the user picked — "the day it happened" — which
     put two date pickers on one term, a start and an end, with nothing saying
     which was which. The day the old term matured is the only start the app has
     evidence for, and it is the day the money was free to renew, so the user
     chooses one date: the day the new term matures. */
  const start = term.maturity;

  const run = () => {
    const typed = rate.trim();
    const newRate = typed === '' ? undefined : Number(typed);
    if (newRate !== undefined && !Number.isFinite(newRate)) {
      setError('Enter a rate as a number, or leave it blank.');
      return;
    }
    if (days === CUSTOM && !customMaturity) {
      setError('Pick the day the new term matures.');
      return;
    }
    // A custom date is turned into a length here, so the mutation keeps its one
    // rule — a new term is a number of days from the rollover day — and the two
    // paths cannot produce different terms from the same intent. The arithmetic
    // is `customTermDays`, so a date that makes no forward term is refused here
    // and in the mutation rather than clamped to a 1-day term.
    const chosenDays = days === CUSTOM ? customTermDays(start, customMaturity) : days ?? undefined;
    if (days === CUSTOM && chosenDays === undefined) {
      setError('Pick a date after the day it happened.');
      return;
    }
    const r = ask === 'roll'
      ? app.rolloverTermInto(holding.id, start, basis, newRate, chosenDays)
      : app.redeemTerm(holding.id, date);
    if (!r.ok) setError(r.error);
    else setAsk(null);
  };

  return (
    <Card>
      <Text style={[s.label, { color: p.text2 }]}>{sentenceCase('MATURED')}</Text>
      <Figure text={figure(split.total, holding.currency, ROW_ROOM)} style={[s.big, { color: p.text }]} numberOfLines={1} />
      <Text style={[s.splitLine, { color: p.text2 }]}>
        {figure(split.principal, holding.currency, ROW_ROOM)} back in your own money
        {' · '}
        {figure(split.interest, holding.currency, ROW_ROOM)} interest
      </Text>

      {ask === null ? (
        <View style={[s.actions, s.maturityActions]}>
          <Button label="Cash out" variant="dangerOutline" style={s.actionBtn} onPress={() => { setError(null); setAsk('redeem'); }} />
          <Button label="Roll over" variant="posOutline" style={s.actionBtn} onPress={() => { setError(null); setAsk('roll'); }} />
        </View>
      ) : (
        <>
          {ask === 'redeem' ? (
            <>
              <Text style={[s.label, { color: p.text3 }]}>{sentenceCase('THE DAY THE MONEY CAME BACK')}</Text>
              <DateField
                value={date}
                onChange={(v) => {
                  setDate(v);
                  setError(null);
                }}
                maxDate={today}
                minDate={term.maturity}
                accessibilityLabel={t('a.redeemDate')}
                compact
              />
            </>
          ) : null}
          {ask === 'roll' ? (
            <View style={s.rolloverBody}>
              <Text style={[s.label, s.blockLabel, { color: p.text3 }]}>{sentenceCase('WHAT ROLLS OVER')}</Text>
              <Choice
                options={[
                  { value: 'principal+interest', label: 'Everything' },
                  { value: 'principal', label: 'Principal only' },
                  { value: 'interest', label: 'Interest only' },
                ]}
                value={basis}
                onChange={setBasis}
              />
              {/* Only the two part-renewals need a line: the chip names what
                  rolls, and "Interest only" on its own does not tell a saver
                  that their own money is coming back to the account.
                  "Everything" rolls the whole balance, which the chip already
                  says, so it gets no sentence under it. */}
              {basis === 'principal+interest' ? null : (
                /* A sentence, not a figure, so it takes the light face — the
                   same note style the term summary under the next block uses. */
                <Text style={[s.noteLine, s.tightLine, { color: p.text3 }]}>
                  {basis === 'principal'
                    ? `The interest — ${figure(split.interest, holding.currency, ROW_ROOM)} — is paid to your account.`
                    : `Your ${figure(split.principal, holding.currency, ROW_ROOM)} comes back to your account, and only the interest renews.`}
                </Text>
              )}
              <Text style={[s.label, s.blockLabel, { color: p.text3 }]}>{sentenceCase('THE NEW TERM')}</Text>
              {/* "Same as this term" is a real chip, not the absence of a
                  choice: the ordinary renewal is a decision, and a row with
                  nothing selected read as a field the user had not reached. */}
              <Choice
                options={[
                  ...rolloverChoices(oldLength).map((d) => ({ value: String(d), label: rolloverChoiceLabel(d) })),
                  { value: 'custom', label: 'Another date' },
                ]}
                value={days === null ? String(oldLength) : days === CUSTOM ? 'custom' : String(days)}
                onChange={(v) => {
                  setError(null);
                  setDays(v === 'custom' ? CUSTOM : Number(v));
                }}
              />
              <Text style={[s.noteLine, { color: p.text3 }]}>
                {days === CUSTOM
                  ? 'Pick the day the new term matures.'
                  : `Renews for ${rolloverChoiceLabel(days ?? oldLength)}, from ${start} to ${addDaysIso(start, days ?? oldLength)}.`}
              </Text>
              {days === CUSTOM ? (
                <>
                  <DateField
                    value={customMaturity}
                    onChange={setCustomMaturity}
                    minDate={addDaysIso(start, 1)}
                    /* The new term runs into the future, so the year column
                       must reach past today. Without this the span topped out
                       at the current year and next year could not be picked.
                       The year comes from the app's own `today`, like the
                       dividend card and `GoalEditor`, rather than a fresh clock
                       read. */
                    maxYear={app.data.today.getFullYear() + 30}
                    accessibilityLabel={t('a.newMaturity')}
                    invalid={!customMaturity}
                    compact
                  />
                  {!customMaturity ? (
                    <Text style={[s.pctline, s.tightLine, { color: p.neg }]}>
                      Pick the day the new term matures.
                    </Text>
                  ) : null}
                </>
              ) : null}
              {/* The instruction sits above the box, in the quiet voice the
                  rest of the card's help uses, and it names both halves of the
                  choice in one line — type a new rate, or leave it and keep the
                  old one. The box then only has to show what the old rate is. */}
              <Text style={[s.noteLine, { color: p.text3 }]}>
                Enter a new rate or use the old rate
              </Text>
              <TextField
                value={rate}
                onChangeText={setRate}
                keyboardType="decimal-pad"
                placeholder={`${(termRate(term) ?? 0).toFixed(2)}`}
                accessibilityLabel="New rate, or leave it blank to keep the old one"
              />
            </View>
          ) : null}
          {error ? <Text style={[s.pctline, { color: p.neg }]}>{error}</Text> : null}
          <View style={s.confirmActions}>
            <Button
              label={ask === 'roll' ? 'Roll over' : 'Cash out'}
              variant={ask === 'roll' ? 'primary' : 'danger'}
              style={s.confirmBtn}
              disabled={ask === 'roll' && days === CUSTOM && !customMaturity}
              onPress={run}
            />
            <Button label="Cancel" variant="dangerOutline" style={s.cancelBtn} onPress={() => setAsk(null)} />
          </View>
        </>
      )}
    </Card>
  );
}

/** The Upcoming events card for a stock: its next dividend, the payout for this
    position, the payment date when the user has recorded one, and a reminder
    whose lead time belongs to this event alone.

    The feed can only ever give two of the four facts the card shows, so the card
    has three honest states rather than one:

    - the feed is off, so there is nothing to show and no figure to invent;
    - the feed is on but has no dividend for this symbol — many small listings
      pay none and the free tier does not cover them all — so the card says so
      rather than vanishing or showing a zero;
    - the feed has answered with a dividend, which is the only case with figures.

    The payment date is never derived: the feed does not carry one, so it is the
    user's own field and `DIVIDEND_NOTE` says so in the one place the caveat
    lives. The reminder is per event — a lead time on this card's own picker, not
    the global `settings.notifyLead` the planned payments share. */
function DividendCard({ holding }: { holding: Holding }) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const head = (title: string) => <SectionHead title={title} />;

  // The feed is off entirely: there is no dividend to show, and inventing one
  // would be worse than saying where to turn the feed on.
  if (!app.quotesEnabled) {
    return (
      <>
        {head('DIVIDEND')}
        <Card>
          <Text style={[s.dividendNote, { color: p.text2 }]}>
            Turn on live prices in Settings to see this holding's dividends.
          </Text>
        </Card>
      </>
    );
  }

  const feed = app.dividends?.bySymbol[holding.symbol] ?? [];
  const upcoming = nextDividend(feed, ymd(data.today));
  // Yahoo's events are history, so between the ex-date and the next declaration
  // the newest event is already past. Show it as the latest dividend rather than
  // telling the owner the feed has nothing.
  const latest = latestDividend(feed);
  const next = upcoming ?? latest;
  const past = !upcoming;

  if (!next) {
    return (
      <>
        {head('DIVIDEND')}
        <Card>
          <Text style={[s.dividendNote, { color: p.text2 }]}>
            {app.dividends
              ? `The feed has no dividend recorded for ${holding.symbol}.`
              : 'Checking the feed for a dividend…'}
          </Text>
        </Card>
      </>
    );
  }

  const payout = payoutFor(next, holding.qty, holding.currency, data.rates);
  const reminder = holding.dividendReminder;
  // The reminder counts only for the event it was set on: a holding whose next
  // dividend has moved on shows the switch off rather than a stale lead time.
  const on = !past && reminder?.exDate === next.exDate;
  const lead: LeadTime = on ? reminder.lead : '1 day before';
  const setReminder = (value: { exDate: string; lead: LeadTime } | null) =>
    app.updateHolding(holding.id, { dividendReminder: value });

  return (
    <>
      {head(past ? 'LATEST DIVIDEND' : 'UPCOMING EVENTS')}
      <Card>
      <Stat
        title={past ? 'Last ex-dividend date' : 'Ex-dividend date'}
        sub="the day the shares trade without it"
        value={prettyDay(next.exDate)}
      />
      <Stat
        title="Amount per share"
        sub="what the feed reports"
        value={figure(next.amount, next.currency, ROW_ROOM)}
      />
      <Stat
        title="You'll receive"
        sub={`for your ${qtyText(holding.qty)} ${holding.qty === 1 ? 'share' : 'shares'}`}
        value={figure(payout, holding.currency, ROW_ROOM)}
      />
      <Stat
        title="Payment date"
        subNode={
          <Text style={[s.statSub, { color: p.text2 }]}>
            {holding.dividendPayDate ? 'recorded by you' : DIVIDEND_NOTE}
          </Text>
        }
        value={holding.dividendPayDate ? prettyDay(holding.dividendPayDate) : 'Not recorded'}
      />
      <View style={s.dividendControl}>
        <DateField
          /* A dividend can be declared to pay out in a future year. The card
             does no date arithmetic, so the year comes from the app's own
             `today` rather than a fresh clock read. */
          maxYear={data.today.getFullYear() + 5}
          value={holding.dividendPayDate ?? ''}
          onChange={(v) => app.updateHolding(holding.id, { dividendPayDate: v })}
          placeholder="Add payment date"
          accessibilityLabel={t('a.dividendDate')}
        />
      </View>

      {past ? null : (
        <>
          <View style={[s.dividendRow, { borderTopColor: p.border }]}>
            <View style={s.statMeta}>
              <Text style={[s.statTitle, { color: p.text }]}>Remind me</Text>
              <Text style={[s.statSub, { color: p.text2 }]}>for this dividend only</Text>
            </View>
            <Toggle
              on={on}
              onPress={() => setReminder(on ? null : { exDate: next.exDate, lead })}
              accessibilityLabel={t('a.dividendRemind')}
            />
          </View>
          {on ? (
            <View style={s.dividendControl}>
              <ListPicker
                options={LEAD_TIMES.map((v) => ({ value: v, label: v }))}
                value={lead}
                onChange={(v) => setReminder({ exDate: next.exDate, lead: v as LeadTime })}
                placeholder="How early to remind you"
                searchPlaceholder="Search lead times"
                accessibilityLabel={t('a.dividendLead')}
                searchable={false}
              />
            </View>
          ) : null}
        </>
      )}
      </Card>
    </>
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
  /** A sub-line that contains figures, or controls. Passed as nodes so each
      amount blurs on its own — a plain string would leave the numbers legible —
      and so a picker or a switch can sit in the sub-line of the row it acts on. */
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
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  label: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  big: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 16 },
  pctline: { fontSize: type.small, fontFamily: font.bold, marginTop: 16 },
  /* A note under a control — the summary of the new term, and the line above
     the rate box. Both are the lightest face the app ships at the help lines'
     size, so they sit beneath the chips and the field rather than competing
     with them; `pctline` is the bold voice used for a figure that matters. */
  noteLine: { fontSize: type.small, fontFamily: font.regular, marginTop: 8 },
  /* The roll-over form stacks four labelled blocks — what rolls, the new term,
     its rate — and each block is a label, a control and a line of help. The gap
     is the space *between* blocks; `tightLine` pulls a help line back up under
     the control it explains, so the rhythm reads as blocks rather than as a list
     of eight equal rows. */
  rolloverBody: { gap: 16, marginTop: 16 },
  /* A label sits 18 - 8 = 10px above its control, a help line 10px below it, and
     a block 18px below the last line of the block before. */
  blockLabel: { marginBottom: -8 },
  tightLine: { marginTop: -8 },
  indicator: { fontSize: type.tiny, marginTop: 16 },
  bar: { height: 8, borderRadius: 99, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 99 },
  beHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  beTitle: { fontSize: type.small, fontFamily: font.bold },
  beLink: { fontSize: type.label },
  beHero: { alignItems: 'center', paddingTop: 16, paddingBottom: 16 },
  beLabel: { fontSize: type.label, marginBottom: 16 },
  beBig: { fontSize: type.beBig, fontFamily: font.bold, letterSpacing: -1.4 },
  beSub: { fontSize: type.label, marginTop: 16, textAlign: 'center' },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 16,
  },
  statMeta: { flex: 1, minWidth: 0 },
  statTitle: { fontSize: type.small, fontFamily: font.bold },
  statSub: { fontSize: type.label, marginTop: 2 },
  statValue: { fontSize: type.small, fontFamily: font.bold, maxWidth: '52%', textAlign: 'right' },
  actions: { flexDirection: 'row', gap: 16 },
  /* The split line is the card's explanation, not a figure of its own, so it
     sits in the light face and the buttons keep a clear gap above them rather
     than butting against it. */
  splitLine: { fontSize: type.small, fontFamily: font.regular, marginTop: 8, lineHeight: 19 },
  maturityActions: { marginTop: 16 },
  actionBtn: { flex: 1, marginTop: 0 },
  // The confirm row is the one that commits money, so it gets air above and
  // below rather than sitting flush against the fields and the card edge. The
  // cancel is the way out, not a peer of the action: it is sized to its own
  // label so the primary keeps most of the width.
  confirmActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16, marginBottom: 16 },
  confirmBtn: { flex: 1, marginTop: 0 },
  cancelBtn: { paddingHorizontal: 16, marginTop: 0 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16 },
  stopBody: { flex: 1, minWidth: 0 },
  stopDate: { fontFamily: font.bold, fontSize: type.label },
  stopSub: { fontFamily: font.regular, fontSize: type.tiny, marginTop: 2 },
  stopRight: { alignItems: 'flex-end', flexShrink: 0 },
  // The dividend card's own bits: a full-width note, a control row that sits
  // below the stat it belongs to, and the reminder switch's own row.
  dividendNote: { fontSize: type.label, lineHeight: 19 },
  dividendControl: { paddingTop: 8 },
  rangeRow: { marginTop: 16 },
  dividendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
  },
});
