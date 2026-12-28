/* Allfold — Insight.

   Six pages, one screen each: Summary, Assets, Spending, Cashflow, Outlook,
   Balance. The design is `mockups/insight-v2.html`, and it sets four rules:

   - **No page scrolls.** One figure, one picture, three rows. A page that needs
     a scroll is two pages.
   - **Three rows, then a link.** Everything longer than three rows is a link to
     its own page ("All 12 categories"), which opens as a real page with a way
     back — never a sheet, and never a half-cut row.
   - **The foot is the map.** The page before and the page after are named at the
     foot of every page, so moving through the six is a tap rather than a swipe
     nobody discovered. The pips at the top say where you are.
   - **The filter row is the only chrome above the content.** Two pickers on one
     line: the currency and the window.

   Currencies are still reported separately wherever a figure is exact: a row per
   currency, never one sum. The one exception is the hero under "All currencies",
   which is a converted estimate and says so. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { font, metric, moneyInk, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Card, Figure, Row } from '../ui/components';
import { AreaChart, CHART_COLORS, CompareChart } from '../ui/charts';
import { RailGroup, SpendBarRow, type RailPayment } from '../ui/SpendBars';
import { turnStyle, usePageTurn } from '../ui/motion';
import { ListPicker } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import type { CurrencyCode, DateRange, PeriodRange } from '../types';
import { conv, figure, fmt, HERO_ROOM, ROW_ROOM, signFmt } from '../logic/money';
import { prettyDay } from '../logic/budgetPause';
import {
  MONTHS, PERIODS, addDays, categoryById, categoryName, dueLabel, currenciesPresent, currencyTotals, daysUntil,
  netWorth, netWorthSeries, parseYmd, pctChange, periodRange, plannedFor, plannedLater, plannedTotal, sameNumbers,
  totalsByCurrency, txCurrency, txInRange, walletValue, ymd,
  type PeriodName,
} from '../logic/finance';
import { samplePoints } from '../logic/history';

const PAGES = ['Summary', 'Assets', 'Spending', 'Cashflow', 'Outlook', 'Balance'] as const;
type PageName = (typeof PAGES)[number];

/** The one-line question each page answers, in the mockup's words. */
const PAGE_NOTES: Record<PageName, string> = {
  Summary: 'What came in, what went out, and what was left.',
  Assets: 'What have I got, and what is it made of?',
  Spending: 'Where did the money go?',
  Cashflow: 'How this window compares with the ones before it.',
  Outlook: 'What is coming, and what will I have?',
  Balance: 'What have I got, and where?',
};

const PAGE_KEYS = {
  Summary: 'in.page.summary',
  Assets: 'in.page.assets',
  Spending: 'in.page.spending',
  Cashflow: 'in.page.cashflow',
  Outlook: 'in.page.outlook',
  Balance: 'in.page.balance',
} as const;

/** The Cashflow page draws one bucket per month, so a single week or a single
    month is one bar: it offers only the windows that have a shape to compare. */
const CASHFLOW_PERIODS: PeriodName[] = [
  'Last 3 months',
  'Last 6 months',
  'This year',
  'Last year',
  'All time',
];

const PERIOD_KEYS = {
  'This week': 'p.thisWeek',
  'This month': 'p.thisMonth',
  'Last 3 months': 'p.last3m',
  'Last 6 months': 'p.last6m',
  'This year': 'p.thisYear',
  'Last year': 'p.lastYear',
  'All time': 'p.allTime',
} as const;

/** What a card's meta names, and in what currency.

    Under "All currencies" every figure on the card has been converted into the
    display currency, so naming that currency alone says "this is the GBP ledger"
    when it is every ledger added up — the exact reading a user made of the
    Spending card. The same rule the Wallets hero follows applies: a converted
    total is marked as one. */
function moneyMeta(cur: CurrencyCode | null, money: CurrencyCode, amount?: number): string {
  const figurePart = amount === undefined ? '' : ` · ${cur ? '' : '≈ '}${figure(amount, cur ?? money, 10)}`;
  return `${cur ?? 'All currencies'}${figurePart}`;
}

/* ---------------- the arithmetic each page reads ---------------- */

type Data = ReturnType<typeof useApp>['data'];

/** Money in, money out and the net, for one currency — or, under "All
    currencies", everything converted into the display currency once, so the hero
    is a single estimate rather than a sum of unlike things presented as exact. */
function flowIn(data: Data, range: DateRange, cur: CurrencyCode | null, display: CurrencyCode) {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const t of txInRange(data, range, cur)) {
    if (t.internal) continue;
    const v = cur ? t.amount : conv(t.amount, txCurrency(data, t), display, data.rates.gbpPerUnit);
    if (v >= 0) income += v;
    else expense += -v;
    count += 1;
  }
  return { income, expense, net: income - expense, count };
}

/** Spend per category in the window, biggest first, in one currency. */
function spendIn(data: Data, range: DateRange, cur: CurrencyCode | null, display: CurrencyCode) {
  const byCat: Record<string, number> = {};
  for (const t of txInRange(data, range, cur)) {
    if (t.internal || t.amount >= 0) continue;
    const v = cur ? -t.amount : conv(-t.amount, txCurrency(data, t), display, data.rates.gbpPerUnit);
    byCat[t.cat] = (byCat[t.cat] ?? 0) + v;
  }
  return Object.entries(byCat)
    .map(([id, value]) => ({ id, name: categoryName(data, id), value }))
    .sort((a, b) => b.value - a.value);
}

/** Spend per currency in the window, each in its own currency and biggest
    first. Under "All currencies" the category bars are one converted total; this
    says which ledger the money actually left, which is the question a figure in
    the primary currency cannot answer. */
function spendByCurrency(data: Data, range: DateRange) {
  const by: Record<string, { value: number; count: number }> = {};
  for (const t of txInRange(data, range, null)) {
    if (t.internal || t.amount >= 0) continue;
    const c = txCurrency(data, t);
    const row = (by[c] ??= { value: 0, count: 0 });
    row.value += -t.amount;
    row.count += 1;
  }
  return Object.entries(by)
    .map(([currency, v]) => ({ currency, ...v }))
    .sort((a, b) => b.value - a.value);
}

