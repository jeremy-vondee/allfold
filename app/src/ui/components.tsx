/* Allfold — shared UI pieces.

   Small, unopinionated components the screens compose. Nothing here knows about
   finance; they take strings and numbers and lay them out, which keeps the
   screens readable and the styling in one place. */

import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { theme } from './theme';

/** A raised panel. Everything on a screen sits in one of these. */
export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

/** A row that can be tapped. The chevron is the only affordance that says so,
    which keeps the row itself clean. */
export function TapRow({
  onPress,
  children,
  style,
}: {
  onPress?: () => void;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.row, style, pressed && onPress ? s.rowPressed : null]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      {children}
    </Pressable>
  );
}

/** A round badge holding an emoji or a monogram. Used for accounts and tickers. */
export function Badge({
  label,
  tint,
  size = 40,
}: {
  label: string;
  tint?: string;
  size?: number;
}) {
  return (
    <View
      style={[
        s.badge,
        { width: size, height: size, borderRadius: size / 2 },
        tint ? { backgroundColor: `${tint}22`, borderColor: `${tint}55` } : null,
      ]}
    >
      <Text style={{ fontSize: size * 0.45 }}>{label}</Text>
    </View>
  );
}

/** A small pill for a type or a status. */
export function Pill({ label, color }: { label: string; color?: string }) {
  const c = color ?? theme.color.textMuted;
  return (
    <View style={[s.pill, { borderColor: `${c}66`, backgroundColor: `${c}1a` }]}>
      <Text style={[s.pillText, { color: c }]}>{label}</Text>
    </View>
  );
}

/** A figure, sized for its place on the screen. */
export function Amount({
  text,
  size = theme.font.body,
  color,
  bold,
}: {
  text: string;
  size?: number;
  color?: string;
  bold?: boolean;
}) {
  return (
    <Text
      style={{
        fontSize: size,
        color: color ?? theme.color.text,
        fontWeight: bold ? '700' : '500',
        fontVariant: ['tabular-nums'],
      }}
    >
      {text}
    </Text>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={s.sectionTitle}>
      <Text style={s.sectionTitleText}>{children}</Text>
      {right}
    </View>
  );
}

/** A change figure, coloured by direction. Zero is neutral, not positive. */
export function Change({ pct, text }: { pct: number; text: string }) {
  const color =
    pct > 0 ? theme.color.positive : pct < 0 ? theme.color.negative : theme.color.textMuted;
  return <Text style={{ color, fontSize: theme.font.small, fontWeight: '600' }}>{text}</Text>;
}

/** An empty state. Says what is missing and, where possible, what to do. */
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      {hint ? <Text style={s.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.color.border,
    padding: theme.space(4),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.space(3),
    gap: theme.space(3),
  },
  rowPressed: { opacity: 0.6 },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.surfaceHigh,
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  pill: {
    paddingHorizontal: theme.space(2),
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: theme.font.tiny, fontWeight: '600' },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: theme.space(5),
    marginBottom: theme.space(2),
  },
  sectionTitleText: {
    color: theme.color.textMuted,
    fontSize: theme.font.small,
    fontWeight: '600',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  empty: { padding: theme.space(6), alignItems: 'center', gap: theme.space(1) },
  emptyTitle: { color: theme.color.text, fontSize: theme.font.body, fontWeight: '600' },
  emptyHint: { color: theme.color.textFaint, fontSize: theme.font.small, textAlign: 'center' },
});
