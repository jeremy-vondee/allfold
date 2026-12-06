/* Allfold — one savings goal, opened.

   The screen the feature exists for: how far along the goal is, what to put in
   each month to still land on the date, and the top-ups that built it up.

   Three things, in the order they matter:

   - the **bar**, with what is saved against the target;
   - the **monthly figure** — the least to set aside each month to reach the
     target on time. It is derived (`minPerMonth`), never stored, so it moves as
     the target, the saved total or the date changes, and it never disagrees with
     the bar beside it;
   - the **top-ups**, each one a row that opens the amount's own record, and the
     Add button that puts more in. A goal's saved total *is* the sum of these, so
     the list is not decoration — it is the figure.

   An edit icon sits in the header and opens the goal editor, which is how the
   name, target, currency and date are changed. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, HERO_INK, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Card, CappedList, Figure, Hero, HeroAmount, HeroLabel, HeroRow, Progress, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button, DateField, Field, Notice, Sheet, TextField } from '../ui/forms';
import { Icon } from '../ui/Icon';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { figure, fmt, HERO_ROOM, ROW_ROOM } from '../logic/money';
import { contributionsFor, describeGoalDue, goalProgress } from '../logic/goals';
import { goalContributionsOf, goalsOf, ymd } from '../logic/finance';
import { Text } from '../ui/Text';

export function GoalScreen({ id }: { id: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;
  const [adding, setAdding] = useState(false);

  const goal = goalsOf(data).find((g) => g.id === id);
  if (!goal) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>{t('gl.missing')}</Text>
      </View>
    );
  }

  const all = goalContributionsOf(data);
  const progress = goalProgress(goal, all, data.today);
  const contributions = contributionsFor(all, goal.id).reverse();

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <View style={s.heroTop}>
          <HeroLabel>{goal.emoji} {goal.name.toUpperCase()}</HeroLabel>
          {/* The edit icon: the goal opened is where it is changed. It sits in
              the header, the one place a pushed screen puts its own action. */}
          <Pressable
            onPress={() => nav.push({ name: 'editGoal', id: goal.id })}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('a.editGoal')}
          >
            <Icon name="pencil" size={19} color={HERO_INK} />
          </Pressable>
        </View>
        <HeroAmount text={figure(progress.saved, goal.currency, HERO_ROOM)} />
        <HeroRow
          cells={[
            ['Target', figure(goal.target, goal.currency, HERO_ROOM), undefined],
            ['To go', figure(progress.remaining, goal.currency, HERO_ROOM), progress.reached ? 'pos' : undefined],
          ]}
        />
      </Hero>

      <Card>
        <View style={s.barRow}>
          <Text style={[s.barLabel, { color: p.text2 }]}>{describeGoalDue(progress)}</Text>
          <Text style={[s.barPct, { color: progress.reached ? p.pos : p.text }]}>
            {Math.round(progress.fraction * 100)}%
          </Text>
        </View>
        {/* A goal fills towards a good thing, so its bar takes the accent and the
            "reached" green — never the amber and red a budget bar warns with. */}
        <Progress
          value={progress.fraction}
          color={progress.paused ? p.text3 : progress.reached ? p.pos : p.accent}
        />

        <Figure
          text={
            progress.paused
              ? 'Paused'
              : progress.reached
                ? t('gl.reached')
                : `${fmt(progress.minPerMonth, goal.currency)} a month`
          }
          style={[s.monthly, { color: progress.paused ? p.text2 : p.text }]}
        />
        <Text style={[s.monthlyHint, { color: p.text2 }]}>
          {progress.paused
            ? 'Everything saved stays where it is. Resume it below to start chasing it again.'
            : progress.reached
              ? `Saved ${figure(progress.saved, goal.currency, ROW_ROOM)} of ${figure(goal.target, goal.currency, ROW_ROOM)} — nothing more to add.`
              : progress.monthsLeft > 0
                ? `To reach ${figure(goal.target, goal.currency, ROW_ROOM)} by ${goal.due}, over ${progress.monthsLeft} ${progress.monthsLeft === 1 ? 'month' : 'months'}.`
                : `The target date has passed with ${figure(progress.remaining, goal.currency, ROW_ROOM)} still to save.`}
        </Text>
      </Card>

      {/* Step away, or start again. The same footer a budget row carries, on the
          screen the goal is opened on: a paused goal keeps every figure it had,
          so the only thing that changes is the monthly ask and the reminders. */}
      <Card>
        <View style={s.pauseRow}>
          <Pressable
            onPress={() => (progress.paused ? app.resumeGoal(goal.id) : app.pauseGoal(goal.id))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${progress.paused ? 'Resume' : 'Pause'} the ${goal.name} goal`}
          >
            <Text style={[s.pauseAction, { color: p.accent }]}>
              {progress.paused ? 'Resume this goal' : 'Pause this goal'}
            </Text>
          </Pressable>
          {(goal.pauses?.length ?? 0) > 0 ? (
            <Pressable
              onPress={() => nav.push({ name: 'goalPauses', id: goal.id })}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`See the pause history of the ${goal.name} goal`}
            >
              <Text style={[s.pauseAction, { color: p.text2 }]}>
                {progress.paused ? 'Paused · see history' : 'Pause history'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Card>

      <SectionHead title={t('gl.topUps')} action={t('gl.add')} onAction={() => setAdding(true)} />
      <Card>
        {contributions.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            Nothing put in yet. Add an amount to start building this goal up.
          </Text>
        ) : (
          <CappedList
            items={contributions}
            moreLabel="top-up"
            render={(c, i) => (
              <Row
                key={c.id}
                last={i === contributions.length - 1}
                avatar={undefined}
                title={c.date}
                subtitle={i === 0 ? t('gl.mostRecent') : undefined}
                amount={
                  <Figure
                    text={`+${figure(c.amount, goal.currency, ROW_ROOM)}`}
                    style={{ fontFamily: font.bold, fontSize: type.body, color: p.pos }}
                  />
                }
                right={
                  <Pressable
                    onPress={() => app.deleteGoalContribution(c.id)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove top-up of ${fmt(c.amount, goal.currency)} on ${c.date}`}
                  >
                    <Icon name="close" size={18} color={p.text3} />
                  </Pressable>
                }
              />
            )}
          />
        )}
        <Button label={t('gl.addTopUp')} variant="ghost" onPress={() => setAdding(true)} />
      </Card>

      {adding ? <ContributionSheet goalId={goal.id} currency={goal.currency} onClose={() => setAdding(false)} /> : null}
    </PullToRefresh>
  );
}

