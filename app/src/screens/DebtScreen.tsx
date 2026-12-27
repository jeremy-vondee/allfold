/* Allfold — one debt opened.

   What is owed, what the interest has come to, and where the balance is heading.
   The curve runs the observed history into the plan, so the shape answers "am I
   getting out of this" without a word of explanation; the rows underneath name
   the two dates that matter — the next interest and the next payment — and the
   actions are the three a debt has: pay it, step away from it, or end it.

   A debt is a goal with terms on it (see `logic/debt.ts`), so the pause, the
   history and the delete are the goal's own — this screen only says them in the
   vocabulary of a debt. */

import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Button } from '../ui/forms';
import { Card, Figure, Hero, HeroAmount, HeroLabel, Progress, SectionHead } from '../ui/components';
import { Sparkline } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { Text } from '../ui/Text';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { debtOf } from '../logic/debt';
import { fmt, HERO_ROOM, ROW_ROOM, figure } from '../logic/money';
import { ymd } from '../logic/finance';
import { prettyDay } from '../logic/budgetPause';
import { myPaused, peopleLine } from '../logic/sharedGoal';
import { InviteCard } from '../ui/InviteCard';
import { useT } from '../ui/useT';

const STATUS = {
  active: { label: 'Active', tone: 'accent' },
  paused: { label: 'Paused', tone: 'muted' },
  completed: { label: 'Completed', tone: 'pos' },
} as const;

