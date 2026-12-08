/* Allfold — Budgets.

   Ported from the prototype's screenBudgets. The bar turns amber near the limit
   and red past it, so the state is readable before the number is.

   The screen owns both halves of "what you planned": a budget is a monthly
   limit against a category, and a planned payment is a single amount expected to
   move on a date. Both are edited in place — tapping a budget opens its limit,
   tapping a payment opens it — and both are added from here, so the two things a
   user plans live on one screen rather than being split across the app. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Empty, Figure, Hero, HeroAmount, HeroLabel, HeroRow, MaybeHidden, Progress, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { categoryById, categoryName, daysUntil, goalContributionsOf, goalsOf, invoicesOwed, invoicesPayable, invoicesSettled, invoicesSettledIn, isOverdue, owedCurrencies, owedTotal, plannedFor } from '../logic/finance';
import { describeGoalDue, goalsWithProgress } from '../logic/goals';
import { peopleCount, peopleLine } from '../logic/sharedGoal';
import { prettyDay } from '../logic/budgetPause';
import { figure, HERO_ROOM, ROW_ROOM, signFmt } from '../logic/money';
import { Text } from '../ui/Text';

/* This screen stacks seven lists — budgets, planned payments, goals, and four
   invoice groups — and `CappedList` caps each one *separately*, so the default
   of 50 per list is 200+ rows in one commit. Measured at 4x CPU throttle with a
   3,000-row seed that was ~2,088 DOM nodes (budget 2,000) and a 489ms freeze,
   because four lists are populated at once. The cap is a *view* limit, so
   starting lower costs nothing but a tap: each list still holds everything, and
   "Show more" reveals it. Settled groups start lower again — they are history
   the user scrolls to, not the answer they opened the screen for. */
const LIST_ROWS = 20;
const SETTLED_ROWS = 10;

/** The way back to every currency while a card is filtering. It is the action
    and nothing else — no sentence explaining the shorter list, because the
    highlighted card above it already says which one is on. */
function ShowAll({ code, what, onClear }: { code: string | null; what: string; onClear: () => void }) {
  const { palette: p } = useTheme();
  if (!code) return null;
  return (
    <View style={s.filterRow}>
      <Pressable
        onPress={onClear}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`Show every currency ${what}`}
      >
        <Text style={[s.filterClear, { color: p.accent }]}>Show all</Text>
      </Pressable>
    </View>
  );
}

