/* Allfold — one planned payment, and the occurrences it is behind on.

   A plan is a repeating obligation, so the thing a user needs is not the
   record's fields but the answer to "what do I owe, and what happens next". The
   page draws the plan as a **rail**: one stop per date, oldest first, each with
   a dot whose colour says what happened (paid, late, skipped, next), the amount
   that date was due at, and a dated stop where the amount changed.

   Confirm is the only action that touches money, and it posts the amount that
   occurrence was **due at** — not the plan's current amount — so raising a bill
   today cannot silently restate a month owed at the old figure. For a
   cross-currency transfer the arriving side is pre-filled from the live rate and
   stays editable, because what the bank delivered is the fact.

   The design is `app/mockups/planned.html`; this file follows it. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Planned } from '../types';
import { daysUntil, ymd, MONTHS } from '../logic/finance';
import {
  amountAt,
  amountChangesSince,
  plannedNextDue,
  plannedOpen,
  stepPlannedDate,
} from '../logic/planned';
import { prettyDay } from '../logic/budgetPause';
import { conv, figure, HERO_ROOM, ROW_ROOM } from '../logic/money';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { Card, CappedList, Figure, Hero, HeroAmount } from '../ui/components';
import { Button, Notice, TextField } from '../ui/forms';
import { Icon } from '../ui/Icon';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Rail, RailDot } from '../ui/Rail';
import { Text } from '../ui/Text';
import { HERO_INK, font, metric, moneyInk, type } from '../ui/theme';

/** "1 Oct" — the day and the month, which is how a bill's date is spoken. */
function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

function kindOf(plan: Planned): 'out' | 'in' | 'transfer' {
  return plan.kind ?? (plan.amount < 0 ? 'out' : 'in');
}

/** What a stop's dot says, which is the whole state of that occurrence. */
type Dot = 'done' | 'late' | 'next' | 'skip' | 'changed';

/** What each state looks like inside the stop. A tick paid, a bang late, a
    chevron due next, a dash skipped, a loop moved. Text marks, not emoji, so
    they tint with the state's own colour in both themes. */
const STOP_ICON: Record<Dot, string> = {
  done: '✓',
  late: '!',
  next: '›',
  skip: '–',
  changed: '↻',
};

interface Stop {
  key: string;
  date: string;
  sub: string;
  amount?: number;
  /** The figure's colour. It follows the money's direction — in is the gain
      colour, out the loss one — because that is the rule every other ledger row
      in the app follows. The one exception is a late stop: it is red whatever
      its direction, because "this is overdue" is the louder fact. */
  tone: 'pos' | 'neg' | 'plain';
  dot: Dot;
  strike?: boolean;
  tag?: string;
}

