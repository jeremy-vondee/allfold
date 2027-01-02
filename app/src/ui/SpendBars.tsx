/* Allfold — a category's share of the spend, as a bar.

   The owner's design: the name, a proportional bar in the category's own colour
   and the amount, on one line. It reads the ring's job — how much of the total
   each category is — without asking the eye to compare arc lengths, and it
   holds twelve rows where a ring holds three.

   Shared by the Spending page (the top few) and the categories list (all of
   them), so the two cannot become two pictures of the same figures. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';
import { Figure } from './components';
import { figure, fmt, ROW_ROOM } from '../logic/money';
import type { CurrencyCode } from '../types';

export function SpendBarRow({
  name,
  value,
  max,
  color,
  money,
  onPress,
  last,
  icon,
}: {
  name: string;
  value: number;
  /** The biggest row's value — every bar is measured against it, so the first
      row is full width and the rest read as fractions of it. */
  max: number;
  color: string;
  money: CurrencyCode;
  onPress?: () => void;
  last?: boolean;
  /** The category's glyph, so the bar carries the same mark as its payments
      below and the same mark as the budget it belongs to. */
  icon?: string;
}) {
  const { palette: p } = useTheme();
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const body = (
    <>
      {icon ? (
        <View style={[s.barIcon, { backgroundColor: p.surface3 }]}>
          <Text style={s.barIconText}>{icon}</Text>
        </View>
      ) : null}
      <Text style={[s.name, { color: p.text2 }]} numberOfLines={1}>
        {name}
      </Text>
      <View style={[s.track, { backgroundColor: p.surface3 }]}>
        <View style={[s.fill, { width: `${share * 100}%`, backgroundColor: color }]} />
      </View>
      {/* `figure`, not `fmt`: a bar's amount column is fixed width, so a
          category at £12,345.67 has to shorten whether the setting is on or
          not — a clipped figure is worse than a short one. */}
      {/* Money out is red throughout the app, and the payments under these bars
          are red: a spend figure in the body ink read as a different quantity. */}
      <Figure text={figure(value, money, ROW_ROOM)} style={[s.amount, { color: p.neg }]} />
    </>
  );
  if (!onPress) return <View style={[s.row, last && s.rowLast]}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${fmt(value, money)}`}
      style={({ pressed }) => [s.row, last && s.rowLast, pressed && { opacity: 0.65 }]}
    >
      {body}
    </Pressable>
  );
}

/** The rail: a filled square per category, then a dot per payment on the line
    — the owner's side design. The bar says how much a category took; the rail
    says which payments made it, in the order they happened. */
export type RailPayment = {
  id: string;
  title: string;
  sub: string;
  amount: string;
  ink: string;
  /** The category's glyph, drawn on the rail in place of the plain dot. A
      transaction says what it was for at a glance; the ring around the glyph
      keeps the out/in colour the dot carried. */
  icon?: string;
};

export function RailGroup({
  name,
  color,
  total,
  totalInk,
  payments,
  showName = true,
  day = false,
  square = true,
  onPressPayment,
  onPressCategory,
}: {
  name: string;
  color: string;
  total: string;
  /** The colour of the total, where the total is money moving rather than a
      category's spend: a day's net follows the same red-out/green-in scheme as
      the payments under it. */
  totalInk?: string;
  payments: RailPayment[];
  /** Off where a bar above already names the category and its total: the
      square alone marks where the group starts, and a second line repeating
      the name read as a duplicated row. */
  showName?: boolean;
  /** A transaction list groups by day rather than by category, so the head is
      a date in small caps and the total is that day's net. */
  day?: boolean;
  /** A day has no category, so it gets no coloured square — the line simply
      starts at the header and runs through the dots. */
  square?: boolean;
  onPressPayment?: (id: string) => void;
  onPressCategory?: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.group}>
      <Pressable
        onPress={onPressCategory}
        disabled={!onPressCategory}
        accessibilityRole={onPressCategory ? 'button' : undefined}
        accessibilityLabel={`${name}, ${total}`}
        style={({ pressed }) => [s.groupHead, pressed && onPressCategory ? { opacity: 0.65 } : null]}
      >
        <View style={s.railCol}>
          {/* The rail runs out of the square into the first payment's dot, so
              the group reads as one line rather than a marker floating above
              a separate list. */}
          {payments.length > 0 ? (
            <View
              style={[
                s.railLine,
                // The head has 8px of padding below its content; the segment
                // extends through it to the first payment's segment.
                { top: '50%', bottom: -8, backgroundColor: p.text3, opacity: 0.45 },
              ]}
            />
          ) : null}
          {square ? <View style={[s.railSquare, { backgroundColor: color }]} /> : null}
        </View>
        {showName ? (
          <>
            <Text
              style={[day ? s.dayName : s.groupName, { color: day ? p.text3 : p.text }]}
              numberOfLines={1}
            >
              {name}
            </Text>
            <Text style={[day ? s.dayTotal : s.groupTotal, { color: totalInk ?? (day ? p.text2 : p.text) }]}>
              {total}
            </Text>
          </>
        ) : null}
      </Pressable>
      {payments.map((pay, i) => (
        <Pressable
          key={pay.id}
          onPress={() => onPressPayment?.(pay.id)}
          disabled={!onPressPayment}
          accessibilityRole={onPressPayment ? 'button' : undefined}
          accessibilityLabel={`${pay.title}, ${pay.amount}`}
          style={({ pressed }) => [s.payRow, pressed && onPressPayment ? { opacity: 0.65 } : null]}
        >
          <View style={s.railCol}>
            {/* `text3` at 45%, not `separator` or `border`: both of those are
                hairline tones sized for a row edge, and in the dark theme they
                sink into the surface — the dots floated with no rail between
                them. A mid grey at less than half strength reads as a line in
                both themes without becoming a second border. */}
            <View
              style={[
                s.railLine,
                {
                  backgroundColor: p.text3,
                  opacity: 0.45,
                  // The line runs through the row's 8px vertical padding, so
                  // neighbouring segments meet at the row boundary instead of
                  // leaving a 16px hole; the last row stops at its dot centre.
                  top: -8,
                  bottom: i === payments.length - 1 ? '50%' : -8,
                },
              ]}
            />
            {pay.icon ? (
              /* The glyph sits on the line rather than beside it, so the rail
                 still runs from the group head to the last stop. The disc is
                 opaque, which breaks the line at the row and reads as a stop;
                 its ring keeps the direction colour the dot used to carry. */
              <View style={[s.railIcon, { borderColor: pay.ink, backgroundColor: p.surface }]}>
                <Text style={s.railIconText}>{pay.icon}</Text>
              </View>
            ) : (
              /* A dot is the money's direction, filled: red out, green in — the
                  same colour as the figure beside it. A hollow ring read as a
                  marker for the row rather than for the movement. */
              <View style={[s.railDot, { borderColor: pay.ink, backgroundColor: pay.ink }]} />
            )}
          </View>
          <View style={s.payMeta}>
            <Text style={[s.payTitle, { color: p.text }]} numberOfLines={1}>
              {pay.title}
            </Text>
            <Text style={[s.paySub, { color: p.text2 }]} numberOfLines={1}>
              {pay.sub}
            </Text>
          </View>
          <Text style={[s.payAmt, { color: pay.ink }]} numberOfLines={1}>
            {pay.amount}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  rowLast: {},
  name: { flex: 1, fontSize: type.body, fontFamily: font.regular },
  barIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  barIconText: { fontSize: 14, lineHeight: 18 },
  track: { flex: 1, height: 9, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 9, borderRadius: 5 },
  amount: { fontSize: type.body, fontFamily: font.medium, fontVariant: ['tabular-nums'], minWidth: 74, textAlign: 'right' },
  group: { paddingTop: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  groupName: { flex: 1, minWidth: 0, fontSize: type.body, fontFamily: font.medium },
  groupTotal: { fontSize: type.body, fontFamily: font.medium, fontVariant: ['tabular-nums'] },
  // flex:1 pushes the day's total to the right edge, in line with the row
  // amounts; the date itself stays beside the rail.
  dayName: { flex: 1, fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 1 },
  dayTotal: { fontSize: type.tiny, fontFamily: font.medium, fontVariant: ['tabular-nums'] },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  // Wide enough for the icon disc; the line is centred inside it, so widening
  // the column never moves the rail.
  railCol: { width: 24, alignItems: 'center', alignSelf: 'stretch', justifyContent: 'center' },
  railSquare: { width: 12, height: 12, borderRadius: 4 },
  railLine: { position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1 },
  railDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  railIcon: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center',
  },
  railIconText: { fontSize: 12, lineHeight: 15 },
  payMeta: { flex: 1, minWidth: 0 },
  payTitle: { fontSize: type.small, fontFamily: font.medium },
  paySub: { fontSize: type.tiny, fontFamily: font.regular, marginTop: 1 },
  payAmt: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
});