export function BudgetsScreen() {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;
  const cur = app.displayCurrency;

  // Paused budgets are not tracked, so they are not in the figures either: a
  // cap the user has stepped away from must not make the screen's total look
  // over when nothing is being spent against it.
  const totals = data.budgets.reduce(
    (acc, b) => (b.pausedAt ? acc : { limit: acc.limit + b.limit, spent: acc.spent + b.spent }),
    { limit: 0, spent: 0 },
  );
  const remaining = totals.limit - totals.spent;

  // The payments due inside the forecast window, each shown in its own currency.
  /* `data.today` — the helper's default is the seed's demo day, which put the
     "upcoming" window two months behind the real one. */
  const upcoming = plannedFor(data, null, data.today);

  // Money owed to the user, and money the user owes. The two are kept apart —
  // never netted into one figure — because a debt you owe does not cancel a debt
  // owed to you, and hiding one behind the other is how a bill gets forgotten.
  // Each is shown per currency, never summed across them, soonest (and overdue)
  // first.
  const owed = invoicesOwed(data);
  const settled = invoicesSettled(data);
  const owedIn = owedCurrencies(data, owed);
  const payable = invoicesPayable(data);
  const payableSettled = invoicesSettledIn(data, 'out');
  const payableIn = owedCurrencies(data, payable);

  // A currency card is a filter as well as a figure: tapping "OWED TO YOU · GBP"
  // shows only the pound debts. The choice is held per section, so filtering
  // what you are owed never hides a bill you owe. A code whose last invoice
  // settled or was deleted stops filtering rather than emptying the list for a
  // currency that is no longer there — derived, so there is no stale state to
  // clear.
  const [owedOnly, setOwedOnly] = useState<string | null>(null);
  const [payableOnly, setPayableOnly] = useState<string | null>(null);
  const owedFilter = owedOnly && owedIn.includes(owedOnly) ? owedOnly : null;
  const payableFilter = payableOnly && payableIn.includes(payableOnly) ? payableOnly : null;
  const owedShown = owedFilter ? owed.filter((i) => i.currency === owedFilter) : owed;
  const owedSettledShown = owedFilter ? settled.filter((i) => i.currency === owedFilter) : settled;
  const payableShown = payableFilter ? payable.filter((i) => i.currency === payableFilter) : payable;
  const payableSettledShown = payableFilter ? payableSettled.filter((i) => i.currency === payableFilter) : payableSettled;

  // The goals, each with its bar and its monthly figure, in the order they are
  // held. Read from the same module the goal's own screen uses.
  const goals = goalsWithProgress(goalsOf(data), goalContributionsOf(data), data.today);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>{t('b.budgeted')}</HeroLabel>
        <HeroAmount text={figure(totals.spent, cur, HERO_ROOM)} />
        <HeroRow
          cells={[
            [t('b.of'), figure(totals.limit, cur, HERO_ROOM), undefined],
            [t('b.remaining'), figure(remaining, cur, HERO_ROOM), remaining >= 0 ? 'pos' : 'neg'],
          ]}
        />
      </Hero>

      <SectionHead title={t('b.budgets')} action={t('b.add')} onAction={() => nav.push({ name: 'editBudget', id: 'new' })} />
      <CappedList
        items={data.budgets}
        initial={LIST_ROWS}
        moreLabel="budget"
        render={(b) => {
          const c = categoryById(data, b.cat);
          const left = b.limit - b.spent;
          const over = b.spent > b.limit;
          const paused = !!b.pausedAt;
          return (
            /* The card is a plain surface with a pressable body and a pressable
               footer, never a pressable card containing pressable rows: a tap on
               "Pause" would otherwise bubble to the card and open the editor at
               the same time. */
            <Card key={b.id}>
              <Pressable
                onPress={() => nav.push({ name: 'editBudget', id: b.cat })}
                accessibilityRole="button"
                accessibilityLabel={`Edit the ${categoryName(data, b.cat)} budget`}
              >
                <View style={s.rowTop}>
                  <Avatar label={c.emoji} />
                  <View style={s.meta}>
                    <Text style={[s.title, { color: paused ? p.text2 : p.text }]}>{categoryName(data, b.cat)}</Text>
                    <MaybeHidden><Text style={[s.sub, { color: p.text2 }]}>
                      {paused
                        ? `Paused since ${prettyDay(b.pausedAt ?? '')}`
                        : `${figure(b.spent, cur, ROW_ROOM)} of ${figure(b.limit, cur, ROW_ROOM)}`}
                    </Text></MaybeHidden>
                  </View>
                  <View style={s.amt}>
                    <Figure text={figure(left, cur, ROW_ROOM)} style={[s.amtValue, { color: paused ? p.text2 : over ? p.neg : p.text }]} numberOfLines={1} />
                    <Text style={[s.amtSub, { color: p.text2 }]}>{paused ? 'paused' : over ? t('b.over') : t('b.left')}</Text>
                  </View>
                </View>
                <Progress
                  value={b.limit > 0 ? b.spent / b.limit : 0}
                  warnAt={0.85}
                  color={paused ? p.text3 : undefined}
                />
              </Pressable>
              <View style={[s.pauseRow, { borderTopColor: p.separator }]}>
                <Pressable
                  onPress={() => (paused ? app.resumeBudget(b.id) : app.pauseBudget(b.id))}
                  hitSlop={8}
                  style={s.pauseTap}
                  accessibilityRole="button"
                  accessibilityLabel={`${paused ? 'Resume' : 'Pause'} the ${categoryName(data, b.cat)} budget`}
                >
                  <Text style={[s.pauseAction, { color: p.accent }]}>{paused ? 'Resume' : 'Pause'}</Text>
                </Pressable>
                {/* The history link is the point of pausing being a record
                    rather than a switch: a paused budget shows where to read
                    what happened, and a resumed one keeps it too. */}
                {(b.pauses?.length ?? 0) > 0 ? (
                  <Pressable
                    onPress={() => nav.push({ name: 'budgetPauses', id: b.id })}
                    hitSlop={8}
                    style={s.pauseTap}
                    accessibilityRole="button"
                    accessibilityLabel={`See the pause history of the ${categoryName(data, b.cat)} budget`}
                  >
                    <Text style={[s.pauseAction, { color: p.text2 }]}>
                      {paused ? 'Paused · see history' : 'Pause history'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          );
        }}
      />

      {data.budgets.length === 0 ? (
        <Card>
          <Empty
            title="No budgets yet"
            hint="Set one and the bar tracks a category against its limit each month."
            action={t('b.addBudget')}
            onAction={() => nav.push({ name: 'editBudget', id: 'new' })}
          />
        </Card>
      ) : null}

      <SectionHead
        title={t('b.planned')}
        action={t('b.add')}
        onAction={() => nav.push({ name: 'editPlanned', id: 'new' })}
      />
      <Card>
        {upcoming.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            Nothing planned in the next 30 days. Add rent, a subscription or a salary to
            forecast your balance.
          </Text>
        ) : (
          <CappedList
            items={upcoming}
            initial={LIST_ROWS}
            moreLabel="payment"
            render={(pl, i) => {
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
            }}
          />
        )}
        <Button
          label={t('b.addPlanned')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editPlanned', id: 'new' })}
        />
      </Card>

      <SectionHead
        title={t('b.goals')}
        action={t('b.add')}
        onAction={() => nav.push({ name: 'editGoal', id: 'new' })}
      />
      {/* A goal is an amount to reach by a date. Each row carries its own bar and
          the monthly figure to hit, and opens the goal for its top-ups. The
          figures come from `goalProgress`, the one place a goal's numbers are
          worked out, so a row here and the goal's own screen cannot disagree. */}
      {goals.length > 0 ? (
        <>
          <CappedList
            items={goals}
            initial={LIST_ROWS}
            moreLabel="goal"
            render={(gp) => (
              /* A goal is a card with a pressable body and a pressable footer,
                 the same shape a budget row takes, because it carries the same
                 two things: open it, and step away from it. A paused goal keeps
                 its bar and its figures — the money already in is a fact — and
                 only loses the monthly figure it was asking for. */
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
                          {/* A shared goal's row reads the way the design's list
                              does — "Shared · 2 · £2,360 to go" — so the count of
                              people is on the row and the split itself is on the
                              card behind it. */}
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
                      shared goal has, and doing it here would close the goal
                      for the other person too. */}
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
      {/* The way in for a phone: a link opened in a browser lands on the join
          screen by itself, but a phone has no address bar, so the same screen is
          reachable from here and takes the link pasted into it. */}
      <Button
        label={t('gl.joinHint')}
        variant="ghost"
        onPress={() => nav.push({ name: 'join', id: '' })}
      />

      <SectionHead
        title={t('b.owed')}
        action={t('b.add')}
        onAction={() => nav.push({ name: 'editInvoice', id: 'new' })}
      />
      {/* One total per currency, never one converted figure: what is owed in
          pounds and what is owed in naira are two answers. */}
      {owedIn.length > 0 ? (
        <View style={s.owedStrip}>
          {owedIn.map((code) => {
            const forCode = owed.filter((i) => i.currency === code);
            const overdue = forCode.filter((i) => isOverdue(i, data.today)).length;
            const on = owedFilter === code;
            return (
              <Pressable
                key={code}
                onPress={() => setOwedOnly(on ? null : code)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                /* The name stays put and `selected` carries the state: a toggle
                   whose accessible name changes on every tap is read twice and
                   collides with the "Show all" link above the list. */
                accessibilityLabel={`Show only what is owed to you in ${code}`}
                style={[s.owedPill, { backgroundColor: p.surface2, borderColor: on ? p.accent : 'transparent' }]}
              >
                <Text style={[s.owedLabel, { color: on ? p.accent : p.text2 }]}>Owed to you · {code}</Text>
                <Figure text={figure(owedTotal(forCode), code, ROW_ROOM)} style={[s.owedValue, { color: p.pos }]} numberOfLines={1} />
                {overdue > 0 ? (
                  <Text style={[s.owedLabel, { color: p.neg }]}>
                    {overdue} overdue
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Card>
        {owedShown.length === 0 && owedSettledShown.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            {owedFilter
              ? `Nothing owed to you in ${owedFilter} right now.`
              : 'Nothing owed to you right now. Add an invoice to keep track of who owes you and when it is due.'}
          </Text>
        ) : (
          <>
            <ShowAll code={owedFilter} onClear={() => setOwedOnly(null)} what="owed to you" />
            <CappedList
              items={owedShown}
              initial={LIST_ROWS}
              moreLabel="invoice"
              render={(inv, i) => {
                const late = isOverdue(inv, data.today);
                const days = daysUntil(inv.due, data.today);
                return (
                  <Row
                    key={inv.id}
                    last={i === owedShown.length - 1 && owedSettledShown.length === 0}
                    onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                    avatar={<Avatar label={late ? '⚠️' : '🧾'} />}
                    title={inv.payee}
                    subtitle={
                      late
                        ? `Overdue · due ${inv.due}`
                        : days === 0
                          ? `Due today · ${inv.due}`
                          : `Due in ${days} ${days === 1 ? 'day' : 'days'} · ${inv.due}`
                    }
                    amount={
                      <Figure
                        text={figure(inv.amount, inv.currency, ROW_ROOM)}
                        style={{ fontFamily: font.bold, fontSize: type.body, color: late ? p.neg : p.pos }}
                      />
                    }
                  />
                );
              }}
            />
            {owedSettledShown.length > 0 ? (
              <Text style={[s.settledHead, { color: p.text2 }]}>
                {t('b.settled')}
              </Text>
            ) : null}
            <CappedList
              items={owedSettledShown}
              initial={SETTLED_ROWS}
              moreLabel="invoice"
              render={(inv, i) => (
                <Row
                  key={inv.id}
                  last={i === owedSettledShown.length - 1}
                  onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                  avatar={<Avatar label="✅" />}
                  title={inv.payee}
                  subtitle={`Paid ${inv.paid} · due ${inv.due}`}
                  amount={
                    <Figure
                      text={figure(inv.amount, inv.currency, ROW_ROOM)}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: p.pos }}
                    />
                  }
                />
              )}
            />
          </>
        )}
        <Button
          label={t('b.addInvoice')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editInvoice', id: 'new' })}
        />
      </Card>

      <SectionHead title={t('b.youOwe')} />
      {/* The mirror of "owed to you": a one-off bill, in its own currencies and
          never netted against what you are owed. Kept as its own section so a
          bill you must pay is not buried under the debts coming to you. */}
      {payableIn.length > 0 ? (
        <View style={s.owedStrip}>
          {payableIn.map((code) => {
            const forCode = payable.filter((i) => i.currency === code);
            const overdue = forCode.filter((i) => isOverdue(i, data.today)).length;
            const on = payableFilter === code;
            return (
              <Pressable
                key={code}
                onPress={() => setPayableOnly(on ? null : code)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Show only what you owe in ${code}`}
                style={[s.owedPill, { backgroundColor: p.surface2, borderColor: on ? p.accent : 'transparent' }]}
              >
                <Text style={[s.owedLabel, { color: on ? p.accent : p.text2 }]}>You owe · {code}</Text>
                <Figure text={figure(owedTotal(forCode), code, ROW_ROOM)} style={[s.owedValue, { color: p.neg }]} numberOfLines={1} />
                {overdue > 0 ? (
                  <Text style={[s.owedLabel, { color: p.neg }]}>
                    {overdue} overdue
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Card>
        {payableShown.length === 0 && payableSettledShown.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            {payableFilter
              ? `Nothing to pay in ${payableFilter} right now.`
              : 'Nothing to pay right now. Add an invoice and set it to money out to keep track of a bill you owe someone.'}
          </Text>
        ) : (
          <>
            <ShowAll code={payableFilter} onClear={() => setPayableOnly(null)} what="you owe" />
            <CappedList
              items={payableShown}
              initial={LIST_ROWS}
              moreLabel="bill"
              render={(inv, i) => {
                const late = isOverdue(inv, data.today);
                const days = daysUntil(inv.due, data.today);
                return (
                  <Row
                    key={inv.id}
                    last={i === payableShown.length - 1 && payableSettledShown.length === 0}
                    onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                    avatar={<Avatar label={late ? '⚠️' : '🧾'} />}
                    title={inv.payee}
                    subtitle={
                      late
                        ? `Overdue · due ${inv.due}`
                        : days === 0
                          ? `Due today · ${inv.due}`
                          : `Due in ${days} ${days === 1 ? 'day' : 'days'} · ${inv.due}`
                    }
                    amount={
                      <Figure
                        text={figure(inv.amount, inv.currency, ROW_ROOM)}
                        style={{ fontFamily: font.bold, fontSize: type.body, color: late ? p.neg : p.text }}
                      />
                    }
                  />
                );
              }}
            />
            {payableSettledShown.length > 0 ? (
              <Text style={[s.settledHead, { color: p.text2 }]}>
                {t('b.settled')}
              </Text>
            ) : null}
            <CappedList
              items={payableSettledShown}
              initial={SETTLED_ROWS}
              moreLabel="settled bill"
              render={(inv, i) => (
                <Row
                  key={inv.id}
                  last={i === payableSettledShown.length - 1}
                  onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                  avatar={<Avatar label="✅" />}
                  title={inv.payee}
                  subtitle={`Paid ${inv.paid} · due ${inv.due}`}
                  amount={
                    <Figure
                      text={figure(inv.amount, inv.currency, ROW_ROOM)}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: p.text2 }}
                    />
                  }
                />
              )}
            />
          </>
        )}
        <Button
          label={t('b.addBill')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editInvoice', id: 'new' })}
        />
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 160 },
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
  owedStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  /* The border is always there, transparent until selected, so tapping a card
     does not resize the row. */
  owedPill: { flexGrow: 1, flexBasis: 120, borderRadius: metric.radius, paddingHorizontal: 14, paddingVertical: 10, gap: 2, borderWidth: 1.5 },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 6 },
  filterClear: { fontSize: type.tiny, fontFamily: font.bold },
  owedLabel: { fontSize: type.small, fontFamily: font.bold },
  owedValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  settledHead: { fontSize: type.small, fontFamily: font.bold, marginTop: 14, marginBottom: 4 },
});
