/* Allfold — one currency or one wallet, opened from Insight.

   The mockup's `#currency-GBP` and `#wallet-Stocks`: the value over the window,
   the change against the period before, then the accounts that make the figure.
   A currency and a wallet are the same page with a different set of accounts, so
   one screen serves both — the total at the top has a way down to its parts.

   The id is `kind|key|from|to|label`: the Insight tab's window arrives in the
   route because a pushed screen cannot read the tab's own state. */

import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Figure, Glyph, Row } from '../ui/components';
import { AreaChart } from '../ui/charts';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { conv, figure, fmt, HERO_ROOM, ROW_ROOM } from '../logic/money';
import { MONTHS, accountValues, netWorthSeries, parseYmd, pctChange } from '../logic/finance';
import { samplePoints } from '../logic/history';
import type { CurrencyCode } from '../types';

export function InsightDetailScreen({ id }: { id: string }) {
  const app = useApp();
  const { data } = app;
  const nav = useNav();
  const { palette: p } = useTheme();
  const [kind, key, from, to, label] = id.split('|');

  const wallet = kind === 'wallet' ? data.wallets.find((w) => w.id === key) : undefined;
  const money: CurrencyCode = wallet ? wallet.currency : (key as CurrencyCode);
  const accounts = useMemo(
    () =>
      kind === 'wallet'
        ? data.accounts.filter((a) => a.walletId === key)
        : data.accounts.filter((a) => a.currency === money),
    [data.accounts, kind, key, money],
  );
  const only = useMemo(() => new Set(accounts.map((a) => a.id)), [accounts]);
  const series = useMemo(
    () => samplePoints(netWorthSeries(data, from, to, only), 60),
    [data, from, to, only],
  );
  const values = useMemo(() => accountValues(data), [data]);
  const worth = accounts.reduce(
    (n, a) => n + conv(values.get(a.id) ?? a.balance, a.currency, money, data.rates.gbpPerUnit),
    0,
  );
  const first = series[0]?.value ?? 0;
  const last = series[series.length - 1]?.value ?? worth;
  const change = pctChange(last, first);
  const wide =
    series.length > 2 &&
    parseYmd(series[0].date).getTime() + 100 * 86_400_000 <
      parseYmd(series[series.length - 1].date).getTime();
  const parent = kind === 'wallet' ? 'Assets' : 'Balance';
  const biggest = accounts
    .map((a) => ({ a, v: conv(values.get(a.id) ?? a.balance, a.currency, money, data.rates.gbpPerUnit) }))
    .sort((x, y) => y.v - x.v)[0];

  return (
    <PullToRefresh onRefresh={app.refreshAll}>
      <View style={s.content}>
        <View style={s.head}>
          <Text
            style={[s.back, { color: p.accent }]}
            accessibilityRole="link"
            onPress={() => nav.back()}
          >{`‹ ${parent}`}</Text>
          <Text style={[s.sub, { color: p.text2 }]}>
            {kind === 'wallet' ? 'One wallet, and the accounts inside it.' : 'The trend, and the accounts it is made of.'}
          </Text>
        </View>

        <Card>
          <View style={s.cardHead}>
            <View style={s.cardHeadText}>
              <Text style={[s.cardTitle, { color: p.text }]}>Balance trend</Text>
              <Text style={[s.cardQ, { color: p.text2 }]}>Do I have more money than before?</Text>
            </View>
            <Text style={[s.cardMeta, { color: p.text3 }]}>{label || ''}</Text>
          </View>
          <View style={s.trendTop}>
            <View>
              <Text style={[s.today, { color: p.text3 }]}>Balance</Text>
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
          <View style={s.cardHead}>
            <View style={s.cardHeadText}>
              <Text style={[s.cardTitle, { color: p.text }]}>Accounts</Text>
              <Text style={[s.cardQ, { color: p.text2 }]}>Which accounts make this figure?</Text>
            </View>
            <Text style={[s.cardMeta, { color: p.text3 }]}>
              {`${money} · ${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}`}
            </Text>
          </View>
          {accounts.map((a, i) => {
            const w = data.wallets.find((x) => x.id === a.walletId);
            const n = data.holdings.filter((h) => h.accountId === a.id).length;
            return (
              <Row
                key={a.id}
                avatar={
                  /* The mark the parent list used: the wallet's own emoji for a
                     wallet detail, or the currency flag for a currency detail.
                     Initials here were the one place the inner page invented a
                     different icon. */
                  kind === 'wallet' ? (
                    <Avatar label={wallet?.emoji ?? '👛'} />
                  ) : (
                    <Glyph label={money} cur={money} />
                  )
                }
                title={a.name}
                subtitle={n > 0 ? `${a.type} · ${n} holdings` : `${w?.name ?? ''} · ${a.type.toLowerCase()}`}
                amount={
                  <Figure
                    text={figure(values.get(a.id) ?? a.balance, a.currency, ROW_ROOM)}
                    style={[s.amt, { color: p.text }]}
                  />
                }
                last={i === accounts.length - 1}
                onPress={() => nav.push({ name: 'account', id: a.id })}
                accessibilityLabel={`${a.name}, ${fmt(values.get(a.id) ?? a.balance, a.currency)}`}
              />
            );
          })}
        </Card>

        <View style={[s.insight, { backgroundColor: p.surface2, borderColor: p.border }]}>
          <View style={[s.insightRule, { backgroundColor: p.accent }]} />
          <Text style={[s.insightText, { color: p.text2 }]}>
            {accounts.length === 1 && kind === 'wallet'
              ? 'The whole wallet is one account — the holdings inside it are what move the line.'
              : biggest && worth > 0
                ? `${biggest.a.name} is ${Math.round((biggest.v / worth) * 100)}% of the figure.`
                : 'No account holds money here yet.'}
          </Text>
        </View>
      </View>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  head: { marginBottom: 16 },
  back: { fontSize: type.small, fontFamily: font.bold },
  sub: { fontSize: type.small, fontFamily: font.regular, marginTop: 16, lineHeight: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 8 },
  cardHeadText: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: type.body, fontFamily: font.bold, letterSpacing: -0.2 },
  cardQ: { fontSize: type.label, fontFamily: font.regular, marginTop: 2, lineHeight: 17 },
  cardMeta: { fontSize: type.tiny, fontFamily: font.medium },
  trendTop: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 16 },
  today: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase' },
  todayValue: { fontSize: type.figure, fontFamily: font.bold, letterSpacing: -0.5, marginTop: 2, fontVariant: ['tabular-nums'] },
  vs: { fontSize: type.tiny, fontFamily: font.regular, textAlign: 'right' },
  vsValue: { fontSize: type.title, fontFamily: font.bold, textAlign: 'right', marginTop: 2, fontVariant: ['tabular-nums'] },
  chart: { marginTop: 8, marginHorizontal: -4 },
  amt: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'], textAlign: 'right' },
  insight: { flexDirection: 'row', gap: 16, alignItems: 'stretch', borderWidth: 1, borderRadius: 13, paddingVertical: 16, paddingHorizontal: 16 },
  insightRule: { width: 3, borderRadius: 2 },
  insightText: { flex: 1, fontSize: type.small, fontFamily: font.regular, lineHeight: 18 },
});
