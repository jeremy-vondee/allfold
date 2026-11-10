/* Allfold — Budgets.

   Ported from the prototype's screenBudgets. The bar turns amber near the limit
   and red past it, so the state is readable before the number is.

   The screen owns both halves of "what you planned": a budget is a monthly
   limit against a category, and a planned payment is a single amount expected to
   move on a date. Both are edited in place — tapping a budget opens its limit,
   tapping a payment opens it — and both are added from here, so the two things a
   user plans live on one screen rather than being split across the app. */

import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Figure, Hero, HeroAmount, HeroLabel, HeroRow, MaybeHidden, Progress, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { categoryById, categoryName, plannedFor } from '../logic/finance';
import { figure, HERO_ROOM, ROW_ROOM, signFmt } from '../logic/money';
import { Text } from '../ui/Text';

export function BudgetsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;
  const cur = app.displayCurrency;

  const totals = data.budgets.reduce(
    (acc, b) => ({ limit: acc.limit + b.limit, spent: acc.spent + b.spent }),
    { limit: 0, spent: 0 },
  );
  const remaining = totals.limit - totals.spent;

  // The payments due inside the forecast window, each shown in its own currency.
  const upcoming = plannedFor(data);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>BUDGETED THIS MONTH</HeroLabel>
        <HeroAmount text={figure(totals.spent, cur, HERO_ROOM)} />
        <HeroRow
          cells={[
            ['Of', figure(totals.limit, cur, HERO_ROOM), undefined],
            ['Remaining', figure(remaining, cur, HERO_ROOM), remaining >= 0 ? 'pos' : 'neg'],
          ]}
        />
      </Hero>

      <SectionHead title="BUDGETS" action="Add" onAction={() => nav.push({ name: 'editBudget', id: 'new' })} />
      {data.budgets.map((b) => {
        const c = categoryById(data, b.cat);
        const left = b.limit - b.spent;
        const over = b.spent > b.limit;
        return (
          <Card key={b.id} onPress={() => nav.push({ name: 'editBudget', id: b.cat })}>
            <View style={s.rowTop}>
              <Avatar label={c.emoji} />
              <View style={s.meta}>
                <Text style={[s.title, { color: p.text }]}>{categoryName(data, b.cat)}</Text>
                <MaybeHidden><Text style={[s.sub, { color: p.text2 }]}>
                  {figure(b.spent, cur, ROW_ROOM)} of {figure(b.limit, cur, ROW_ROOM)}
                </Text></MaybeHidden>
              </View>
              <View style={s.amt}>
                <Figure text={figure(left, cur, ROW_ROOM)} style={[s.amtValue, { color: over ? p.neg : p.text }]} numberOfLines={1} />
                <Text style={[s.amtSub, { color: p.text2 }]}>{over ? 'over' : 'left'}</Text>
              </View>
            </View>
            <Progress value={b.spent / b.limit} warnAt={0.85} />
          </Card>
        );
      })}

      {data.budgets.length === 0 ? (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No budgets yet. Set one to track a category against a limit.
          </Text>
          <Button label="Add a budget" onPress={() => nav.push({ name: 'editBudget', id: 'new' })} />
        </Card>
      ) : null}

      <SectionHead
        title="PLANNED PAYMENTS"
        action="Add"
        onAction={() => nav.push({ name: 'editPlanned', id: 'new' })}
      />
      <Card>
        {upcoming.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            Nothing planned in the next 30 days. Add rent, a subscription or a salary to
            forecast your balance.
          </Text>
        ) : (
          upcoming.map((pl, i) => {
            const c = categoryById(data, pl.cat);
            return (
              <Row
                key={pl.id}
                last={i === upcoming.length - 1}
                onPress={() => nav.push({ name: 'editPlanned', id: pl.id })}
                avatar={<Avatar label={c.emoji} />}
                title={pl.payee}
                subtitle={`${categoryName(data, pl.cat)} · ${pl.freq} · ${pl.next}`}
                amount={
                  <Figure
                    text={signFmt(pl.amount, pl.currency)}
                    style={{ fontFamily: font.bold, fontSize: type.body, color: pl.amount < 0 ? p.neg : p.pos }}
                  />
                }
              />
            );
          })
        )}
        <Button
          label="Add a planned payment"
          variant="ghost"
          onPress={() => nav.push({ name: 'editPlanned', id: 'new' })}
        />
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 96 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  meta: { flex: 1, minWidth: 0 },
  title: { fontSize: type.body, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  amt: { alignItems: 'flex-end' },
  amtValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  amtSub: { fontSize: 12 },
});
