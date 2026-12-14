/* Allfold — the page behind an Insight page's "All N" link.

   Every Insight page shows three rows and a link, because a page that fits one
   screen is the design; the link is where the rest lives. The mockup's detail
   pages are real pages with a way back — a list you came to read deserves the
   whole screen — so this screen opens with the parent page's name as a link.

   One screen serves all five lists (wallets, transactions, due payments,
   currencies, categories) rather than five near-identical files: they are the
   same shape — a card, a count, a question, rows — and the differences are in
   what a row says. The window and the currency arrive in the route id
   (`kind|CUR|from|to|scope`), because they are the Insight tab's own state. */

import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, moneyInk, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { CappedList, Card, Figure, Row } from '../ui/components';
import { CHART_COLORS } from '../ui/charts';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { conv, figure, fmt, ROW_ROOM, signFmt } from '../logic/money';
import { prettyDay } from '../logic/budgetPause';
import {
  categoryById,
  categoryName,
  currencyTotals,
  daysUntil,
  dueLabel,
  plannedFor,
  txCurrency,
  txInRange,
  walletValue,
  type Scope,
} from '../logic/finance';
import type { CurrencyCode, Transaction } from '../types';

export type InsightListKind = 'wallets' | 'transactions' | 'due' | 'currencies' | 'categories';

export function InsightListScreen({ id }: { id: string }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const [kind, curRaw, from, to, scope] = id.split('|');
  const cur = curRaw ? (curRaw as CurrencyCode) : null;
  const parent =
    kind === 'wallets' ? 'Assets' : kind === 'transactions' ? 'Cashflow' : kind === 'due' ? 'Outlook' : kind === 'categories' ? 'Spending' : 'Balance';
  const sub =
    kind === 'wallets'
      ? 'Every wallet, and what it holds.'
      : kind === 'transactions'
        ? 'The window in the order it happened.'
        : kind === 'due'
          ? 'Every payment inside the next 30 days.'
          : kind === 'categories'
            ? 'Each category, and the payments that made it.'
            : 'Each currency, its cash and its investments.';
  return (
    <PullToRefresh onRefresh={app.refreshAll}>
      <View style={s.content}>
        <View style={s.head}>
          <BackLink label={parent} />
          <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
        </View>
        {kind === 'wallets' ? <WalletsList /> : null}
        {kind === 'transactions' ? (
          <TransactionsList cur={cur} from={from} to={to} scope={(scope || 'all') as Scope} />
        ) : null}
        {kind === 'due' ? <DueList cur={cur} /> : null}
        {kind === 'currencies' ? <CurrenciesList cur={cur} /> : null}
        {kind === 'categories' ? <CategoriesList cur={cur} from={from} to={to} /> : null}
        {!['wallets', 'transactions', 'due', 'currencies', 'categories'].includes(kind) ? (
          <Card>
            <Text style={[s.note, { color: p.text2 }]}>{`Nothing to list for "${kind}".`}</Text>
          </Card>
        ) : null}
      </View>
    </PullToRefresh>
  );
}

function BackLink({ label }: { label: string }) {
  const { palette: p } = useTheme();
  const nav = useNav();
  return (
    <Text style={[s.back, { color: p.accent }]} accessibilityRole="link" onPress={() => nav.back()}>
      {`‹ ${label}`}
    </Text>
  );
}

function CardHead({ title, question, meta }: { title: string; question: string; meta?: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.cardHead}>
      <View style={s.cardHeadText}>
        <Text style={[s.cardTitle, { color: p.text }]}>{title}</Text>
        <Text style={[s.cardQ, { color: p.text2 }]}>{question}</Text>
      </View>
      {meta ? <Text style={[s.cardMeta, { color: p.text3 }]}>{meta}</Text> : null}
    </View>
  );
}

