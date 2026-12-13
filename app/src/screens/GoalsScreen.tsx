/* Allfold — Goals.

   Every goal, its bar and what it asks of you each month. A goal was the third
   section of the Budgets tab; it is its own page now, reached from More, because
   a monthly cap and an amount to reach by a date are two different questions and
   the Budgets tab was stacking seven lists.

   A goal is a card with a pressable body and a pressable footer, because it
   carries two things: open it, and step away from it. A paused goal keeps its
   bar and its figures — the money already in is a fact — and only loses the
   monthly figure it was asking for. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Figure, MaybeHidden, Progress, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { goalContributionsOf, goalsOf, ymd } from '../logic/finance';
import { debtOf } from '../logic/debt';
import { prettyDay } from '../logic/budgetPause';
import { describeGoalDue, goalsWithProgress } from '../logic/goals';
import { peopleCount, peopleLine } from '../logic/sharedGoal';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

const LIST_ROWS = 20;

export function GoalsScreen() {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  // Read from the same module the goal's own screen uses, so a row here and the
  // goal it opens cannot disagree. A debt is a goal with terms on it, so it is
  // kept out of the savings list and listed below in its own section — a debt is
  // money owed, not money saved, and mixing the two would read as progress.
  const goals = goalsWithProgress(
    goalsOf(data).filter((g) => !g.debt),
    goalContributionsOf(data),
    data.today,
  );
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
        title={t('b.goals')}
        action={t('b.add')}
        onAction={() => nav.push({ name: 'editGoal', id: 'new' })}
      />
      {goals.length > 0 ? (
        <>
          <CappedList
            items={goals}
            initial={LIST_ROWS}
            moreLabel="goal"
            render={(gp) => (
              <Card key={gp.goal.id}>
                <Pressable
                  onPress={() => nav.push({ name: 'goal', id: gp.goal.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`Open the ${gp.goal.name} goal`}
                >
                  <View style={s.rowTop}>
                    <Avatar label={gp.goal.emoji} />
                    <View style={s.meta}>
                      <Text style={[s.title, { color: gp.paused ? p.text2 : p.text }]}>{gp.goal.name}</Text>
                      <MaybeHidden>
                        <Text style={[s.sub, { color: p.text2 }]}>
                          {/* A shared goal's row reads "Shared · 2 · £2,360 to go"
                              — the count of people is on the row and the split
                              itself is on the card behind it. */}
                          {[
                            gp.goal.shared ? `Shared · ${peopleCount(gp.goal)}` : peopleLine(gp.goal),
                            gp.goal.shared
                              ? gp.reached
                                ? 'Reached'
                                : `${figure(gp.remaining, gp.goal.currency, ROW_ROOM)} to go`
                              : describeGoalDue(gp),
                            gp.goal.shared || gp.paused || gp.reached
                              ? null
                              : gp.monthsLeft > 0
                                  ? `${figure(gp.minPerMonth, gp.goal.currency, ROW_ROOM)}/mo`
                                  : 'past due',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </MaybeHidden>
                    </View>
                    <View style={s.amt}>
                      <Figure
                        text={figure(gp.saved, gp.goal.currency, ROW_ROOM)}
                        style={[s.amtValue, { color: gp.paused ? p.text2 : gp.reached ? p.pos : p.text }]}
                        numberOfLines={1}
                      />
                      <Text style={[s.amtSub, { color: p.text2 }]}>
                        of {figure(gp.goal.target, gp.goal.currency, ROW_ROOM)}
                      </Text>
                    </View>
                  </View>
                  <Progress
                    value={gp.fraction}
                    color={gp.paused ? p.text3 : gp.reached ? p.pos : p.accent}
                  />
                </Pressable>
                <View style={[s.pauseRow, { borderTopColor: p.separator }]}>
                  {/* A shared goal's pause is per person, so this row pauses
                      *your side* — pausing the goal itself is not a thing a
                      shared goal has, and doing it here would close the goal for
                      the other person too. */}
                  <Pressable
                    onPress={() =>
                      gp.goal.shared
                        ? gp.paused
                          ? app.resumeMySide(gp.goal.id)
                          : app.pauseMySide(gp.goal.id)
                        : gp.paused
                          ? app.resumeGoal(gp.goal.id)
                          : app.pauseGoal(gp.goal.id)
                    }
                    hitSlop={8}
                    style={s.pauseTap}
                    accessibilityRole="button"
                    accessibilityLabel={
                      gp.goal.shared
                        ? `${gp.paused ? 'Resume' : 'Pause'} your side of the ${gp.goal.name} goal`
                        : `${gp.paused ? 'Resume' : 'Pause'} the ${gp.goal.name} goal`
                    }
                  >
                    <Text style={[s.pauseAction, { color: p.accent }]}>
                      {gp.goal.shared ? (gp.paused ? 'Resume my side' : 'Pause my side') : gp.paused ? 'Resume' : 'Pause'}
                    </Text>
                  </Pressable>
                  {(gp.goal.pauses?.length ?? 0) > 0 ? (
                    <Pressable
                      onPress={() => nav.push({ name: 'goalPauses', id: gp.goal.id })}
                      hitSlop={8}
                      style={s.pauseTap}
                      accessibilityRole="button"
                      accessibilityLabel={`See the pause history of the ${gp.goal.name} goal`}
                    >
                      <Text style={[s.pauseAction, { color: p.text2 }]}>
                        {gp.paused ? 'Paused · see history' : 'Pause history'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </Card>
            )}
          />
          <Button label={t('b.addGoal')} variant="ghost" onPress={() => nav.push({ name: 'editGoal', id: 'new' })} />
        </>
      ) : (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No goals yet. Set an amount to save by a date and the app works out what to
            put in each month.
          </Text>
          <Button label={t('b.addGoal')} onPress={() => nav.push({ name: 'editGoal', id: 'new' })} />
        </Card>
      )}
      <SectionHead
        title="Debts"
        action="Add a debt"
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
                  amount={<Figure text={figure(figures.owed, goal.currency, ROW_ROOM)} style={[s.amtValue, { color: figures.status === 'completed' ? p.pos : p.text }]} />}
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
          <Button label="Add a debt" onPress={() => nav.push({ name: 'editDebt', id: 'new' })} />
        </Card>
      )}
      {/* The way in for a phone: a link opened in a browser lands on the join
          screen by itself, but a phone has no address bar, so the same screen is
          reachable from here and takes the link pasted into it. */}
      <Button
        label={t('gl.joinHint')}
        variant="ghost"
        onPress={() => nav.push({ name: 'join', id: '' })}
      />
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  meta: { flex: 1, minWidth: 0 },
  title: { fontSize: type.body, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  /* The footer strip: one hairline above it so the two actions read as the
     card's own, and a row rather than a column so a short card stays short. */
  pauseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 10,
  },
  pauseAction: { fontSize: type.label, fontFamily: font.bold },
  /* A text link is 17px tall; the padding makes it a 43px target and the
     negative margin keeps the row's own height. */
  pauseTap: { paddingVertical: 14, marginVertical: -13 },
  amt: { alignItems: 'flex-end' },
  amtValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  amtSub: { fontSize: type.tiny },
});
