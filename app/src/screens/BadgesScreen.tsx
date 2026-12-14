/* Allfold — badges and streaks.

   The streak is the only figure at the top, because it is the one that changes
   every day: days in a row with something recorded. Under it, the catalogue — a
   badge that is not earned yet is dimmed and says what it takes, so the page
   reads as a set of targets rather than a wall of trophies.

   The arithmetic is `logic/badges.ts` (pure, tested). Nothing here counts money:
   a badge for spending more would be a badge for the wrong thing. */

import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Figure, MaybeHidden, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { goalContributionsOf, goalsOf, ymd } from '../logic/finance';
import { goalsWithProgress } from '../logic/goals';
import { badgesFor, currentStreak, earnedCount, entryDays, longestStreak } from '../logic/badges';
import { Text } from '../ui/Text';

export function BadgesScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const { data } = app;

  const days = entryDays(data.transactions.map((t) => t.date));
  const streak = currentStreak(days, ymd(data.today));
  const best = longestStreak(days);
  const badges = badgesFor({
    entries: data.transactions.length,
    budgets: data.budgets.length,
    goalsReached: goalsWithProgress(
      goalsOf(data).filter((g) => !g.debt),
      goalContributionsOf(data),
      data.today,
    ).filter((gp) => gp.reached).length,
    holdings: data.holdings.length,
    invoicesSettled: (data.invoices ?? []).filter((i) => i.paid).length,
    daysLogged: days.length,
    streak,
  });

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      <SectionHead title="Streak" />
      <Card>
        <View style={s.heroRow}>
          <View style={s.heroMeta}>
            <Text style={[s.heroLabel, { color: p.text2 }]}>DAYS IN A ROW</Text>
            <MaybeHidden>
              <Figure text={String(streak)} style={[s.heroFigure, { color: p.text }]} />
            </MaybeHidden>
          </View>
          <View style={s.heroSide}>
            <Text style={[s.heroLabel, { color: p.text2 }]}>BEST</Text>
            <MaybeHidden>
              <Text style={[s.bestFigure, { color: p.text }]}>{best}</Text>
            </MaybeHidden>
          </View>
        </View>
      </Card>

      <SectionHead title={`Badges · ${earnedCount(badges)} of ${badges.length}`} />
      <Card>
        {badges.map((b, i) => (
          <Row
            key={b.id}
            avatar={<Avatar label={b.earned ? '🏅' : '·'} />}
            title={b.name}
            subtitle={b.sub}
            last={i === badges.length - 1}
            amount={
              <Text style={[s.earned, { color: b.earned ? p.pos : p.text3 }]}>
                {b.earned ? 'Earned' : ''}
              </Text>
            }
            accessibilityLabel={`${b.name}. ${b.sub}. ${b.earned ? 'Earned' : 'Not yet earned'}`}
          />
        ))}
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 16 },
  heroMeta: { flex: 1, minWidth: 0 },
  heroSide: { alignItems: 'flex-end' },
  heroLabel: { fontSize: 10, fontFamily: font.bold, letterSpacing: 0.8 },
  heroFigure: { fontSize: 46, fontFamily: font.bold, marginTop: 2 },
  bestFigure: { fontSize: type.title, fontFamily: font.bold, marginTop: 2 },
  earned: { fontSize: type.label, fontFamily: font.bold },
});
