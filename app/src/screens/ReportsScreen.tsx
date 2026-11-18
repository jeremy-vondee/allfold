/* Allfold — Reports.

   Ported from the prototype's screenReports: a currency selector, a 30-day cash
   flow forecast, wallet and period filters, per-currency totals compared with the
   previous period, spending by category, a monthly trend, and the transactions
   behind the numbers.

   The rule the whole screen is built around: currencies are reported separately.
   Every block is per currency and nothing is ever added across them, because a
   total of pounds and naira is not a number, it is an estimate — and an estimate
   with no visible rate behind it. */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Divider, Figure, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Field, ListPicker, TextField, DateField } from '../ui/forms';
import { currencyInfo } from '../data/currencies';
import { Donut, Legend, TrendChart, type Part, type TrendStyle, TREND_STYLES } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import {
  type Scope,
  balanceOf, categoryById, categoryName, compareRange, currenciesPresent, customRange, daysUntil, monthlyTrend, parseYmd, pctChange,
  periodRange, previousSpan, plannedAmount, plannedCurrencies, plannedFor, plannedLater, plannedTotal, txInRange, totalsByCurrency,
  txCurrency, ymd, COMPARE_MODES, CUSTOM_UNITS, CUSTOM_MAX, PERIODS, FORECAST_DAYS,
  type CompareMode, type CustomUnit, type PeriodName,
} from '../logic/finance';
import { figure, signFmt, ROW_ROOM, HERO_ROOM } from '../logic/money';
import type { CurrencyCode, PeriodRange } from '../types';
import { Text } from '../ui/Text';

/** How many categories the spending donut and its legend draw before the rest
    are folded into one "Other" slice. A donut past a handful of slices is
    unreadable, and a legend past a screen is unread. */
const TOP_CATEGORIES = 8;