/** The add-a-top-up sheet. Kept beside the screen that opens it rather than in
    the shared editors: it is one amount and one date, and it belongs to the goal
    it is opened from. */
function ContributionSheet({ goalId, currency, onClose }: { goalId: string; currency: string; onClose: () => void }) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(ymd(app.data.today));
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0;

  const save = () => {
    if (!valid) {
      setError(t('gl.errAmount'));
      return;
    }
    const result = app.addGoalContribution({ goalId, amount: parsed, date });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  };

  return (
    <Sheet onClose={onClose} title={t('gl.addToGoal')} subtitle={t('gl.moneyIn', { cur: currency })}>
      <Field label={`Amount · ${currency}`}>
        <TextField value={amount} onChangeText={setAmount} money={currency} placeholder="0.00" autoFocus />
      </Field>
      <Field label="Date">
        <DateField value={date} onChange={setDate} accessibilityLabel={t('a.topUpDate')} />
      </Field>
      <Text style={[s.sheetHint, { color: p.text2 }]}>
        Each top-up is a record of its own. The goal’s saved total is their sum, so it
        always matches what you see here.
      </Text>
      {error ? <Notice message={error} /> : null}
      <Button label={t('gl.add')} onPress={save} disabled={!valid} />
      <Button label={t('gl.cancel')} variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  wrap: { flex: 1, padding: metric.pad },
  content: { paddingHorizontal: metric.pad, paddingBottom: 96 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  barRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 },
  barLabel: { fontSize: type.label, fontFamily: font.bold },
  barPct: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  monthly: { fontSize: type.heading, fontFamily: font.bold, marginTop: 14 },
  monthlyHint: { fontSize: type.label, marginTop: 4, lineHeight: 18 },
  sheetHint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
  pauseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pauseAction: { fontSize: type.label, fontFamily: font.bold },
});
