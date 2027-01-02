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

   A **shared** goal is the design's split-band card rather than the blue hero:
   the combined figure leads, one bar beneath it is divided between the people on
   the goal, and a row per person carries what they have in, their share and the
   monthly amount *they* set. The top-ups gain whose they are, and the pause acts
   on *your side* rather than on the goal. That last one is the whole feature:
   pausing your side must leave the other person's plan, the target and the money
   already in exactly where they were. */

import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, HERO_INK, metric, moneyInk, type } from '../ui/theme';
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
import {
  committedMonthly,
  goalSlices,
  isShared,
  leaveSentence,
  meLeft,
  myLeaveSentence,
  myPaused,
  pauseSentence,
  pausedElsewhere,
  peopleCount,
  peopleLine,
  peopleOf,
} from '../logic/sharedGoal';
import { GoalBand, initials, sliceColour } from '../ui/GoalBand';
import { goalContributionsOf, goalsOf, groupByDay, ymd } from '../logic/finance';
import { prettyDay } from '../logic/budgetPause';
import type { Goal } from '../types.ts';
import type { GoalSlice } from '../logic/sharedGoal';
import { Text } from '../ui/Text';
import { shareText } from '../ui/share';
import { InviteCard, inviteFor } from '../ui/InviteCard';
import { MenuRow } from '../ui/MenuRow';
import { Rail, RailDayHead } from '../ui/Rail';

/* The hero is the brand blue, so its bar, its "reached" tick and its faded paused
   state are drawn from the panel's own inks rather than the theme's, which are
   chosen for a light ground. */
const HERO_TRACK = 'rgba(255,255,255,.24)';
const HERO_DONE = '#8ef0b6';
const HERO_FADE = 'rgba(255,255,255,.45)';