/** The window's own series: one bucket per day, week, month or year, chosen by
    how long the window is.

    The Cashflow chart used calendar months for every window, so `This week`
    produced a single bucket — and a line needs two, so the chart disappeared on
    exactly the windows a user reaches for first (on a Monday, "this week" is one
    day). `All time` produced three hundred, which is a wall of labels rather than
    a comparison. The unit now follows the span, the span is clamped to the first
    recorded transaction so "all time" begins where the ledger begins, and a
    window shorter than two buckets borrows the one before it — the same rule the
    chart windows already use, where a window opens on the last point before it.

    The unit comes back with the points, because a sentence that says "every
    month" over a week is wrong. */
type BucketUnit = 'day' | 'week' | 'month' | 'year';

function flowBuckets(data: Data, range: DateRange, cur: CurrencyCode | null, display: CurrencyCode) {
  const firstTx = data.transactions.reduce((m, t) => (t.date < m ? t.date : m), range.end);
  const from = range.start < firstTx ? firstTx : range.start;
  const start = parseYmd(from);
  const end = parseYmd(range.end);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  const unit: BucketUnit = days <= 21 ? 'day' : days <= 130 ? 'week' : days <= 1200 ? 'month' : 'year';

  const step = (d: Date, n: number) => {
    const out = new Date(d);
    if (unit === 'day') out.setDate(out.getDate() + n);
    else if (unit === 'week') out.setDate(out.getDate() + 7 * n);
    else if (unit === 'month') out.setMonth(out.getMonth() + n);
    else out.setFullYear(out.getFullYear() + n);
    return out;
  };
  const bucketStart = (d: Date) => {
    const out = new Date(d);
    if (unit === 'week') out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
    else if (unit === 'month') out.setDate(1);
    else if (unit === 'year') {
      out.setMonth(0);
      out.setDate(1);
    }
    return out;
  };
  const labelOf = (d: Date) =>
    unit === 'year' ? `${d.getFullYear()}` : unit === 'month' ? `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${MONTHS[d.getMonth()]}`;

  // Every bucket the window touches, walked forward from the first one.
  const starts: Date[] = [];
  for (let d = bucketStart(start); d <= end; d = step(d, 1)) starts.push(new Date(d));
  if (starts.length === 0) starts.push(bucketStart(start));
  /* One bucket cannot be a line, and `This week` is one day on a Monday. The
     bucket before the window is a real fact and is what the chart already does
     at every other boundary. */
  if (starts.length === 1) starts.unshift(step(starts[0], -1));

  const points = starts.map((a, i) => {
    const b = step(a, 1);
    b.setDate(b.getDate() - 1);
    const lo = a < start ? start : a;
    const hi = b > end ? end : b;
    const label = labelOf(a);
    const r = { start: ymd(lo), end: ymd(hi), label };
    const f = flowIn(data, r, cur, display);
    return { key: `${label}-${i}`, label, income: f.income, expense: f.expense };
  });
  return { points, unit };
}

/** The same day one year earlier, keeping the month and day. */
function yearBefore(iso: string): string {
  const d = parseYmd(iso);
  d.setFullYear(d.getFullYear() - 1);
  return ymd(d);
}

/* ---------------- the pieces every page is made of ---------------- */

/** The two letters a row leads with. The mockup's glyph is a monogram, not an
    icon: two letters read faster than a picture when the picture is one of 166
    currencies. */
function Glyph({ label }: { label: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.glyph, { backgroundColor: p.surface3 }]}>
      <Text style={[s.glyphText, { color: p.text2 }]}>{label.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

function CardHead({ title, question, meta }: { title: string; question?: string; meta?: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.cardHead}>
      <View style={s.cardHeadText}>
        <Text style={[s.cardTitle, { color: p.text }]}>{title}</Text>
        {question ? <Text style={[s.cardQ, { color: p.text2 }]}>{question}</Text> : null}
      </View>
      {meta ? <Text style={[s.cardMeta, { color: p.text3 }]}>{meta}</Text> : null}
    </View>
  );
}

/** The card that is itself a link: the whole list lives behind it. */
function LinkCard({ title, more, onPress }: { title: string; more?: string; onPress: () => void }) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        s.linkCard,
        { backgroundColor: p.surface, borderColor: p.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[s.linkTitle, { color: p.text }]}>{title}</Text>
      {more ? <Text style={[s.linkMore, { color: p.text3 }]}>{more}</Text> : null}
      <Text style={[s.chev, { color: p.text3 }]}>›</Text>
    </Pressable>
  );
}

/** One true sentence under the figures: the reading a table cannot give. */
function Insight({ children }: { children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.insight, { backgroundColor: p.surface2, borderColor: p.border }]}>
      <View style={[s.insightRule, { backgroundColor: p.accent }]} />
      <Text style={[s.insightText, { color: p.text2 }]}>{children}</Text>
    </View>
  );
}

function Chevron() {
  const { palette: p } = useTheme();
  return <Text style={[s.chev, { color: p.text3 }]}>›</Text>;
}

/* ---------------- Summary ---------------- */