function Glyph({ label }: { label: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.glyph, { backgroundColor: p.surface3 }]}>
      <Text style={[s.glyphText, { color: p.text2 }]}>{label.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

/* ---------------- wallets ---------------- */

function WalletsList() {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const wallets = useMemo(
    () =>
      data.wallets
        .slice()
        .sort(
          (a, b) =>
            conv(walletValue(data, b), b.currency, data.displayCurrency, data.rates.gbpPerUnit) -
            conv(walletValue(data, a), a.currency, data.displayCurrency, data.rates.gbpPerUnit),
        ),
    [data],
  );
  return (
    <Card>
      <CardHead title="By wallet" question="Which wallet holds what?" meta={`${wallets.length} wallets`} />
      <CappedList
        items={wallets}
        initial={20}
        moreLabel="wallet"
        render={(w, i) => (
          <Row
            key={w.id}
            avatar={<Glyph label={w.name} />}
            title={w.name}
            subtitle={w.investment ? `${w.currency} · investments` : w.currency}
            amount={<Figure text={figure(walletValue(data, w), w.currency, ROW_ROOM)} style={[s.amt, { color: p.text }]} />}
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            last={i === wallets.length - 1}
            onPress={() => nav.push({ name: 'wallet', id: w.id })}
            accessibilityLabel={`${w.name}, ${fmt(walletValue(data, w), w.currency)}`}
          />
        )}
      />
    </Card>
  );
}

/* ---------------- currencies ---------------- */

function CurrenciesList({ cur }: { cur: CurrencyCode | null }) {
  const app = useApp();
  const { data } = app;
  const nav = useNav();
  const { palette: p } = useTheme();
  const present = useMemo(
    () => [...new Set([...data.accounts.map((a) => a.currency), ...app.activeCurrencies])],
    [data.accounts, app.activeCurrencies],
  );
  const rows = useMemo(
    () =>
      present
        .map((c) => currencyTotals(data, c, data.today))
        .filter((l) => !cur || l.currency === cur)
        .sort(
          (a, b) =>
            conv(b.value, b.currency, data.displayCurrency, data.rates.gbpPerUnit) -
            conv(a.value, a.currency, data.displayCurrency, data.rates.gbpPerUnit),
        ),
    [present, cur, data],
  );
  return (
    <Card>
      <CardHead title="Currencies" question="What is in each currency?" meta={`${rows.length}`} />
      <CappedList
        items={rows}
        initial={20}
        moreLabel="currency"
        render={(l, i) => (
          <Row
            key={l.currency}
            avatar={<Glyph label={l.currency} />}
            title={l.currency}
            subtitle={`${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'} · ${figure(l.balance, l.currency, ROW_ROOM)} cash`}
            amount={<Figure text={figure(l.value, l.currency, ROW_ROOM)} style={[s.amt, { color: p.text }]} />}
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            last={i === rows.length - 1}
            onPress={() => nav.push({ name: 'currency', id: l.currency })}
            accessibilityLabel={`${l.currency}, ${fmt(l.value, l.currency)}`}
          />
        )}
      />
    </Card>
  );
}

/* ---------------- due ---------------- */

function DueList({ cur }: { cur: CurrencyCode | null }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const planned = useMemo(() => plannedFor(data, cur, data.today), [data, cur]);
  return (
    <Card>
      <CardHead
        title="Due in 30 days"
        question="What is due, and when?"
        meta={`${cur ?? data.displayCurrency} · ${planned.length} ${planned.length === 1 ? 'payment' : 'payments'}`}
      />
      <CappedList
        items={planned}
        initial={20}
        moreLabel="payment"
        render={(pl, i) => (
          <Row
            key={pl.id}
            avatar={<Glyph label={categoryById(data, pl.cat).emoji} />}
            title={pl.payee}
            subtitle={`${categoryName(data, pl.cat)} · ${prettyDay(pl.next)}`}
            amount={<Figure text={signFmt(pl.amount, pl.currency)} style={[s.amt, { color: moneyInk(pl.amount, p) }]} />}
            amountSub={
              <Text style={[s.amtSub, { color: p.text3 }]}>
                {dueLabel(daysUntil(pl.next, data.today))}
              </Text>
            }
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            last={i === planned.length - 1}
            onPress={() => nav.push({ name: 'editPlanned', id: pl.id })}
            accessibilityLabel={`${pl.payee}, ${fmt(pl.amount, pl.currency)}`}
          />
        )}
      />
    </Card>
  );
}

/* ---------------- transactions ---------------- */

function TransactionsList({ cur, from, to, scope }: { cur: CurrencyCode | null; from: string; to: string; scope: Scope }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const list = useMemo(() => {
    const range = { start: from, end: to, label: '' };
    return txInRange(data, range, cur, scope)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data, cur, from, to, scope]);
  const days = useMemo(() => {
    const out: { day: string; items: Transaction[]; net: number }[] = [];
    for (const t of list) {
      const last = out[out.length - 1];
      const v = cur ? t.amount : conv(t.amount, txCurrency(data, t), data.displayCurrency, data.rates.gbpPerUnit);
      if (last && last.day === t.date) {
        last.items.push(t);
        last.net += v;
      } else {
        out.push({ day: t.date, items: [t], net: v });
      }
    }
    return out;
  }, [list, cur, data]);
  const money = cur ?? data.displayCurrency;
  return (
    <Card>
      <CardHead
        title="Transactions"
        question="What happened, in order?"
        meta={`${money} · ${list.length} this window`}
      />
      <CappedList
        items={days}
        initial={12}
        step={12}
        moreLabel="day"
        render={(g, gi) => (
          <View key={g.day}>
            <View style={s.dayHead}>
              <Text style={[s.dayName, { color: p.text3 }]}>{prettyDay(g.day).toUpperCase()}</Text>
              <Text style={[s.dayNet, { color: p.text2 }]}>
                {`${g.items.length} ${g.items.length === 1 ? 'payment' : 'payments'} · ${signFmt(g.net, money)}`}
              </Text>
            </View>
            {g.items.map((t, i) => {
              const a = data.accounts.find((x) => x.id === t.accountId);
              const c = categoryById(data, t.cat);
              return (
                <Row
                  key={t.id}
                  avatar={
                    <View style={[s.glyph, { backgroundColor: p.surface3 }]}>
                      <Text style={[s.glyphText, { color: p.text2 }]}>{c.emoji}</Text>
                    </View>
                  }
                  title={t.payee}
                  subtitle={`${categoryName(data, t.cat)} · ${a?.name ?? ''}`}
                  amount={
                    <Figure
                      text={signFmt(t.amount, txCurrency(data, t))}
                      style={[s.amt, { color: moneyInk(t.amount, p) }]}
                    />
                  }
                  last={i === g.items.length - 1 && gi === days.length - 1}
                  onPress={() => nav.push({ name: 'editTransaction', id: t.id })}
                  accessibilityLabel={`${t.payee}, ${fmt(t.amount, txCurrency(data, t))}`}
                />
              );
            })}
          </View>
        )}
      />
    </Card>
  );
}

/* ---------------- categories ---------------- */

function CategoriesList({ cur, from, to }: { cur: CurrencyCode | null; from: string; to: string }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const money = cur ?? data.displayCurrency;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const groups = useMemo(() => {
    const range = { start: from, end: to, label: '' };
    const byCat: Record<string, Transaction[]> = {};
    for (const t of txInRange(data, range, cur)) {
      if (t.internal || t.amount >= 0) continue;
      (byCat[t.cat] ??= []).push(t);
    }
    return Object.entries(byCat)
      .map(([id, items]) => ({
        id,
        name: categoryName(data, id),
        items: items.slice().sort((a, b) => b.date.localeCompare(a.date)),
        value: items.reduce(
          (n, t) => n + (cur ? -t.amount : conv(-t.amount, txCurrency(data, t), data.displayCurrency, data.rates.gbpPerUnit)),
          0,
        ),
      }))
      .sort((a, b) => b.value - a.value);
  }, [data, cur, from, to]);
  return (
    <Card>
      <CardHead
        title="By category"
        question="What did each category cost?"
        meta={`${money} · ${groups.length} ${groups.length === 1 ? 'category' : 'categories'}`}
      />
      {groups.map((g, gi) => {
        const expanded = gi < 3 || open[g.id];
        return (
          <View key={g.id} style={gi === 0 ? null : [s.catGroup, { borderTopColor: p.separator }]}>
            <Pressable
              onPress={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))}
              accessibilityRole="button"
              accessibilityLabel={`${g.name}, ${fmt(g.value, money)}`}
              style={s.catHead}
            >
              <View style={[s.catSwatch, { backgroundColor: CHART_COLORS[gi % CHART_COLORS.length] }]} />
              <Text style={[s.catName, { color: p.text }]} numberOfLines={1}>
                {g.name}
              </Text>
              <Text style={[s.catCount, { color: p.text3 }]}>
                {`${g.items.length} ${g.items.length === 1 ? 'payment' : 'payments'}`}
              </Text>
              <Figure text={fmt(g.value, money)} style={[s.catValue, { color: p.text }]} />
            </Pressable>
            {expanded
              ? g.items.slice(0, 12).map((t, i) => {
                  const a = data.accounts.find((x) => x.id === t.accountId);
                  return (
                    <Row
                      key={t.id}
                      title={t.payee}
                      subtitle={`${a?.name ?? ''} · ${prettyDay(t.date)}`}
                      amount={
                        <Figure
                          text={signFmt(t.amount, txCurrency(data, t))}
                          style={[s.catRowAmt, { color: moneyInk(t.amount, p) }]}
                        />
                      }
                      last={i === Math.min(12, g.items.length) - 1}
                      onPress={() => nav.push({ name: 'editTransaction', id: t.id })}
                      accessibilityLabel={`${t.payee}, ${fmt(t.amount, txCurrency(data, t))}`}
                    />
                  );
                })
              : null}
          </View>
        );
      })}
    </Card>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  head: { marginBottom: 14 },
  back: { fontSize: type.small, fontFamily: font.bold },
  sub: { fontSize: type.small, fontFamily: font.regular, marginTop: 4, lineHeight: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  cardHeadText: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontFamily: font.bold, letterSpacing: -0.2 },
  cardQ: { fontSize: type.label, fontFamily: font.regular, marginTop: 2, lineHeight: 17 },
  cardMeta: { fontSize: type.tiny, fontFamily: font.medium },
  glyph: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  glyphText: { fontSize: 10.5, fontFamily: font.bold },
  amt: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'], textAlign: 'right' },
  amtSub: { fontSize: type.tiny, fontFamily: font.medium, marginTop: 2 },
  chev: { fontSize: 15, fontFamily: font.regular, marginLeft: 2 },
  note: { fontSize: type.small, fontFamily: font.regular, lineHeight: 18 },
  insight: { flexDirection: 'row', gap: 10, alignItems: 'stretch', borderWidth: 1, borderRadius: 13, paddingVertical: 11, paddingHorizontal: 13 },
  insightRule: { width: 3, borderRadius: 2 },
  insightText: { flex: 1, fontSize: type.small, fontFamily: font.regular, lineHeight: 18 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 14, marginBottom: 2 },
  dayName: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 1 },
  dayNet: { fontSize: type.tiny, fontFamily: font.medium, fontVariant: ['tabular-nums'] },
  catGroup: { borderTopWidth: 1, marginTop: 6, paddingTop: 10 },
  catHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  catSwatch: { width: 9, height: 9, borderRadius: 3 },
  catName: { flex: 1, minWidth: 0, fontSize: type.small, fontFamily: font.bold },
  catCount: { fontSize: 9.5, fontFamily: font.regular },
  catValue: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  catRowAmt: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'], textAlign: 'right' },
});
