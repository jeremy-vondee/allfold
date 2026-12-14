/* Allfold — the debt planner.

   It was the second section of Goals, under the reasoning that a debt is a goal
   with terms on it. It is not: a goal is money you are putting away, a debt is
   money you owe, and the two were read as one page of savings with a debts block
   bolted to the foot. It is its own row on More now, and its own page.

   Each debt is a card that opens the debt's own screen, which carries the
   schedule, the interest and what is left. Nothing here computes: `debtOf` does,
   and the row and the screen behind it read the same function. */

import { StyleSheet } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Figure, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { ymd } from '../logic/finance';
import { debtOf } from '../logic/debt';
import { prettyDay } from '../logic/budgetPause';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

const LIST_ROWS = 20;

export function DebtsScreen() {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const debts = (data.goals ?? [])
    .filter((g) => g.debt)
    .map((g) => ({ goal: g, figures: debtOf(g, data.transactions, ymd(data.today)) }));

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      <SectionHead
        title={t('more.debt')}
        action={t('debt.add')}
        onAction={() => nav.push({ name: 'editDebt', id: 'new' })}
      />
      {debts.length > 0 ? (
        <CappedList
          items={debts}
          initial={LIST_ROWS}
          moreLabel="debt"
          render={({ goal, figures }) => {
            const status =
              figures.status === 'completed' ? 'Completed' : figures.status === 'paused' ? 'Paused' : 'Active';
            const line =
              figures.status === 'completed'
                ? 'Cleared'
                : figures.missed > 0
                  ? figures.missed === 1
                    ? '1 payment missed'
                    : `${figures.missed} payments missed`
                  : figures.nextPayment
                    ? `Next payment ${prettyDay(figures.nextPayment.date)}`
                    : 'No payment planned';
            return (
              <Card key={goal.id}>
                <Row
                  avatar={<Avatar label={goal.emoji} />}
                  title={goal.name}
                  subtitle={`${status} · ${line}`}
                  amount={
                    <Figure
                      text={figure(figures.owed, goal.currency, ROW_ROOM)}
                      style={[s.amtValue, { color: figures.status === 'completed' ? p.pos : p.text }]}
                    />
                  }
                  amountSub="owed"
                  onPress={() => nav.push({ name: 'debt', id: goal.id })}
                  accessibilityLabel={`Open the ${goal.name} debt`}
                />
              </Card>
            );
          }}
        />
      ) : (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No debts yet. Add what you owe and the app tracks the interest and what is left.
          </Text>
          <Button label={t('debt.add')} onPress={() => nav.push({ name: 'editDebt', id: 'new' })} />
        </Card>
      )}
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  amtValue: { fontSize: type.body, fontFamily: font.bold },
});