function SummaryPage({ range, cur, periodLabel }: { range: PeriodRange; cur: CurrencyCode | null; periodLabel: string }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const flow = useMemo(() => flowIn(data, range, cur, data.displayCurrency), [data, range, cur]);
  const per = useMemo(() => totalsByCurrency(data, range), [data, range]);
  // Under a currency filter the card must not list the others: the page is
  // about one ledger, so its rows are that ledger's.
  const rows = useMemo(
    () =>
      per
        .filter((r) => !cur || r.currency === cur)
        .slice()
        .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
        .slice(0, 3),
    [per, cur],
  );
  const total = flow.income + flow.expense;
  const inShare = total > 0 ? (flow.income / total) * 100 : 50;
  const kept = flow.income > 0 ? Math.round((flow.net / flow.income) * 100) : 0;
  return (
    <>
      <Card>
        <Text style={[s.heroLabel, { color: p.text3 }]}>{`Net ${periodLabel.toLowerCase()}`}</Text>
        <Figure text={figure(flow.net, money, HERO_ROOM)} style={[s.heroValue, { color: p.text }]} />
        <Text style={[s.heroSub, { color: p.text2 }]}>
          {`In ${figure(flow.income, money, 10)} · out ${figure(flow.expense, money, 10)}`}
        </Text>
        <View style={[s.split, { backgroundColor: p.surface3 }]}>
          {total > 0 ? (
            <>
              <View style={{ flex: Math.max(0.0001, inShare), backgroundColor: p.pos }} />
              <View style={{ flex: Math.max(0.0001, 100 - inShare), backgroundColor: p.neg }} />
            </>
          ) : null}
        </View>
        <View style={s.splitLabels}>
          <View style={s.splitKey}>
            <View style={[s.swatch, { backgroundColor: p.pos }]} />
            <Text style={[s.splitText, { color: p.text2 }]}>in </Text>
            <Figure text={figure(flow.income, money, 10)} style={[s.splitValue, { color: p.text }]} />
          </View>
          <View style={s.splitKey}>
            <View style={[s.swatch, { backgroundColor: p.neg }]} />
            <Text style={[s.splitText, { color: p.text2 }]}>out </Text>
            <Figure text={figure(flow.expense, money, 10)} style={[s.splitValue, { color: p.text }]} />
          </View>
        </View>
      </Card>

      <Card>
        <CardHead title="By currency" question="Which currency moved, and by how much?" meta={periodLabel} />
        {rows.map((r, i) => (
          <Row
            key={r.currency}
            avatar={<Glyph label={r.currency} />}
            title={r.currency}
            subtitleNode={
              <>
                {'in '}
                <Figure text={figure(r.income, r.currency, 8)} style={{ color: p.text2 }} />
                {' · out '}
                <Figure text={figure(r.expense, r.currency, 8)} style={{ color: p.text2 }} />
              </>
            }
            amount={
              <Figure
                text={`${r.net > 0 ? '+' : ''}${figure(r.net, r.currency, ROW_ROOM)}`}
                style={[s.amt, { color: moneyInk(r.net, p) }]}
              />
            }
            right={<Chevron />}
            last={i === rows.length - 1}
            onPress={() =>
              nav.push({ name: 'insightDetail', id: `currency|${r.currency}|${range.start}|${range.end}|${range.label}` })
            }
            accessibilityLabel={`${r.currency}, net ${fmt(r.net, r.currency)}`}
          />
        ))}
      </Card>
      {per.length > 3 ? (
        <LinkCard
          title={`All ${per.length} currencies`}
          more={`${per.length - 3} more`}
          onPress={() => nav.push({ name: 'insightList', id: `currencies||${range.start}|${range.end}|all` })}
        />
      ) : null}
      <Insight>
        {flow.income > 0 ? (
          <>
            You kept <Text style={[s.insightBold, { color: p.text }]}>{`${kept}%`}</Text> of what came in.
          </>
        ) : (
          'Nothing came in this window.'
        )}
      </Insight>
    </>
  );
}

/* ---------------- Assets ---------------- */

function AssetsPage({ range, cur }: { range: PeriodRange; cur: CurrencyCode | null }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const only = useMemo(
    () => (cur ? new Set(data.accounts.filter((a) => a.currency === cur).map((a) => a.id)) : undefined),
    [data.accounts, cur],
  );
  const series = useMemo(() => {
    const firstDay = data.transactions.reduce((m, tx) => (tx.date < m ? tx.date : m), range.end);
    const from = range.start < firstDay ? firstDay : range.start;
    return samplePoints(netWorthSeries(data, from, range.end, only), 60);
  }, [data, range.start, range.end, only]);
  const first = series[0]?.value ?? 0;
  const last = series[series.length - 1]?.value ?? 0;
  const change = pctChange(last, first);
  const wallets = useMemo(
    () =>
      data.wallets
        .slice()
        .sort(
          (a, b) =>
            conv(walletValue(data, b), b.currency, money, data.rates.gbpPerUnit) -
            conv(walletValue(data, a), a.currency, money, data.rates.gbpPerUnit),
        )
        .slice(0, 3),
    [data, money],
  );
  const total = netWorth(data);
  const cash = data.accounts.reduce((n, a) => n + conv(a.balance, a.currency, money, data.rates.gbpPerUnit), 0);
  const invested = total > 0 ? Math.round((Math.max(0, total - cash) / total) * 100) : 0;
  const wide =
    series.length > 2 &&
    parseYmd(series[0].date).getTime() + 100 * 86_400_000 <
      parseYmd(series[series.length - 1].date).getTime();
  return (
    <>
      <Card>
        <CardHead title="Net worth trend" question="Am I worth more than before?" meta={range.label} />
        <Text style={[s.cardSub, { color: p.text2 }]}>{`Every account, converted into ${money} — an estimate.`}</Text>
        <View style={s.trendTop}>
          <View>
            <Text style={[s.today, { color: p.text3 }]}>Net worth</Text>
            <Figure text={figure(last, money, HERO_ROOM)} style={[s.todayValue, { color: p.text }]} />
          </View>
          {series.length > 1 ? (
            <View>
              <Text style={[s.vs, { color: p.text2 }]}>vs past period</Text>
              <Text style={[s.vsValue, { color: change < 0 ? p.neg : p.pos }]}>
                {`${change < 0 ? '−' : '+'}${Math.abs(Math.round(change))}%`}
              </Text>
            </View>
          ) : null}
        </View>
        {series.length > 1 ? (
          <View style={s.chart}>
            <AreaChart
              points={series.map((pt) => pt.value)}
              labels={series.map((pt) => {
                const d = parseYmd(pt.date);
                return wide ? MONTHS[d.getMonth()] : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
              })}
              height={130}
              color={p.accent}
            />
          </View>
        ) : null}
      </Card>

      <Card>
        <CardHead title="By wallet" question="Where is the money held?" meta={`${data.wallets.length} wallets`} />
        {wallets.map((w, i) => (
          <Row
            key={w.id}
            avatar={<Glyph label={w.name} />}
            title={w.name}
            subtitle={w.investment ? `${w.currency} · investments` : w.currency}
            amount={
              <Figure text={figure(walletValue(data, w), w.currency, ROW_ROOM)} style={[s.amt, { color: p.text }]} />
            }
            right={<Chevron />}
            last={i === wallets.length - 1}
            onPress={() => nav.push({ name: 'insightDetail', id: `wallet|${w.id}|${range.start}|${range.end}|${range.label}` })}
            accessibilityLabel={`${w.name}, ${fmt(walletValue(data, w), w.currency)}`}
          />
        ))}
      </Card>
      {data.wallets.length > 3 ? (
        <LinkCard
          title={`All ${data.wallets.length} wallets`}
          more={`${data.wallets.length - 3} more`}
          onPress={() => nav.push({ name: 'insightList', id: `wallets||${range.start}|${range.end}|all` })}
        />
      ) : null}
      <Insight>
        <Text style={[s.insightBold, { color: p.text }]}>{`${invested}%`}</Text> of your worth is invested.
      </Insight>
    </>
  );
}