export function PlannedPaymentScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arrive, setArrive] = useState('');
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
  const changes = amountChangesSince(plan);

  const arriveValue = Number.parseFloat(arrive.replace(/[^0-9.]/g, ''));
  const suggested =
    cross && to ? conv(due.amount, plan.currency, to.currency, app.data.rates.gbpPerUnit) : due.amount;
  const arrival = cross ? (Number.isFinite(arriveValue) && arriveValue > 0 ? arriveValue : suggested) : undefined;
  const rate = cross && to ? conv(1, plan.currency, to.currency, app.data.rates.gbpPerUnit) : 1;

  const run = (result: { ok: boolean; error?: string }) => {
    setMenu(false);
    if (!result.ok) setError(result.error ?? null);
    else setError(null);
  };

  const stops: Stop[] = [];
  for (const settled of plan.settled ?? []) {
    if (settled.status === 'confirmed') {
      stops.push({
        key: `s:${settled.date}`,
        date: settled.date,
        sub:
          settled.toAmount !== undefined && to
            ? `Confirmed · arrived ${figure(Math.abs(settled.toAmount), to.currency, ROW_ROOM)}`
            : 'Confirmed',
        amount: settled.amount,
        tone: settled.amount < 0 ? 'neg' : 'pos',
        dot: 'done',
      });
    } else if (settled.status === 'dismissed') {
      stops.push({
        key: `s:${settled.date}`,
        date: settled.date,
        sub: 'Dismissed — not paid',
        tone: 'plain',
        dot: 'skip',
        strike: true,
        tag: 'Skipped',
      });
    } else {
      stops.push({
        key: `s:${settled.date}`,
        date: settled.date,
        sub: settled.to ? `Moved to ${dayLabel(settled.to)}` : 'Moved',
        tone: 'plain',
        dot: 'skip',
        strike: true,
      });
    }
  }
  for (const change of changes) {
    stops.push({
      key: `c:${change.on}`,
      date: change.on,
      sub: `Amount changed to ${figure(Math.abs(change.amount), plan.currency, ROW_ROOM)}`,
      tone: 'plain',
      dot: 'changed',
    });
  }
  open.forEach((occ, i) => {
    const late = -daysUntil(occ.date, app.data.today);
    stops.push({
      key: `o:${occ.date}`,
      date: occ.date,
      sub: `${late} ${late === 1 ? 'day' : 'days'} late${i === 0 ? ' · oldest' : ''}`,
      amount: occ.amount,
      tone: 'neg',
      dot: 'late',
    });
  });
  const wait = daysUntil(nextDue, app.data.today);
  stops.push({
    key: `n:${nextDue}`,
    date: nextDue,
    sub: wait <= 0 ? 'Next · today' : `Next · in ${wait} ${wait === 1 ? 'day' : 'days'}`,
    amount: amountAt(plan, nextDue),
    tone: 'plain',
    dot: 'next',
  });
  stops.sort((a, b) => a.date.localeCompare(b.date));

  const year = today.slice(0, 4);
  const confirmedThisYear = (plan.settled ?? [])
    .filter((r) => r.status === 'confirmed' && r.date.startsWith(year))
    .reduce((sum, r) => sum + r.amount, 0);

  const dismissLabel =
    open.length > 2
      ? `Dismiss all ${open.length}`
      : open.length === 2
        ? 'Dismiss both'
        : 'Dismiss this payment';
  const dismissSub =
    open.length > 1
      ? `Skip ${open.map((o) => dayLabel(o.date)).join(' and ')}. Nothing is recorded.`
      : `Skip ${dayLabel(due.date)}. Nothing is recorded.`;

  const meta =
    kind === 'transfer'
      ? `${from?.name ?? 'Pick an account'}${from ? ` ${from.currency}` : ''} → ${
          to?.name ?? 'Pick an account'
        }${to ? ` ${to.currency}` : ''} · next ${prettyDay(nextDue)}`
      : `${from?.name ?? 'No account yet'} · next ${prettyDay(nextDue)}`;

  const dotColour = (dot: Dot) => {
    if (dot === 'done') return { backgroundColor: p.pos, borderColor: p.pos };
    if (dot === 'late') return { backgroundColor: p.neg, borderColor: p.neg };
    if (dot === 'next') return { backgroundColor: p.surface, borderColor: p.accent };
    if (dot === 'changed') return { backgroundColor: p.surface, borderColor: p.warn };
    return { backgroundColor: p.surface3, borderColor: p.text3 };
  };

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
          <Text style={s.heroLabel}>
            {kind === 'transfer' ? 'Transfer' : kind === 'in' ? 'Money in' : 'Money out'} · {plan.freq}
          </Text>
          <HeroAmount text={figure(Math.abs(plan.amount), plan.currency, HERO_ROOM)} />
          <View style={s.heroFoot}>
            <Text style={[s.heroNote, { color: HERO_INK }]}>{meta}</Text>
            {open.length > 0 ? <Text style={s.overdueTag}>{open.length} OVERDUE</Text> : null}
          </View>
        </Hero>

        <Card>
          <Rail>
            <CappedList
              items={stops}
              initial={20}
              moreLabel="date"
              render={(stop, i) => (
                <View
                  key={stop.key}
                  style={[
                    s.stop,
                    i > 0
                      ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }
                      : null,
                  ]}
                >
                  <RailDot
                    last={i === stops.length - 1}
                    line={p.border}
                    /* The same shape the ledgers use: a mark inside the stop the
                       line breaks at. A bare dot said a date had a state without
                       saying which one; the glyph names it. */
                    icon={STOP_ICON[stop.dot]}
                    iconColor={dotColour(stop.dot).borderColor}
                    fill={p.surface}
                    style={{ borderColor: dotColour(stop.dot).borderColor }}
                  />
                  <View style={s.stopBody}>
                    <Text
                      style={[
                        s.stopDate,
                        {
                          color: stop.strike
                            ? p.text3
                            : stop.dot === 'late'
                              ? p.neg
                              : p.text,
                        },
                        stop.strike ? s.struck : null,
                      ]}
                    >
                      {prettyDay(stop.date)}
                    </Text>
                    <Text style={[s.stopSub, { color: p.text2 }]}>{stop.sub}</Text>
                  </View>
                  {stop.tag ? (
                    <Text style={[s.tag, { color: p.text2, backgroundColor: p.surface3 }]}>
                      {stop.tag}
                    </Text>
                  ) : null}
                  {stop.amount !== undefined ? (
                    <Figure
                      text={figure(Math.abs(stop.amount), plan.currency, ROW_ROOM)}
                      style={[
                        s.stopAmount,
                        {
                          color:
                            stop.tone === 'pos' ? p.pos : stop.tone === 'neg' ? p.neg : p.text,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              )}
            />
          </Rail>
        </Card>

        {cross ? (
          <Card>
            <Text style={[s.cardLabel, { color: p.text3 }]}>CONFIRMING {dayLabel(due.date)}</Text>
            <View style={s.pair}>
              <View style={s.pairCell}>
                <Text style={[s.cardLabel, { color: p.text3 }]}>YOU SEND</Text>
                <View style={[s.readOnly, { backgroundColor: p.surface3, borderColor: p.border }]}>
                  <Figure
                    text={figure(Math.abs(due.amount), plan.currency, HERO_ROOM)}
                    style={[s.readOnlyText, { color: p.text }]}
                  />
                </View>
              </View>
              <View style={s.pairCell}>
                <Text style={[s.cardLabel, { color: p.text3 }]}>ARRIVES</Text>
                <TextField
                  value={arrive}
                  onChangeText={setArrive}
                  money={to!.currency}
                  placeholder={figure(suggested, to!.currency, HERO_ROOM).replace(/[^\d.,kKmM]/g, '')}
                  accessibilityLabel={`What arrives in ${to?.currency}`}
                />
              </View>
            </View>
            <Text style={[s.rateLine, { color: p.text2 }]}>
              {`1 ${plan.currency} = ${rate.toFixed(4)} ${to?.currency} · today`}
            </Text>
          </Card>
        ) : null}

        <Card>
          <View style={s.kv}>
            <Text style={[s.kvKey, { color: p.text2 }]}>Outstanding</Text>
            <Figure
              text={figure(Math.abs(outstanding), plan.currency, ROW_ROOM)}
              style={[s.kvValue, { color: moneyInk(outstanding, p) }]}
            />
          </View>
          {confirmedThisYear > 0 ? (
            <View
              style={[
                s.kv,
                { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border },
              ]}
            >
              <Text style={[s.kvKey, { color: p.text2 }]}>Confirmed this year</Text>
              <Figure
                text={figure(Math.abs(confirmedThisYear), plan.currency, ROW_ROOM)}
                style={[s.kvValue, { color: moneyInk(confirmedThisYear, p) }]}
              />
            </View>
          ) : null}
          <View
            style={[s.kv, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }]}
          >
            <Text style={[s.kvKey, { color: p.text2 }]}>
              {kind === 'transfer'
                ? 'Moves between your accounts'
                : `Each month from ${dayLabel(nextDue)}`}
            </Text>
            {kind === 'transfer' ? (
              <Text style={[s.kvValue, { color: p.text }]} numberOfLines={1}>
                {`${from?.name ?? '—'} → ${to?.name ?? '—'}`}
              </Text>
            ) : (
              <Figure
                text={figure(Math.abs(amountAt(plan, nextDue)), plan.currency, ROW_ROOM)}
                style={[s.kvValue, { color: moneyInk(amountAt(plan, nextDue), p) }]}
              />
            )}
          </View>
        </Card>

        {error ? <Notice message={error} /> : null}
      </PullToRefresh>

      <View style={[s.footer, { backgroundColor: p.bg }]}>
        <Button
          label={`Confirm ${dayLabel(due.date)} · ${figure(Math.abs(due.amount), plan.currency, ROW_ROOM)}${
            cross && arrival ? ` → ${figure(arrival, to!.currency, ROW_ROOM)}` : ''
          }`}
          onPress={() => run(app.confirmPlanned(plan.id, arrival))}
        />
      </View>

      {menu ? (
        <View style={[s.menu, { backgroundColor: p.surface, borderColor: p.border }]}>
          {open.length > 0 ? (
            <Pressable
              style={s.menuItem}
              accessibilityRole="button"
              onPress={() => run(app.dismissPlanned(plan.id, open.length > 1))}
            >
              <Icon name="close" size={17} color={p.text2} />
              <View style={s.menuBody}>
                <Text style={[s.menuLabel, { color: p.text }]}>{dismissLabel}</Text>
                <Text style={[s.menuSub, { color: p.text3 }]}>{dismissSub}</Text>
              </View>
            </Pressable>
          ) : null}
          <Pressable
            style={s.menuItem}
            accessibilityRole="button"
            onPress={() => run(app.postponePlanned(plan.id))}
          >
            <Icon name="arrowRight" size={17} color={p.text2} />
            <View style={s.menuBody}>
              <Text style={[s.menuLabel, { color: p.text }]}>
                Postpone to {dayLabel(stepPlannedDate(due.date, plan.freq))}
              </Text>
              <Text style={[s.menuSub, { color: p.text3 }]}>
                Moves {dayLabel(due.date)} to the next date.
              </Text>
            </View>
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
            <Icon name="pencil" size={17} color={p.text2} />
            <View style={s.menuBody}>
              <Text style={[s.menuLabel, { color: p.text }]}>Edit plan</Text>
              <Text style={[s.menuSub, { color: p.text3 }]}>Amount, dates, account.</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: metric.pad,
    paddingTop: metric.pad,
    gap: 16,
    paddingBottom: 16,
  },
  footer: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 16 },
  heroLabel: {
    fontFamily: font.bold,
    fontSize: type.label,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,.82)',
  },
  heroFoot: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, marginTop: 8 },
  heroNote: { fontFamily: font.medium, fontSize: type.small, flex: 1, minWidth: 0 },
  overdueTag: {
    fontFamily: font.bold,
    fontSize: type.tiny,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
    color: HERO_INK,
    backgroundColor: 'rgba(255,255,255,.18)',
  },
  menuButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  menu: {
    position: 'absolute',
    top: 150,
    right: metric.pad,
    width: 268,
    borderWidth: 1,
    borderRadius: 14,
    padding: 8,
    zIndex: 20,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  menuBody: { flex: 1, minWidth: 0 },
  menuLabel: { fontFamily: font.bold, fontSize: type.label },
  menuSub: { fontFamily: font.regular, fontSize: type.tiny, marginTop: 2 },
  menuSep: { height: 1, marginVertical: 16, marginHorizontal: 8 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16 },
  stopBody: { flex: 1, minWidth: 0 },
  stopDate: { fontFamily: font.bold, fontSize: type.label },
  struck: { textDecorationLine: 'line-through' },
  stopSub: { fontFamily: font.regular, fontSize: type.tiny, marginTop: 2 },
  stopAmount: { fontFamily: font.bold, fontSize: type.label },
  tag: {
    fontFamily: font.bold,
    fontSize: type.tiny,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 8,
  },
  kvKey: { fontFamily: font.regular, fontSize: type.label, flexShrink: 1 },
  kvValue: { fontFamily: font.bold, fontSize: type.label },
  cardLabel: { fontFamily: font.bold, fontSize: type.tiny, letterSpacing: 0.8, marginBottom: 8 },
  pair: { flexDirection: 'row', gap: 16 },
  pairCell: { flex: 1, minWidth: 0 },
  readOnly: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 16 },
  readOnlyText: { fontFamily: font.bold, fontSize: type.body },
  rateLine: { fontFamily: font.regular, fontSize: type.small, marginTop: 8 },
  missing: { fontFamily: font.regular, fontSize: type.body, padding: metric.pad },
});