export function DebtScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const t = useT();
  const { palette: p } = useTheme();
  const { data } = app;
  const debt = (data.goals ?? []).find((g) => g.id === id && g.debt);

  if (!debt) {
    return (
      <View style={[s.empty, { backgroundColor: p.bg }]}>
        <Text style={[s.emptyText, { color: p.text2 }]}>This debt is no longer here.</Text>
      </View>
    );
  }

  const f = debtOf(debt, data.transactions, ymd(data.today));
  const status = STATUS[f.status];
  // The curve's colour is its direction: a balance falling is progress, and a
  // balance climbing is the interest winning. One line, no dashes.
  const first = f.points[0]?.value ?? 0;
  const last = f.points[f.points.length - 1]?.value ?? 0;
  const lineColor = last <= first ? p.pos : p.neg;
  const values = f.points.map((pt) => pt.value);
  const hasShape = values.length > 1 && Math.max(...values) - Math.min(...values) > 0.5;

  /* A shared debt's pause is a person's, not the debt's — the same rule a shared
     goal follows. Pausing the goal itself would close a debt two people are on. */
  const paused = myPaused(debt);
  const togglePause = () => {
    const result = debt.shared
      ? paused
        ? app.resumeMySide(debt.id)
        : app.pauseMySide(debt.id)
      : paused
        ? app.resumeGoal(debt.id)
        : app.pauseGoal(debt.id);
    if (!result.ok) app.showToast(result.error);
  };

  const remove = () => {
    const result = app.deleteGoal(debt.id);
    if (!result.ok) {
      app.showToast(result.error);
      return;
    }
    nav.back();
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[s.content, { paddingTop: 16 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Hero>
        <View style={s.heroTop}>
          <Text style={s.heroLabel}>{debt.name.toUpperCase()}</Text>
          <View style={[s.pill, { backgroundColor: status.tone === 'accent' ? p.accentSoft : status.tone === 'pos' ? p.posSoft : p.surface3 }]}>
            <Text style={[s.pillText, { color: status.tone === 'accent' ? p.accent : status.tone === 'pos' ? p.pos : p.text2 }]}>
              {status.label}
            </Text>
          </View>
        </View>
        <HeroLabel>You owe</HeroLabel>
        <HeroAmount text={figure(f.owed, debt.currency, HERO_ROOM)} />
        <Progress value={f.progress} track="rgba(255,255,255,0.18)" color={p.pos} />
        <Text style={s.heroSub}>
          {`${fmt(f.paid, debt.currency)} paid of ${fmt(f.original, debt.currency)}`}
        </Text>
        {peopleLine(debt) ? <Text style={s.heroSub}>{peopleLine(debt)}</Text> : null}
      </Hero>

      {/* A curve that never leaves its own value is a straight rule, and a
          straight rule says nothing. A debt with no interest and no payments is
          a single number, so it gets no chart. */}
      {hasShape ? (
        <Card>
          <View style={s.chartHead}>
            <Text style={[s.chartTitle, { color: p.text2 }]}>BALANCE</Text>
            <Text style={[s.chartNow, { color: p.text }]}>{figure(f.owed, debt.currency, ROW_ROOM)}</Text>
          </View>
          <Sparkline points={f.points.map((pt) => pt.value)} height={140} color={lineColor} />
        </Card>
      ) : null}

      <Card>
        {/* A paused debt is not being tracked, so it is not counting down to
            anything: the two dates that belong to the plan go with it. */}
        {f.status !== 'paused' && f.nextInterest ? (
          <Fact
            label="Next interest"
            value={`${prettyDay(f.nextInterest.date)} · ${fmt(f.nextInterest.amount, debt.currency)}`}
          />
        ) : null}
        {f.status !== 'paused' && f.nextPayment ? (
          <Fact
            label="Next payment"
            value={`${prettyDay(f.nextPayment.date)} · ${fmt(f.nextPayment.amount, debt.currency)}`}
          />
        ) : null}
        <Fact label="Your date" value={prettyDay(debt.due)} />
        <Fact label="Interest so far" value={fmt(f.interest, debt.currency)} tone="neg" />
        <Fact label="Paid so far" value={fmt(f.paid, debt.currency)} last />
      </Card>

      {f.missed > 0 && f.status === 'active' ? (
        <Card style={{ backgroundColor: p.negSoft }}>
          <Text style={[s.missed, { color: p.neg }]}>
            {f.missed === 1 ? '1 payment missed' : `${f.missed} payments missed`}
          </Text>
        </Card>
      ) : null}

      {f.status !== 'completed' ? (
        <Button
          label="Record a payment"
          onPress={() => nav.push({ name: 'debtPayment', id: debt.id })}
          disabled={f.status === 'paused'}
          hint={f.status === 'paused' ? 'Resume the debt to record a payment' : undefined}
        />
      ) : null}

      {debt.shared ? (
        <InviteCard goal={debt} />
      ) : (
        <>
          <SectionHead title={t('dl.shareDebt')} />
          <Card>
            <Text style={[s.shareSub, { color: p.text2 }]}>{t('dl.shareDebtSub')}</Text>
            <Button label={t('dl.shareDebt')} variant="ghost" onPress={() => app.shareGoal(debt.id)} />
          </Card>
        </>
      )}

      <SectionHead title="Manage" />
      <Card>
        <Pressable onPress={() => nav.push({ name: 'editDebt', id: debt.id })} accessibilityRole="button">
          <View style={s.actionRow}>
            <Text style={[s.actionText, { color: p.text }]}>Edit the terms</Text>
            <Icon name="chevronRight" color={p.text3} />
          </View>
        </Pressable>
        <Pressable onPress={togglePause} accessibilityRole="button">
          <View style={s.actionRow}>
            <Text style={[s.actionText, { color: p.text }]}>
              {paused ? 'Resume the debt' : 'Pause the debt'}
            </Text>
            <Icon name={paused ? 'play' : 'pause'} color={p.text3} />
          </View>
        </Pressable>
        <Pressable onPress={remove} accessibilityRole="button">
          <View style={[s.actionRow, s.last]}>
            <Text style={[s.actionText, { color: p.neg }]}>Delete the debt</Text>
            <Icon name="close" color={p.neg} />
          </View>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

function Fact({
  label,
  value,
  tone,
  last,
}: {
  label: string;
  value: string;
  tone?: 'neg';
  last?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.fact, last ? s.last : null]}>
      <Text style={[s.factLabel, { color: p.text2 }]}>{label}</Text>
      <Figure text={value} style={[s.factValue, { color: tone === 'neg' ? p.neg : p.text }]} />
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: metric.pad, paddingBottom: 40, gap: 16 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: font.medium, fontSize: type.body },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  heroLabel: { fontFamily: font.medium, fontSize: type.small, letterSpacing: 1.4, color: 'rgba(255,255,255,0.72)' },
  pill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontFamily: font.medium, fontSize: type.small },
  heroSub: { fontFamily: font.regular, fontSize: type.small, color: 'rgba(255,255,255,0.72)', marginTop: 12 },
  chartHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 },
  chartTitle: { fontFamily: font.medium, fontSize: type.small, letterSpacing: 1.2 },
  chartNow: { fontFamily: font.bold, fontSize: type.heading },
  fact: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(127,127,127,0.22)' },
  factLabel: { fontFamily: font.regular, fontSize: type.body },
  factValue: { fontFamily: font.medium, fontSize: type.body },
  last: { borderBottomWidth: 0 },
  missed: { fontFamily: font.medium, fontSize: type.body },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(127,127,127,0.22)' },
  actionText: { fontFamily: font.medium, fontSize: type.body },
  shareSub: { fontFamily: font.regular, fontSize: type.label, marginTop: 4, marginBottom: 12 },
});