/* ---------------- Spending ---------------- */

/* The owner's card: *Where it went* as bars. Each row is the category, a bar
   proportional to the biggest one and the amount, so the page answers "what took
   the most" at a glance without the eye measuring arcs. Six rows fill the card;
   the rest is the categories page, which draws every row the same way. */

const SPEND_ROWS = 6;
const RAIL_GROUPS = 3;

function SpendingPage({
  range,
  cur,
  onPickCurrency,
}: {
  range: PeriodRange;
  cur: CurrencyCode | null;
  onPickCurrency: (c: CurrencyCode) => void;
}) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const rows = useMemo(() => spendIn(data, range, cur, data.displayCurrency), [data, range, cur]);
  const total = rows.reduce((n, r) => n + r.value, 0);
  const max = rows[0]?.value ?? 0;
  const listId = `categories|${cur ?? ''}|${range.start}|${range.end}|all`;
  /* The rail: the biggest few categories, each with the payments that made it,
     newest first. It answers what the bar cannot — which payments, in what
     order — and it is the owner's own side design. */
  const rail = useMemo(() => {
    const byCat: Record<string, Data['transactions']> = {};
    for (const t of txInRange(data, range, cur)) {
      if (t.internal || t.amount >= 0) continue;
      (byCat[t.cat] ??= []).push(t);
    }
    return rows.slice(0, RAIL_GROUPS).map((r, gi) => {
      const items = (byCat[r.id] ?? []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
      const payments: RailPayment[] = items.map((t) => {
        const a = data.accounts.find((x) => x.id === t.accountId);
        const own = txCurrency(data, t);
        const ink = moneyInk(t.amount, p);
        return {
          id: t.id,
          title: t.payee,
          sub: `${a?.name ?? ''} · ${prettyDay(t.date)}`,
          amount: cur ? signFmt(t.amount, own) : figure(t.amount, own, 10),
          ink,
        };
      });
      return { id: r.id, name: r.name, value: r.value, color: CHART_COLORS[gi % CHART_COLORS.length], payments };
    });
  }, [data, range, cur, rows, p]);
  const byCurrency = useMemo(() => (cur ? [] : spendByCurrency(data, range)), [data, range, cur]);
  return (
    <>
      {byCurrency.length > 0 ? (
        <Card>
          <CardHead
            title="By currency"
            question="Which ledger did it come out of?"
            meta={`${byCurrency.length}`}
          />
          {byCurrency.map((r, i) => (
            <Row
              key={r.currency}
              avatar={<Glyph label={r.currency} />}
              title={r.currency}
              subtitle={`${r.count} ${r.count === 1 ? 'payment' : 'payments'}`}
              amount={<Figure text={figure(r.value, r.currency, ROW_ROOM)} style={[s.amt, { color: p.neg }]} />}
              right={<Chevron />}
              last={i === byCurrency.length - 1}
              onPress={() => onPickCurrency(r.currency)}
              accessibilityLabel={`${r.currency}, ${fmt(r.value, r.currency)}`}
            />
          ))}
        </Card>
      ) : null}
      <Card>
        <CardHead
          title="Where it went"
          question="What took the most?"
          meta={moneyMeta(cur, money, total)}
        />
        {rows.length === 0 ? (
          <Text style={[s.empty, { color: p.text2 }]}>Nothing was spent in this window.</Text>
        ) : (
          rows.slice(0, SPEND_ROWS).map((r, i) => (
            <SpendBarRow
              key={r.id}
              name={r.name}
              value={r.value}
              max={max}
              color={CHART_COLORS[i % CHART_COLORS.length]}
              money={money}
              onPress={() => nav.push({ name: 'insightList', id: listId })}
              last={i === Math.min(SPEND_ROWS, rows.length) - 1}
            />
          ))
        )}
      </Card>
      {rail.length > 0 ? (
        <Card>
          <CardHead title="The payments" question="Which ones made it?" meta={moneyMeta(cur, money)} />
          {rail.map((g) => (
            <RailGroup
              key={g.id}
              name={g.name}
              color={g.color}
              total={figure(g.value, money, 10)}
              showName={false}
              payments={g.payments}
              onPressPayment={(id) => nav.push({ name: 'editTransaction', id })}
              onPressCategory={() => nav.push({ name: 'insightList', id: listId })}
            />
          ))}
        </Card>
      ) : null}
      {rows.length > SPEND_ROWS ? (
        <LinkCard
          title={`All ${rows.length} categories`}
          more={`${rows.length - SPEND_ROWS} more`}
          onPress={() => nav.push({ name: 'insightList', id: listId })}
        />
      ) : null}
      <Insight>
        {rows[0] ? (
          <>
            <Text style={[s.insightBold, { color: p.text }]}>
              {`${rows[0].name} alone is ${total > 0 ? Math.round((rows[0].value / total) * 100) : 0}%`}
            </Text>
            {' of everything that went out.'}
          </>
        ) : (
          'Nothing was spent in this window.'
        )}
      </Insight>
    </>
  );
}

