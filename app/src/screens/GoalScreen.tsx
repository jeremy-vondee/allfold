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
   name, target, currency and date are changed.

   A **shared** goal shows the same three things differently: the bar becomes a
   ring with one arc per person, the top-ups gain whose they are, and the pause
   acts on *your side* rather than on the goal. That last one is the whole
   feature: pausing your side must leave the other person's plan, the target and
   the money already in exactly where they were. */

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
import { committedMonthly, goalSlices, isShared, myPaused, pauseSentence, peopleOf } from '../logic/sharedGoal';
import { GoalRing, sliceColour } from '../ui/GoalRing';
import { goalContributionsOf, goalsOf, ymd } from '../logic/finance';
import type { Goal } from '../types.ts';
import type { GoalSlice } from '../logic/sharedGoal';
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
  const shared = isShared(goal);
  const slices = shared ? goalSlices(goal, all) : [];
  const minePaused = shared ? myPaused(goal) : progress.paused;
  const monthly = shared ? committedMonthly(goal) : null;
  const nameOf = (by?: string) =>
    by ? (peopleOf(goal).find((x) => x.id === by)?.name ?? 'Someone') : 'You';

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

      {shared ? (
        <SharedCard goal={goal} saved={progress.saved} slices={slices} />
      ) : null}

      <Card>
        <View style={s.barRow}>
          <Text style={[s.barLabel, { color: p.text2 }]}>{describeGoalDue(progress)}</Text>
          {shared ? null : (
            <Text style={[s.barPct, { color: progress.reached ? p.pos : p.text }]}>
              {Math.round(progress.fraction * 100)}%
            </Text>
          )}
        </View>
        {/* A goal fills towards a good thing, so its bar takes the accent and the
            "reached" green — never the amber and red a budget bar warns with. */}
        {shared ? null : (
          <Progress
            value={progress.fraction}
            color={progress.paused ? p.text3 : progress.reached ? p.pos : p.accent}
          />
        )}

        <Figure
          text={
            minePaused
              ? 'Paused'
              : progress.reached
                ? t('gl.reached')
                : monthly && monthly.total > 0
                  ? `${fmt(monthly.total, goal.currency)} a month`
                  : `${fmt(progress.minPerMonth, goal.currency)} a month`
          }
          style={[s.monthly, { color: minePaused ? p.text2 : p.text }]}
        />
        <Text style={[s.monthlyHint, { color: p.text2 }]}>
          {shared && monthly
            ? monthlyHintText(monthly.total, progress.minPerMonth, goal.currency, progress.reached, minePaused)
            : minePaused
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
            onPress={() =>
              shared
                ? minePaused
                  ? app.resumeMySide(goal.id)
                  : app.pauseMySide(goal.id)
                : progress.paused
                  ? app.resumeGoal(goal.id)
                  : app.pauseGoal(goal.id)
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              shared
                ? `${minePaused ? 'Resume' : 'Pause'} your side of the ${goal.name} goal`
                : `${progress.paused ? 'Resume' : 'Pause'} the ${goal.name} goal`
            }
          >
            <Text style={[s.pauseAction, { color: p.accent }]}>
              {shared
                ? minePaused
                  ? 'Resume my side'
                  : 'Pause my side'
                : progress.paused
                  ? 'Resume this goal'
                  : 'Pause this goal'}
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
                {minePaused ? 'Paused · see history' : 'Pause history'}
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
                subtitle={
                  shared
                    ? `${nameOf(c.by)}${i === 0 ? ' · ' + t('gl.mostRecent') : ''}`
                    : i === 0
                      ? t('gl.mostRecent')
                      : undefined
                }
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

/** One line under the combined monthly figure: what the people on the goal have
    promised, set against what the goal actually needs. Both numbers are in the
    goal's own currency, so the sentence never mixes two. */
function monthlyHintText(
  total: number,
  needed: number,
  currency: string,
  reached: boolean,
  minePaused: boolean,
): string {
  if (reached) return 'Reached — nothing more to add.';
  if (minePaused) {
    return total > 0
      ? `Your side is paused. ${fmt(total, currency)} a month is still coming from the others.`
      : 'Your side is paused, and nobody else is saving right now.';
  }
  if (total <= 0) {
    return needed > 0
      ? `Nobody has set a monthly amount yet. The goal needs ${fmt(needed, currency)} a month.`
      : 'Nobody has set a monthly amount yet.';
  }
  if (needed <= 0) return `${fmt(total, currency)} a month between you.`;
  if (total >= needed) {
    return `${fmt(total, currency)} a month between you — ${fmt(total - needed, currency)} more than the ${fmt(needed, currency)} needed.`;
  }
  return `${fmt(total, currency)} a month between you — ${fmt(needed - total, currency)} short of the ${fmt(needed, currency)} needed.`;
}

/** The shared goal's card: the ring, then a row per person with what each has in,
    their share, and the monthly amount they set for themselves.

    A paused or departed person is drawn muted and said in words, never removed —
    their money is still counted, and the ring must not shrink. */
function SharedCard({ goal, saved, slices }: { goal: Goal; saved: number; slices: GoalSlice[] }) {
  const { palette: p } = useTheme();
  const [editing, setEditing] = useState(false);
  const note = pauseSentence(goal);
  const mine = slices.find((x) => x.isYou);

  return (
    <Card>
      <GoalRing
        slices={slices}
        target={goal.target}
        saved={saved}
        centreValue={`${Math.round(Math.min(1, goal.target > 0 ? saved / goal.target : 0) * 100)}%`}
        centreLabel={`of ${figure(goal.target, goal.currency, ROW_ROOM)}`}
      />

      {slices.map((slice, i) => (
        <View key={slice.id} style={[s.person, i === 0 && s.personFirst, { borderTopColor: p.separator }]}>
          <View style={[s.dot, { backgroundColor: sliceColour(slice, i, p.accent) }]} />
          <View style={s.personText}>
            <View style={s.personNameRow}>
              <Text style={[s.personName, { color: slice.paused || slice.left ? p.text2 : p.text }]} numberOfLines={1}>
                {slice.isYou ? 'You' : slice.name}
              </Text>
              {slice.paused ? (
                <Text style={[s.tag, { color: p.warn }]}>Paused</Text>
              ) : slice.left ? (
                <Text style={[s.tag, { color: p.text3 }]}>Left</Text>
              ) : null}
            </View>
            <Text style={[s.personSub, { color: p.text3 }]} numberOfLines={1}>
              {slice.monthly > 0
                ? `${fmt(slice.monthly, goal.currency)} a month`
                : 'No monthly amount set'}
            </Text>
          </View>
          <View style={s.personAmount}>
            <Figure
              text={figure(slice.amount, goal.currency, ROW_ROOM)}
              style={[s.personValue, { color: slice.paused || slice.left ? p.text2 : p.text }]}
            />
            <Text style={[s.personShare, { color: p.text3 }]}>
              {Math.round(slice.share * 100)}% of the total
            </Text>
          </View>
          {slice.isYou ? (
            <Pressable
              onPress={() => setEditing(true)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Your monthly amount"
            >
              <Icon name="pencil" size={15} color={p.text3} />
            </Pressable>
          ) : null}
        </View>
      ))}

      {note ? (
        <Text style={[s.pauseNote, { color: p.text2 }]}>{note}</Text>
      ) : null}

      {editing ? (
        <MonthlySheet
          goalId={goal.id}
          currency={goal.currency}
          current={mine?.monthly ?? 0}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Card>
  );
}

/** What *you* mean to put in each month. Yours alone: no field here can set
    anybody else's, and the mutation refuses a goal that is not shared. */
function MonthlySheet({
  goalId,
  currency,
  current,
  onClose,
}: {
  goalId: string;
  currency: string;
  current: number;
  onClose: () => void;
}) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const [amount, setAmount] = useState(current > 0 ? String(current) : '');
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed);

  const save = () => {
    if (!valid) {
      setError('Enter an amount.');
      return;
    }
    const result = app.setGoalMonthly(goalId, parsed > 0 ? parsed : null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  };

  return (
    <Sheet onClose={onClose} title="Your monthly amount" subtitle={`What you plan to put in each month · ${currency}`}>
      <Field label={`Amount · ${currency}`}>
        <TextField value={amount} onChangeText={setAmount} money={currency} placeholder="0.00" autoFocus />
      </Field>
      <Text style={[s.sheetHint, { color: p.text2 }]}>
        Only your own figure — everyone sets theirs. Leave it empty to say nothing.
      </Text>
      {error ? <Notice message={error} /> : null}
      <Button label={t('x.saveChanges')} onPress={save} disabled={!valid} />
      <Button label={t('gl.cancel')} variant="ghost" onPress={onClose} />
    </Sheet>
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
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth },
  personFirst: { marginTop: 14 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  personText: { flex: 1, minWidth: 0 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  personName: { fontSize: type.body, fontFamily: font.bold },
  tag: { fontSize: type.tiny, fontFamily: font.bold },
  personSub: { fontSize: type.tiny, marginTop: 1 },
  personAmount: { alignItems: 'flex-end' },
  personValue: { fontSize: type.body, fontFamily: font.bold },
  personShare: { fontSize: type.tiny },
  pauseNote: { fontSize: type.label, lineHeight: 18, marginTop: 12 },
});