export function ReportsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const [period, setPeriod] = useState<PeriodName | 'Custom'>('This month');
  const [customCount, setCustomCount] = useState('4');
  const [customUnit, setCustomUnit] = useState<CustomUnit>('Week');
  const [compare, setCompare] = useState<CompareMode>('Previous period');
  const [pastDate, setPastDate] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [reportCurrency, setReportCurrency] = useState<CurrencyCode | null>(null);
  const [trendStyle, setTrendStyle] = useState<TrendStyle>('Bars');

  // A named window carries its own baseline; a custom one has none, so its
  // baseline is the same number of days immediately before it.
  const range: PeriodRange =
    period === 'Custom'
      ? { ...customRange(Number(customCount), customUnit, data.today), prev: previousSpan(customRange(Number(customCount), customUnit, data.today)) }
      : periodRange(period, data.today);
  // What the "vs" line compares against, which the mode decides.
  const baseline = compareRange(range, compare, pastDate);
  const pastDateValid = /^\d{4}-\d{2}-\d{2}$/.test(pastDate) && !Number.isNaN(parseYmd(pastDate).getTime());
  const isCustom = period === 'Custom';
  // Currencies the user keeps, not just the ones with transactions this period.
  // A currency added in Settings has no transactions yet, so reading only the
  // ledger data made a brand-new ledger invisible here — the chip never
  // appeared and there was no way to report on it.
  const present = [...new Set([...currenciesPresent(data), ...app.activeCurrencies])];
  const cur = reportCurrency && present.includes(reportCurrency) ? reportCurrency : null;

  const perCurrency = totalsByCurrency(data, range, scope).filter((c) => !cur || c.currency === cur);

  const scopeName =
    scope === 'all'
      ? 'All wallets'
      : scope.startsWith('w:')
        ? data.wallets.find((w) => w.id === scope.slice(2))?.name ?? 'Wallet'
        : data.accounts.find((a) => a.id === scope.slice(2))?.name ?? 'Account';

  const monthCount = { 'Last 3 months': 3, 'Last 6 months': 6, 'Last 12 months': 12 }[period as string] ?? 6;
  // The trend needs a currency to draw. Prefer the user's own: the report
  // currency, then the busiest ledger, then the first they keep, then their
  // primary — never a hardcoded GBP, which would label a USD install as GBP.
  const trendCur = cur ?? perCurrency[0]?.currency ?? present[0] ?? app.primaryCurrency;
  const trend = monthlyTrend(data, trendCur, monthCount, scope);

  const txList = txInRange(data, range, cur, scope)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 40);

  const forecast = plannedFor(data, cur);
  const later = plannedLater(data, cur);
  // The forecast is reported one currency at a time. When the filter is "All
  // currencies" a single combined total would add pounds to naira and then label
  // the sum with one sign — a converted estimate presented as a balance, which is
  // the one thing this app exists not to do. So each currency gets its own block,
  // with its own balance and its own total, in its own currency.
  const forecastCurrencies = plannedCurrencies(data, forecast);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <View style={s.head}>
          <Text style={[s.headTitle, { color: p.text }]}>CURRENCY</Text>
        </View>
        <View style={s.chips}>
          <ListPicker
            options={[
              { value: '', label: 'All currencies', lead: '🌐' },
              ...present.map((c) => ({ value: c, label: c, lead: currencyInfo(c)?.flag ?? '🏳️' })),
            ]}
            value={cur ?? ''}
            onChange={(v) => setReportCurrency(v ? (v as CurrencyCode) : null)}
            placeholder="All currencies"
            searchPlaceholder="Search currencies"
            accessibilityLabel="Report currency"
          />
        </View>
        <Text style={[s.note, { color: p.text2 }]}>
          {cur
            ? `Showing ${cur} only.`
            : 'Every currency is reported on its own — nothing is added across currencies.'}
        </Text>
      </Card>

      <Card>
        <View style={s.head}>
          <Text style={[s.headTitle, { color: p.text }]}>CASH FLOW FORECAST</Text>
        </View>
        {forecast.length === 0 ? (
          <Text style={[s.note, { color: p.text2 }]}>
            No planned payments in {cur ?? 'any currency'} in the next {FORECAST_DAYS} days.
          </Text>
        ) : (
          <>
            {forecastCurrencies.map((fc, gi) => {
              // One currency's payments, totalled in that currency. Nothing is
              // converted here: a figure carries the symbol of the money it is.
              const rows = forecast.filter((pl) => pl.currency === fc);
              const upcoming = plannedTotal(data, rows, true);
              const projected = balanceOf(data, fc) + upcoming;
              return (
                <React.Fragment key={fc}>
                  {gi > 0 ? <Divider /> : null}
                  {forecastCurrencies.length > 1 ? (
                    <View style={s.dueHead}>
                      <Text style={[s.headTitle, { color: p.text }]}>{fc}</Text>
                    </View>
                  ) : null}
                  <Row
                    title="Upcoming in 30 days"
                    subtitle={`${rows.length} planned ${rows.length === 1 ? 'payment' : 'payments'}`}
                    amount={
                      <Figure text={signFmt(upcoming, fc)} style={{ fontFamily: font.bold, fontSize: type.body, color: upcoming < 0 ? p.neg : p.pos }} />
                    }
                  />
                  <Row
                    title="Projected balance"
                    subtitle="after planned payments"
                    amount={
                      <Figure text={signFmt(projected, fc)}
                        style={{
                          fontFamily: font.bold,
                          fontSize: type.body,
                          color: projected < 0 ? p.neg : p.pos,
                        }}
                       />
                    }
                  />
                  <View style={[s.dueHead]}>
                    <Text style={[s.headTitle, { color: p.text }]}>WHAT IS DUE</Text>
                  </View>
                  <CappedList
                    items={rows}
                    moreLabel="planned payment"
                    render={(pl, i) => {
                      const c = categoryById(data, pl.cat);
                      const d = daysUntil(pl.next, data.today);
                      const amount = plannedAmount(data, pl, true);
                      return (
                        <Row
                          key={pl.id}
                          last={i === rows.length - 1}
                          avatar={<Avatar label={c.emoji} />}
                          title={pl.payee}
                          subtitle={`${categoryName(data, pl.cat)} · ${pl.freq} · ${pl.next}`}
                          amount={
                            <Figure text={signFmt(amount, fc)}
                              style={{
                                fontFamily: font.bold,
                                fontSize: type.body,
                                color: amount < 0 ? p.neg : p.pos,
                                fontVariant: ['tabular-nums'],
                              }}
                             />
                          }
                          amountSub={
                            <Text style={{ fontSize: 12, color: p.text2, marginTop: 2 }}>
                              {d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}
                            </Text>
                          }
                        />
                      );
                    }}
                  />
                </React.Fragment>
              );
            })}
            {later.length > 0 ? (
              <Text style={[s.note, { color: p.text2, marginTop: 10 }]}>
                {later.length} more planned {later.length === 1 ? 'payment' : 'payments'} after
                that ({later[0].next} onwards), not counted here.
              </Text>
            ) : null}
          </>
        )}
      </Card>

      <SectionHead title="WHICH WALLET?" />
      <View style={s.chips}>
        <ListPicker
          options={[
            { value: 'all', label: 'All wallets', lead: '🌐' },
            ...data.wallets.map((w) => ({ value: `w:${w.id}`, label: w.name, lead: w.emoji })),
          ]}
          value={scope}
          onChange={(v) => setScope(v as Scope)}
          placeholder="All wallets"
          searchPlaceholder="Search wallets"
          accessibilityLabel="Which wallet"
        />
      </View>

      <SectionHead title="PERIOD" />
      <View style={s.chips}>
        <ListPicker
          options={[
            ...PERIODS.map((pn) => ({ value: pn, label: pn })),
            { value: 'Custom', label: 'Custom…' },
          ]}
          value={period}
          onChange={(v) => setPeriod(v as PeriodName | 'Custom')}
          placeholder="This month"
          accessibilityLabel="Period"
        />
      </View>

      {isCustom ? (
        <Card>
          <View style={s.customRow}>
            <View style={s.customCount}>
              <TextField
                value={customCount}
                onChangeText={(v) => setCustomCount(v.replace(/[^0-9]/g, '').slice(0, 3))}
                keyboardType="number-pad"
                placeholder="4"
              />
            </View>
            <View style={s.customUnit}>
              <ListPicker
                options={CUSTOM_UNITS.map((u) => ({ value: u, label: `${u}${Number(customCount) === 1 ? '' : 's'}` }))}
                value={customUnit}
                onChange={(v) => setCustomUnit(v as CustomUnit)}
                placeholder="Weeks"
                accessibilityLabel="Custom window unit"
              />
            </View>
          </View>
          <Text style={[s.note, { color: p.text2, marginTop: 8 }]}>
            {range.label} — {range.start} to {range.end}. Type a number up to {CUSTOM_MAX} and pick days, weeks, months or years.
          </Text>
        </Card>
      ) : null}

      <SectionHead title="COMPARE WITH" />
      <View style={[s.chips, s.compareField]}>
        <ListPicker
          options={COMPARE_MODES.map((cm) => ({ value: cm, label: cm }))}
          value={compare}
          onChange={(v) => setCompare(v as CompareMode)}
          placeholder="Previous period"
          accessibilityLabel="Compare with"
        />
      </View>

      {compare === 'Past date' ? (
        <Card>
          <Field label="Compare against the window ending">
            <DateField
              value={pastDate}
              onChange={setPastDate}
              placeholder="Pick a past date"
              accessibilityLabel="Past date"
              maxDate={ymd(data.today)}
            />
          </Field>
          <Text style={[s.note, { color: p.text2, marginTop: 8 }]}>
            {pastDateValid
              ? `The same length of window, ending ${pastDate} — ${baseline.start} to ${baseline.end}.`
              : 'Enter a past date to compare against. Until then, the previous period is shown.'}
          </Text>
        </Card>
      ) : null}

      {perCurrency.length === 0 ? (
        <Card>
          <Text style={[s.note, { color: p.text2 }]}>
            No transactions in this period for {scopeName}.
          </Text>
        </Card>
      ) : (
        perCurrency.map((c) => {
          const previous = totalsByCurrency(data, baseline, scope).find((x) => x.currency === c.currency);
          const before = previous ?? { income: 0, expense: 0, net: 0, currency: c.currency, count: 0 };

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
          const ranked: Part[] = Object.entries(spend)
            .sort((a, b) => b[1] - a[1])
            .map(([id, v]) => {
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

          return (
            <React.Fragment key={c.currency}>
              <Card>
                <View style={s.head}>
                  <Text style={[s.headTitle, { color: p.text }]}>
                    {c.currency} · {range.label}
                  </Text>
                </View>
                <Compare
                  label={`vs ${baseline.label}`}
                  currency={c.currency}
                  income={c.income}
                  expense={c.expense}
                  before={before}
                />
              </Card>

              {parts.length > 0 ? (
                <Card>
                  <View style={s.head}>
                    <Text style={[s.headTitle, { color: p.text }]}>
                      {c.currency} SPENDING BY CATEGORY
                    </Text>
                  </View>
                  <View style={s.donutWrap}>
                    <Donut parts={parts} centerValue={figure(totalSpend, c.currency, HERO_ROOM)} centerLabel="spent" />
                    <Legend parts={parts} />
                  </View>
                </Card>
              ) : null}
            </React.Fragment>
          );
        })
      )}

      <Card>
        <View style={s.head}>
          <Text style={[s.headTitle, { color: p.text }]}>TREND · {trendCur}</Text>
        </View>
        <View style={s.chips}>
          <ListPicker
            options={TREND_STYLES.map((ts) => ({ value: ts, label: ts }))}
            value={trendStyle}
            onChange={(v) => setTrendStyle(v as TrendStyle)}
            placeholder="Bars"
            accessibilityLabel="Trend style"
          />
        </View>
        <TrendChart data={trend} style={trendStyle} />
        <Text style={[s.note, { color: p.text2, marginTop: 8 }]}>
          {trendCur} only — currencies are not mixed.
        </Text>
      </Card>

      <SectionHead title="TRANSACTIONS" />
      <Card>
        {txList.length === 0 ? (
          <Text style={[s.note, { color: p.text2 }]}>Nothing in this period.</Text>
        ) : (
          txList.map((t, i) => {
            const a = data.accounts.find((x) => x.id === t.accountId);
            const c = categoryById(data, t.cat);
            return (
              <Row
                key={t.id}
                last={i === txList.length - 1}
                onPress={() => nav.push({ name: 'editTransaction', id: t.id })}
                avatar={<Avatar label={c.emoji} />}
                title={t.payee}
                subtitle={`${categoryName(data, t.cat)} · ${a?.name ?? ''} · ${t.date}`}
                amount={
                  <Figure text={figure(t.amount, txCurrency(data, t), ROW_ROOM)}
                    style={{
                      fontFamily: font.bold,
                      fontSize: type.body,
                      color: t.amount < 0 ? p.neg : p.pos,
                      fontVariant: ['tabular-nums'],
                    }}
                   />
                }
                amountSub={<Text style={{ fontSize: 12, color: p.text2 }}>{a?.currency}</Text>}
              />
            );
          })
        )}
      </Card>
    </PullToRefresh>
  );
}

