/* Allfold — Insight.

   Six readings of the same money, one page at a time. The strip at the top names
   them — Summary, Assets, Spending, Cashflow, Outlook, Balance — and the pages
   sit in a horizontal pager: swipe sideways for the next, or tap a name to jump.
   One page fills the screen, so each reads on its own instead of stacking into a
   nine-screen scroll.

   Every page shares the same currency, wallet and period filters, so the six are
   six views of one question rather than six unrelated screens. The filters sit in
   one quiet bar above the pager; the compare control lives on Summary, the one
   page that shows a comparison.

   The rule the whole screen is built around: currencies are reported separately.
   Every block is per currency and nothing is ever added across them, because a
   total of pounds and naira is not a number, it is an estimate — and an estimate
   with no visible rate behind it. */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { font, metric, moneyInk, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { useReducedMotion } from '../ui/a11y';
import { Avatar, Card, Divider, Empty, Figure, Row, SectionHead } from '../ui/components';
import { Sparkline } from '../ui/charts';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Field, ListPicker, TextField, DateField } from '../ui/forms';
import { currencyInfo } from '../data/currencies';
import { Donut, Legend, TrendChart, type Part, type TrendStyle, TREND_STYLES } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { samplePoints } from '../logic/history';
import type { InsightListKind } from './InsightListScreen';
import {
  type Scope,
  balanceOf, categoryById, categoryName, compareRange, currenciesPresent, currencyTotals, customRange, daysUntil, monthlyTrend, monthsSpanned, netWorth, parseYmd,
  periodRange, previousSpan, plannedAmount, plannedCurrencies, plannedFor, plannedLater, plannedTotal, netWorthSeries, txInRange, totalsByCurrency,
  txCurrency, walletValue, ymd, COMPARE_MODES, CUSTOM_UNITS, CUSTOM_MAX, PERIODS, FORECAST_DAYS,
  type CompareMode, type CustomUnit, type PeriodName,
} from '../logic/finance';
import { conv, figure, signFmt, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { plannedNextDue, plannedOpen } from '../logic/planned';
import { prettyDay } from '../logic/budgetPause';
import { builtSlots } from '../logic/stripBand';
import type { CurrencyCode, PeriodRange } from '../types';
import { Text } from '../ui/Text';

/** How many categories the spending donut and its legend draw before the rest
    are folded into one "Other" slice. A donut past a handful of slices is
    unreadable, and a legend past a screen is unread. */
const TOP_CATEGORIES = 8;

/** The six pages, in the order the strip shows them. One word each, Title Case,
    so the strip reads as navigation rather than as six sentences. */
const PAGES = ['Summary', 'Assets', 'Spending', 'Cashflow', 'Outlook', 'Balance'] as const;
type PageName = (typeof PAGES)[number];

/** The strip's words. The names stay identifiers — the pager compares them — so
    only what is drawn goes through the catalogue. */
const COMPARE_KEYS = {
  'Previous period': 'c.previousPeriod',
  'Previous year': 'c.previousYear',
  'Past date': 'c.pastDate',
} as const;

const PERIOD_KEYS = {
  'This week': 'p.thisWeek',
  'Last week': 'p.lastWeek',
  'This month': 'p.thisMonth',
  'Last month': 'p.lastMonth',
  'Last 3 months': 'p.last3m',
  'Last 6 months': 'p.last6m',
  'Last 12 months': 'p.last12m',
  'This year': 'p.thisYear',
  'Last year': 'p.lastYear',
  'All time': 'p.allTime',
} as const;

/** The one-line note under each page's name: the question it answers. The
    mockup's wording, kept in one map so a page cannot be added without one. */
const PAGE_NOTES: Record<PageName, string> = {
  Summary: 'What did this month leave me with?',
  Assets: 'What have I got, and what is it made of?',
  Spending: 'Where did the money go?',
  Cashflow: 'What came in, what went out, and how it compares.',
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

/** How long after the last scroll event the pager is treated as settled. Longer
    than react-native-web's own 100ms end-of-scroll timer, so the jump back to
    Summary lands after the browser has stopped moving the row, not during it. */
const SETTLE_MS = 160;

/** How far apart the strip's titles sit, in px. One title's width of travel is
    one page of the pager, so a drag converts to pages by dividing by this. */

/** How long a tapped jump's scroll animation can still be running. Longer than
    the ~690ms a six-page tap takes to settle, so the guard never expires while
    its own animation is in flight. */
const TAP_FLIGHT_MS = 800;

export function InsightsScreen() {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const [period, setPeriod] = useState<PeriodName | 'Custom'>('This month');
  const [customCount, setCustomCount] = useState('4');
  const [customUnit, setCustomUnit] = useState<CustomUnit>('Week');
  const [compare, setCompare] = useState<CompareMode>('Previous period');
  const [pastDate, setPastDate] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [insightCurrency, setInsightCurrency] = useState<CurrencyCode | null>(null);
  const [trendStyle, setTrendStyle] = useState<TrendStyle>('Curve');

  const [page, setPage] = useState(0);
  // The slots a tap is animating between when one of them is a copy. Both ends
  // have to be built while the animation runs, or the row slides into (or out of)
  // an empty slot. `page` moves to the destination immediately — the chip and the
  // strip must show where the row is going — so the window jumps to the far end
  // of the ring and neither end is necessarily inside it any more.
  const [jumpSlot, setJumpSlot] = useState<number | null>(null);
  // The slot the row is leaving. It is still on screen for the whole flight, so
  // dropping it paints a blank page that slides away — measured on the Balance →
  // Summary wrap, where the window moved to slots 0..2 while the row sat on slot 6.
  const [fromSlot, setFromSlot] = useState<number | null>(null);
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The SLOT a tap is scrolling to, or null when the row is at rest. A slot, not
  // a page: a tap may land on a copy at either end, so the resting position is
  // the only thing that can tell `onScroll` the animation has arrived.
  const navSlot = useRef<number | null>(null);
  // When the guard was armed. A tap's animation always ends — but a finger on
  // the row cancels it, so the row never reaches `navSlot` and the guard would
  // stay armed for ever, freezing the chip (measured: chip stuck on Outlook
  // while the pager walked on to slots 2, 3, 4). So the guard expires.
  const navAt = useRef(0);

  // A named window carries its own baseline; a custom one has none, so its
  // baseline is the same number of days immediately before it.
  const range: PeriodRange = useMemo(
    () => {
      const custom = customRange(Number(customCount), customUnit, data.today);
      return period === 'Custom'
        ? { ...custom, prev: previousSpan(custom) }
        : periodRange(period, data.today);
    },
    [period, customCount, customUnit, data.today],
  );
  // What the "vs" line compares against, which the mode decides.
  const baseline = useMemo(() => compareRange(range, compare, pastDate), [range, compare, pastDate]);
  const pastDateValid = /^\d{4}-\d{2}-\d{2}$/.test(pastDate) && !Number.isNaN(parseYmd(pastDate).getTime());
  const isCustom = period === 'Custom';
  // Currencies the user keeps, not just the ones with transactions this period.
  // A currency added in Settings has no transactions yet, so reading only the
  // ledger data made a brand-new ledger invisible here — it never appeared and
  // there was no way to look at it.
  const present = useMemo(
    () => [...new Set([...currenciesPresent(data), ...app.activeCurrencies])],
    [data, app.activeCurrencies],
  );
  const cur = insightCurrency && present.includes(insightCurrency) ? insightCurrency : null;

  const perCurrency = useMemo(
    () => totalsByCurrency(data, range, scope).filter((c) => !cur || c.currency === cur),
    [data, range, scope, cur],
  );


  /* The chart follows the window, not a fixed six months. It used to read the
     period *name* and default to 6, so "This week", "This month" and "This year"
     all drew the same six months — the chips looked dead. Monthly bars are the
     only granularity the trend has, so a short window draws the months it
     touches (two at least, because a line needs two points) and a long one is
     capped at two years. */
  const monthCount = Math.max(2, Math.min(24, monthsSpanned(range.start, range.end)));
  // The trend needs a currency to draw. Prefer the user's own: the insight
  // currency, then the busiest ledger, then the first they keep, then their
  // primary — never a hardcoded GBP, which would label a USD install as GBP.
  const trendCur = cur ?? perCurrency[0]?.currency ?? present[0] ?? app.primaryCurrency;
  const trend = useMemo(
    () => monthlyTrend(data, trendCur, monthCount, scope),
    [data, trendCur, monthCount, scope],
  );
  /* The same number of months immediately before the window, so the Curve style
     has something to be compared with. One `today` shifted back is the whole
     difference, which keeps the comparison the same length as the window and
     honest about what it is: the months before, not a projection. */
  const trendCompare = useMemo(() => {
    const before = new Date(data.today.getFullYear(), data.today.getMonth() - monthCount, 1);
    return monthlyTrend(data, trendCur, monthCount, scope, before);
  }, [data, trendCur, monthCount, scope]);

  /* The same months a year earlier — the third line the mockup draws. One
     `today` shifted back a year is the whole difference, so the two comparison
     lines are the same length as the window they sit against. */
  const trendLastYear = useMemo(() => {
    const before = new Date(data.today.getFullYear() - 1, data.today.getMonth(), 1);
    return monthlyTrend(data, trendCur, monthCount, scope, before);
  }, [data, trendCur, monthCount, scope]);

  /** Where a page's "All N" link points: the same window, currency and scope,
      carried in the route because a pushed screen cannot read this tab's state. */
  const listId = useCallback(
    (kind: InsightListKind, currency: CurrencyCode | null) =>
      `${kind}|${currency ?? ''}|${range.start}|${range.end}|${scope}`,
    [range.start, range.end, scope],
  );

  const txList = useMemo(
    () =>
      txInRange(data, range, cur, scope)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 40),
    [data, range, cur, scope],
  );

  /* `data.today`, not the helper's default: the default is the seed's demo day,
     so the "next 30 days" window sat two months in the past while the day counts
     beside it read from the real today — every row said "in -27 days". */
  const forecast = useMemo(() => plannedFor(data, cur, data.today), [data, cur]);
  const later = useMemo(() => plannedLater(data, cur, data.today), [data, cur]);
  // The forecast is reported one currency at a time. When the filter is "All
  // currencies" a single combined total would add pounds to naira and then label
  // the sum with one sign — a converted estimate presented as a balance, which is
  // the one thing this app exists not to do. So each currency gets its own block,
  // with its own balance and its own total, in its own currency.
  const forecastCurrencies = useMemo(() => plannedCurrencies(data, forecast), [data, forecast]);

  // The balances page lists every ledger the user keeps, in its own currency.
  const balanceCurrencies = useMemo(() => (cur ? [cur] : present), [cur, present]);

  // The pager is circular, so the row carries a copy of the far page at each end:
  //
  //   [Balance] Summary Assets Spending Cashflow Outlook Balance [Summary]
  //      0         1       2      3        4        5       6        7
  //
  // A swipe off either end would otherwise have nowhere to go — the row is at its
  // limit, the browser clamps the gesture and emits no scroll event at all, so
  // there is nothing to react to. The copies give each end somewhere to land, and
  // once the pager settles on a copy the real page is shown without animation, so
  // the row is never left parked on one. The six real pages start at `FIRST`, so
  // page `p` rests at slot `p + FIRST`.
  const slots = [PAGES[PAGES.length - 1], ...PAGES, PAGES[0]] as const;
  const FIRST = 1;
  const LAST_SLOT = slots.length - 1;

  // The page the pager is at, as a float, for a tap to measure the shorter way
  // round the ring. The menubar needs nothing from the scroll: its active chip is
  // `page`, React state, so the two can never disagree.
  const fracRef = useRef(FIRST);

  // A finger taking the row cancels the tap's animation: the row will stop
  // wherever the finger leaves it, so it will never reach `navSlot` and the
  // guard would stay armed. Measured before this: the chip froze on the tapped
  // page and ignored every later swipe until the guard's own expiry. This is the
  // event that says the row is no longer the tap's to move.
  const cancelJump = () => {
    if (navSlot.current === null) return;
    navSlot.current = null;
    navAt.current = 0;
    setJumpSlot(null);
    setFromSlot(null);
  };

  const goTo = (i: number, animate = true) => {
    // `page` is set here so the target slot is built before the row slides into
    // it, and `navSlot` tells `onScroll` to leave it alone: the scroll events
    // that follow are this tap's own animation, and they round to the page being
    // LEFT for the first half of the travel. Without the guard those events
    // re-committed the old page and the built window flipped back and forth,
    // which cost three page rebuilds per tap.
    setPage(i);
    // A tap takes the shorter way round the ring. Each page is reachable at its
    // own slot and at its two copies, and scrolling to the page's own slot made
    // a one-step-back tap travel five steps forward: from Summary to Balance is
    // one step anticlockwise, but its own slot is five slots clockwise. Picking
    // the nearest candidate turns that into a single step, landing on the copy.
    const from = fracRef.current;
    const direct = i + FIRST;
    let best = direct;
    for (const c of [direct, direct + PAGES.length, direct - PAGES.length]) {
      if (c < 0 || c > LAST_SLOT) continue;
      if (Math.abs(c - from) < Math.abs(best - from)) best = c;
    }
    fracRef.current = best;
    navSlot.current = best;
    if (best !== direct) setJumpSlot(best);
    // The row is still visibly on this slot for the whole flight. `setPage` has
    // already moved the build window to the destination's end of the ring, so
    // without pinning it here the page under the finger unmounts and slides away
    // blank — the "chunky" wrap.
    setFromSlot(Math.round(from));
    // Already resting on that slot: no scroll events follow, so nothing would
    // ever clear the guard.
    if (Math.round(from) === best) {
      navSlot.current = null;
      setFromSlot(null);
      return;
    }
    navAt.current = Date.now();
    pager.current?.scrollTo({ x: best * width, animated: animate && !reduced });
  };

  // The active page follows the swipe. `onScroll` rather than `onMomentumScrollEnd`
  // because a browser has no momentum phase — the end event never fires on web, so
  // the strip would keep pointing at the page the user left.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const f = e.nativeEvent.contentOffset.x / width;
    fracRef.current = f;
    const i = Math.round(f);
    if (i === 0 || i === LAST_SLOT) {
      // A swipe ran off one end onto its copy. The swap back to the real page
      // waits for the scroll to *settle*: jumping while the browser's fling is
      // still animating just gets overridden by the rest of the fling, which
      // carried the row on to another page instead. Every scroll event re-arms
      // the timer, so it fires only once the movement has stopped
      // (react-native-web emits a final event at rest, ~100ms later).
      const wrapTo = i === 0 ? PAGES.length - 1 : 0;
      // The copy IS that page, so commit it now: the chip and the page body are
      // already showing it, and waiting for the timer left the chip on the page
      // just left for the length of the delay.
      setPage(wrapTo);
      // `page` has moved to the far end of the ring, so the build window is now
      // round the real page and this copy falls outside it — but the copy is what
      // the user is looking at. Without this the slot unmounted under the finger
      // and the screen went to bare background until the row jumped to the real
      // page on settle (measured 35 frames, ~580ms of black on Summary->Balance).
      setJumpSlot(i);
      // And the slot the finger came *from* is still half on screen. A swipe
      // reaches here without `goTo`, so it never recorded a departing slot: the
      // window swung to the real page and the neighbour being dragged away
      // unmounted, leaving a blank half sliding out (measured 35 frames of blank
      // on a real touch swipe, while the tap path was already fixed).
      setFromSlot(i === LAST_SLOT ? i - 1 : i + 1);
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => {
        settle.current = null;
        // Only the row jumps, and only once it has stopped: the copy and the
        // real page are identical, so the jump cannot be seen. Doing it mid-fling
        // got overridden by the rest of the fling.
        pager.current?.scrollTo({ x: (wrapTo + FIRST) * width, animated: false });
        navSlot.current = null;
        fracRef.current = wrapTo + FIRST;
        setJumpSlot(null);
        setFromSlot(null);
      }, SETTLE_MS);
      return;
    }
    if (settle.current) {
      clearTimeout(settle.current);
      settle.current = null;
    }
    const p = i - FIRST;
    if (navSlot.current !== null) {
      // A tap is still animating. Its own `setPage` already picked the page, so
      // the scroll must not overwrite it with the page it is passing through.
      // Clear the guard once the row reaches the target slot — or once the tap's
      // animation can no longer be running, because a finger landing on the row
      // during the flight cancels it and the row never arrives. Without the
      // expiry the guard stayed armed for ever and every later swipe was
      // ignored: the chip froze while the pages kept moving.
      if (i === navSlot.current) {
        navSlot.current = null;
        navAt.current = 0;
        setFromSlot(null);
      } else if (Date.now() - navAt.current > TAP_FLIGHT_MS) {
        // The tap was interrupted, so its copy is no longer needed.
        navSlot.current = null;
        navAt.current = 0;
        setJumpSlot(null);
        setFromSlot(null);
      } else {
        return;
      }
    }
    if (p !== page && p >= 0 && p < PAGES.length) setPage(p);
  };

  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
  }, []);

  // The row opens on the first real page, not on the leading copy, and returns
  // there after a rotation changes the page width. `contentOffset` would be the
  // obvious way to start the row off-centre, but react-native-web drops it, so
  // the position is set once the width is known. It is a layout effect, so the
  // row is placed before the first paint rather than flashing the copy.
  useLayoutEffect(() => {
    if (!width) return;
    pager.current?.scrollTo({ x: (page + FIRST) * width, animated: false });
    // Only a width change needs re-placing; a page change is the scroll's own job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setWidth(w);
    setHeight(h);
  };

  /** One page's body, by name. Shared by the six pages and by the trailing copy
      of Summary that makes the wrap work, so the copy cannot drift from the
      page it copies. */
  // `goTo` takes a PAGE index (it adds FIRST itself), not a slot, so the foot
  // names its neighbours in PAGES and wraps them there. Passing a slot index
  // looked right on Summary (slot 1 + 1 = 2 = Spending) and skipped Assets.
  const pageIndex = (n: PageName) => PAGES.indexOf(n);
  const pageBody = (name: PageName) => (
    <PageShell
      prev={PAGES[(pageIndex(name) - 1 + PAGES.length) % PAGES.length]}
      next={PAGES[(pageIndex(name) + 1) % PAGES.length]}
      onPrev={() => goTo((pageIndex(name) - 1 + PAGES.length) % PAGES.length)}
      onNext={() => goTo((pageIndex(name) + 1) % PAGES.length)}
    >
      {name === 'Summary' ? (
        <SummaryPage
          perCurrency={perCurrency}
          rangeLabel={range.label}
          displayCurrency={app.displayCurrency}
          onAllCurrencies={() => goTo(PAGES.indexOf('Balance'))}
        />
      ) : null}
      {name === 'Assets' ? (
        <AssetsPage
          displayCurrency={app.displayCurrency}
          rangeLabel={range.label}
          range={range}
          listId={listId}
        />
      ) : null}
      {name === 'Spending' ? <SpendingPage perCurrency={perCurrency} scope={scope} range={range} /> : null}
      {name === 'Cashflow' ? (
        <CashflowPage
          trend={trend}
          trendCur={trendCur}
          trendStyle={trendStyle}
          setTrendStyle={setTrendStyle}
          trendCompare={trendCompare}
          trendLastYear={trendLastYear}
          txList={txList}
          compare={compare}
          setCompare={setCompare}
          pastDate={pastDate}
          setPastDate={setPastDate}
          pastDateValid={pastDateValid}
          today={ymd(data.today)}
          baseline={baseline}
          listId={listId}
        />
      ) : null}
      {name === 'Outlook' ? (
        <OutlookPage
          forecast={forecast}
          forecastCurrencies={forecastCurrencies}
          later={later}
          cur={cur}
          listId={listId}
        />
      ) : null}
      {name === 'Balance' ? <BalancePage currencies={balanceCurrencies} listId={listId} /> : null}
    </PageShell>
  );

  // Both ends of an in-flight move, pinned until it settles. `fromSlot` is what
  // the user is looking at; `jumpSlot` is the copy being travelled to.
  const pinned = [fromSlot, jumpSlot].filter((v): v is number => v !== null);
  // While the row is in flight the window follows the slot it is actually on,
  // not the page it is heading to. `page` moves to the destination the instant a
  // tap starts (the strip and chip must show where it is going), so anchoring on
  // it mounted three heavy page bodies at the far end of the ring in one commit —
  // measured 55-107ms of blocking, which froze the first frames of the slide and
  // then made the motion lurch (0, 2, 10, 22px then 49, 81px). Anchored on the
  // departing slot, everything the flight needs is already mounted: at rest the
  // window is [from-1, from, from+1], and a wrap's destination copy is one of
  // those neighbours, so the slide costs no mounts at all. The window moves to
  // the destination when the row settles and jumps — where the two slots show the
  // same page, so that mount cannot be seen.
  const windowActive = fromSlot === null ? page : Math.max(0, fromSlot - FIRST);
  const builtSet = new Set(builtSlots(slots.length, windowActive, FIRST, pinned));

  return (
    <View style={[s.screen, { backgroundColor: p.bg }]}>
      <View style={s.phead}>
        <Text style={[s.pname, { color: p.text }]}>{t(PAGE_KEYS[PAGES[page]])}</Text>
        <Text style={[s.pcount, { color: p.text3 }]}>
          {`${page + 1} / ${PAGES.length}`}
        </Text>
      </View>

      <Text style={[s.pageNote, { color: p.text2 }]} accessibilityLiveRegion="polite">
        {PAGE_NOTES[PAGES[page]]}
      </Text>

      {/* The pips are the whole map: six bars, the one you are on filled, and a
          tap lands on any of them. A strip of names is the same information with
          six words to read and a scroll to fight. */}
      <View style={s.pips}>
        {PAGES.map((name, i) => (
          <Pressable
            key={name}
            onPress={() => goTo(i)}
            accessibilityRole="button"
            accessibilityLabel={t(PAGE_KEYS[name])}
            accessibilityState={{ selected: i === page }}
            style={s.pipHit}
          >
            <View style={[s.pip, { backgroundColor: i === page ? p.accent : p.separator }]} />
          </Pressable>
        ))}
      </View>

      <View style={s.filters}>
        <View style={s.filterRow}>
          <View style={s.filterCell}>
            <ListPicker
              options={[
                { value: '', label: t('in.allCurrencies'), lead: '🌐' },
                ...present.map((c) => ({ value: c, label: c, lead: currencyInfo(c)?.flag ?? '¤' })),
              ]}
              value={cur ?? ''}
              onChange={(v) => setInsightCurrency(v ? (v as CurrencyCode) : null)}
              placeholder={t('in.allCurrencies')}
              searchPlaceholder="Search currencies"
              accessibilityLabel={t('a.insightCurrency')}
            />
          </View>
          <View style={s.filterCell}>
            <ListPicker
              options={[
                ...PERIODS.map((pn) => ({ value: pn, label: t(PERIOD_KEYS[pn]) })),
                { value: 'Custom', label: t('p.custom') },
              ]}
              value={period}
              onChange={(v) => setPeriod(v as PeriodName | 'Custom')}
              placeholder={t('in.thisMonth')}
              accessibilityLabel={t('a.period')}
            />
          </View>
        </View>

        {data.wallets.length > 1 ? (
          <View style={s.filterRow}>
            <View style={s.filterCell}>
              <ListPicker
                options={[
                  { value: 'all', label: t('in.allWallets'), lead: '🌐' },
                  ...data.wallets.map((w) => ({ value: `w:${w.id}`, label: w.name, lead: w.emoji })),
                ]}
                value={scope}
                onChange={(v) => setScope(v as Scope)}
                placeholder={t('in.allWallets')}
                searchPlaceholder="Search wallets"
                accessibilityLabel={t('a.whichWallet')}
              />
            </View>
          </View>
        ) : null}

        {isCustom ? (
          <View style={s.filterRow}>
            <View style={s.customCount}>
              <TextField
                value={customCount}
                onChangeText={(v) => setCustomCount(v.replace(/[^0-9]/g, '').slice(0, 3))}
                keyboardType="number-pad"
                placeholder="4"
              />
            </View>
            <View style={s.filterCell}>
              <ListPicker
                options={CUSTOM_UNITS.map((u) => ({
                  value: u,
                  label: t(
                    u === 'Day' ? 'in.customDays' : u === 'Week' ? 'in.customWeeks' : u === 'Month' ? 'in.customMonths' : 'in.customYears',
                  ),
                }))}
                value={customUnit}
                onChange={(v) => setCustomUnit(v as CustomUnit)}
                placeholder={t('in.weeks')}
                accessibilityLabel={t('a.customUnit')}
              />
            </View>
          </View>
        ) : null}
        {isCustom ? (
          <Text style={[s.filterNote, { color: p.text3 }]}>
            {range.label} — {range.start} to {range.end}. Up to {CUSTOM_MAX} days, weeks, months or years.
          </Text>
        ) : null}
      </View>

      <View style={s.pagerWrap} onLayout={onLayout}>
        {width > 0 && height > 0 ? (
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            keyboardShouldPersistTaps="handled"
            snapToInterval={width}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            onScrollBeginDrag={cancelJump}
            scrollEventThrottle={16}
          >
            {slots.map((name, i) => {
              // Only the active page, its immediate neighbours, and any slot a
              // move is currently using are built. A horizontal pager maps every
              // page into the row, so without this the Outlook page's forecast
              // list was constructed on the first paint while the user was still
              // looking at Summary — paying a multi-second freeze before any
              // swipe. The slot is still rendered at full width so the paging
              // geometry is unchanged; only the body is held back.
              //
              // The pinned slots matter as much as the window. `page` moves to the
              // destination the moment a tap starts, which swings the window to
              // the far end of the ring; the row is still visibly on the slot it
              // is leaving and heading for the copy, so both are pinned until it
              // settles. Dropping them painted a blank page that slid away, which
              // is the chunky Balance → Summary wrap.
              const built = builtSet.has(i);
              return (
                <View key={`${name}-${i}`} style={{ width, height }}>
                  {built ? pageBody(name) : null}
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

/** One page: a vertical scroller that can be pulled to refresh, inside the
    horizontal pager. The pull re-pulls rates and quotes, as it does on every
    other scrollable screen. */
/** The way to the rest of a list: three rows on the page, then one row that
    opens where the whole list lives. A page that simply stopped at three would
    hide records with no way through. */
function LinkCard({ title, more, onPress }: { title: string; more?: number; onPress: () => void }) {
  const { palette: p } = useTheme();
  return (
    <Card>
      <Row
        last
        title={title}
        onPress={onPress}
        right={
          <Text style={[s.linkRight, { color: p.text3 }]}>
            {more && more > 0 ? `${more} more ›` : '›'}
          </Text>
        }
      />
    </Card>
  );
}

/** One named line in a chart's key: a swatch and its name, never a colour alone. */
function LegendKey({ color, label }: { color: string; label: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.legendKey}>
      <View style={[s.legendSwatch, { backgroundColor: color }]} />
      <Text style={[s.legendLabel, { color: p.text2 }]}>{label}</Text>
    </View>
  );
}

/** The sentence at the foot of a card, marked by the accent rule: one reading
    the figures above cannot state on their own. */
function InsightNote({ children }: { children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.noteBlock, { borderLeftColor: p.accent }]}>
      <Text style={[s.noteBlockText, { color: p.text2 }]}>{children}</Text>
    </View>
  );
}

/** The foot of every page: the page before and the page after, so moving
    through the six is a tap rather than a swipe. Pinned under the scroller, so
    it says what is next wherever the page happens to be scrolled to. */
function PageFoot({ prev, next, onPrev, onNext }: {
  prev: PageName;
  next: PageName;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { palette: p } = useTheme();
  const cell = (name: PageName, hint: string, onPress: () => void, right: boolean) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${hint}`}
      style={[s.footCard, { backgroundColor: p.surface2, borderColor: p.border }, right && s.footCardRight]}
    >
      {!right ? <Text style={[s.footChev, { color: p.text3 }]}>‹</Text> : null}
      <View style={right ? s.footTextRight : s.footText}>
        <Text style={[s.footName, { color: p.text }]} numberOfLines={1}>{name}</Text>
        <Text style={[s.footHint, { color: p.text3 }]}>{hint}</Text>
      </View>
      {right ? <Text style={[s.footChev, { color: p.text3 }]}>›</Text> : null}
    </Pressable>
  );
  return (
    <View style={s.foot}>
      {cell(prev, 'previous page', onPrev, false)}
      {cell(next, 'next page', onNext, true)}
    </View>
  );
}

function PageShell({ prev, next, onPrev, onNext, children }: {
  prev: PageName;
  next: PageName;
  onPrev: () => void;
  onNext: () => void;
  children: React.ReactNode;
}) {
  const app = useApp();
  return (
    <View style={s.pageCol}>
      <PullToRefresh onRefresh={app.refreshAll} style={s.page} contentContainerStyle={s.content}>
        {children}
      </PullToRefresh>
      <PageFoot prev={prev} next={next} onPrev={onPrev} onNext={onNext} />
    </View>
  );
}

/** Summary — income, expense and net for the window, per currency, each against
    the chosen baseline. The compare control lives here because this is the one
    page that compares. */
/** Summary — what the period left, as one figure and one bar, then the
    currencies that moved. The bar is the split the figure hides: money in on the
    left, money out on the right. */
const SummaryPage = React.memo(function SummaryPage({
  perCurrency,
  rangeLabel,
  displayCurrency,
  onAllCurrencies,
}: {
  perCurrency: ReturnType<typeof totalsByCurrency>;
  rangeLabel: string;
  displayCurrency: CurrencyCode;
  onAllCurrencies: () => void;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const nav = useNav();
  if (perCurrency.length === 0) {
    return (
      <Card>
        <Text style={[s.note, { color: p.text2 }]}>{t('in.noTx')}</Text>
      </Card>
    );
  }
  // One figure cannot be a sum of currencies, so the hero is the display
  // currency's month. The rows beneath carry the rest, each in its own.
  const hero = perCurrency.find((c) => c.currency === displayCurrency) ?? perCurrency[0];
  const flow = hero.income + hero.expense;
  const inPct = flow > 0 ? (hero.income / flow) * 100 : 0;
  const shown = perCurrency.slice(0, 3);
  return (
    <>
      <Card>
        <Text style={[s.heroLabel, { color: p.text3 }]}>{`Net ${rangeLabel.toLowerCase()}`}</Text>
        <Figure text={figure(hero.net, hero.currency, HERO_ROOM)} style={[s.heroValue, { color: p.text }]} />
        <Text style={[s.heroSub, { color: p.text2 }]}>
          {`In ${figure(hero.income, hero.currency, ROW_ROOM)} · out ${figure(hero.expense, hero.currency, ROW_ROOM)}`}
        </Text>
        <View style={s.splitBar}>
          <View style={[s.splitSeg, { width: `${inPct}%`, backgroundColor: p.pos }]} />
          <View style={[s.splitSeg, { width: `${100 - inPct}%`, backgroundColor: p.neg }]} />
        </View>
        <View style={s.splitLabels}>
          <View style={s.splitKey}>
            <View style={[s.splitSwatch, { backgroundColor: p.pos }]} />
            <Text style={[s.splitText, { color: p.text2 }]}>{`in ${figure(hero.income, hero.currency, ROW_ROOM)}`}</Text>
          </View>
          <View style={s.splitKey}>
            <View style={[s.splitSwatch, { backgroundColor: p.neg }]} />
            <Text style={[s.splitText, { color: p.text2 }]}>{`out ${figure(hero.expense, hero.currency, ROW_ROOM)}`}</Text>
          </View>
        </View>
      </Card>

      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>By currency</Text>
          <Text style={[s.cardMeta, { color: p.text3 }]}>{rangeLabel}</Text>
        </View>
        <Text style={[s.cardQ, { color: p.text2 }]}>Which currency moved, and by how much?</Text>
        {shown.map((c, i) => (
          <Row
            key={c.currency}
            last={i === shown.length - 1}
            onPress={() => nav.push({ name: 'currency', id: c.currency })}
            avatar={<Avatar label={currencyInfo(c.currency)?.flag ?? c.currency.slice(0, 2)} />}
            title={c.currency}
            subtitle={`in ${figure(c.income, c.currency, 7)} · out ${figure(c.expense, c.currency, 7)}`}
            amount={
              <Figure
                text={signFmt(c.net, c.currency)}
                style={{ fontFamily: font.bold, fontSize: type.body, color: c.net < 0 ? p.neg : p.pos, fontVariant: ['tabular-nums'] }}
              />
            }
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
          />
        ))}
      </Card>

      {perCurrency.length > shown.length ? (
        <LinkCard
          title={`All ${perCurrency.length} currencies`}
          more={perCurrency.length - shown.length}
          onPress={onAllCurrencies}
        />
      ) : null}

      <InsightNote>
        {hero.income > 0
          ? `You kept ${Math.round((hero.net / hero.income) * 100)}% of what came in.`
          : `Nothing came in to ${hero.currency} this period.`}
      </InsightNote>
    </>
  );
});

/** Assets — what the money is worth: the combined figure, then each wallet in
    its own currency. The combined total is the display currency's converted
    estimate; the wallet rows are exact. */
const AssetsPage = React.memo(function AssetsPage({
  displayCurrency,
  rangeLabel,
  range,
  listId,
}: {
  displayCurrency: CurrencyCode;
  rangeLabel: string;
  range: PeriodRange;
  listId: (kind: InsightListKind, currency: CurrencyCode | null) => string;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const { data } = useApp();
  const nav = useNav();
  // Converted before it is sorted: a naira wallet is not "bigger" than a
  // sterling one, and ordering on the nominal figure put 1,850,000 NGN first.
  const worth = (w: (typeof data.wallets)[number]) =>
    conv(walletValue(data, w), w.currency, displayCurrency, data.rates.gbpPerUnit);
  const wallets = data.wallets.slice().sort((a, b) => worth(b) - worth(a));
  const total = netWorth(data);
  const shown = wallets.slice(0, 3);
  // The one reading the wallets cannot state: how much of the figure is not
  // cash. An investment wallet's balance is its uninvested cash, so the
  // difference between what the accounts hold and what they are worth is the
  // portfolio.
  const cash = data.accounts.reduce((n, a) => n + conv(a.balance, a.currency, displayCurrency, data.rates.gbpPerUnit), 0);
  // The line the figure came along: cash rebuilt from the ledger, the portfolio
  // marked at its trades. Two points is the least a chart can draw.
  //
  // "All time" starts in 2000, so the series is trimmed to the first thing the
  // ledger actually records — a flat line at zero for two decades before the
  // first entry says nothing — and sampled to 60 points, because one per month
  // for 26 years is a 23,000-character path for a phone-width chart.
  const series = useMemo(() => {
    const firstDay = data.transactions.reduce((m, tx) => (tx.date < m ? tx.date : m), range.end);
    const from = range.start < firstDay ? firstDay : range.start;
    return samplePoints(netWorthSeries(data, from, range.end), 60);
  }, [data, range.start, range.end]);
  const first = series[0]?.value ?? 0;
  const last = series[series.length - 1]?.value ?? 0;
  const changePct = first > 0 ? ((last - first) / first) * 100 : 0;
  const investedShare = total > 0 ? Math.round((Math.max(0, total - cash) / total) * 100) : 0;
  return (
    <>
      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>{t('in.netWorth')}</Text>
          <Text style={[s.cardMeta, { color: p.text3 }]}>{rangeLabel}</Text>
        </View>
        <Text style={[s.cardQ, { color: p.text2 }]}>Am I worth more than before?</Text>
        <Text style={[s.note, { color: p.text3 }]}>
          Every account, converted into {displayCurrency} — an estimate.
        </Text>
        <View style={s.trendHead}>
          <View>
            <Text style={[s.heroLabel, { color: p.text3 }]}>Today</Text>
            <Figure text={figure(total, displayCurrency, HERO_ROOM)} style={[s.heroValue, { color: p.text }]} />
          </View>
          {series.length > 1 ? (
            <View style={s.trendVs}>
              <Text style={[s.trendVsLabel, { color: p.text2 }]}>vs past period</Text>
              <Text style={[s.trendVsValue, { color: changePct < 0 ? p.neg : p.pos }]}>
                {`${changePct < 0 ? '−' : '+'}${Math.abs(Math.round(changePct))}%`}
              </Text>
            </View>
          ) : null}
        </View>
        {series.length > 1 ? (
          <View style={s.trendChart}>
            <Sparkline points={series.map((pt) => pt.value)} height={150} color={p.accent} />
          </View>
        ) : null}
      </Card>

      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>By wallet</Text>
          <Text style={[s.cardMeta, { color: p.text3 }]}>{`${wallets.length} ${wallets.length === 1 ? 'wallet' : 'wallets'}`}</Text>
        </View>
        <Text style={[s.cardQ, { color: p.text2 }]}>Where is the money held?</Text>
        {wallets.length === 0 ? (
          <Text style={[s.note, { color: p.text2 }]}>{t('in.noWallets')}</Text>
        ) : (
          shown.map((w, i) => (
            <Row
              key={w.id}
              last={i === shown.length - 1}
              avatar={<Text style={s.walletGlyph}>{w.emoji}</Text>}
              title={w.name}
              subtitle={`${w.currency}${w.investment ? ' · investments' : ''}`}
              amount={
                <Figure
                  text={figure(walletValue(data, w), w.currency, ROW_ROOM)}
                  style={{ fontFamily: font.bold, fontSize: type.body, color: p.text, fontVariant: ['tabular-nums'] }}
                />
              }
            />
          ))
        )}
      </Card>
      {wallets.length > shown.length ? (
        <LinkCard
          title={`All ${wallets.length} wallets`}
          more={wallets.length - shown.length}
          onPress={() => nav.push({ name: 'insightList', id: listId('wallets', null) })}
        />
      ) : null}
      {total > 0 ? (
        <InsightNote>{`${investedShare}% of your worth is invested.`}</InsightNote>
      ) : null}
    </>
  );
});

/** Spending — what the money went on, as one donut per currency. The donut is
    the page's single moment; everything around it stays quiet. */
const SpendingPage = React.memo(function SpendingPage({
  perCurrency,
  scope,
  range,
}: {
  perCurrency: ReturnType<typeof totalsByCurrency>;
  scope: Scope;
  range: PeriodRange;
}) {
  const { palette: p } = useTheme();
  const { data } = useApp();
  const t = useT();
  const nav = useNav();
  if (perCurrency.length === 0) {
    return (
      <Card>
        <Text style={[s.note, { color: p.text2 }]}>{t('in.nothingSpent')}</Text>
      </Card>
    );
  }
  return (
    <>
      {perCurrency.map((c) => {
        const spend: Record<string, number> = {};
        txInRange(data, range, c.currency, scope)
          .filter((t) => t.amount < 0)
          .forEach((t) => {
            spend[t.cat] = (spend[t.cat] ?? 0) + Math.abs(t.amount);
          });
        // A ledger an import has filled can hold hundreds of categories, and a
        // donut cannot show them — nor a legend list them. The spend is ranked
        // and only the largest few are drawn; everything past them is summed
        // into one "Other" slice, so the ring still adds up to the whole while
        // the number of rows stays fixed. The rest is a view fold, never a data
        // one: every category is still counted in the total.
        const rankedRows = Object.entries(spend).sort((a, b) => b[1] - a[1]);
        const ranked: Part[] = rankedRows.map(([id, v]) => {
          const cat = categoryById(data, id);
          return { name: categoryName(data, id), value: v, color: cat.color };
        });
        const rest = ranked.slice(TOP_CATEGORIES);
        const parts: Part[] =
          rest.length > 0
            ? [
                ...ranked.slice(0, TOP_CATEGORIES),
                { name: `Other (${rest.length})`, value: rest.reduce((sum, x) => sum + x.value, 0), color: p.text3 },
              ]
            : ranked;
        const totalSpend = parts.reduce((sum, x) => sum + x.value, 0);
        if (parts.length === 0) {
          return (
            <Card key={c.currency}>
              <Text style={[s.note, { color: p.text2 }]}>Nothing spent in {c.currency} this period.</Text>
            </Card>
          );
        }
        // The rows are the way in: a slice you can see but not open is a dead
        // end, so the legend and the "All categories" row both push the list of
        // every category in the window and the payments behind it.
        const openAll = () => nav.push({
          name: 'spendDetail',
          id: `${c.currency}|${range.start}|${range.end}`,
        });
        const top = ranked[0];
        const topShare = top && totalSpend > 0 ? Math.round((top.value / totalSpend) * 100) : 0;
        // The sentence under the card is a comparison, not a restatement: the
        // same category last period, so "up" is a fact the ledger holds. A
        // custom window has no named predecessor, so it simply says nothing.
        const topId = rankedRows[0]?.[0];
        const prevTop = range.prev && topId
          ? txInRange(data, range.prev, c.currency, scope)
              .filter((x) => x.amount < 0 && x.cat === topId)
              .reduce((n, x) => n + Math.abs(x.amount), 0)
          : undefined;
        const delta = top && prevTop !== undefined && prevTop > 0 ? top.value - prevTop : undefined;
        const categories = `All ${ranked.length} ${ranked.length === 1 ? 'category' : 'categories'}`;
        return (
          <React.Fragment key={c.currency}>
            <Card>
              <View style={s.cardHead}>
                <Text style={[s.cardTitle, { color: p.text }]}>{t('in.byCategory')}</Text>
                <Text style={[s.cardMeta, { color: p.text3 }]}>{c.currency}</Text>
              </View>
              <Text style={[s.cardQ, { color: p.text2 }]}>What took the most?</Text>
              <View style={s.donutWrap}>
                <Donut parts={parts} centerValue={figure(totalSpend, c.currency, HERO_ROOM)} centerLabel="spent" />
              </View>
              <Legend
                parts={parts}
                stacked
                onPress={() => openAll()}
                formatValue={(x) => figure(x.value, c.currency, ROW_ROOM)}
                chevron
              />
            </Card>
            {delta !== undefined && top ? (
              <Text style={[s.below, { color: p.text2 }]}>
                {`${top.name} is ${figure(Math.abs(delta), c.currency, ROW_ROOM)} ${
                  delta >= 0 ? 'more' : 'less'
                } than ${range.prev?.label ?? 'the period before'}.`}
              </Text>
            ) : null}
            <Card>
              <Row
                last
                title={categories}
                onPress={openAll}
                right={
                  <Text style={[s.linkRight, { color: p.text3 }]}>
                    {ranked.length > TOP_CATEGORIES ? `${ranked.length - TOP_CATEGORIES} more ›` : '›'}
                  </Text>
                }
              />
            </Card>
            {top ? (
              <View style={[s.noteBlock, { borderLeftColor: p.accent }]}>
                <Text style={[s.noteBlockText, { color: p.text2 }]}>
                  {`${top.name} alone is ${topShare}% of the month.`}
                </Text>
              </View>
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
});

/** Cashflow — money in and out over time, then the transactions behind it. The
    chart answers "what is the shape", the list answers "what made it". */
/** Cashflow — what came in, what went out, and how the period compares. The
    comparison mode lives here because this is the page it changes: Summary states
    the month, Cashflow measures it against another. */
const CashflowPage = React.memo(function CashflowPage({
  trend,
  trendCompare,
  trendLastYear,
  trendCur,
  trendStyle,
  setTrendStyle,
  txList,
  compare,
  setCompare,
  pastDate,
  setPastDate,
  pastDateValid,
  today,
  baseline,
  listId,
}: {
  trend: ReturnType<typeof monthlyTrend>;
  trendCompare: ReturnType<typeof monthlyTrend>;
  trendLastYear: ReturnType<typeof monthlyTrend>;
  trendCur: CurrencyCode;
  trendStyle: TrendStyle;
  setTrendStyle: (v: TrendStyle) => void;
  txList: ReturnType<typeof txInRange>;
  compare: CompareMode;
  setCompare: (c: CompareMode) => void;
  pastDate: string;
  setPastDate: (v: string) => void;
  pastDateValid: boolean;
  today: string;
  baseline: ReturnType<typeof compareRange>;
  listId: (kind: InsightListKind, currency: CurrencyCode | null) => string;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const nav = useNav();
  const { data } = useApp();
  const net = trend.reduce((n, m) => n + m.income - m.expense, 0);
  return (
    <>
      <Card>
        <View style={s.cardHead}>
          <Text style={[s.cardTitle, { color: p.text }]}>Period to period comparison</Text>
          <Text style={[s.cardMeta, { color: p.text3 }]}>{trendCur}</Text>
        </View>
        <Text style={[s.cardQ, { color: p.text2 }]}>
          How am I doing against the period before?
        </Text>
        <Text style={[s.heroLabel, { color: p.text3, marginTop: 8 }]}>Today</Text>
        <Figure
          text={signFmt(net, trendCur)}
          style={[s.todayValue, { color: net < 0 ? p.neg : p.pos }]}
        />
        <View style={s.fieldGap}>
          <ListPicker
            options={TREND_STYLES.map((ts) => ({ value: ts, label: ts }))}
            value={trendStyle}
            onChange={(v) => setTrendStyle(v as TrendStyle)}
            placeholder={t('in.curve')}
            accessibilityLabel={t('a.trendStyle')}
          />
        </View>
        <TrendChart data={trend} compare={trendCompare} lastYear={trendLastYear} style={trendStyle} currency={trendCur} />
        {trendStyle === 'Curve' ? (
          <View style={s.legend3}>
            <LegendKey color={net >= 0 ? p.pos : p.neg} label="Current period" />
            <LegendKey color={p.text3} label="Previous period" />
            <LegendKey color={p.accent} label="Same period last year" />
          </View>
        ) : null}
        <Text style={[s.note, { color: p.text3, marginTop: 8 }]}>
          {`${trendCur} only — currencies are not mixed.`}
        </Text>
      </Card>

      <Card>
        <Text style={[s.cardTitle, { color: p.text }]}>{t('in.compareWith')}</Text>
        <View style={s.fieldGap}>
          <ListPicker
            options={COMPARE_MODES.map((cm) => ({ value: cm, label: t(COMPARE_KEYS[cm]) }))}
            value={compare}
            onChange={(v) => setCompare(v as CompareMode)}
            placeholder={t('in.previousPeriod')}
            accessibilityLabel={t('a.compareWith')}
          />
        </View>
        {compare === 'Past date' ? (
          <Field label={t('in.compareEnding')}>
            <DateField
              value={pastDate}
              onChange={setPastDate}
              placeholder={t('in.pastDate')}
              accessibilityLabel={t('c.pastDate')}
              maxDate={today}
            />
            <Text style={[s.note, { color: p.text2, marginTop: 8 }]}>
              {pastDateValid
                ? `The same length of window, ending ${pastDate} — ${baseline.start} to ${baseline.end}.`
                : 'Enter a past date to compare against. Until then, the previous period is shown.'}
            </Text>
          </Field>
        ) : null}
      </Card>

      <SectionHead title={t('in.transactions')} />
      <Card>
        {txList.length === 0 ? (
          <Text style={[s.note, { color: p.text2 }]}>{t('in.nothingPeriod')}</Text>
        ) : (
          <>
          {txList.slice(0, 3).map((tx, i, shown) => {
              const a = data.accounts.find((x) => x.id === tx.accountId);
              const c = categoryById(data, tx.cat);
              return (
                <Row
                  key={tx.id}
                  last={i === shown.length - 1}
                  onPress={() => nav.push({ name: 'editTransaction', id: tx.id })}
                  avatar={<Avatar label={c.emoji} />}
                  title={tx.payee}
                  subtitle={`${categoryName(data, tx.cat)} · ${a?.name ?? ''} · ${prettyDay(tx.date)}`}
                  amount={
                    <Figure
                      text={figure(tx.amount, txCurrency(data, tx), ROW_ROOM)}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: moneyInk(tx.amount, p), fontVariant: ['tabular-nums'] }}
                    />
                  }
                  amountSub={<Text style={{ fontSize: type.tiny, color: p.text2 }}>{a?.currency}</Text>}
                />
              );
            })}
          </>
        )}
      </Card>
      {txList.length > 3 ? (
        <LinkCard
          title={`All ${txList.length} transactions`}
          more={txList.length - 3}
          onPress={() => nav.push({ name: 'insightList', id: listId('transactions', trendCur) })}
        />
      ) : null}
    </>
  );
});

/** Outlook — what is coming: the planned payments inside the forecast window,
    each currency with its own total and its own projected balance. */
const OutlookPage = React.memo(function OutlookPage({
  forecast,
  forecastCurrencies,
  later,
  cur,
  listId,
}: {
  forecast: ReturnType<typeof plannedFor>;
  forecastCurrencies: ReturnType<typeof plannedCurrencies>;
  later: ReturnType<typeof plannedLater>;
  cur: CurrencyCode | null;
  listId: (kind: InsightListKind, currency: CurrencyCode | null) => string;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const { data } = useApp();
  const nav = useNav();
  if (forecast.length === 0) {
    return (
      <Card>
        <Empty
          title="Nothing due"
          hint={`No planned payments in ${cur ?? 'any currency'} in the next ${FORECAST_DAYS} days.`}
        />
      </Card>
    );
  }
  return (
    <>
      {forecastCurrencies.map((fc, gi) => {
        const rows = forecast.filter((pl) => pl.currency === fc);
        // The card states the split, not only the net: a positive "upcoming" over
        // a list of bills read as money coming in, when it is the salary landing
        // and the rent leaving on the same day.
        const out = plannedTotal(data, rows.filter((pl) => pl.amount < 0), true);
        const inn = plannedTotal(data, rows.filter((pl) => pl.amount > 0), true);
        const net = out + inn;
        const nOut = rows.filter((pl) => pl.amount < 0).length;
        const nIn = rows.filter((pl) => pl.amount > 0).length;
        const projected = balanceOf(data, fc) + net;
        return (
          <React.Fragment key={fc}>
            {gi > 0 ? <Divider /> : null}
            <Card>
              <View style={s.cardHead}>
                <Text style={[s.cardTitle, { color: p.text }]}>Next {FORECAST_DAYS} days</Text>
                <Text style={[s.cardMeta, { color: p.text3 }]}>{fc}</Text>
              </View>
              <Text style={[s.cardQ, { color: p.text2 }]}>What is coming out, and what will be left?</Text>
              {nOut > 0 ? (
                <Row
                  title="Out"
                  subtitle={`${nOut} ${nOut === 1 ? 'payment' : 'payments'}`}
                  amount={
                    <Figure text={signFmt(out, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: p.neg, fontVariant: ['tabular-nums'] }} />
                  }
                />
              ) : null}
              {nIn > 0 ? (
                <Row
                  title="In"
                  subtitle={`${nIn} ${nIn === 1 ? 'payment' : 'payments'}`}
                  amount={
                    <Figure text={signFmt(inn, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: p.pos, fontVariant: ['tabular-nums'] }} />
                  }
                />
              ) : null}
              <Row
                title="Net"
                subtitle={`${rows.length} planned ${rows.length === 1 ? 'payment' : 'payments'}`}
                amount={
                  <Figure text={signFmt(net, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: net < 0 ? p.neg : p.pos, fontVariant: ['tabular-nums'] }} />
                }
              />
              <Row
                last
                title={t('in.projected')}
                subtitle="after planned payments"
                amount={
                  <Figure text={signFmt(projected, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: projected < 0 ? p.neg : p.pos, fontVariant: ['tabular-nums'] }} />
                }
              />
            </Card>

            <SectionHead title={t('in.whatIsDue')} />
            <Card>
              {rows.slice(0, 3).map((pl, i, shown) => {
                  // The plan's stored `next` is the oldest occurrence still owed,
                  // which can be months back; the row is about the occurrence this
                  // window is for. Printing the stored date read "104 days ago"
                  // over a payment due in 18.
                  const due = plannedNextDue(pl, ymd(data.today));
                  const d = daysUntil(due, data.today);
                  // Occurrences that went by with no record. The window is still
                  // right — this is the next one it can show — but a plan three
                  // months behind must not read as a single payment due.
                  const late = plannedOpen(pl, ymd(data.today)).length;
                  const amount = plannedAmount(data, pl, true);
                  return (
                    <Row
                      key={pl.id}
                      last={i === shown.length - 1}
                      avatar={<Avatar label={pl.payee.slice(0, 2)} />}
                      title={pl.payee}
                      subtitle={
                        late > 0
                          ? `${late} overdue · ${pl.freq} · ${prettyDay(due)}`
                          : `${categoryName(data, pl.cat)} · ${pl.freq} · ${prettyDay(due)}`
                      }
                      amount={
                        <Figure text={signFmt(amount, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: amount < 0 ? p.neg : p.pos, fontVariant: ['tabular-nums'] }} />
                      }
                      amountSub={
                        <Text style={{ fontSize: type.tiny, color: p.text2, marginTop: 2 }}>
                          {d === 0
                            ? 'today'
                            : d === 1
                              ? 'tomorrow'
                              : d < 0
                                ? d === -1
                                  ? 'yesterday'
                                  : `${-d} days ago`
                                : `in ${d} days`}
                        </Text>
                      }
                    />
                  );
                })}
            </Card>
            {rows.length > 3 ? (
              <LinkCard
                title={`All ${rows.length} due`}
                more={rows.length - 3}
                onPress={() => nav.push({ name: 'insightList', id: listId('due', fc) })}
              />
            ) : null}
            {(() => {
              const soon = rows.filter((pl) => {
                const d = daysUntil(plannedNextDue(pl, ymd(data.today)), data.today);
                return d >= 0 && d <= 7 && pl.amount < 0;
              });
              if (soon.length === 0) return null;
              const soonOut = plannedTotal(data, soon, true);
              return (
                <Text style={[s.note, { color: p.text2 }]}>
                  {`Next 7 days: ${signFmt(soonOut, fc)} out.`}
                </Text>
              );
            })()}
          </React.Fragment>
        );
      })}
      {later.length > 0 ? (
        <Text style={[s.note, { color: p.text2 }]}>
          {`${later.length} more planned ${later.length === 1 ? 'payment' : 'payments'} after ${prettyDay(later[0].next)}, not counted here.`}
        </Text>
      ) : null}
    </>
  );
});

/** Balance — each ledger the user keeps, in its own currency: the cash, the
    investments, and the two together. Nothing is summed across currencies. */
const BalancePage = React.memo(function BalancePage({
  currencies,
  listId,
}: {
  currencies: CurrencyCode[];
  listId: (kind: InsightListKind, currency: CurrencyCode | null) => string;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const { data } = useApp();
  const nav = useNav();
  if (currencies.length === 0) {
    return (
      <Card>
        <Text style={[s.note, { color: p.text2 }]}>{t('in.noLedgers')}</Text>
      </Card>
    );
  }
  // The share of the whole that each ledger is — the reading one currency's
  // card cannot give on its own. Converted, so the sentence is about the same
  // total the Assets page leads with.
  const values = currencies.map((c) => ({ c, v: conv(currencyTotals(data, c, data.today).value, c, data.displayCurrency, data.rates.gbpPerUnit) }));
  const total = values.reduce((n, x) => n + x.v, 0);
  const biggest = values.slice().sort((a, b) => b.v - a.v)[0];
  const biggestShare = total > 0 && biggest ? Math.round((biggest.v / total) * 100) : 0;
  return (
    <>
      <View style={s.countHead}>
        <Text style={[s.cardTitle, { color: p.text }]}>Currencies</Text>
        <Text style={[s.countValue, { color: p.text3 }]}>{currencies.length}</Text>
      </View>
      <Text style={[s.cardQ, { color: p.text2 }]}>What have I got, in each currency?</Text>
      <Card>
        {currencies.slice(0, 3).map((c, i, shown) => {
            const tot = currencyTotals(data, c, data.today);
            return (
              <Row
                key={c}
                last={i === shown.length - 1}
                onPress={() => nav.push({ name: 'currency', id: c })}
                avatar={<Avatar label={currencyInfo(c)?.flag ?? c.slice(0, 2)} />}
                title={c}
                subtitle={`${tot.accounts} ${tot.accounts === 1 ? 'account' : 'accounts'}`}
                amount={
                  <Figure
                    text={figure(tot.value, c, ROW_ROOM)}
                    style={{ fontFamily: font.bold, fontSize: type.body, color: p.text, fontVariant: ['tabular-nums'] }}
                  />
                }
                right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
              />
            );
          })}
      </Card>
      {currencies.length > 3 ? (
        <LinkCard
          title={`All ${currencies.length} currencies`}
          more={currencies.length - 3}
          onPress={() => nav.push({ name: 'insightList', id: listId('currencies', null) })}
        />
      ) : null}
      {total > 0 && biggest && currencies.length > 1 ? (
        <InsightNote>
          {`${biggest.c} is ${biggestShare}% of the total, converted.`}
        </InsightNote>
      ) : null}
    </>
  );
});

/** Income, expense and net, each with the change against the previous period.
    A percentage against a zero baseline is meaningless, so it is not shown. */

const s = StyleSheet.create({
  screen: { flex: 1 },

  // The page strip: quiet chrome, the active page as a filled chip. A chip needs
  // no travelling rule: `on` is React state, so it moves with the page commit and
  // cannot be mistimed by `onScroll`.
  // A fixed-height stage, and `overflow: hidden` clips the tiled copies to it.
  // Pinned to the bar's centre, outside the scroller, so the titles flow under
  // it and nothing has to keep it in step with the scroll.

  // Off-screen measurement pass: laid out (so it can be measured) but invisible.

  /* The pill reads 33 tall; the target is 45. The padding and the negative
     margin cancel, so the strip's own height does not move. */
  // Centred in its cell so the ink sits on the cell's centre line — the line the
  // chip is pinned to. Left-aligned, a short title sat visibly left of its chip.

  // The shared filter bar, above the pager so it governs every page.
  filters: { paddingHorizontal: metric.pad, paddingTop: 12, gap: 8 },
  /* `flex-start`, not `center`: a picker's panel opens inside its cell, and
     centring the row floated the picker beside it halfway down the screen. */
  filterRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  filterCell: { flex: 1, minWidth: 0 },
  customCount: { width: 88 },
  filterNote: { fontSize: type.tiny, paddingTop: 2 },

  // The pager: one page fills the width, each page scrolls vertically.
  //
  // The screen's side margin is **split in half** — `metric.pad / 2` on the pager
  // and `metric.pad / 2` on the page content — so every horizontal gap is the
  // same `metric.pad` at every point of a swipe. Both extremes were tried and
  // both were wrong:
  //   - all of it on the pages left a `2 x pad` channel of bare background
  //     between two cards mid-slide (a near-black stripe in dark theme), which
  //     read as the app breaking;
  //   - all of it on the pager welded the two cards into one full-bleed slab
  //     with no gutter and no side margin while the finger was down.
  // Halved, a card is `metric.pad` from the frame at rest and `metric.pad` from
  // the next card mid-slide, so nothing moves or changes width as the row turns.
  pagerWrap: { flex: 1, marginHorizontal: metric.pad / 2 },
  pageCol: { flex: 1 },
  page: { flex: 1 },
  content: { paddingTop: 16, paddingBottom: 24, paddingHorizontal: metric.pad / 2 },
  foot: { flexDirection: 'row', gap: 10, paddingLeft: metric.pad, paddingRight: metric.pad + 66, paddingTop: 8, paddingBottom: 8 },
  footCard: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingVertical: 9, paddingHorizontal: 12 },
  footCardRight: { justifyContent: 'flex-end' },
  footText: { flex: 1, minWidth: 0 },
  footTextRight: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
  footName: { fontSize: type.small, fontFamily: font.bold },
  footHint: { fontSize: type.tiny },
  footChev: { fontSize: 16 },

  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { fontSize: type.body, fontFamily: font.bold },
  cardMeta: { fontSize: type.label },
  cardQ: { fontSize: type.label, marginTop: -4, marginBottom: 10 },
  heroLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase' },
  heroSub: { fontSize: type.small, marginTop: 2 },
  splitBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 12 },
  splitSeg: { height: 6 },
  splitLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  splitKey: { flexDirection: 'row', alignItems: 'center' },
  splitSwatch: { width: 9, height: 9, borderRadius: 2, marginRight: 6 },
  splitText: { fontSize: type.tiny },
  todayValue: { fontSize: 26, fontFamily: font.bold, letterSpacing: -0.4, marginTop: 2, fontVariant: ['tabular-nums'] },
  chev: { fontSize: 20 },
  trendHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 10 },
  trendVs: { alignItems: 'flex-end' },
  trendVsLabel: { fontSize: type.tiny },
  trendVsValue: { fontSize: 20, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  trendChart: { marginTop: 10, marginHorizontal: -2 },
  legend3: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  legendKey: { flexDirection: 'row', alignItems: 'center', marginRight: 14, marginTop: 4 },
  legendSwatch: { width: 9, height: 9, borderRadius: 2, marginRight: 5 },
  legendLabel: { fontSize: type.tiny },
  countHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  countValue: { fontSize: 22, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  pageNote: { fontSize: type.small, paddingHorizontal: metric.pad, paddingTop: 4, paddingBottom: 10 },
  phead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: metric.pad, paddingTop: 8 },
  pname: { fontSize: 26, fontFamily: font.bold, letterSpacing: -0.4 },
  pcount: { fontSize: 11, fontFamily: font.medium, paddingBottom: 6, fontVariant: ['tabular-nums'] },
  pips: { flexDirection: 'row', paddingHorizontal: metric.pad, paddingTop: 8 },
  pipHit: { flex: 1, paddingVertical: 14, marginVertical: -10, marginRight: 5 },
  pip: { height: 3, borderRadius: 2 },
  below: { fontSize: type.label, marginTop: 8, marginBottom: 10, paddingHorizontal: 2 },
  linkRight: { fontSize: type.small },
  noteBlock: { borderLeftWidth: 2, paddingLeft: 12, paddingVertical: 2, marginTop: 10 },
  noteBlockText: { fontSize: type.small, lineHeight: 20 },
  chevron: { fontSize: 20 },
  note: { fontSize: type.label, marginTop: 6 },
  fieldGap: { marginBottom: 14 },

  heroValue: { fontSize: type.beBig, fontFamily: font.bold, marginTop: 4, fontVariant: ['tabular-nums'] },

  walletGlyph: { fontSize: 20 },
  rowGlyph: { fontSize: 18 },

  donutWrap: { alignItems: 'center', marginTop: 6, marginBottom: 14 },

  compareWrap: { marginTop: 2 },
  compareHead: { fontSize: type.tiny, marginBottom: 8 },
  compareRow: { flexDirection: 'row', gap: 12 },
  compareCell: { flex: 1, minWidth: 0 },
  compareLabel: { fontSize: type.tiny },
  compareValue: { fontSize: type.body, fontFamily: font.bold, marginTop: 2, fontVariant: ['tabular-nums'] },
  compareChange: { fontSize: type.tiny, marginTop: 2, fontVariant: ['tabular-nums'] },
});
