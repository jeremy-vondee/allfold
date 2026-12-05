/* Allfold — the pause history of one budget.

   A budget can be paused, and a pause is a fact with two ends: the day it
   stopped being tracked and the day it started again. This screen is the record
   of those spans, newest first, so "when did I last step away from this" has an
   answer instead of a memory.

   It is a pushed screen rather than a section on the Budgets tab because the
   Budgets tab already stacks seven lists; a row that opened an inline section
   would push the planned payments and the invoices further down for something
   read occasionally. The row on the tab carries the link, and the link lands
   here. */

import { StyleSheet, View } from 'react-native';

import { font, HERO_INK, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Figure, Hero, HeroAmount, HeroLabel, Row } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { categoryById, categoryName, ymd } from '../logic/finance';
import { pauseSpans, prettyDay } from '../logic/budgetPause';
import { Text } from '../ui/Text';

export function BudgetPausesScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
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

  const today = ymd(data.today);
  const spans = pauseSpans(budget, today);
  const paused = !!budget.pausedAt;
  const cat = categoryById(data, budget.cat);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>
          {cat ? `${cat.emoji} ` : ''}
          {categoryName(data, budget.cat).toUpperCase()}
        </HeroLabel>
        <HeroAmount text={paused ? 'Paused' : 'Running'} />
        <View style={s.heroLine}>
          <Text style={[s.heroNote, { color: HERO_INK }]}>
            {paused
              ? `Not tracked since ${prettyDay(budget.pausedAt ?? today)}.`
              : spans.length > 0
                ? 'Being tracked again. Every pause it has had is below.'
                : 'Never paused.'}
          </Text>
        </View>
      </Hero>

      <Card>
        {spans.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            This budget has never been paused, so there is no history yet.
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

      <Card>
        <Text style={[s.note, { color: p.text2 }]}>
          A paused budget keeps its limit and its spend, but it stops counting towards the
          totals on the Budgets tab and stops raising amber and red notices — a cap you have
          stepped away from is not one you are failing to meet. Resume it from the row on the
          Budgets tab.
        </Text>
        <Text
          onPress={() => nav.back()}
          accessibilityRole="button"
          style={[s.back, { color: p.accent }]}
        >
          Back to budgets
        </Text>
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: metric.pad * 3 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: metric.pad },
  heroLine: { marginTop: 6 },
  /* On the accent hero the muted grey loses its contrast, so the note takes the
     hero's own ink at a step down rather than the palette's secondary text. */
  heroNote: { fontSize: type.label, fontFamily: font.medium, textAlign: 'center', opacity: 0.85 },
  note: { fontSize: type.label, lineHeight: 19 },
  back: { fontSize: type.label, fontFamily: font.bold, marginTop: 14 },
});
