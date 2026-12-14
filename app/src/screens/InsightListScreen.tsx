/* Allfold — the list behind an Insight page's "All N" link.

   Every Insight page shows three rows and a link, because a page that fits one
   screen is the design; the link is where the rest lives. One screen serves all
   four lists (wallets, transactions, due payments, currencies) rather than four
   near-identical files: they are the same shape — a card, a count, a question,
   rows — and the differences are in what a row says.

   The window, the currency and the wallet scope arrive in the route id
   (`kind|CUR|from|to|scope`), because they are the Insight tab's own state and a
   pushed screen cannot read it. Nothing is stored: each list is a reading of the
   ledger as it is. */

import { StyleSheet, View } from 'react-native';

import { metric, type, font } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Figure, Row } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { conv } from '../logic/money';
import {
  categoryById,
  categoryName,
  currencyTotals,
  daysUntil,
  netWorth,
  plannedAmount,
  plannedFor,
  plannedTotal,
  txInRange,
  walletValue,
  ymd,
} from '../logic/finance';
import { figure, ROW_ROOM, signFmt } from '../logic/money';
import { prettyDay } from '../logic/budgetPause';
import { plannedNextDue } from '../logic/planned';
import type { CurrencyCode, Transaction } from '../types';
import type { Scope } from '../logic/finance';

export type InsightListKind = 'wallets' | 'transactions' | 'due' | 'currencies';

export function InsightListScreen({ id }: { id: string }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const [kind, curRaw, from, to, scope] = id.split('|');
  const cur = curRaw ? (curRaw as CurrencyCode) : null;
  return (
    <PullToRefresh onRefresh={app.refreshAll}>
      <View style={s.content}>
        {kind === 'wallets' ? <WalletsList /> : null}
        {kind === 'transactions' ? <TransactionsList cur={cur} from={from} to={to} scope={(scope || 'all') as Scope} /> : null}
        {kind === 'due' ? <DueList cur={cur} /> : null}
        {kind === 'currencies' ? <CurrenciesList cur={cur} /> : null}
        {!['wallets', 'transactions', 'due', 'currencies'].includes(kind) ? (
          <Card>
            <Text style={[s.note, { color: p.text2 }]}>{`Nothing to list for "${kind}".`}</Text>
          </Card>
        ) : null}
      </View>
    </PullToRefresh>
  );
}

/** A card's head: what the list is, and how many rows it holds. */
function Head({ title, meta, question }: { title: string; meta?: string; question: string }) {
  const { palette: p } = useTheme();
  return (
    <>
      <View style={s.cardHead}>
        <Text style={[s.cardTitle, { color: p.text }]}>{title}</Text>
        {meta ? <Text style={[s.cardMeta, { color: p.text3 }]}>{meta}</Text> : null}
      </View>
      <Text style={[s.cardQ, { color: p.text2 }]}>{question}</Text>
    </>
  );
}

function WalletsList() {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  // Converted before it is sorted: 1,850,000 naira is not more than £47,878,
  // and ordering on the nominal figure puts a yen wallet above a sterling one.
  const worth = (w: (typeof data.wallets)[number]) =>
    conv(walletValue(data, w), w.currency, data.displayCurrency, data.rates.gbpPerUnit);
  const wallets = data.wallets.slice().sort((a, b) => worth(b) - worth(a));
  return (
    <Card>
      <Head
        title="By wallet"
        meta={`${wallets.length} ${wallets.length === 1 ? 'wallet' : 'wallets'}`}
        question="Which wallet holds what?"
      />
      <CappedList
        items={wallets}
        initial={20}
        moreLabel="wallet"
        render={(w, i) => (
          <Row
            key={w.id}
            last={i === wallets.length - 1}
            onPress={() => nav.push({ name: 'wallet', id: w.id })}
            avatar={<Avatar label={w.name.slice(0, 2)} />}
            title={w.name}
            subtitle={`${w.currency}${w.investment ? ' · investments' : ''}`}
            amount={
              <Figure
                text={figure(walletValue(data, w), w.currency, ROW_ROOM)}
                style={[s.amount, { color: p.text }]}
              />
            }
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
          />
        )}
      />
    </Card>
  );
}

/** A day's worth of rows, with the day's own net in its head. */
type DayItem = { day: string; tx: Transaction[] };

function TransactionsList({
  cur,
  from,
  to,
  scope,
}: {
  cur: CurrencyCode | null;
  from: string;
  to: string;
  scope: Scope;
}) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const txs = txInRange(data, { start: from, end: to, label: '' }, cur, scope)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  const days: DayItem[] = [];
  for (const tx of txs) {
    const last = days[days.length - 1];
    if (last && last.day === tx.date) last.tx.push(tx);
    else days.push({ day: tx.date, tx: [tx] });
  }
  const total = txs.reduce((n, tx) => n + tx.amount, 0);
  const curOf = (tx: Transaction) => data.accounts.find((a) => a.id === tx.accountId)?.currency;
  const money = cur ?? data.displayCurrency;
  return (
    <Card>
      <Head
        title="Transactions"
        meta={`${money} · ${txs.length} this window`}
        question="What happened, in order?"
      />
      {txs.length === 0 ? (
        <Text style={[s.note, { color: p.text2 }]}>Nothing in this window.</Text>
      ) : (
        <CappedList
          items={days}
          initial={8}
          moreLabel="day"
          render={(d, i) => {
            const net = d.tx.reduce((n, tx) => n + tx.amount, 0);
            return (
              <View key={d.day} style={i === days.length - 1 ? undefined : s.dayBlock}>
                <View style={s.dayHead}>
                  <Text style={[s.dayLabel, { color: p.text2 }]}>{prettyDay(d.day)}</Text>
                  <Text style={[s.dayMeta, { color: p.text3 }]}>
                    {`${d.tx.length} ${d.tx.length === 1 ? 'payment' : 'payments'} · ${signFmt(net, curOf(d.tx[0]) ?? money)}`}
                  </Text>
                </View>
                {d.tx.map((tx) => {
                  const c = categoryById(data, tx.cat);
                  const acct = data.accounts.find((a) => a.id === tx.accountId);
                  return (
                    <Row
                      key={tx.id}
                      onPress={() => nav.push({ name: 'editTransaction', id: tx.id })}
                      avatar={<Text style={s.glyph}>{c.emoji}</Text>}
                      title={tx.payee}
                      subtitle={`${categoryName(data, tx.cat)}${acct ? ` · ${acct.name}` : ''}`}
                      amount={
                        <Figure
                          text={signFmt(tx.amount, acct?.currency ?? money)}
                          style={[s.amount, { color: tx.amount < 0 ? p.text : p.pos }]}
                        />
                      }
                    />
                  );
                })}
              </View>
            );
          }}
        />
      )}
      <Text style={[s.note, { color: p.text3, marginTop: 10 }]}>
        {`Net for the window: ${signFmt(total, money)}.`}
      </Text>
    </Card>
  );
}

