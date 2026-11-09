/* Allfold — app shell.

   The status bar, app bar and tab bar, ported from the prototype's ui.js. These
   frame every screen, so they live apart from the screens themselves.

   The add button is a floating action button: raised clear of the tab bar and
   pinned to the right edge, so it overlaps nothing in the bar and no tab needs a
   gutter or a cut-out to make room for it. Earlier it straddled the bar inside a
   painted notch; both are gone. */

import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useNav, type Tab } from '../state/nav';
import { Icon, type IconName } from './Icon';

import { useApp } from '../state/AppState';
import { Text } from './Text';

/** Title, optional back button, and the hide-figures eye. */
export function AppBar({
  title,
  sub,
  back,
  action,
}: {
  title: string;
  sub?: string;
  back?: boolean;
  action?: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  const { hidden, toggleHidden } = useApp();
  const nav = useNav();

  return (
    <View style={s.appbar}>
      {back ? (
        <Pressable
          onPress={nav.back}
          accessibilityLabel="Back"
          style={({ pressed }) => [
            s.iconbtn,
            { backgroundColor: pressed ? p.surfacePress : p.surface2, borderColor: p.border },
          ]}
        >
          <Icon name="chevronLeft" size={20} color={p.text} />
        </Pressable>
      ) : null}
      <View style={s.appbarMain}>
        <Text style={[s.appbarTitle, { color: p.text }]} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={[s.appbarSub, { color: p.text2 }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={toggleHidden}
        accessibilityLabel={hidden ? 'Show figures' : 'Hide figures'}
        style={({ pressed }) => [
          s.iconbtn,
          { backgroundColor: pressed ? p.surfacePress : p.surface2, borderColor: p.border },
        ]}
      >
        <Icon name={hidden ? 'eyeOff' : 'eye'} size={19} color={hidden ? p.text3 : p.text} />
      </Pressable>
      {action}
    </View>
  );
}

/** A screen: the app bar, then the scrollable body.

    No blur wraps the body. Figures blur themselves (see ui/components.tsx), so
    the bar, the headings and the layout stay readable while the amounts are
    hidden — which is both what the prototype does and the only way the eye in
    the bar stays tappable. */
export function Screen({
  title,
  sub,
  back,
  action,
  children,
}: {
  title: string;
  sub?: string;
  back?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={s.screenWrap}>
      <AppBar title={title} sub={sub} back={back} action={action} />
      <View style={s.screenBody}>{children}</View>
    </View>
  );
}

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'wallets', label: 'Wallets', icon: 'wallet' },
  { id: 'invest', label: 'Invest', icon: 'invest' },
  { id: 'budgets', label: 'Budgets', icon: 'target' },
  { id: 'reports', label: 'Reports', icon: 'report' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

/** The bottom bar: five tabs and a dedicated add slot.

    The add action has lived in three places. As a floating circle above the
    right end of this bar it covered right-aligned money (the Wallets list's
    converted figure, the last budget's "left", the Reports forecast's "in 24
    days"). As an app-bar button it was reachable only by the thumb that
    dislikes reaching it, and it crowded the title.

    So it is a sixth cell in this bar, with its own reserved width. It is part
    of the row, not floating over it, so nothing can scroll beneath it and no
    content needs a gutter — while it stays at the bottom, where a thumb is. It
    reads as an action rather than a tab because it is a filled accent circle
    with no label, against icon-plus-label tabs that are accent only when
    selected. */
export function TabBar({ onAdd }: { onAdd: () => void }) {
  const { palette: p } = useTheme();
  const { tab, route, setTab } = useNav();

  const renderTab = (t: (typeof TABS)[number]) => {
    const on = tab === t.id && !route;
    return (
      <Pressable
        key={t.id}
        onPress={() => setTab(t.id)}
        style={s.tab}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={t.label}
      >
        {/* An icon carries the active state in its colour; the label follows it.
            Both use `accent` when selected and `text3` when not, so a selected
            tab reads as one unit rather than an icon and a caption that happen
            to be near each other. */}
        <Icon name={t.icon} size={23} color={on ? p.accent : p.text3} strokeWidth={on ? 2 : 1.7} />
        <Text style={[s.tabLabel, { color: on ? p.accent : p.text3 }]} numberOfLines={1}>
          {t.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[s.tabbar, { backgroundColor: p.surface, borderTopColor: p.separator }]}
      accessibilityRole="navigation"
      accessibilityLabel="Main"
    >
      <View style={s.tabRow} accessibilityRole="tablist">
        {TABS.map((t) => renderTab(t))}
        <View style={s.addSlot}>
          <Pressable
            onPress={onAdd}
            accessibilityLabel="Add transaction"
            accessibilityRole="button"
            style={({ pressed }) => [
              s.addCircle,
              { backgroundColor: pressed ? p.accentSoft : p.accent },
            ]}
          >
            <Icon name="plus" size={24} color={p.accentInk} strokeWidth={2.6} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  appbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: metric.pad,
    paddingTop: Platform.OS === 'web' ? 10 : 22,
    paddingBottom: 14,
  },
  appbarMain: { flex: 1, minWidth: 0 },
  appbarTitle: { fontSize: type.title, fontFamily: font.bold, letterSpacing: -0.4 },
  appbarSub: { fontSize: type.label, marginTop: 2 },
  iconbtn: {
    // 44 is the minimum comfortable tap target; at 38 the eye was the one control
    // in the app under it.
    width: metric.tap,
    height: metric.tap,
    borderRadius: metric.tap / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  tabbar: {
    height: metric.tabbar,
    /* On native the extra bottom padding clears the home indicator. On web
       there is no home indicator, and the padding only pushed every cell — the
       tabs and the add circle — up off the bar's centre line, which reads as
       the add circle floating high. Web centres the row in the bar instead. */
    paddingBottom: Platform.OS === 'web' ? 0 : 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tabRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 1 },
  tabLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.1 },
  /* The add slot owns a fixed width in the row, so the five tabs share what is
     left and the circle never overlaps them. The circle is centred in the row,
     and the row is centred in the bar, so it lines up with the tabs' centre. */
  addSlot: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenWrap: { flex: 1 },
  screenBody: { flex: 1 },
});