/* ---------------- Cashflow ---------------- */

/* Each comparison line is a colour of its own, never a dashed or faint copy of
   the one it is compared with: the mockup draws them pink and amber, and the
   owner asked for solid strokes. */
const COMPARE_COLOR = '#EE46BC';
const LAST_YEAR_COLOR = '#F79009';

type Measure = 'Cash flow' | 'Expenses' | 'Income';
const MEASURES: Measure[] = ['Cash flow', 'Expenses', 'Income'];

function CashflowPage({ range, cur, periodLabel }: { range: PeriodRange; cur: CurrencyCode | null; periodLabel: string }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const [measure, setMeasure] = useState<Measure>('Cash flow');

  const now = useMemo(() => flowBuckets(data, range, cur, data.displayCurrency), [data, range, cur]);
  const unit = now.unit;
  const nowPts = now.points;
  const before = useMemo(() => {
    const prev = range.prev ?? { start: yearBefore(range.start), end: yearBefore(range.end) };
    return flowBuckets(data, prev, cur, data.displayCurrency).points;
  }, [data, range, cur]);
  const lastYear = useMemo(
    () =>
      flowBuckets(
        data,
        { start: yearBefore(range.start), end: yearBefore(range.end), label: range.label },
        cur,
        data.displayCurrency,
      ).points,
    [data, range, cur],
  );
  const pick = (m: { income: number; expense: number }[]) =>
    m.map((pt) => (measure === 'Income' ? pt.income : measure === 'Expenses' ? pt.expense : pt.income - pt.expense));
  // The three lines share x positions, so a comparison is read into the current
  // window's own bucket count.
  const fit = (vals: number[]) =>
    vals.length === nowPts.length
      ? vals
      : nowPts.map(
          (_, i) =>
            vals[
              Math.min(vals.length - 1, Math.round((i / Math.max(1, nowPts.length - 1)) * (vals.length - 1)))
            ] ?? 0,
        );
  const flow = useMemo(() => flowIn(data, range, cur, data.displayCurrency), [data, range, cur]);
  const headline = measure === 'Income' ? flow.income : measure === 'Expenses' ? -flow.expense : flow.net;
  /* A comparison is drawn only when it has a shape of its own. On `All time`
     the period before is empty, and a flat line along the floor reads as a third
     series that is losing everything. On a calendar year the previous period and
     "the same period last year" are the same twelve months, so the second is
     dropped rather than drawn on top of the first under another name. */
  const series = useMemo(() => {
    const out = [{ label: 'Current period', color: p.accent, values: pick(nowPts) }];
    const prevVals = before.length > 1 ? fit(pick(before)) : [];
    const yearVals = lastYear.length > 1 ? fit(pick(lastYear)) : [];
    if (prevVals.some((v) => v !== 0)) {
      out.push({ label: 'Previous period', color: COMPARE_COLOR, values: prevVals });
    }
    if (yearVals.some((v) => v !== 0) && !sameNumbers(yearVals, prevVals)) {
      out.push({ label: 'Same period last year', color: LAST_YEAR_COLOR, values: yearVals });
    }
    return out;
  }, [nowPts, before, lastYear, measure, p.accent]);

  const listId = `transactions|${cur ?? ''}|${range.start}|${range.end}|all`;
  const worst = nowPts.reduce<{ key: string; v: number } | null>((worstM, pt) => {
    const v = pt.income - pt.expense;
    return v < 0 && (!worstM || v < worstM.v) ? { key: pt.key, v } : worstM;
  }, null);
  return (
    <>
      <Card>
        <CardHead
          title="Period to period comparison"
          question="How am I doing versus the period before, and the same period last year?"
          meta={moneyMeta(cur, money)}
        />
        <Text style={[s.today, { color: p.text3 }]}>
          {measure === 'Cash flow'
            ? `Net ${periodLabel.toLowerCase()}`
            : measure === 'Expenses'
              ? `Out ${periodLabel.toLowerCase()}`
              : `In ${periodLabel.toLowerCase()}`}
        </Text>
        <Figure text={signFmt(headline, money)} style={[s.todayValue, { color: moneyInk(headline, p) }]} />
        <View style={[s.seg, { borderColor: p.border }]}>
          {MEASURES.map((m) => (
            <Pressable
              key={m}
              onPress={() => setMeasure(m)}
              accessibilityRole="tab"
              accessibilityState={{ selected: measure === m }}
              accessibilityLabel={m}
              style={[s.segCell, measure === m ? { backgroundColor: p.accent } : null]}
            >
              <Text style={[s.segText, { color: measure === m ? p.accentInk : p.text2 }]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        <View style={s.chart}>
          <CompareChart
            labels={nowPts.map((pt) => pt.label)}
            series={series}
            height={150}
          />
        </View>
        <View style={s.legend3}>
          {series.map((sr) => (
            <View key={sr.label} style={s.legend3Item}>
              <View style={[s.legend3Dot, { backgroundColor: sr.color }]} />
              <Text style={[s.legend3Text, { color: p.text2 }]}>{sr.label}</Text>
            </View>
          ))}
        </View>
      </Card>
      {flow.count > 0 ? (
        <LinkCard
          title={`All ${flow.count} transactions`}
          more="this window"
          onPress={() => nav.push({ name: 'insightList', id: listId })}
        />
      ) : null}
      <Insight>
        {worst ? (
          <Text style={[s.insightBold, { color: p.text }]}>
            {`${worst.key} is the one ${unit} that went negative — ${figure(worst.v, money, 10)}.`}
          </Text>
        ) : (
          `Every ${unit} in this window kept money.`
        )}
      </Insight>
    </>
  );
}

/* ---------------- Outlook ---------------- */

function OutlookPage({ range, cur }: { range: PeriodRange; cur: CurrencyCode | null }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const single = cur !== null;
  const planned = useMemo(() => plannedFor(data, cur, data.today), [data, cur]);
  const later = useMemo(() => plannedLater(data, cur, data.today), [data, cur]);
  // A payment whose date has passed is still owed, but it is not "coming": it
  // goes in the sentence below the list, not in a window titled the next 30 days.
  const due = planned.filter((pl) => daysUntil(pl.next, data.today) >= 0);
  const overdue = planned.filter((pl) => daysUntil(pl.next, data.today) < 0);
  const upcoming = plannedTotal(data, due, single);
  const base = single ? currencyTotals(data, money, data.today).value : netWorth(data);
  const rows = due.slice(0, 3);
  const sevenDays = due.filter((pl) => daysUntil(pl.next, data.today) <= 7);
  const week = plannedTotal(data, sevenDays, single);
  return (
    <>
      <Card>
        <CardHead title="Next 30 days" question="What is coming out, and what will be left?" meta={moneyMeta(cur, money)} />
        <View style={[s.kv, { borderBottomColor: p.separator, borderBottomWidth: 1 }]}>
          <Text style={[s.kvKey, { color: p.text2 }]}>Upcoming</Text>
          <Figure text={signFmt(upcoming, money)} style={[s.kvValue, { color: moneyInk(upcoming, p) }]} />
        </View>
        <View style={s.kv}>
          <Text style={[s.kvKey, { color: p.text2 }]}>Projected</Text>
          <Figure text={figure(base + upcoming, money, ROW_ROOM)} style={[s.kvValue, { color: p.text }]} />
        </View>
        {rows.map((pl, i) => (
          <Row
            key={pl.id}
            avatar={<Glyph label={categoryById(data, pl.cat).emoji} />}
            title={pl.payee}
            subtitle={`${categoryName(data, pl.cat)} · ${pl.freq}`}
            amount={<Figure text={signFmt(pl.amount, pl.currency)} style={[s.amt, { color: moneyInk(pl.amount, p) }]} />}
            amountSub={
              <Text style={[s.amtSub, { color: p.text3 }]}>
                {dueLabel(daysUntil(pl.next, data.today))}
              </Text>
            }
            last={i === rows.length - 1}
            onPress={() => nav.push({ name: 'editPlanned', id: pl.id })}
            accessibilityLabel={`${pl.payee}, ${fmt(pl.amount, pl.currency)}`}
          />
        ))}
      </Card>
      {due.length > 3 ? (
        <LinkCard
          title={`All ${due.length} due`}
          more={`${due.length - 3} more`}
          onPress={() => nav.push({ name: 'insightList', id: `due|${cur ?? ''}|${range.start}|${range.end}|all` })}
        />
      ) : null}
      {later.length > 0 ? (
        <Text style={[s.note, { color: p.text3 }]}>
          {`${later.length} more planned ${later.length === 1 ? 'payment' : 'payments'} after ${prettyDay(ymd(addDays(data.today, 30)))} — not counted here.`}
        </Text>
      ) : null}
      <Insight>
        {overdue.length > 0 ? (
          <>
            <Text style={[s.insightBold, { color: p.text }]}>
              {`${overdue.length} ${overdue.length === 1 ? 'payment is' : 'payments are'} overdue`}
            </Text>
            {`. ${figure(Math.abs(plannedTotal(data, overdue, single)), money, 10)} net still to settle.`}
          </>
        ) : sevenDays.length > 0 ? (
          <>
            Next 7 days: <Text style={[s.insightBold, { color: p.text }]}>{figure(week, money, 10)}</Text> out.
          </>
        ) : (
          'Nothing is due in the next week.'
        )}
      </Insight>
    </>
  );
}

/* ---------------- Balance ---------------- */

function BalancePage({ range, cur }: { range: PeriodRange; cur: CurrencyCode | null }) {
  const app = useApp();
  const { data } = app;
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  // Every currency the user keeps, not only the ones with transactions: a
  // currency with a balance and no activity is still part of the picture.
  const present = useMemo(
    () => [...new Set([...data.accounts.map((a) => a.currency), ...app.activeCurrencies])],
    [data.accounts, app.activeCurrencies],
  );
  const ledgers = useMemo(
    () =>
      present
        .map((c) => currencyTotals(data, c, data.today))
        .sort(
          (a, b) =>
            conv(b.value, b.currency, money, data.rates.gbpPerUnit) -
            conv(a.value, a.currency, money, data.rates.gbpPerUnit),
        ),
    [present, data, money],
  );
  const rows = ledgers.slice(0, 3);
  const whole = ledgers.reduce((n, l) => n + conv(l.value, l.currency, money, data.rates.gbpPerUnit), 0);
  const top = ledgers[0];
  const share =
    top && whole > 0
      ? Math.round((conv(top.value, top.currency, money, data.rates.gbpPerUnit) / whole) * 100)
      : 0;
  return (
    <>
      <Card>
        <CardHead title="Currencies" question="What have I got, in each currency?" meta={`${ledgers.length}`} />
        {rows.map((l, i) => (
          <Row
            key={l.currency}
            avatar={<Glyph label={l.currency} />}
            title={l.currency}
            subtitle={`${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'}`}
            amount={<Figure text={figure(l.value, l.currency, ROW_ROOM)} style={[s.amt, { color: p.text }]} />}
            right={<Chevron />}
            last={i === rows.length - 1}
            onPress={() =>
              nav.push({ name: 'insightDetail', id: `currency|${l.currency}|${range.start}|${range.end}|${range.label}` })
            }
            accessibilityLabel={`${l.currency}, ${fmt(l.value, l.currency)}`}
          />
        ))}
      </Card>
      {ledgers.length > 3 ? (
        <LinkCard
          title={`All ${ledgers.length} currencies`}
          more={`${ledgers.length - 3} more`}
          onPress={() => nav.push({ name: 'insightList', id: `currencies||${range.start}|${range.end}|all` })}
        />
      ) : null}
      <Insight>
        {top ? (
          <>
            <Text style={[s.insightBold, { color: p.text }]}>{`${top.currency} is ${share}%`}</Text> of the total.
          </>
        ) : (
          'No currency has a balance yet.'
        )}
      </Insight>
    </>
  );
}

/* ---------------- the screen ---------------- */

export function InsightsScreen() {
  const t = useT();
  const app = useApp();
  const { data } = app;
  const { palette: p } = useTheme();
  const [page, setPage] = useState(0);
  const [period, setPeriod] = useState<PeriodName>('Last 3 months');
  const [picked, setPicked] = useState<CurrencyCode | ''>('');

  const name = PAGES[page];
  /* The window is shared by the pages, but Cashflow cannot draw a one-month
     window: it falls back to the commonest one rather than showing a single
     bar, and the other pages keep whatever the user picked. */
  const pagePeriod: PeriodName =
    name === 'Cashflow' && !CASHFLOW_PERIODS.includes(period) ? 'Last 3 months' : period;
  const range = useMemo(() => periodRange(pagePeriod, data.today), [pagePeriod, data.today]);
  const present = useMemo(
    () => [...new Set([...currenciesPresent(data), ...app.activeCurrencies])],
    [data, app.activeCurrencies],
  );
  const cur = picked && present.includes(picked) ? picked : null;
  const periodLabel = t(PERIOD_KEYS[pagePeriod]);
  /* A page turn: the name and the body both ride one value, so the title and
     the content arrive together instead of the title snapping first. */
  const turn = usePageTurn(page, PAGES.length);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  /* A turn starts at the top: a long page scrolled halfway through would hand
     its offset to the next one, which reads as the new page opening in the
     middle. */
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [page]);

  const step = useCallback((dir: 1 | -1) => {
    setPage((i) => Math.min(PAGES.length - 1, Math.max(0, i + dir)));
  }, []);

  /* A sideways swipe turns the page, which is the gesture the foot's links
     imply. It is a native `Gesture.Pan` (the lesson the wheel and the sheet
     learned: a browser-only mechanism does nothing on a phone), it claims only
     a horizontal drag, and it fails on a vertical one — so the body still
     scrolls on a short screen. */
  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-18, 18])
        .failOffsetY([-14, 14])
        .onEnd((e) => {
          if (Math.abs(e.translationX) < 56) return;
          step(e.translationX < 0 ? 1 : -1);
        }),
    [step],
  );

  return (
    <View style={s.root}>
      <View style={s.head}>
        <Animated.View style={turnStyle(turn)}>
          <View style={s.headRow}>
            <Text style={[s.pname, { color: p.text }]}>{t(PAGE_KEYS[name])}</Text>
            <Text style={[s.pcount, { color: p.text3 }]}>{`${page + 1} / ${PAGES.length}`}</Text>
          </View>
          <Text style={[s.psub, { color: p.text2 }]}>{PAGE_NOTES[name]}</Text>
        </Animated.View>
        <View style={s.pips}>
          {PAGES.map((pg, i) => (
            <Pressable
              key={pg}
              onPress={() => setPage(i)}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === page }}
              accessibilityLabel={t(PAGE_KEYS[pg])}
              style={s.pipHit}
            >
              <View style={[s.pip, { backgroundColor: i === page ? p.accent : p.separator }]} />
            </Pressable>
          ))}
        </View>
        <View style={s.filters}>
          <View style={s.fcell}>
            <ListPicker
              options={[
                { value: '', label: t('in.allCurrencies') },
                ...present.map((c) => ({ value: c, label: c })),
              ]}
              value={picked}
              onChange={(v) => setPicked(v as CurrencyCode | '')}
              placeholder="All currencies"
              searchable={false}
              accessibilityLabel="Currency"
            />
          </View>
          <View style={s.fcell}>
            <ListPicker
              options={(name === 'Cashflow' ? CASHFLOW_PERIODS : PERIODS).map((pn) => ({
                value: pn,
                label: t(PERIOD_KEYS[pn]),
              }))}
              value={pagePeriod}
              onChange={(v) => setPeriod(v as PeriodName)}
              placeholder={t(PERIOD_KEYS['Last 3 months'])}
              searchable={false}
              accessibilityLabel="Period"
            />
          </View>
        </View>
      </View>

      {/* The design targets one screen per page; a shorter phone still scrolls
          rather than clipping the last card, and the foot stays pinned below. */}
      {/* `touchAction` is not decoration: RNGH's web path sets
          `touch-action: none` on the detector, which stopped the browser
          scrolling the page at all — measured, the wheel moved 300px and a drag
          moved 0. Allowing the browser to pan vertically leaves the pan to the
          horizontal flicks it was added for. */}
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <ScrollView
          ref={scrollRef}
          style={s.body}
          contentContainerStyle={s.bodyIn}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={turnStyle(turn)}>
          {name === 'Summary' ? <SummaryPage range={range} cur={cur} periodLabel={periodLabel} /> : null}
          {name === 'Assets' ? <AssetsPage range={range} cur={cur} /> : null}
          {name === 'Spending' ? (
            <SpendingPage range={range} cur={cur} onPickCurrency={(c) => setPicked(c)} />
          ) : null}
          {name === 'Cashflow' ? <CashflowPage range={range} cur={cur} periodLabel={periodLabel} /> : null}
          {name === 'Outlook' ? <OutlookPage range={range} cur={cur} /> : null}
          {name === 'Balance' ? <BalancePage range={range} cur={cur} /> : null}
          </Animated.View>
        </ScrollView>
      </GestureDetector>

      <View style={[s.foot, { borderTopColor: p.separator }]}>
        <FootLink
          direction="prev"
          label={t(PAGE_KEYS[PAGES[(page + PAGES.length - 1) % PAGES.length]])}
          onPress={() => setPage((page + PAGES.length - 1) % PAGES.length)}
        />
        <FootLink
          direction="next"
          label={t(PAGE_KEYS[PAGES[(page + 1) % PAGES.length]])}
          onPress={() => setPage((page + 1) % PAGES.length)}
        />
      </View>
    </View>
  );
}