/** Income, expense and net, each with the change against the previous period.
    A percentage against a zero baseline is meaningless, so it is not shown. */
function Compare({
  label,
  currency,
  income,
  expense,
  before,
}: {
  label: string;
  currency: CurrencyCode;
  income: number;
  expense: number;
  before: { income: number; expense: number };
}) {
  const { palette: p } = useTheme();
  const cell = (title: string, now: number, was: number, goodUp: boolean) => {
    const change = pctChange(now, was);
    const known = was !== 0;
    const good = goodUp ? change >= 0 : change <= 0;
    return (
      <View style={s.compareCell}>
        <Text style={[s.compareLabel, { color: p.text2 }]}>{title}</Text>
        <Figure text={figure(now, currency, ROW_ROOM)} style={[s.compareValue, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit />
        {known ? (
          <Figure
            text={`${change >= 0 ? '+' : ''}${change.toFixed(0)}%`}
            style={[s.compareChange, { color: good ? p.pos : p.neg }]}
          />
        ) : (
          <Text style={[s.compareChange, { color: p.text3 }]}>no baseline</Text>
        )}
      </View>
    );
  };

  return (
    <View style={s.compareWrap}>
      <Text style={[s.compareHead, { color: p.text3 }]}>{label}</Text>
      <View style={s.compareRow}>
        {cell('In', income, before.income, true)}
        {cell('Out', expense, before.expense, false)}
        {cell('Net', income - expense, before.income - before.expense, true)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 96 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  headTitle: { fontSize: 14, fontFamily: font.bold, letterSpacing: 0.2 },
  note: { fontSize: type.label, marginTop: 6 },
  chips: { paddingTop: 8, paddingBottom: 4 },
  // The compare picker sits directly above the results it governs, so give the
  // picker room below it — otherwise the first result card is pressed right
  // against the control, and the two read as one cramped block.
  compareField: { marginBottom: 16 },
  dueHead: { marginTop: 16, marginBottom: 2 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 10 },
  compareWrap: { marginTop: 10 },
  compareHead: { fontSize: type.tiny, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 },
  compareRow: { flexDirection: 'row', gap: 12 },
  compareCell: { flex: 1, minWidth: 0 },
  compareLabel: { fontSize: type.tiny },
  compareValue: { fontSize: type.body, fontFamily: font.bold, marginTop: 2, fontVariant: ['tabular-nums'] },
  compareChange: { fontSize: 12, marginTop: 2, fontVariant: ['tabular-nums'] },
  customRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  customCount: { width: 96 },
  customUnit: { flex: 1, minWidth: 0 },
});
