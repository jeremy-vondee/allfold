/* Allfold — one planned payment, and the occurrences it is behind on.

   A plan is a repeating obligation, so the thing a user needs is not the
   record's fields but the answer to "what do I owe, and what happens next". The
   page lists every occurrence still open, oldest first, and offers the three
   things a plan can do with one: pay it, move it to the next date, or write it
   off as a month that did not happen.

   Confirm is the only action that touches money, and it posts the amount that
   occurrence was **due at** — not the plan's current amount — so raising a bill
   today cannot silently restate a month owed at the old figure. For a
   cross-currency transfer the arriving side is pre-filled from the live rate and
   stays editable, because what the bank delivered is the fact. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Planned } from '../types';
import { daysUntil, ymd, MONTHS } from '../logic/finance';
import { amountAt, plannedNextDue, plannedOpen, stepPlannedDate } from '../logic/planned';
import { conv, fmt } from '../logic/money';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { Card, CappedList, Figure, Hero, HeroAmount, HeroLabel } from '../ui/components';
import { Button, Notice, TextField } from '../ui/forms';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Text } from '../ui/Text';
import { HERO_INK, font, metric, type } from '../ui/theme';

/** "1 Oct" — the day and the month, which is how a bill's date is spoken. */
function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

function kindOf(plan: Planned): 'out' | 'in' | 'transfer' {
  return plan.kind ?? (plan.amount < 0 ? 'out' : 'in');
}

/** One line of the schedule: what it says, what it is worth, and how it reads. */
interface Line {
  key: string;
  date: string;
  label: string;
  amount: number;
  tone: 'pos' | 'neg' | undefined;
  tag?: string;
}

