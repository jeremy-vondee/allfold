/* Allfold — one window's spending, by category.

   Spending's ring answers "what took the most"; this page answers "and what was
   each one made of". It is the list the ring cannot draw: every category in the
   window, its total, and the payments behind it, newest first — so a figure on
   the Insight tab has a way down to the entries that produced it.

   The window and the currency arrive in the route id (`CUR|from|to`), because
   the period is the Insight tab's own state and a pushed screen has no way to
   read it. Nothing is stored: the page is a reading of the ledger as it is. */

import { StyleSheet, View } from 'react-native';

import { metric, type, font } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Figure, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { categoryById, categoryName } from '../logic/finance';
import { txInRange } from '../logic/finance';
import { plural } from '../logic/text';
import { figure, ROW_ROOM } from '../logic/money';
import { prettyDay } from '../logic/budgetPause';
import type { CurrencyCode, Transaction } from '../types';

export function SpendDetailScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;
  const [cur, from, to] = id.split('|') as [CurrencyCode, string, string];

  // One pass: the window's spending for this currency, grouped by category.
  const groups = new Map<string, Transaction[]>();
  let total = 0;
  for (const t of txInRange(data, { start: from, end: to, label: '' }, cur)) {
    if (t.amount >= 0) continue;
    total += Math.abs(t.amount);
    const list = groups.get(t.cat);
    if (list) list.push(t);
    else groups.set(t.cat, [t]);
  }
  const accountName = (id: string) => data.accounts.find((a) => a.id === id)?.name ?? '';
  const ranked = [...groups.entries()]
    .map(([cat, list]) => ({
      cat,
      list: list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
      spent: list.reduce((sum, t) => sum + Math.abs(t.amount), 0),
    }))
    .sort((a, b) => b.spent - a.spent);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={s.screen} contentContainerStyle={s.content}>
      <SectionHead title="By category" meta={`${cur} · ${ranked.length} ${plural('category', ranked.length)}`} />
      <Text style={[s.question, { color: p.text2 }]}>What did each category cost?</Text>
      <Card>
        {ranked.length === 0 ? (
          <Text style={[s.note, { color: p.text2 }]}>Nothing spent in {cur} in this window.</Text>
        ) : (
          <CappedList
            items={ranked}
            moreLabel="category"
            render={(g, gi) => {
              const cat = categoryById(data, g.cat);
              const share = total > 0 ? Math.round((g.spent / total) * 100) : 0;
              return (
                <View key={g.cat}>
                  <Row
                    avatar={<Avatar label={cat.emoji} />}
                    title={categoryName(data, g.cat)}
                    subtitle={`${g.list.length} ${plural('payment', g.list.length)} · ${share}%`}
                    amount={
                      <Figure
                        text={figure(g.spent, cur, ROW_ROOM)}
                        numberOfLines={1}
                        style={{
                          fontSize: type.body,
                          fontFamily: font.bold,
                          color: p.text,
                          fontVariant: ['tabular-nums'],
                        }}
                      />
                    }
                    last={g.list.length === 0 && gi === ranked.length - 1}
                  />
                  {/* A group is its own list, so the category cap does not bound
                      it: a month with 300 transactions on one category mounted 300
                      rows here. Five open, the rest behind Show more. */}
                  <CappedList
                    items={g.list}
                    initial={5}
                    step={20}
                    moreLabel="payment"
                    render={(t, i) => (
                    <Row
                      key={t.id}
                      last={i === g.list.length - 1 && gi === ranked.length - 1}
                      onPress={() => nav.push({ name: 'editTransaction', id: t.id })}
                      avatar={<View style={s.dotBox}><View style={[s.dot, { backgroundColor: p.text3 }]} /></View>}
                      title={t.payee}
                      subtitle={`${accountName(t.accountId)} · ${prettyDay(t.date)}`}
                      amount={
                        <Figure
                          text={figure(t.amount, cur, ROW_ROOM)}
                          numberOfLines={1}
                          style={{
                            fontSize: type.body,
                            fontFamily: font.bold,
                            color: p.neg,
                            fontVariant: ['tabular-nums'],
                          }}
                        />
                      }
                      right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                    />
                    )}
                  />
                </View>
              );
            }}
          />
        )}
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  note: { fontSize: type.small, marginBottom: 16 },
  question: { fontSize: type.small, marginTop: -4, marginBottom: 16 },
  // A payment under its category is one entry in that category, not another
  // category: the dot marks it as a line in the list, and the category's own
  // glyph stays on the header. The box matches an Avatar so the titles align.
  dotBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chev: { fontSize: 20 },
});
