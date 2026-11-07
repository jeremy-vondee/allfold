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

    No blur wraps the body. Figures blur themselves (see ui/components.tsx), so
    the bar, the headings and the layout stay readable while the amounts are
    hidden — which is both what the prototype does and the only way the eye in
    the bar stays tappable. */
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
  return (
    <View style={s.screenWrap}>
      <AppBar title={title} sub={sub} back={back} />
      <View style={s.screenBody}>{children}</View>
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

/** The bottom bar: five tabs, and a floating add button raised above the right
    end of the bar.

    The button is lifted fully clear of the bar rather than straddling it, so it
    cannot cover a tab and the bar needs no notch or gutter to make room. */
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

  return (
    <View style={[s.tabbar, { backgroundColor: p.surface }]}>
      <View style={s.tabRow}>{TABS.map((t) => renderTab(t))}</View>
      <Pressable
        onPress={onAdd}
        accessibilityLabel="Add transaction"
        accessibilityRole="button"
        style={s.tabAdd}
      >
        <View style={[s.fab, { backgroundColor: p.accent, borderColor: p.surface }]}>
          <Text style={[s.fabPlus, { color: p.accentInk }]}>+</Text>
        </View>
      </Pressable>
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
    height: metric.tabbar,
    paddingBottom: 10,
    // The floating button is drawn above the bar's own box.
    overflow: 'visible',
  },
  tabRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 1 },
  tabIcon: { fontSize: 19, lineHeight: 22 },
  tabLabel: { fontSize: 9.5, fontFamily: font.bold },
  /* Floated fully clear of the bar, not straddling it. bottom: metric.tabbar
     puts the circle's underside on the bar's top edge, so it sits entirely in
     the content area above and cannot cover a tab — no notch, no gutter, and
     nothing to re-measure when the button size changes. 18px from the right
     matches the screen padding the rest of the app uses. */
  tabAdd: {
    position: 'absolute',
    bottom: metric.tabbar,
    right: 18,
    width: 64,
    height: 64,
    zIndex: 3,
  },
  fab: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  fabPlus: { fontSize: 32, fontFamily: font.regular, lineHeight: 36, marginTop: -2 },
  screenWrap: { flex: 1 },
  screenBody: { flex: 1 },
});
