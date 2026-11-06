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

/** The bottom bar: five tabs, and the add button centred on the bar.

    The add button is absolutely positioned on the centre line, as the prototype
    has it, so the five tabs split the width evenly and the button sits on the
    notch's axis rather than in a sixth slot.

    It is centred, though, which puts it between the second and third tab — so it
    must not be allowed to sit *over* one. Two things keep it clear:

    - the button is raised so it straddles the bar's top edge, which lifts it
      clear of the labels;
    - the notch is painted behind it, a half-disc of page background hanging
      from the bar's top edge, sized to hug the button.

    An earlier version made the button a flex slot to avoid the overlap, which
    worked but left it off-centre. Raising it is what lets it be centred and
    still not cover a label. */
export function TabBar({ onAdd }: { onAdd: () => void }) {
  const { palette: p } = useTheme();
  const { tab, route, setTab } = useNav();

  const renderTab = (t: (typeof TABS)[number], i: number) => {
    const on = tab === t.id && !route;
    return (
      <Pressable
        key={t.id}
        onPress={() => setTab(t.id)}
        style={[s.tab, (i === 1 || i === 2) && (i === 1 ? s.tabBeforeAdd : s.tabAfterAdd)]}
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
      {/* The notch: page background showing through the bar, so the raised
          button reads as sitting in a cut-out rather than on top of the bar.
          Painted rather than masked, because a mask would clip the button. */}
      <View style={[s.notch, { backgroundColor: p.bg }]} pointerEvents="none" />
      <View style={s.tabRow}>
        {TABS.map((t, i) => renderTab(t, i))}
      </View>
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
    // The raised button and the notch are drawn outside the bar's own box.
    overflow: 'visible',
  },
  tabRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 1 },
  // Gutters for the two tabs either side of the raised button. The circle
  // straddles the bar's top edge, but it is wide enough to reach the middle
  // tab's icon, so those two tabs are pushed away from the centre. 64px is
  // measured: the circle is 64px across, and at 40px the enlarged button covered
  // the "Budgets" icon by 11px. This leaves 13px of clear space.
  tabBeforeAdd: { paddingRight: 64 },
  tabAfterAdd: { paddingLeft: 64 },
  tabIcon: { fontSize: 19, lineHeight: 22 },
  tabLabel: { fontSize: 9.5, fontFamily: font.bold },
  /* The notch: a half-disc of page background hanging from the bar's top edge,
     centred on the same axis as the button so the two cannot drift apart. Wide
     enough that the 64px circle is still inside the curve at the depth it
     reaches (32px below the top edge), or the curve would clip it. */
  notch: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -52,
    width: 104,
    height: 52,
    borderBottomLeftRadius: 52,
    borderBottomRightRadius: 52,
  },
  /* Centred on the bar, not a flex slot: five tabs then split the width evenly
     and the button shares the notch's axis.

     top: -32 lifts it so the circle straddles the bar's top edge, half in the
     notch and half over the bar. That is what keeps it off the tab labels: sat
     inside the bar it covers the middle tab's label, raised it clears them. */
  tabAdd: {
    position: 'absolute',
    top: -32,
    left: '50%',
    marginLeft: -32,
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
