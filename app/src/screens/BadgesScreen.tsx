/* Allfold — badges and streaks.

   The owner's shape, from a guide app he reads: a streak hero with a ten-day
   strip and one button that logs today, three stat cards, the next badge to
   chase, then the catalogue in named groups with a "3 of 5" tally on each head.

   Everything is counted from what the ledger holds — `logic/badges.ts` — and
   nothing counts money *spent* as an achievement. A badge for spending a lot
   would be a badge for the wrong thing, so the money badges are about what was
   put away, kept or paid down.

   Twenty-two cards is a lot of nodes for a `ScrollView`, so each group renders
   through `CappedList`'s parent only when it has rows: the catalogue is fixed at
   22, which is under the cap the app uses elsewhere, so no cap is needed. */

import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Figure, MaybeHidden, Progress, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import {
  BADGE_GROUPS,
  BADGE_GROUP_SUB,
  badgeStats,
  badgesFor,
  earned,
  entryDays,
  groupTally,
  lastDays,
  nextUp,
  type Badge,
} from '../logic/badges';
import { ymd } from '../logic/finance';
import { amountAt, nextPlan } from '../logic/planned';
import { prettyDay } from '../logic/budgetPause';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

const STRIP_DAYS = 10;

export function BadgesScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const stats = badgeStats(data);
  const badges = badgesFor(stats);
  const up = nextUp(badges);
  const today = ymd(data.today);
  const logged = new Set(entryDays(data.transactions.map((t) => t.date)));
  const strip = lastDays(today, STRIP_DAYS);
  // A streak is only worth keeping if there is a reason to open the app, so the
  // card says whether a planned payment is waiting — and when it is next due.
  const next = nextPlan(data.planned, today);

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      {/* The hero is the one card that is tinted: the streak is the figure the
          page is about, and a white card among white cards buried it. */}
      <Card style={{ backgroundColor: p.accentSoft }}>
        <Text style={[s.heroLabel, { color: p.accent }]}>CURRENT STREAK</Text>
        <View style={s.heroRow}>
          <MaybeHidden>
            <Figure text={String(stats.streak)} style={[s.heroFigure, { color: p.text }]} />
          </MaybeHidden>
          <Text style={[s.heroUnit, { color: p.text }]}>
            day tracking streak
          </Text>
        </View>
        <Text style={[s.heroSub, { color: p.text2 }]}>Longest run: {stats.best} days</Text>

        <View style={s.strip}>
          {strip.map((day) => {
            const on = logged.has(day);
            return (
              <View
                key={day}
                style={[
                  s.dot,
                  { backgroundColor: on ? p.accent : 'transparent', borderColor: on ? p.accent : p.text3 },
                ]}
              />
            );
          })}
        </View>
        <View style={s.stripFoot}>
          <Text style={[s.stripNote, { color: p.text2 }]}>{STRIP_DAYS} days</Text>
          <Text style={[s.stripNote, { color: p.text2 }]}>Today</Text>
        </View>

        <Text style={[s.planNote, { color: p.text2 }]} numberOfLines={1}>
          {next ? (
            <>
              {`Next: ${next.plan.payee} · `}
              <Figure
                text={figure(Math.abs(amountAt(next.plan, next.due)), next.plan.currency, ROW_ROOM)}
                style={[s.planNote, { color: p.text2 }]}
              />
              {` · ${prettyDay(next.due)}`}
            </>
          ) : (
            'No planned payments yet'
          )}
        </Text>

        {!logged.has(today) ? (
          <Button
            label={stats.streak === 0 ? 'Log today to make it 1' : `Log today to make it ${stats.streak + 1}`}
            onPress={() => nav.push({ name: 'add', id: '' })}
          />
        ) : null}
      </Card>

      <View style={s.stats}>
        <StatCard value={String(stats.streak)} unit="days" title="Streak" sub="Days in a row" />
        <StatCard
          value={String(stats.noSpendRun)}
          unit="days"
          title="No-spend run"
          sub={stats.noSpendRun > 0 ? 'Nothing spent' : 'Spent today'}
        />
        <StatCard
          value={String(stats.monthsSaving)}
          unit="months"
          title="Months saving"
          sub={stats.monthsSaving > 0 ? 'A top-up a month' : 'Add to a goal'}
        />
      </View>

      {up ? (
        <Card>
          <View style={s.upHead}>
            <Text style={[s.upTitle, { color: p.text }]}>Next up · {up.name}</Text>
            <Text style={[s.upCount, { color: p.text3 }]}>
              {up.note ?? `${Math.min(up.have, up.need)}/${up.need}`}
            </Text>
          </View>
          <Text style={[s.upSub, { color: p.text2 }]}>{up.sub}</Text>
          <Progress value={up.need === 0 ? 0 : up.have / up.need} color={p.accent} />
        </Card>
      ) : null}

      {BADGE_GROUPS.map((group) => {
        const rows = badges.filter((x) => x.group === group);
        const tally = groupTally(badges, group);
        return (
          <View key={group}>
            <SectionHead title={group} meta={`${tally.have}/${tally.total}`} />
            <Text style={[s.groupSub, { color: p.text2 }]}>{BADGE_GROUP_SUB[group]}</Text>
            <View style={s.grid}>
              {rows.map((badge, i) => (
                /* An odd group's last card takes the whole row, as the guide
                   draws Century Club and Bill Boss: a lone half-width card under
                   a pair reads as one that failed to load. */
                <BadgeCard key={badge.id} badge={badge} wide={rows.length % 2 === 1 && i === rows.length - 1} />
              ))}
            </View>
          </View>
        );
      })}
    </PullToRefresh>
  );
}

