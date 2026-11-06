/* Allfold — app shell.

   The status bar, app bar and tab bar, ported from the prototype's ui.js. These
   frame every screen, so they live apart from the screens themselves.

   The tab bar is the fiddly one. The prototype puts five tabs and a centre add
   button in it, and the button straddles the top edge inside a notch cut from
   the bar. Two details carry over because they were fixed bugs in the prototype:

   - the add button is absolutely positioned on the centre line, not a sixth flex
     slot. As a sixth slot it landed at 41.7% across, never centred.
   - the notch is painted as a half-disc of page background rather than masked,
     because a mask would clip the button sitting inside it. */

import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useNav, type Tab } from '../state/nav';
import { MaybeHidden } from './components';
import { useApp } from '../state/AppState';
import { Text } from './Text';

/** The iOS-style status bar the prototype draws inside the frame. Real devices
    have their own, so this is preview chrome and is hidden on native. */
export function StatusBar() {
  const { palette: p } = useTheme();
  if (Platform.OS !== 'web') return null;
  return (
    <View style={s.statusbar}>
      <Text style={[s.statusText, { color: p.text }]}>9:41</Text>
      <Text style={[s.statusText, { color: p.text }]}>􀙇 􀙈 􀛨 100%</Text>
    </View>
  );
}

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
          style={[s.iconbtn, { backgroundColor: p.surface2, borderColor: p.border }]}
        >
          <Text style={[s.iconbtnText, { color: p.text }]}>‹</Text>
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
        style={[s.iconbtn, { backgroundColor: p.surface2, borderColor: p.border }]}
      >
        <Text style={s.iconbtnText}>{hidden ? '🙈' : '👁'}</Text>
      </Pressable>
      {action}
    </View>
  );
}

/** A screen: the app bar, then the scrollable body.

    The body is what the hide-figures blur wraps — not the bar. The eye that
    turns hiding off lives in the bar, and the blur overlay swallows taps, so
    blurring the bar would strand the user with figures hidden and no way back.
    Centralising it here means no screen can get that wrong. */
export function Screen({
  title,
  sub,
  back,
  children,
}: {
  title: string;
  sub?: string;
  back?: boolean;
  children: React.ReactNode;
}) {
  const { hidden } = useApp();
  return (
    <View style={s.screenWrap}>
      <AppBar title={title} sub={sub} back={back} />
      <MaybeHidden hidden={hidden}>
        <View style={s.screenBody}>{children}</View>
      </MaybeHidden>
    </View>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'wallets', label: 'Wallets', icon: '👛' },
  { id: 'invest', label: 'Invest', icon: '📈' },
  { id: 'budgets', label: 'Budgets', icon: '🎯' },
  { id: 'reports', label: 'Reports', icon: '📊' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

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
        accessibilityRole="button"
        accessibilityLabel={t.label}
      >
        <Text style={[s.tabIcon, { color: on ? p.accent : p.text3 }]}>{t.icon}</Text>
        <Text style={[s.tabLabel, { color: on ? p.accent : p.text3 }]} numberOfLines={1}>
          {t.label}
        </Text>
      </Pressable>
    );
  };

  // The add button is a real slot in the row, between the second and third tab.
  //
  // It used to be absolutely positioned on the centre line, which is where the
  // prototype puts it — and that is wrong. With five tabs the centre line lands
  // on the third tab, so the 46px button sat on top of "Budgets" and swallowed
  // its taps. As a flex slot it takes its own width and no tab is underneath it.
  const renderAdd = () => (
    <View style={s.tabAddSlot}>
      <Pressable onPress={onAdd} accessibilityLabel="Add transaction" accessibilityRole="button">
        <View style={[s.fab, { backgroundColor: p.accent, borderColor: p.surface }]}>
          <Text style={[s.fabPlus, { color: p.accentInk }]}>+</Text>
        </View>
      </Pressable>
    </View>
  );

  return (
    <View style={[s.tabbar, { backgroundColor: p.surface, borderTopColor: p.border }]}>
      {TABS.slice(0, 2).map(renderTab)}
      {renderAdd()}
      {TABS.slice(2).map(renderTab)}
    </View>
  );
}

const s = StyleSheet.create({
  statusbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 4,
  },
  statusText: { fontSize: 13, fontFamily: font.bold },
  appbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: metric.pad,
    paddingTop: 8,
    paddingBottom: 12,
  },
  appbarMain: { flex: 1, minWidth: 0 },
  appbarTitle: { fontSize: type.title, fontFamily: font.bold, letterSpacing: -0.4 },
  appbarSub: { fontSize: type.label, marginTop: 2 },
  iconbtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  iconbtnText: { fontSize: 17 },
  tabbar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: metric.tabbar,
    paddingBottom: 10,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 1 },
  tabIcon: { fontSize: 19, lineHeight: 22 },
  tabLabel: { fontSize: 9.5, fontFamily: font.bold },
  /* The add button's own slot. It is a real flex child rather than an absolutely
     positioned circle on the centre line: with five tabs the centre line lands on
     the middle tab, so an absolute button sits on top of it and eats its taps. */
  tabAddSlot: { width: 64, alignItems: 'center', justifyContent: 'flex-start' },
  fab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    // Raised so half the circle clears the bar, as in the design.
    marginTop: -23,
    borderWidth: 4,
  },
  fabPlus: { fontSize: 24, fontFamily: font.regular, lineHeight: 28, marginTop: -2 },
  screenWrap: { flex: 1 },
  screenBody: { flex: 1 },
});