export function PlannedPaymentScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = app.data.planned.find((x) => x.id === id);

  if (!plan) {
    return (
      <View style={[s.screen, { backgroundColor: p.bg }]}>
        <Text style={[s.missing, { color: p.text2 }]}>That planned payment no longer exists.</Text>
      </View>
    );
  }

  const today = ymd(app.data.today);
  const kind = kindOf(plan);
  const open = plannedOpen(plan, today);
  const nextDue = plannedNextDue(plan, today);
  const from = plan.accountId ? app.data.accounts.find((a) => a.id === plan.accountId) : undefined;
  const to = plan.toAccountId ? app.data.accounts.find((a) => a.id === plan.toAccountId) : undefined;
  const cross = kind === 'transfer' && !!from && !!to && from.currency !== to.currency;

  // The occurrence the page is acting on: the oldest owed, or the next one when
  // the plan is up to date — paying early is the same act, done sooner.
  const due = open[0] ?? { date: nextDue, amount: amountAt(plan, nextDue), count: 1 };
  const outstanding = open.reduce((sum, o) => sum + o.amount, 0);

  const [arrive, setArrive] = useState('');
  const arriveValue = Number.parseFloat(arrive.replace(/[^0-9.]/g, ''));
  const suggested =
    cross && to ? conv(due.amount, plan.currency, to.currency, app.data.rates.gbpPerUnit) : due.amount;
  const arrival = cross ? (Number.isFinite(arriveValue) && arriveValue > 0 ? arriveValue : suggested) : undefined;

  const run = (result: { ok: boolean; error?: string }) => {
    setMenu(false);
    if (!result.ok) setError(result.error ?? null);
    else setError(null);
  };

  const lines: Line[] = [];
  for (const settled of plan.settled ?? []) {
    if (settled.status === 'moved') continue; // the rail shows it where it landed
    lines.push({
      key: `s:${settled.date}`,
      date: settled.date,
      label: settled.status === 'confirmed' ? 'Confirmed' : 'Dismissed — not paid',
      amount: settled.amount,
      tone: settled.status === 'confirmed' ? 'pos' : undefined,
      tag: settled.status === 'confirmed' ? undefined : 'Skipped',
    });
  }
  for (const occ of open) {
    const late = -daysUntil(occ.date, app.data.today);
    lines.push({
      key: `o:${occ.date}`,
      date: occ.date,
      label: `${late} ${late === 1 ? 'day' : 'days'} late${occ.count > 1 ? ` · ${occ.count} payments` : ''}`,
      amount: occ.amount,
      tone: 'neg',
    });
  }
  lines.push({
    key: `n:${nextDue}`,
    date: nextDue,
    label: 'Next',
    amount: amountAt(plan, nextDue),
    tone: undefined,
    tag: 'Next',
  });

  const dismissLabel =
    open.length > 2 ? `Dismiss all ${open.length}` : open.length === 2 ? 'Dismiss both' : `Dismiss ${dayLabel(due.date)}`;

  return (
    <View style={[s.screen, { backgroundColor: p.bg }]}>
      <PullToRefresh onRefresh={app.refreshAll} contentContainerStyle={s.content}>
        <Hero>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More actions"
            onPress={() => setMenu((m) => !m)}
            style={s.menuButton}
          >
            {/* Three dots, drawn rather than borrowed: the set's `more` glyph is
                a grid of tiles, which says "more sections", not "a menu". */}
            <View style={s.dots}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={[s.dot, { backgroundColor: HERO_INK }]} />
              ))}
            </View>
          </Pressable>
          <HeroLabel>
            {kind === 'transfer' ? 'Transfer' : kind === 'in' ? 'Money in' : 'Money out'} · {plan.freq}
          </HeroLabel>
          <HeroAmount text={fmt(Math.abs(plan.amount), plan.currency)} />
          <Text style={[s.heroNote, { color: HERO_INK }]}>
            {kind === 'transfer'
              ? `${from?.name ?? 'Pick an account'} → ${to?.name ?? 'Pick an account'}`
              : from?.name ?? 'No account yet'}
            {` · next ${dayLabel(nextDue)}`}
          </Text>
        </Hero>

        <Card>
          <CappedList
            items={lines}
            initial={20}
            moreLabel="date"
            render={(line, i) => (
              <View
                key={line.key}
                style={[s.line, i === lines.length - 1 && s.lineLast, { borderTopColor: p.border }]}
              >
                <View style={s.lineBody}>
                  <Text style={[s.lineDate, { color: line.tone === 'neg' ? p.neg : p.text }]}>
                    {dayLabel(line.date)}
                  </Text>
                  <Text style={[s.lineNote, { color: p.text2 }]}>{line.label}</Text>
                </View>
                {line.tag ? (
                  <Text style={[s.tag, { color: p.text2, backgroundColor: p.surface3 }]}>{line.tag}</Text>
                ) : null}
                <Figure
                  text={fmt(Math.abs(line.amount), plan.currency)}
                  style={[
                    s.lineAmount,
                    { color: line.tone === 'pos' ? p.pos : line.tone === 'neg' ? p.neg : p.text },
                  ]}
                />
              </View>
            )}
          />
        </Card>

        <Card>
          <View style={s.kv}>
            <Text style={[s.kvKey, { color: p.text2 }]}>Outstanding</Text>
            <Figure
              text={fmt(Math.abs(outstanding), plan.currency)}
              style={[s.kvValue, { color: outstanding > 0 ? p.neg : p.text }]}
            />
          </View>
          <View style={[s.kv, { borderTopColor: p.border }]}>
            <Text style={[s.kvKey, { color: p.text2 }]}>Repeats</Text>
            <Text style={[s.kvValue, { color: p.text }]}>{plan.freq}</Text>
          </View>
        </Card>

        {cross ? (
          <Card>
            <Text style={[s.fieldLabel, { color: p.text3 }]}>ARRIVES IN {to?.currency}</Text>
            <TextField
              value={arrive}
              onChangeText={setArrive}
              money={to!.currency}
              placeholder={fmt(suggested, to!.currency).replace(/[^\d.,]/g, '')}
              accessibilityLabel={`What arrives in ${to?.currency}`}
            />
          </Card>
        ) : null}

        {error ? <Notice message={error} /> : null}

        <Button
          label={`Confirm ${dayLabel(due.date)} · ${fmt(due.amount, plan.currency)}${
            cross && arrival ? ` → ${fmt(arrival, to!.currency)}` : ''
          }`}
          onPress={() => run(app.confirmPlanned(plan.id, arrival))}
        />
      </PullToRefresh>

      {menu ? (
        <View style={[s.menu, { backgroundColor: p.surface, borderColor: p.border }]}>
          {open.length > 0 ? (
            <Pressable
              style={s.menuItem}
              accessibilityRole="button"
              onPress={() => run(app.dismissPlanned(plan.id, open.length > 1))}
            >
              <Text style={[s.menuLabel, { color: p.text }]}>{dismissLabel}</Text>
              <Text style={[s.menuSub, { color: p.text3 }]}>Nothing is recorded.</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={s.menuItem}
            accessibilityRole="button"
            onPress={() => run(app.postponePlanned(plan.id))}
          >
            <Text style={[s.menuLabel, { color: p.text }]}>
              Postpone to {dayLabel(stepPlannedDate(due.date, plan.freq))}
            </Text>
            <Text style={[s.menuSub, { color: p.text3 }]}>Moves {dayLabel(due.date)} to the next date.</Text>
          </Pressable>
          <View style={[s.menuSep, { backgroundColor: p.border }]} />
          <Pressable
            style={s.menuItem}
            accessibilityRole="button"
            onPress={() => {
              setMenu(false);
              nav.push({ name: 'editPlanned', id: plan.id });
            }}
          >
            <Text style={[s.menuLabel, { color: p.text }]}>Edit plan</Text>
            <Text style={[s.menuSub, { color: p.text3 }]}>Amount, dates, account.</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingTop: metric.pad, gap: 14, paddingBottom: 96 },
  heroNote: { fontFamily: font.medium, fontSize: type.small, marginTop: 6 },
  menuButton: {
    position: 'absolute', top: 10, right: 10, zIndex: 2,
    width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  menu: {
    position: 'absolute', top: 132, right: metric.pad, width: 250,
    borderWidth: 1, borderRadius: 14, padding: 6, zIndex: 20,
  },
  menuItem: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  menuLabel: { fontFamily: font.bold, fontSize: type.body },
  menuSub: { fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
  menuSep: { height: 1, marginVertical: 4, marginHorizontal: 6 },
  line: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent',
  },
  lineLast: { borderBottomWidth: 0 },
  lineBody: { flex: 1, minWidth: 0 },
  lineDate: { fontFamily: font.bold, fontSize: type.body },
  lineNote: { fontFamily: font.regular, fontSize: type.small, marginTop: 2 },
  lineAmount: { fontFamily: font.bold, fontSize: type.body },
  tag: {
    fontFamily: font.bold, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase',
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden',
  },
  kv: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent',
  },
  kvKey: { fontFamily: font.regular, fontSize: type.body },
  kvValue: { fontFamily: font.bold, fontSize: type.body },
  fieldLabel: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.8, marginBottom: 6 },
  missing: { fontFamily: font.regular, fontSize: type.body, padding: metric.pad },
});
