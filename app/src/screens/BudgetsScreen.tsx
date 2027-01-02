/* Allfold — Budgets.

   Ported from the prototype's screenBudgets. The bar turns amber near the limit
   and red past it, so the state is readable before the number is.

   The screen owns both halves of "what you planned": a budget is a monthly
   limit against a category, and a planned payment is a single amount expected to
   move on a date. Both are edited in place — tapping a budget opens its limit,
   tapping a payment opens it — and both are added from here, so the two things a
   user plans live on one screen rather than being split across the app. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Empty, Figure, MaybeHidden, Progress, Row, SectionHead, SummaryCard } from '../ui/components';
import { Rail } from '../ui/Rail';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { categoryById, categoryName, plannedFor, ymd } from '../logic/finance';
import { plannedNextDue, plannedOpen } from '../logic/planned';
import { prettyDay } from '../logic/budgetPause';
import { figure, HERO_ROOM, ROW_ROOM, signFmt } from '../logic/money';
import { Text } from '../ui/Text';

/* Both lists are capped: a budget history and a plan of payments both grow, and
   a bare `.map` would mount every row in one commit. The cap is a view limit, so
   "Show more" still reveals everything. */
const LIST_ROWS = 20;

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

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      {/* The same card the insight summary opens with: label, lead figure, one
          line of context, a split bar and the two figures again as a legend. The
          blue hero said the same three numbers in a different shape, so the two
          tabs never matched when you moved between them. */}
      <SummaryCard
        tone="hero"
        label={t('b.budgeted')}
        value={figure(totals.spent, cur, HERO_ROOM)}
        sub={`${t('b.of')} ${figure(totals.limit, cur, HERO_ROOM)}`}
        parts={[
          {
            /* The same red-out / green-in the insight summary uses, so the two
               tabs read the same when you swipe between them: spending is money
               out, what is left is money still there. */
            color: p.neg,
            share: totals.limit > 0 ? (totals.spent / totals.limit) * 100 : 0,
            label: t('b.spent'),
            value: figure(totals.spent, cur, HERO_ROOM),
          },
          {
            color: p.pos,
            share: totals.limit > 0 ? (Math.max(0, remaining) / totals.limit) * 100 : 100,
            label: t('b.remaining'),
            value: figure(remaining, cur, HERO_ROOM),
          },
        ]}
      />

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
              <View style={[s.pauseRow, { borderTopColor: p.border }]}>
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
          <Rail>
            {/* The same rail as the planned-payment page: a coloured tile per
                plan on one continuous line, instead of a detached avatar. */}
            <CappedList
              items={upcoming}
              initial={LIST_ROWS}
              moreLabel="payment"
              render={(pl, i) => {
                const c = categoryById(data, pl.cat);
                const today = ymd(data.today);
                const late = plannedOpen(pl, today).length;
                const transfer = pl.kind === 'transfer';
                return (
                  <Row
                    key={pl.id}
                    last={i === upcoming.length - 1}
                    onPress={() => nav.push({ name: 'plannedPayment', id: pl.id })}
                    rail={{
                      color: pl.amount < 0 ? p.neg : p.pos,
                      line: p.text3,
                      last: i === upcoming.length - 1,
                      icon: transfer ? '🔁' : c.emoji,
                    }}
                    title={pl.payee}
                    subtitle={
                      late > 0
                        ? `${late} overdue · ${pl.freq}`
                        : `${transfer ? 'Transfer' : categoryName(data, pl.cat)} · ${pl.freq} · ${plannedNextDue(pl, today)}`
                    }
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
          </Rail>
        )}
        <Button
          label={t('b.addPlanned')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editPlanned', id: 'new' })}
        />
      </Card>

    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 160 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  meta: { flex: 1, minWidth: 0 },
  title: { fontSize: type.body, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  /* The footer strip: one hairline above it so the two actions read as the
     card's own, and a row rather than a column so a short card stays short. */
  pauseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 16,
    paddingTop: 16,
  },
  pauseAction: { fontSize: type.label, fontFamily: font.bold },
  /* A text link is 17px tall; the padding makes it a 43px target and the
     negative margin keeps the row's own height. */
  pauseTap: { paddingVertical: 16, marginVertical: -12 },
  amt: { alignItems: 'flex-end' },
  amtValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  amtSub: { fontSize: type.tiny },
});
