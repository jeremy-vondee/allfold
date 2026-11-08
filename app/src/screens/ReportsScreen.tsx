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
import { ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Divider, Figure, Row, SectionHead } from '../ui/components';
import { Donut, Legend, TrendChart, type Part, type TrendStyle, TREND_STYLES } from '../ui/charts';
import { useApp } from '../state/AppState';
import {
  type Scope,
  balanceOf, categoryById, currenciesPresent, daysUntil, monthlyTrend, pctChange, periodRange, plannedAmount,
  plannedCurrencies, plannedFor, plannedLater, plannedTotal, txInRange, totalsByCurrency, txCurrency, COMPARE_MODES, PERIODS, FORECAST_DAYS,
  type PeriodName,
} from '../logic/finance';
import { figure, signFmt, ROW_ROOM, HERO_ROOM } from '../logic/money';
import type { CurrencyCode } from '../types';
import { Text } from '../ui/Text';

export function ReportsScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const [period, setPeriod] = useState<PeriodName>('This month');
  const [compare, setCompare] = useState<(typeof COMPARE_MODES)[number]>('Previous period');
  const [scope, setScope] = useState<Scope>('all');
  const [reportCurrency, setReportCurrency] = useState<CurrencyCode | null>(null);
  const [trendStyle, setTrendStyle] = useState<TrendStyle>('Bars');

  const range = periodRange(period);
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
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <View style={s.head}>
          <Text style={[s.headTitle, { color: p.text }]}>CURRENCY</Text>
        </View>
        <View style={s.chips}>
          <Chip label="All currencies" on={!cur} onPress={() => setReportCurrency(null)} />
          {present.map((c) => (
            <Chip key={c} label={c} on={cur === c} onPress={() => setReportCurrency(c)} />
          ))}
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
                  {rows.map((pl, i) => {
                    const c = categoryById(data, pl.cat);
                    const d = daysUntil(pl.next, data.today);
                    const amount = plannedAmount(data, pl, true);
                    return (
                      <Row
                        key={pl.id}
                        last={i === rows.length - 1}
                        avatar={<Avatar label={c.emoji} />}
                        title={pl.payee}
                        subtitle={`${c.name} · ${pl.freq} · ${pl.next}`}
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
                          <Text style={{ fontSize: 11, color: p.text2, marginTop: 2 }}>
                            {d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}
                          </Text>
                        }
                      />
                    );
                  })}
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
        <Chip label="All wallets" on={scope === 'all'} onPress={() => setScope('all')} />
        {data.wallets.map((w) => (
          <Chip
            key={w.id}
            label={`${w.emoji} ${w.name}`}
            on={scope === `w:${w.id}`}
            onPress={() => setScope(`w:${w.id}` as Scope)}
          />
        ))}
      </View>

      <SectionHead title="PERIOD" />
      <View style={s.chips}>
        {PERIODS.map((pn) => (
          <Chip key={pn} label={pn} on={period === pn} onPress={() => setPeriod(pn)} />
        ))}
      </View>

      <SectionHead title="COMPARE WITH" />
      <View style={s.chips}>
        {COMPARE_MODES.map((cm) => (
          <Chip key={cm} label={cm} on={compare === cm} onPress={() => setCompare(cm)} />
        ))}
      </View>

      {perCurrency.length === 0 ? (
        <Card>
          <Text style={[s.note, { color: p.text2 }]}>
            No transactions in this period for {scopeName}.
          </Text>
        </Card>
      ) : (
        perCurrency.map((c) => {
          const previous = totalsByCurrency(data, range.prev, scope).find((x) => x.currency === c.currency);
          const before = previous ?? { income: 0, expense: 0, net: 0, currency: c.currency, count: 0 };

          const spend: Record<string, number> = {};
          txInRange(data, range, c.currency, scope)
            .filter((t) => t.amount < 0)
            .forEach((t) => {
              spend[t.cat] = (spend[t.cat] ?? 0) + Math.abs(t.amount);
            });
          const parts: Part[] = Object.entries(spend)
            .sort((a, b) => b[1] - a[1])
            .map(([id, v]) => {
              const cat = categoryById(data, id);
              return { name: cat.name, value: v, color: cat.color };
            });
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
                  label={`vs ${compare === 'Previous year' ? 'previous year' : range.prev.label}`}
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
          {TREND_STYLES.map((ts) => (
            <Chip key={ts} label={ts} on={trendStyle === ts} onPress={() => setTrendStyle(ts)} />
          ))}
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
                avatar={<Avatar label={c.emoji} />}
                title={t.payee}
                subtitle={`${c.name} · ${a?.name ?? ''} · ${t.date}`}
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
                amountSub={<Text style={{ fontSize: 11, color: p.text2 }}>{a?.currency}</Text>}
              />
            );
          })
        )}
      </Card>
    </ScrollView>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 8, paddingBottom: 4 },
  dueHead: { marginTop: 16, marginBottom: 2 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 10 },
  compareWrap: { marginTop: 10 },
  compareHead: { fontSize: type.tiny, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 },
  compareRow: { flexDirection: 'row', gap: 12 },
  compareCell: { flex: 1, minWidth: 0 },
  compareLabel: { fontSize: type.tiny },
  compareValue: { fontSize: type.body, fontFamily: font.bold, marginTop: 2, fontVariant: ['tabular-nums'] },
  compareChange: { fontSize: 11, marginTop: 2, fontVariant: ['tabular-nums'] },
});