function StatCard({ value, unit, title, sub }: { value: string; unit: string; title: string; sub: string }) {
  const { palette: p } = useTheme();
  return (
    <Card style={s.statCard}>
      <View style={s.statHead}>
        <Text style={[s.statValue, { color: p.text }]}>{value}</Text>
        <Text style={[s.statUnit, { color: p.text2 }]}>{unit}</Text>
      </View>
      <Text style={[s.statTitle, { color: p.text }]}>{title}</Text>
      <Text style={[s.statSub, { color: p.text2 }]}>{sub}</Text>
    </Card>
  );
}

function BadgeCard({ badge, wide }: { badge: Badge; wide?: boolean }) {
  const { palette: p } = useTheme();
  const won = earned(badge);
  const fraction = badge.need === 0 ? 0 : Math.min(1, badge.have / badge.need);
  return (
    <Card style={[s.badge, wide ? s.badgeWide : {}, won ? { borderColor: p.pos } : {}]}>
      <View style={[s.ring, { backgroundColor: won ? p.accentSoft : p.surface2 }]}>
        <Text style={[s.ringText, { color: won ? p.accent : p.text3 }]}>{badge.target}</Text>
      </View>
      <Text style={[s.badgeName, { color: won ? p.text : p.text2 }]}>{badge.name}</Text>
      <Text style={[s.badgeSub, { color: p.text2 }]} numberOfLines={2}>
        {badge.sub}
      </Text>
      <Progress value={fraction} color={won ? p.pos : p.accent} />
      <Text style={[s.badgeFoot, { color: won ? p.pos : p.text3 }]}>
        {badge.note ?? `${Math.min(badge.have, badge.need)}/${badge.need}`}
      </Text>
    </Card>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  heroLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.9 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: 16, marginTop: 8 },
  heroFigure: { fontSize: type.beBig, fontFamily: font.bold, lineHeight: 58 },
  heroUnit: { fontSize: type.body, fontFamily: font.bold, flexShrink: 1 },
  planNote: { fontFamily: font.regular, fontSize: type.small, marginTop: 8 },
  heroSub: { fontSize: type.label, marginTop: 2 },
  strip: { flexDirection: 'row', gap: 16, marginTop: 16 },
  dot: { flex: 1, height: 9, borderRadius: 3, borderWidth: 1 },
  stripFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, marginBottom: 16 },
  stripNote: { fontSize: type.tiny },
  stats: { flexDirection: 'row', gap: 16, marginTop: 16 },
  statCard: { flex: 1, paddingVertical: 16, paddingHorizontal: 16 },
  statHead: { flexDirection: 'row', alignItems: 'baseline', gap: 16 },
  statValue: { fontSize: type.figure, fontFamily: font.bold },
  statUnit: { fontSize: type.tiny },
  statTitle: { fontSize: type.label, fontFamily: font.bold, marginTop: 8 },
  statSub: { fontSize: type.tiny, marginTop: 3, lineHeight: 14 },
  upHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
  upTitle: { fontSize: type.body, fontFamily: font.bold, flexShrink: 1 },
  upCount: { fontSize: type.label, fontFamily: font.bold },
  upSub: { fontSize: type.label, marginTop: 2, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  badge: { width: '48%', paddingVertical: 16, paddingHorizontal: 16, borderWidth: 1 },
  badgeWide: { width: '100%' },
  ring: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  ringText: { fontSize: type.heading, fontFamily: font.bold },
  groupSub: { fontSize: type.label, marginTop: -4, marginBottom: 16 },
  badgeName: { fontSize: type.small, fontFamily: font.bold, marginTop: 16 },
  badgeSub: { fontSize: type.tiny, lineHeight: 15, marginTop: 2, minHeight: 30 },
  badgeFoot: { fontSize: type.tiny, fontFamily: font.bold, marginTop: 8 },
});
