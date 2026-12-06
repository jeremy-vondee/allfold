/* Allfold — the pause history of one budget or one goal.

   Both can be paused, and a pause is a fact with two ends: the day it stopped
   being tracked and the day it started again. This screen is the record of those
   spans, newest first, so "when did I last step away from this" has an answer
   instead of a memory. One screen for both, because the question is the same and
   two copies would drift about what a span reads like.

   It is a pushed screen rather than a section on the Budgets tab because the
   Budgets tab already stacks seven lists; a row that opened an inline section
   would push the planned payments and the invoices further down for something
   read occasionally. The row on the tab carries the link, and the link lands
   here. */

import { StyleSheet, View } from 'react-native';

import type { Pause } from '../types';
import { font, HERO_INK, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Figure, Hero, HeroAmount, HeroLabel, Row } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { categoryById, categoryName, goalsOf, ymd } from '../logic/finance';
import { pauseSpans, prettyDay } from '../logic/budgetPause';
import { Text } from '../ui/Text';

/** What a paused thing reads as, in the hero and in the empty state. */
type Kind = 'budget' | 'goal';

function PauseHistory({ name, emoji, pausedAt, pauses, kind }: {
  name: string;
  emoji?: string;
  pausedAt?: string;
  pauses?: Pause[];
  kind: Kind;
}) {
  const app = useApp();
  const { palette: p } = useTheme();
  const today = ymd(app.data.today);
  const spans = pauseSpans({ pauses }, today);
  const paused = !!pausedAt;
  const noun = kind === 'budget' ? 'budget' : 'goal';

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>
          {emoji ? `${emoji} ` : ''}
          {name.toUpperCase()}
        </HeroLabel>
        <HeroAmount text={paused ? 'Paused' : 'Running'} />
        <View style={s.heroLine}>
          <Text style={[s.heroNote, { color: HERO_INK }]}>
            {paused
              ? `Not tracked since ${prettyDay(pausedAt ?? today)}.`
              : spans.length > 0
                ? 'Being tracked again. Every pause it has had is below.'
                : 'Never paused.'}
          </Text>
        </View>
      </Hero>

      <Card>
        {spans.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            This {noun} has never been paused, so there is no history yet.
          </Text>
        ) : (
          spans.map((span, i) => (
            <Row
              key={`${span.from}-${i}`}
              last={i === spans.length - 1}
              avatar={undefined}
              title={span.open ? `Paused since ${prettyDay(span.from)}` : `${prettyDay(span.from)} – ${prettyDay(span.to ?? '')}`}
              subtitle={span.open ? 'Still paused' : 'Resumed'}
              amount={
                <Figure
                  text={`${span.days} ${span.days === 1 ? 'day' : 'days'}`}
                  style={{ fontFamily: font.bold, fontSize: type.body, color: span.open ? p.text2 : p.text }}
                />
              }
            />
          ))
        )}
      </Card>
    </PullToRefresh>
  );
}

export function BudgetPausesScreen({ id }: { id: string }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;
  const budget = data.budgets.find((b) => b.id === id);
  if (!budget) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That budget no longer exists.</Text>
      </View>
    );
  }
  const cat = categoryById(data, budget.cat);
  return (
    <PauseHistory
      kind="budget"
      name={categoryName(data, budget.cat)}
      emoji={cat?.emoji}
      pausedAt={budget.pausedAt}
      pauses={budget.pauses}
    />
  );
}

export function GoalPausesScreen({ id }: { id: string }) {
  const app = useApp();
  const { palette: p } = useTheme();
  const goal = goalsOf(app.data).find((g) => g.id === id);
  if (!goal) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That goal no longer exists.</Text>
      </View>
    );
  }
  return (
    <PauseHistory
      kind="goal"
      name={goal.name}
      emoji={goal.emoji}
      pausedAt={goal.pausedAt}
      pauses={goal.pauses}
    />
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: metric.pad * 3 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: metric.pad },
  heroLine: { marginTop: 6 },
  /* On the accent hero the muted grey loses its contrast, so the note takes the
     hero's own ink at a step down rather than the palette's secondary text. */
  heroNote: { fontSize: type.label, fontFamily: font.medium, textAlign: 'center', opacity: 0.85 },
});