/** One end of the foot: the page it leads to, named, and the word that says
    which way it goes. The arrow is the affordance; the name is the map. */
function FootLink({ direction, label, onPress }: { direction: 'prev' | 'next'; label: string; onPress: () => void }) {
  const { palette: p } = useTheme();
  const next = direction === 'next';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={next ? `${label}, next page` : `${label}, previous page`}
      style={({ pressed }) => [
        s.footLink,
        { backgroundColor: p.surface, borderColor: p.border, opacity: pressed ? 0.7 : 1 },
        next ? s.footNext : null,
      ]}
    >
      {!next ? <Text style={[s.footArrow, { color: p.text3 }]}>‹</Text> : null}
      <View style={next ? s.footTextNext : null}>
        <Text style={[s.footName, { color: p.text }]}>{label}</Text>
        <Text style={[s.footDir, { color: p.text3 }]}>{next ? 'next page' : 'previous page'}</Text>
      </View>
      {next ? <Text style={[s.footArrow, { color: p.text3 }]}>›</Text> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingTop: 8 },
  headRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: metric.pad },
  pname: { fontSize: type.figure, fontFamily: font.bold, letterSpacing: -0.5 },
  pcount: { fontSize: type.tiny, fontFamily: font.medium, paddingBottom: 16, fontVariant: ['tabular-nums'] },
  psub: { fontSize: type.small, fontFamily: font.regular, marginTop: 2, paddingHorizontal: metric.pad, lineHeight: 19 },
  pips: { flexDirection: 'row', gap: 16, paddingHorizontal: metric.pad, paddingTop: 16 },
  /* The bar is 3px; 14 of padding either side gives a 31px target without
     moving the ink, and the negative margin keeps the row's own height. */
  pipHit: { flex: 1, paddingVertical: 16, marginVertical: -12, justifyContent: 'center' },
  pip: { height: 3, borderRadius: 2 },
  filters: { flexDirection: 'row', gap: 8, paddingHorizontal: metric.pad, paddingTop: 16 },
  fcell: { flex: 1, minWidth: 0 },
  body: { flex: 1 },
  bodyIn: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 16 },

  cardHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 8 },
  cardHeadText: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: type.body, fontFamily: font.bold, letterSpacing: -0.2 },
  cardQ: { fontSize: type.label, fontFamily: font.regular, marginTop: 2, lineHeight: 17 },
  cardMeta: { fontSize: type.tiny, fontFamily: font.medium },
  cardSub: { fontSize: type.small, fontFamily: font.regular, marginTop: -4, lineHeight: 18 },

  heroLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase' },
  heroValue: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 16, fontVariant: ['tabular-nums'] },
  heroSub: { fontSize: type.small, fontFamily: font.regular, marginTop: 16 },
  split: { flexDirection: 'row', height: 10, borderRadius: 6, overflow: 'hidden', marginTop: 16 },
  splitLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  splitKey: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  splitText: { fontSize: type.small, fontFamily: font.regular },
  splitValue: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  swatch: { width: 8, height: 8, borderRadius: 3 },

  glyph: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  glyphText: { fontSize: 10.5, fontFamily: font.bold },
  amt: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'], textAlign: 'right' },
  amtSub: { fontSize: type.tiny, fontFamily: font.medium, marginTop: 2 },
  chev: { fontSize: 15, fontFamily: font.regular, marginLeft: 2 },

  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderRadius: metric.radius,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  linkTitle: { fontSize: type.body, fontFamily: font.bold },
  linkMore: { fontSize: type.small, fontFamily: font.medium, marginLeft: 'auto' },

  insight: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'stretch',
    borderWidth: 1,
    borderRadius: 13,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  insightRule: { width: 3, borderRadius: 2 },
  insightText: { flex: 1, fontSize: type.small, fontFamily: font.regular, lineHeight: 18 },
  insightBold: { fontFamily: font.bold, fontVariant: ['tabular-nums'] },

  trendTop: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 16 },
  today: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase' },
  todayValue: { fontSize: type.figure, fontFamily: font.bold, letterSpacing: -0.5, marginTop: 2, fontVariant: ['tabular-nums'] },
  vs: { fontSize: type.tiny, fontFamily: font.regular, textAlign: 'right' },
  vsValue: { fontSize: type.title, fontFamily: font.bold, textAlign: 'right', marginTop: 2, fontVariant: ['tabular-nums'] },
  chart: { marginTop: 8, marginHorizontal: -4 },

  donut: { alignItems: 'center', marginVertical: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  legendName: { flex: 1, minWidth: 0, fontSize: type.small, fontFamily: font.medium },
  legendValue: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  legendPct: { fontSize: type.tiny, fontFamily: font.medium, width: 32, textAlign: 'right' },

  empty: { fontSize: type.body, fontFamily: font.regular, paddingVertical: 16 },
  note: { fontSize: type.small, fontFamily: font.regular, lineHeight: 18, marginBottom: 16 },

  seg: { flexDirection: 'row', borderWidth: 1, borderRadius: 999, overflow: 'hidden', marginTop: 16, marginBottom: 8 },
  segCell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  segText: { fontSize: type.small, fontFamily: font.bold },
  legend3: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 16 },
  legend3Item: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  legend3Dot: { width: 9, height: 9, borderRadius: 2 },
  legend3Text: { fontSize: type.tiny, fontFamily: font.regular },

  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 8 },
  kvKey: { fontSize: type.body, fontFamily: font.regular },
  kvValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },

  foot: { flexDirection: 'row', gap: 16, paddingHorizontal: metric.pad, paddingVertical: 16, borderTopWidth: 1 },
  footLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  footNext: { justifyContent: 'flex-end' },
  footTextNext: { alignItems: 'flex-end' },
  footArrow: { fontSize: 16, fontFamily: font.regular },
  footName: { fontSize: type.small, fontFamily: font.bold },
  footDir: { fontSize: type.tiny, fontFamily: font.regular, marginTop: 1 },
});