function DueList({ cur }: { cur: CurrencyCode | null }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const rows = plannedFor(data, cur, data.today);
  const money = cur ?? data.displayCurrency;
  return (
    <Card>
      <Head
        title="Due in 30 days"
        meta={`${money} · ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}`}
        question="What is due, and when?"
      />
      {rows.length === 0 ? (
        <Text style={[s.note, { color: p.text2 }]}>Nothing due in the next 30 days.</Text>
      ) : (
        <CappedList
          items={rows}
          initial={20}
          moreLabel="payment"
          render={(pl, i) => {
            const due = plannedNextDue(pl, ymd(data.today));
            const d = daysUntil(due, data.today);
            const amount = plannedAmount(data, pl, true);
            return (
              <Row
                key={pl.id}
                last={i === rows.length - 1}
                onPress={() => nav.push({ name: 'plannedPayment', id: pl.id })}
                avatar={<Avatar label={pl.payee.slice(0, 2)} />}
                title={pl.payee}
                subtitle={`${categoryName(data, pl.cat)} · ${prettyDay(due)}`}
                amount={
                  <Figure
                    text={signFmt(amount, pl.currency)}
                    style={[s.amount, { color: amount < 0 ? p.neg : p.pos }]}
                  />
                }
                amountSub={
                  <Text style={[s.amountSub, { color: p.text2 }]}>
                    {d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 0 ? `${-d} days ago` : `in ${d} days`}
                  </Text>
                }
                right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
              />
            );
          }}
        />
      )}
      <Text style={[s.note, { color: p.text3, marginTop: 10 }]}>
        {`Out in the window: ${signFmt(plannedTotal(data, rows.filter((pl) => pl.amount < 0), true), money)}.`}
      </Text>
    </Card>
  );
}

function CurrenciesList({ cur }: { cur: CurrencyCode | null }) {
  const { data } = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const codes = cur ? [cur] : [...new Set(data.accounts.map((a) => a.currency))].sort();
  const rows = codes.map((c) => ({ c, tot: currencyTotals(data, c, data.today) }));
  return (
    <Card>
      <Head
        title="Currencies"
        meta={String(rows.length)}
        question="What is in each currency?"
      />
      {rows.length === 0 ? (
        <Text style={[s.note, { color: p.text2 }]}>No accounts yet.</Text>
      ) : (
        <CappedList
          items={rows}
          initial={20}
          moreLabel="currency"
          render={(r, i) => (
            <Row
              key={r.c}
              last={i === rows.length - 1}
              onPress={() => nav.push({ name: 'currency', id: r.c })}
              avatar={<Avatar label={r.c.slice(0, 2)} />}
              title={r.c}
              subtitle={`${r.tot.accounts} ${r.tot.accounts === 1 ? 'account' : 'accounts'} · cash ${figure(r.tot.balance, r.c, 8)} · invested ${figure(r.tot.invested, r.c, 8)}`}
              amount={
                <Figure text={figure(r.tot.value, r.c, ROW_ROOM)} style={[s.amount, { color: p.text }]} />
              }
              right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            />
          )}
        />
      )}
      <Text style={[s.note, { color: p.text3, marginTop: 10 }]}>
        {`Converted into ${data.displayCurrency}: ${figure(netWorth(data), data.displayCurrency, ROW_ROOM)}.`}
      </Text>
    </Card>
  );
}

const s = StyleSheet.create({
  content: { paddingTop: 16, paddingBottom: 24 },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardTitle: { fontSize: type.heading, fontFamily: font.bold },
  cardMeta: { fontSize: type.tiny },
  cardQ: { fontSize: type.small, marginTop: 2, marginBottom: 8 },
  amount: { fontFamily: font.bold, fontSize: type.body, fontVariant: ['tabular-nums'] },
  amountSub: { fontSize: type.tiny, marginTop: 2 },
  chev: { fontSize: 18, marginLeft: 6 },
  glyph: { fontSize: 17 },
  note: { fontSize: type.small },
  dayBlock: { marginBottom: 10 },
  dayHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: metric.pad,
    paddingTop: 8,
    paddingBottom: 4,
  },
  dayLabel: { fontSize: type.tiny, fontFamily: font.bold, textTransform: 'uppercase', letterSpacing: 0.6 },
  dayMeta: { fontSize: type.tiny, fontVariant: ['tabular-nums'] },
});