export function GoalScreen({ id }: { id: string }) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const nav = useNav();
  const { data } = app;
  const [adding, setAdding] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [menu, setMenu] = useState(false);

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
  // The day total in each rail header, from the same grouping the transaction
  // rail uses.
  const dayNet = new Map(groupByDay(contributions, (c) => c.amount).map((g) => [g.day, g.net]));
  const shared = isShared(goal);
  const slices = shared ? goalSlices(goal, all) : [];
  const minePaused = shared ? myPaused(goal) : progress.paused;
  const monthly = shared ? committedMonthly(goal) : null;
  const nameOf = (by?: string) =>
    by ? (peopleOf(goal).find((x) => x.id === by)?.name ?? 'Someone') : 'You';

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      {shared ? (
        <SharedCard
          goal={goal}
          saved={progress.saved}
          target={goal.target}
          slices={slices}
          percent={Math.round(progress.fraction * 100)}
          onAdd={() => setAdding(true)}
          onMenu={() => setMenu(true)}
        />
      ) : (
      <Hero>
        <View style={s.heroTop}>
          <HeroLabel>{goal.emoji} {goal.name}</HeroLabel>
          {/* The goal's menu, in the header: the one door to edit it, pause it
              and read its pause history, for a personal goal and a shared one
              alike (see `GoalMenu`). */}
          <Pressable
            onPress={() => setMenu(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`${goal.name} options`}
          >
            <Icon name="dots" size={20} color={HERO_INK} />
          </Pressable>
        </View>
        <HeroAmount text={figure(progress.saved, goal.currency, HERO_ROOM)} />
        <HeroRow
          cells={[
            ['Target', figure(goal.target, goal.currency, HERO_ROOM), undefined],
            ['To go', figure(progress.remaining, goal.currency, HERO_ROOM), progress.reached ? 'pos' : undefined],
          ]}
        />
        {/* The bar, the date and the monthly ask belong on this panel. They were a
            second card below it, which put the same goal's progress in two places
            and left the blue panel carrying a figure and nothing else. */}
        <View style={s.heroBar}>
          <Progress
            value={progress.fraction}
            color={progress.paused ? HERO_FADE : progress.reached ? HERO_DONE : HERO_INK}
            track={HERO_TRACK}
          />
          <View style={s.heroBarRow}>
            <Text style={s.heroBarText}>{describeGoalDue(progress)}</Text>
            <Text style={s.heroBarText}>{Math.round(progress.fraction * 100)}%</Text>
          </View>
        </View>
        <Figure
          text={
            minePaused
              ? 'Paused'
              : progress.reached
                ? `${fmt(progress.saved, goal.currency)} of ${fmt(goal.target, goal.currency)}`
                : `${fmt(monthly && monthly.total > 0 ? monthly.total : progress.minPerMonth, goal.currency)} a month`
          }
          style={s.heroMonthly}
        />
        <Text style={s.heroHint}>
          {minePaused
            ? 'Everything saved stays where it is. Resume from the menu to start chasing it again.'
            : progress.reached
              ? 'Reached — nothing more to add.'
              : progress.monthsLeft > 0
                ? `To reach ${figure(goal.target, goal.currency, ROW_ROOM)} by ${goal.due}, over ${progress.monthsLeft} ${progress.monthsLeft === 1 ? 'month' : 'months'}.`
                : `The target date has passed with ${figure(progress.remaining, goal.currency, ROW_ROOM)} still to save.`}
        </Text>
      </Hero>
      )}

      {/* The monthly ask, for a shared goal that is still short. Once the target
          lands the card above says "Reached" and the amount over, so this one
          would only repeat it. */}
      {shared && !progress.reached ? (
      <Card>
        <View style={s.barRow}>
          <Text style={[s.barLabel, { color: p.text2 }]}>{describeGoalDue(progress)}</Text>
        </View>

        <Figure
          text={
            minePaused
              ? 'Paused'
              : progress.reached
                ? `${fmt(progress.saved, goal.currency)} of ${fmt(goal.target, goal.currency)}`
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
              ? 'Reached — nothing more to add.'
              : progress.monthsLeft > 0
                ? `To reach ${figure(goal.target, goal.currency, ROW_ROOM)} by ${goal.due}, over ${progress.monthsLeft} ${progress.monthsLeft === 1 ? 'month' : 'months'}.`
                : `The target date has passed with ${figure(progress.remaining, goal.currency, ROW_ROOM)} still to save.`}
        </Text>
      </Card>
      ) : null}

      {shared ? (
        <>
          <SectionHead
            title={t('gl.people')}
            action={t('gl.addPerson')}
            onAction={() => nav.push({ name: 'editGoal', id: goal.id })}
          />
          <Card>
            {peopleOf(goal).length === 0 ? (
              <Text style={{ color: p.text2, fontSize: type.label }}>
                {t('gl.peopleEmpty')}
              </Text>
            ) : (
              peopleOf(goal).map((person, i, all) => (
                <Row
                  key={person.id}
                  last={i === all.length - 1}
                  avatar={person.name.slice(0, 1).toUpperCase()}
                  title={person.name}
                  subtitle={
                    person.leftAt
                      ? `Left · their money stays counted`
                      : person.pausedAt
                        ? `Paused · their money stays counted`
                        : person.monthly
                          ? `${fmt(person.monthly, goal.currency)} a month`
                          : 'No monthly amount set'
                  }
                  amount={
                    <Figure
                      text={figure(
                        goalSlices(goal, contributions).find((x) => x.id === person.id)?.amount ?? 0,
                        goal.currency,
                        ROW_ROOM,
                      )}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: p.text }}
                    />
                  }
                />
              ))
            )}
          </Card>
          <InviteCard goal={goal} />
        </>
      ) : (
        <Card>
          <Text style={[s.shareTitle, { color: p.text }]}>{t('gl.shareGoal')}</Text>
          <Text style={{ color: p.text2, fontSize: type.label, marginTop: 16, marginBottom: 16 }}>
            {t('gl.shareSub')}
          </Text>
          <Button label={t('gl.shareGoal')} variant="ghost" onPress={() => app.shareGoal(goal.id)} />
        </Card>
      )}

      <SectionHead title={t('gl.topUps')} action={t('gl.add')} onAction={() => setAdding(true)} />
      <Card>
        {contributions.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            Nothing put in yet. Add an amount to start building this goal up.
          </Text>
        ) : (
          <Rail>
          <CappedList
            items={contributions}
            moreLabel="top-up"
            render={(c, i) => {
              // A transaction-style day header: date and that day's total once,
              // above the top-ups that happened on it.
              const firstOfDay = i === 0 || contributions[i - 1].date !== c.date;
              const lastOfDay = i === contributions.length - 1 || contributions[i + 1].date !== c.date;
              const net = dayNet.get(c.date) ?? c.amount;
              return (
                <Fragment key={c.id}>
                  {firstOfDay ? (
                    <RailDayHead
                      day={prettyDay(c.date).toUpperCase()}
                      line={p.text3}
                      total={
                        <Figure
                          text={`${net < 0 ? '−' : '+'}${figure(Math.abs(net), goal.currency, ROW_ROOM)}`}
                          style={{ fontFamily: font.medium, fontSize: type.tiny, color: moneyInk(net, p) }}
                        />
                      }
                    />
                  ) : null}
                  <Row
                    rail={{
                      // The same pair of arrows the account records use for money
                      // leaving and arriving, drawn inside the stop so the rail
                      // itself says which way the money went.
                      color: c.amount < 0 ? p.neg : p.pos,
                      line: p.text3,
                      last: lastOfDay,
                      icon: c.amount < 0 ? '↗️' : '↙️',
                    }}
                    last={lastOfDay}
                    title={shared ? nameOf(c.by) : c.amount < 0 ? t('gl.withdrawn') : t('gl.addTopUp')}
                    subtitle={
                      c.amount < 0
                        ? shared
                          ? t('gl.withdrawn')
                          : undefined
                        : i === 0
                          ? t('gl.mostRecent')
                          : undefined
                    }
                    amount={
                      <Figure
                        text={`${c.amount < 0 ? '−' : '+'}${figure(Math.abs(c.amount), goal.currency, ROW_ROOM)}`}
                        style={{
                          fontFamily: font.bold,
                          fontSize: type.body,
                          color: c.amount < 0 ? p.neg : p.pos,
                        }}
                      />
                    }
                    right={
                      <Pressable
                        onPress={() => app.deleteGoalContribution(c.id)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${c.amount < 0 ? 'withdrawal' : 'top-up'} of ${fmt(Math.abs(c.amount), goal.currency)} on ${c.date}`}
                      >
                        <Icon name="close" size={18} color={p.text3} />
                      </Pressable>
                    }
                  />
                </Fragment>
              );
            }}
          />
          </Rail>
        )}
        {/* Two doors, both on the page. Money leaving a goal was only reachable
            from the ⋮ menu, which is not where anyone looks for a button: the
            owner reported it as missing twice. The menu keeps the rest. */}
        <View style={s.pairButtons}>
          <View style={s.pairButton}>
            <Button label={t('gl.addTopUp')} variant="ghost" onPress={() => setAdding(true)} />
          </View>
          <View style={s.pairButton}>
            <Button label={t('gl.takeOut')} variant="dangerOutline" onPress={() => setWithdrawing(true)} />
          </View>
        </View>
      </Card>

      {adding || withdrawing ? (
        <ContributionSheet
          mode={withdrawing ? 'out' : 'in'}
          goalId={goal.id}
          currency={goal.currency}
          others={peopleOf(goal).filter((x) => !x.leftAt).map((x) => x.name)}
          mine={goalSlices(goal, contributions).find((x) => x.isYou)?.amount ?? 0}
          saved={progress.saved}
          target={goal.target}
          onClose={() => {
            setAdding(false);
            setWithdrawing(false);
          }}
        />
      ) : null}

      {menu ? (
        <GoalMenu
          goal={goal}
          onClose={() => setMenu(false)}
          onWithdraw={() => setWithdrawing(true)}
        />
      ) : null}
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

/** " · 2 days ago", " · yesterday", or nothing when the day is not known — the
    design's "Paused 2 days ago · still counted", without a second date library. */
function pausedWhen(pausedAt: string | undefined, today: Date): string {
  if (!pausedAt) return '';
  const then = Date.parse(`${pausedAt}T00:00:00`);
  const now = Date.parse(`${ymd(today)}T00:00:00`);
  if (!Number.isFinite(then) || !Number.isFinite(now)) return '';
  const days = Math.round((now - then) / 86_400_000);
  if (days <= 0) return ' today';
  if (days === 1) return ' yesterday';
  return ` ${days} days ago`;
}

/** The shared goal's card — the design's split band (`design/shared-goal`).

    One card carries the whole reading of a shared goal: the combined figure
    leads, a bar beneath it is divided between the people on the goal, a legend
    names the colours, and a row per person gives what they have in, their share
    of the total and the monthly amount *they* set. A paused or departed person is
    drawn faded and said in words, never removed — their money is still counted
    and the bar must not shrink.

    The chip at the top is the goal's state, not decoration: `Shared · 2` while
    everyone is saving, amber `You paused` when it is your side that stopped. */
function SharedCard({
  goal,
  saved,
  target,
  slices,
  percent,
  onAdd,
  onMenu,
}: {
  goal: Goal;
  saved: number;
  target: number;
  slices: GoalSlice[];
  percent: number;
  onAdd: () => void;
  onMenu: () => void;
}) {
  const { palette: p } = useTheme();
  const app = useApp();
  const [editing, setEditing] = useState(false);
  const mine = slices.find((x) => x.isYou);
  const stopped = pausedElsewhere(goal);
  const someoneLeft = slices.some((x) => x.left);
  const minePaused = !!mine?.paused;
  const mineLeft = !!mine?.left;
  const reached = saved >= target && target > 0;
  /* Leaving outranks pausing in the note: a goal someone has left is a fact about
     the goal, while a pause is a fact about a month. */
  const note = myLeaveSentence(goal) ?? leaveSentence(goal) ?? pauseSentence(goal);

  return (
    /* A screen that starts with a bare `Card` sits flush against the app bar —
       `Hero` brings its own `marginTop: 16`, and this card stands in its place, so
       it takes the same margin or a shared goal reads as tucked under the bar. */
    <Card style={s.sharedCard}>
      <View style={s.shareHead}>
        <Text style={[s.shareTitle, { color: p.text }]} numberOfLines={1}>
          {goal.name}
        </Text>
        <View
          style={[
            s.chip,
            {
              backgroundColor: minePaused
                ? p.warnSoft
                : mineLeft || (!reached && (stopped.length > 0 || someoneLeft))
                  ? p.surface3
                  : p.posSoft,
            },
          ]}
        >
          <Text
            style={[
              s.chipText,
              {
                color: minePaused
                  ? p.warn
                  : mineLeft || (!reached && (stopped.length > 0 || someoneLeft))
                    ? p.text2
                    : p.pos,
              },
            ]}
          >
            {mineLeft
              ? 'You left'
              : reached
                ? 'Reached'
                : minePaused
                  ? 'You paused'
                  : `Shared · ${peopleCount(goal)}`}
          </Text>
        </View>
        <Pressable
          onPress={onMenu}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`${goal.name} options`}
        >
          <Icon name="dots" size={18} color={p.text3} />
        </Pressable>
      </View>

      <View style={s.whoRow}>
        <View style={s.avatars}>
          {slices.map((slice, i) => (
            <View
              key={slice.id}
              style={[
                s.avatar,
                {
                  backgroundColor:
                    slice.paused || slice.left ? p.surface3 : sliceColour(slice, i, p.accent, p.warn),
                  borderColor: p.surface,
                  marginLeft: i === 0 ? 0 : -8,
                },
              ]}
            >
              <Text style={[s.avatarText, { color: slice.paused || slice.left ? p.text3 : '#ffffff' }]}>
                {slice.isYou ? 'Y' : initials(slice.name)}
              </Text>
            </View>
          ))}
        </View>
        <Text style={[s.whoText, { color: p.text2 }]} numberOfLines={1}>
          {mineLeft
            ? 'You left — the others carry on'
            : stopped.length === 1
            ? `${stopped[0].name} paused on their side`
            : stopped.length > 1
              ? `${stopped.length} paused on their side`
              : minePaused
                ? 'You paused — the others carry on'
                : slices.length === 1
                  ? 'Nobody has joined yet'
                  : peopleLine(goal) ?? 'You'}
        </Text>
      </View>

      <View style={s.bigRow}>
        <Figure
          text={figure(saved, goal.currency, HERO_ROOM)}
          style={[s.big, { color: p.text }]}
          numberOfLines={1}
        />
        <Text style={[s.bigOf, { color: p.text3 }]}>
          of {figure(target, goal.currency, ROW_ROOM)}
        </Text>
      </View>
      {/* Over the target, say so and say nothing was taken back: the extra is the
          user's money, and a silent "£6,120 of £6,000" reads as a mistake. */}
      {reached && saved > target ? (
        <Text style={[s.overLine, { color: p.pos }]}>
          {figure(saved - target, goal.currency, ROW_ROOM)} over — nothing was taken back
        </Text>
      ) : null}

      <View style={s.bandWrap}>
        <GoalBand slices={slices} target={target} saved={saved} />
      </View>

      <View style={s.legend}>
        {slices.map((slice, i) => (
          <View key={slice.id} style={s.legendKey}>
            <View style={[s.legendDot, { backgroundColor: sliceColour(slice, i, p.accent, p.warn) }]} />
            <Text style={[s.legendText, { color: p.text2 }]} numberOfLines={1}>
              {slice.isYou ? 'You' : slice.name}
              {slice.paused ? ' — paused' : slice.left ? ' — left' : ''}
            </Text>
          </View>
        ))}
        <Text style={[s.legendText, { color: p.text3 }]}>{percent}% there</Text>
      </View>

      {slices.map((slice, i) => (
        <View key={slice.id} style={[s.person, { borderTopColor: p.border }]}>
          <View
            style={[
              s.personAvatar,
              {
                backgroundColor:
                  slice.paused || slice.left ? p.surface3 : sliceColour(slice, i, p.accent, p.warn),
              },
            ]}
          >
            <Text
              style={[s.personAvatarText, { color: slice.paused || slice.left ? p.text3 : '#ffffff' }]}
            >
              {slice.isYou ? 'Y' : initials(slice.name)}
            </Text>
          </View>
          <View style={s.personText}>
            <Text
              style={[s.personName, { color: slice.paused || slice.left ? p.text2 : p.text }]}
              numberOfLines={1}
            >
              {slice.isYou ? 'You' : slice.name}
            </Text>
            <Text style={[s.personSub, { color: p.text3 }]} numberOfLines={2}>
              {slice.left
                ? `Left · ${slice.isYou ? 'your' : 'their'} money stays counted`
                : reached && !slice.paused
                  ? 'Finished'
                  : slice.paused
                  ? `Paused${pausedWhen(slice.pausedAt, app.data.today)} · still counted`
                  : slice.monthly > 0
                    ? `${fmt(slice.monthly, goal.currency)} a month`
                    : slice.isYou
                      ? 'No monthly amount set'
                      : 'Sets their own amount'}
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
        <View style={[s.noteBox, { backgroundColor: p.accentSoft, borderColor: p.border }]}>
          <Icon name="info" size={15} color={p.accent} />
          <Text style={[s.noteText, { color: p.text2 }]}>{note}</Text>
        </View>
      ) : null}

      {minePaused ? (
        <>
          <Button label="Resume my side" onPress={() => app.resumeMySide(goal.id)} />
          <Text style={[s.tiny, { color: p.text3 }]}>
            The others are not told to stop, and are not blocked.
          </Text>
        </>
      ) : (
        <Button label="Add to this goal" onPress={onAdd} />
      )}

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

/** The goal's menu — the design's "where pause lives: the goal's menu, the only
    door" (`design/shared-goal/flow.html`, screen 4).

    Three rows, because three things can be done to a goal from its own screen:
    change it, stop your part of it, and read the pauses behind it. Pause is here
    rather than as a row at the foot of the screen for the reason the design gives
    — a paused goal is a state of the goal, not a footer action — and because the
    same door has to serve a personal goal and a shared one, where the pause
    means your side rather than the whole thing.

    The design's other two rows are not here because the app cannot do them yet:
    an invite needs a server, and leaving is not modelled for you (only for the
    people on a shared goal). A row that cannot act is worse than a missing one. */
function GoalMenu({
  goal,
  onClose,
  onWithdraw,
}: {
  goal: Goal;
  onClose: () => void;
  onWithdraw: () => void;
}) {
  const { palette: p } = useTheme();
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { data } = app;
  const shared = isShared(goal);
  const paused = shared ? myPaused(goal) : !!goal.pausedAt;
  const hasHistory = (goal.pauses?.length ?? 0) > 0;
  /* What the leave row promises stays counted: the owner's own top-ups. */
  const mineAmount = goalContributionsOf(data)
    .filter((c) => c.goalId === goal.id && !c.by)
    .reduce((sum, c) => sum + c.amount, 0);

  const go = (route: 'editGoal' | 'goalPauses') => {
    onClose();
    nav.push({ name: route, id: goal.id });
  };

  return (
    <Sheet onClose={onClose} title={goal.name} subtitle="Goal">
      <MenuRow
        icon="pencil"
        title="Edit goal"
        subtitle="Name, target and date"
        onPress={() => go('editGoal')}
      />
      {/* Money can leave the goal, not only arrive: a goal that only ever grows
          answers half the question a pot asks. The row sits next to Edit because
          that is where a change to the goal's own money is looked for. */}
      <MenuRow
        icon="minus"
        title={t('gl.takeOut')}
        subtitle={`From your own money in this goal`}
        onPress={() => {
          onClose();
          onWithdraw();
        }}
      />
      <MenuRow
        icon={paused ? 'play' : 'pause'}
        title={shared ? (paused ? 'Resume my side' : 'Pause my side') : paused ? 'Resume this goal' : 'Pause this goal'}
        subtitle={
          shared
            ? paused
              ? 'Start your part again; your total carries on'
              : 'Stop your part; the goal stays shared'
            : paused
              ? 'Start chasing it again'
              : 'Keep every figure; stop the monthly ask'
        }
        onPress={() => {
          onClose();
          if (shared) {
            if (paused) app.resumeMySide(goal.id);
            else app.pauseMySide(goal.id);
          } else if (paused) {
            app.resumeGoal(goal.id);
          } else {
            app.pauseGoal(goal.id);
          }
        }}
      />
      {shared ? (
        <MenuRow
          icon={meLeft(goal) ? 'plus' : 'close'}
          title={meLeft(goal) ? 'Rejoin goal' : 'Leave goal'}
          subtitle={
            meLeft(goal)
              ? 'Back on it, with the same total'
              : `Your ${fmt(mineAmount, goal.currency)} stays counted`
          }
          onPress={() => {
            onClose();
            if (meLeft(goal)) app.rejoinGoal(goal.id);
            else app.leaveGoal(goal.id);
          }}
        />
      ) : null}
      {shared ? <InviteMenuRow goal={goal} onClose={onClose} /> : null}
      {hasHistory ? (
        <MenuRow
          icon="insight"
          title="Pause history"
          subtitle="Every pause and resume"
          onPress={() => go('goalPauses')}
        />
      ) : null}
      {/* A personal goal's pause note ("A pause keeps the target, the date and
          every top-up.") was the one line Jeremy asked to drop. A shared goal
          keeps its own, because it says something the rows do not: a pause there
          is per person and cannot move the goal. */}
      {shared ? (
        <Text style={[s.menuNote, { color: p.text3 }]}>
          A pause is personal: it never closes the goal, moves the target or touches the other person.
        </Text>
      ) : null}
    </Sheet>
  );
}

/** The menu's "Invite someone else": the same link, sent without scrolling back
    up to the card. The goal can hold more than two, so this is not a one-off. */
function InviteMenuRow({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const t = useT();
  const app = useApp();
  return (
    <MenuRow
      icon="user"
      title={t('gl.invite')}
      subtitle={t('gl.sendLink')}
      onPress={() => {
        onClose();
        const link = inviteFor(goal, app.settings.issuerName ?? '');
        if (link) void shareText(link, goal.name);
      }}
    />
  );
}

/** The add-a-top-up sheet. Kept beside the screen that opens it rather than in
    the shared editors: it is one amount and one date, and it belongs to the goal
    it is opened from. */
function ContributionSheet({
  mode,
  goalId,
  currency,
  others,
  mine,
  saved,
  target,
  onClose,
}: {
  /** 'in' adds a top-up, 'out' takes money back. One sheet for both, because the
      two ask the same question — how much, on what day — and differ only in the
      sign and in what the preview says it does. */
  mode: 'in' | 'out';
  goalId: string;
  currency: string;
  others: string[];
  /** What you have in so far, and the goal's two figures, so the sheet can say
      what this top-up will do before it is added. */
  mine: number;
  saved: number;
  target: number;
  onClose: () => void;
}) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(ymd(app.data.today));
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0;

  const out = mode === 'out';
  const save = () => {
    if (!valid) {
      setError(t('gl.errAmount'));
      return;
    }
    const result = out
      ? app.withdrawFromGoal({ goalId, amount: parsed, date })
      : app.addGoalContribution({ goalId, amount: parsed, date });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onClose();
  };

  return (
    <Sheet
      onClose={onClose}
      title={out ? t('gl.takeOut') : t('gl.addToGoal')}
      subtitle={out ? t('gl.moneyOut', { cur: currency }) : t('gl.moneyIn', { cur: currency })}
    >
      <Field label={`Amount · ${currency}`}>
        <TextField value={amount} onChangeText={setAmount} money={currency} placeholder="0.00" autoFocus />
      </Field>
      <Field label="Date">
        <DateField value={date} onChange={setDate} accessibilityLabel={t('a.topUpDate')} />
      </Field>
      <Text style={[s.sheetHint, { color: p.text2 }]}>
        {out
          ? t('gl.outHint')
          : others.length > 0
            ? `This goes on your total, not ${others.join(' or ')}’s. Each top-up is a record of its own.`
            : 'Each top-up is a record of its own. The goal’s saved total is their sum, so it always matches what you see here.'}
      </Text>
      {/* The same preview the design draws: what your side becomes, and where
          the goal lands. Shown before saving, so a mistyped figure is caught here
          rather than in the ledger. */}
      {valid ? (
        out ? (
          <Text style={[s.sheetPreview, { color: p.text2 }]}>
            {t('gl.outPreview', {
              mine: fmt(mine, currency),
              after: fmt(mine - parsed, currency),
              saved: fmt(saved - parsed, currency),
              target: fmt(target, currency),
            })}
          </Text>
        ) : (
          <Text style={[s.sheetPreview, { color: p.text2 }]}>
            Your {fmt(mine, currency)} becomes {fmt(mine + parsed, currency)}. The goal moves to{' '}
            {fmt(saved + parsed, currency)} of {fmt(target, currency)}.
          </Text>
        )
      ) : null}
      {error ? <Notice message={error} /> : null}
      <Button
        label={out ? t('gl.takeOut') : t('gl.add')}
        variant={out ? 'danger' : 'primary'}
        onPress={save}
        disabled={!valid}
      />
      <Button label={t('gl.cancel')} variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  pairButtons: { flexDirection: 'row', gap: 8, marginTop: 16 },
  pairButton: { flex: 1 },
  wrap: { flex: 1, padding: metric.pad },
  content: { paddingHorizontal: metric.pad, paddingBottom: 160 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  barRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 },
  barLabel: { fontSize: type.label, fontFamily: font.bold },
  barPct: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  monthly: { fontSize: type.heading, fontFamily: font.bold, marginTop: 16 },
  monthlyHint: { fontSize: type.label, marginTop: 16, lineHeight: 18 },
  sheetHint: { fontSize: type.tiny, marginTop: 8, lineHeight: 16 },
  sheetPreview: { fontSize: type.tiny, lineHeight: 16, marginTop: 16 },
  pauseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  pauseAction: { fontSize: type.label, fontFamily: font.bold },
  sharedCard: { marginTop: 16, marginBottom: 16 },
  overLine: { fontSize: type.tiny, fontFamily: font.bold, marginTop: 16 },
  heroBar: { marginTop: 16 },
  heroBarRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  heroBarText: { color: 'rgba(255,255,255,.82)', fontSize: type.tiny, fontFamily: font.bold },
  heroMonthly: { color: HERO_INK, fontFamily: font.bold, fontSize: type.title, marginTop: 16 },
  heroHint: { color: 'rgba(255,255,255,.82)', fontSize: type.tiny, lineHeight: 17, marginTop: 3 },
  menuNote: { fontSize: type.tiny, lineHeight: 16, marginTop: 16, marginBottom: 8 },
  // The shared card, from design/shared-goal: the combined figure leads, the band
  // divides it, and a row per person carries their share.
  shareHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shareTitle: { fontSize: type.heading, fontFamily: font.bold, flex: 1, letterSpacing: -0.2 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  chipText: { fontSize: type.tiny, fontFamily: font.bold },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16 },
  avatars: { flexDirection: 'row' },
  avatar: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: type.tiny, fontFamily: font.bold },
  whoText: { fontSize: type.label, flex: 1 },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 16 },
  big: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.6 },
  bigOf: { fontSize: type.body },
  bandWrap: { marginTop: 16, marginBottom: 8 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginTop: 2 },
  legendKey: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 3 },
  legendText: { fontSize: type.tiny },
  person: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth },
  personAvatar: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  personAvatarText: { fontSize: type.tiny, fontFamily: font.bold },
  personText: { flex: 1, minWidth: 0 },
  personName: { fontSize: type.body, fontFamily: font.bold },
  personSub: { fontSize: type.tiny, marginTop: 1 },
  personAmount: { alignItems: 'flex-end' },
  personValue: { fontSize: type.body, fontFamily: font.bold },
  personShare: { fontSize: type.tiny },
  noteBox: { flexDirection: 'row', gap: 16, paddingHorizontal: 16, paddingVertical: 16, borderRadius: 14, borderWidth: 1, marginTop: 16 },
  noteText: { fontSize: type.label, lineHeight: 18, flex: 1 },
  tiny: { fontSize: type.tiny, textAlign: 'center', marginTop: 16 },
});
