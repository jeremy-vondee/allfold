/* Allfold — the rows a settings page is made of.

   Settings is an index: each row that opens a page of its own carries a title
   and one line saying what is behind it. The controls themselves — a switch, a
   state, a destructive action that asks first — live on those pages, so the same
   three shapes are drawn in more than one file. They live here rather than in
   `screens/SettingsScreen.tsx` for that reason: two copies of a confirm row is
   how the two copies drift. */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Button } from './forms';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useApp } from '../state/AppState';

/** A settings page's scroller: the app bar comes from `Screen`, so this is only
    the body, with the standard side margin and room for the tab bar. */
export function SettingsPage({ children }: { children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return (
    <ScrollView
      style={[s.page, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function ToggleRow({
  title,
  sub,
  value,
  onChange,
  note,
  last,
  tight,
}: {
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  note?: string;
  last?: boolean;
  /** The row above already ends in the rule, so this one's own rule sits right
      under it instead of 12px away — otherwise two rows draw two hairlines a few
      pixels apart, which reads as a mistake rather than a divider. */
  tight?: boolean;
}) {
  const { palette: p } = useTheme();
  // The row is the control, not the 40x20 switch: a thumb aiming at a track that
  // size misses, and the whole row reading as the toggle is what iOS does anyway.
  // The `Switch` is kept for how it looks and is made inert — pointer-events off,
  // hidden from assistive tech — so the row is the only thing to hit or hear.
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      /* react-native-web does not translate `accessibilityState.checked` into
         `aria-checked`, so the row announced "Encrypt backups, switch" with no
         on/off state. Both props are kept: `aria-checked` is what the web build
         needs and React Native reads it too. */
      aria-checked={value}
      accessibilityLabel={title}
      style={[
        s.statRow,
        !last && { borderTopWidth: 1, borderTopColor: p.border, marginTop: tight ? 0 : 12 },
      ]}
    >
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        {sub ? <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text> : null}
        {note ? <Text style={[s.note, { color: p.accent }]}>{note}</Text> : null}
      </View>
      <View pointerEvents="none" aria-hidden>
        <Switch value={value} onValueChange={onChange} focusable={false} />
      </View>
    </Pressable>
  );
}

/** A row that opens in place instead of pushing a page.

    Used where the control is one tap's worth of choice (three theme chips, one
    switch) and a whole screen to hold it costs the user a navigation each way.
    The chevron turns down when open, which is the only thing that says the row
    is a disclosure rather than a door. */
export function AccordionRow({
  title,
  sub,
  icon,
  open,
  onToggle,
  last,
  children,
}: {
  title: string;
  sub?: string;
  /** The same tile a `ReadOnlyRow` carries: an accordion row is still a place
      you open, so it keeps the icon that says which place. */
  icon?: IconName;
  open: boolean;
  onToggle: () => void;
  last?: boolean;
  children: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={!last && { borderBottomWidth: 1, borderBottomColor: p.border }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        style={s.statRow}
      >
        {icon ? (
          <View style={[s.iconTile, { backgroundColor: p.surface3 }]}>
            <Icon name={icon} size={19} color={p.text2} />
          </View>
        ) : null}
        <View style={s.statMeta}>
          <Text style={[s.title, { color: p.text }]}>{title}</Text>
          {sub ? <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text> : null}
        </View>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon name="chevronRight" color={p.text3} size={18} />
        </View>
      </Pressable>
      {open ? (
        <View style={[s.accordionBody, { borderTopColor: p.border }]}>{children}</View>
      ) : null}
    </View>
  );
}

export function ReadOnlyRow({
  title,
  sub,
  action,
  value,
  last,
  onPress,
  icon,
}: {
  title: string;
  sub?: string;
  action?: string;
  /** A figure or a word on the right of a row that *opens* something — the
      count behind the door. `action` is the same slot for a row that only
      reports a state, and the two are separate props because only one of them
      draws a chevron: a value beside a chevron says "two goals, and there is a
      page"; a value with no chevron says "this is the answer". */
  value?: string;
  last?: boolean;
  /** A line icon in a tile at the left, for a row that is a place rather than a
      state. A state row has no tile: the icon would say "this opens" when it
      does not. */
  icon?: IconName;
  /** When set, the row is tappable and pushes to that screen. Used for the rows
      that open a page of their own rather than only reporting a state. */
  onPress?: () => void;
}) {
  const { palette: p } = useTheme();
  const body = (
    <>
      {icon ? (
        <View style={[s.iconTile, { backgroundColor: p.surface3 }]}>
          <Icon name={icon} size={19} color={p.text2} />
        </View>
      ) : null}
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        {sub ? <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text> : null}
      </View>
      {onPress ? (
        <>
          {value ? <Text style={[s.statValue, { color: p.text3 }]}>{value}</Text> : null}
          <Text style={[s.chevron, { color: p.text3 }]}>›</Text>
        </>
      ) : action ? (
        // A row that only reports a state carries its answer in `sub`, so with
        // no `action` there is nothing to put on the right.
        <Text style={[s.statValue, { color: p.text3 }]}>{action}</Text>
      ) : null}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}>
      {body}
    </View>
  );
}

/** A destructive action that asks first. Pressing the row swaps in a confirm
    row — the same shape `DeleteButton` uses, so a nested modal is avoided and a
    mistaken tap costs one more tap rather than every entry on the device. */
export function DangerRow({
  title,
  sub,
  last,
  confirmLabel,
  done,
  onConfirm,
}: {
  title: string;
  sub?: string;
  last?: boolean;
  confirmLabel: string;
  /** Said in a toast once it has worked. An empty ledger and a sample dataset
      both leave a screen that looks much the same as before, so the action
      needs a word of confirmation of its own. */
  done: string;
  onConfirm: () => boolean;
}) {
  const { palette: p } = useTheme();
  const { showToast } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  if (confirming) {
    return (
      <View style={[s.dangerRow, { backgroundColor: p.surface2, borderColor: p.border }]}>
        <Text style={[s.pickSub, { color: p.text2 }]}>
          {title} — this cannot be undone.
        </Text>
        {failed ? (
          <Text style={[s.pickSub, { color: p.neg, marginTop: 8 }]}>
            Could not do that. Storage is full or locked.
          </Text>
        ) : null}
        {/* Stacked, not side by side. These confirmations carry a full sentence
            ("Yes, clear everything"), and half a card's width is not enough for
            it: the label overflowed its button and ran past the border. One
            button per line is the shape that cannot run out of room. */}
        <View style={s.confirmRow}>
          <Button
            label={confirmLabel}
            variant="danger"
            onPress={() => {
              setConfirming(false);
              const ok = onConfirm();
              setFailed(!ok);
              if (ok) showToast(done);
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirming(false)} />
        </View>
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => {
        setFailed(false);
        setConfirming(true);
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}
    >
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.neg }]}>{title}</Text>
        {sub ? (
          <Text style={[s.sub, { color: p.text2 }]} numberOfLines={3}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export const settingsRowStyles = StyleSheet.create({
  page: { flex: 1 },
  /* A page that opens with a `Card` has nothing above it, so the top gap
     belongs here — `SectionHead` brings its own, a bare card does not. */
  /* Deep enough that the last row clears the floating add button (72 bar + 12
     gap + 64 button), which is drawn over every tab and every pushed page. At 96
     the final row ended underneath it. */
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 152 },
  title: { fontSize: type.small, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  pickSub: { fontSize: type.label, marginTop: 1 },
  dangerRow: {
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 12,
  },
  confirmRow: { gap: 8 },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 16,
  },
  statMeta: { flex: 1, minWidth: 0 },
  // The hairline separates the row from its panel, and the padding is what the
  // open state owes the next row: a control sitting flush against the divider
  // below reads as part of the row above it.
  accordionBody: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, paddingBottom: 16 },
  statValue: { fontSize: type.small, fontFamily: font.bold },
  iconTile: { width: 38, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chevron: { fontSize: 18 },
  note: { fontSize: type.tiny, marginTop: 12 },
});

const s = settingsRowStyles;
