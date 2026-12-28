/* Allfold — app shell.

   The status bar, app bar and tab bar, ported from the prototype's ui.js. These
   frame every screen, so they live apart from the screens themselves.

   The add button is a floating action button: raised clear of the tab bar and
   pinned to the right edge, so it overlaps nothing in the bar and no tab needs a
   gutter or a cut-out to make room for it. Earlier it straddled the bar inside a
   painted notch; both are gone. */

import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useNav, type Tab } from '../state/nav';
import { Icon, type IconName } from './Icon';
import { type Key } from '../logic/i18n';
import { useT } from './useT';

import { useApp } from '../state/AppState';
import { Text } from './Text';

/** Title, optional back button, and the hide-figures eye. */
export function AppBar({
  title,
  back,
  action,
}: {
  title: string;
  back?: boolean;
  action?: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  const { hidden, toggleHidden } = useApp();
  const t = useT();
  const nav = useNav();
  /* Android runs edge to edge, so the phone's status bar — clock, battery, and
     every app's notification icons — is drawn over this bar rather than above
     it. The top gap used to be a constant guess, which is only ever right on the
     one phone it was tuned on: on a taller bar, or one with a camera cut-out
     beside it, those icons landed on the title and read as part of the app. The
     real inset is measured instead, so the bar always starts below them. */
  const top = useSafeAreaInsets().top;

  return (
    <View style={[s.appbar, { paddingTop: top + (Platform.OS === 'web' ? 10 : 8) }]}>
      {back ? (
        <Pressable
          onPress={nav.back}
          accessibilityLabel={t('common.back')}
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
      </View>
      <Pressable
        onPress={toggleHidden}
        accessibilityLabel={hidden ? t('common.showFigures') : t('common.hideFigures')}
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
  back,
  action,
  children,
}: {
  title: string;
  back?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={s.screenWrap}>
      <AppBar title={title} back={back} action={action} />
      <View style={s.screenBody}>{children}</View>
    </View>
  );
}

const TABS: { id: Tab; label: Key; icon: IconName }[] = [
  { id: 'wallets', label: 'tab.wallets', icon: 'wallet' },
  { id: 'invest', label: 'tab.invest', icon: 'invest' },
  { id: 'budgets', label: 'tab.budgets', icon: 'target' },
  { id: 'insights', label: 'tab.insights', icon: 'insight' },
  { id: 'more', label: 'tab.more', icon: 'more' },
];

/** The bottom bar: five tabs, and a floating add button raised above the right
    end of the bar.

    The button is lifted fully clear of the bar rather than straddling it, so it
    cannot cover a tab and the bar needs no notch or gutter to make room for it.
    It is pinned to the right edge on the same axis as the app's own padding, so
    it lines up with the content above.

    It reads as an action rather than a tab because it is a filled accent circle
    with no label, against icon-plus-label tabs that are accent only when
    selected. */
export function TabBar({ onAdd, hideAdd }: { onAdd: () => void; hideAdd?: boolean }) {
  const { palette: p } = useTheme();
  const t = useT();
  const { tab, route, setTab } = useNav();
  /* Whatever the OS draws along the bottom edge — the iOS home indicator, the
     Android gesture pill, the Android three-button bar — sits *over* the app, so
     the bar has to be taller by that much or its labels end up underneath the
     buttons. It is added beneath the tabs, never taken out of them: the row
     keeps `metric.tabbar` and the inset is padding below it. */
  const bottom = useSafeAreaInsets().bottom;

  const renderTab = (item: (typeof TABS)[number]) => {
    const tabKey = item.label;
    const on = tab === item.id && !route;
    return (
      <Pressable
        key={item.id}
        onPress={() => setTab(item.id)}
        style={s.tab}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={t(tabKey)}
      >
        {/* An icon carries the active state in its colour; the label follows it.
            Both use `accent` when selected and `text3` when not, so a selected
            tab reads as one unit rather than an icon and a caption that happen
            to be near each other. */}
        <Icon name={item.icon} size={23} color={on ? p.accent : p.text3} strokeWidth={on ? 2 : 1.7} />
        {/* Two lines are allowed, not one. A tab label is translated, and
            "Investimentos" is two pixels wider than its cell at 430px: one line
            meant the longest word in a language was clipped or dotted off, which
            reads as a broken label. The row has room for a second line at this
            size, so the label wraps instead. */}
        <Text style={[s.tabLabel, { color: on ? p.accent : p.text3 }]}>
          {t(tabKey)}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        s.tabbar,
        {
          backgroundColor: p.surface,
          borderTopColor: p.separator,
          height: metric.tabbar + bottom,
        },
      ]}
      role="navigation"
      accessibilityLabel={t('common.main')}
    >
      <View style={[s.tabRow, { paddingBottom: bottom }]} accessibilityRole="tablist">
        {TABS.map((item) => renderTab(item))}
      </View>
      {/* A pushed page that carries its own primary action owns the bottom of
          the screen: the + sat over the last row of the plan's rail, and a
          second "record something" button beside a pinned Confirm is two
          answers to one question. Hidden only there, not on every pushed page. */}
      {hideAdd ? null : (
      <Pressable
        onPress={onAdd}
        accessibilityLabel={t('common.addTransaction')}
        accessibilityRole="button"
        style={({ pressed }) => [
          s.addCircle,
          {
            backgroundColor: pressed ? p.accentSoft : p.accent,
            borderColor: p.surface,
            bottom: metric.tabbar + bottom + 12,
          },
        ]}
      >
        <Icon name="plus" size={26} color={p.accentInk} strokeWidth={2.6} />
      </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  appbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: metric.pad,
    /* No `paddingTop`: it is the device's top inset plus a little air, set at
       render — see the note in `AppBar`. A constant here is the bug that put the
       phone's status-bar icons on the title. */
    paddingBottom: 16,
  },
  appbarMain: { flex: 1, minWidth: 0 },
  appbarTitle: { fontSize: type.title, fontFamily: font.bold, letterSpacing: -0.4 },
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
    /* No height here: it is `metric.tabbar` plus the device's bottom inset,
       which is measured at render, not a constant. The inset is padding on the
       row rather than padding on this box, so the floating button's `bottom`
       can be measured from one unambiguous edge. */
    borderTopWidth: StyleSheet.hairlineWidth,
    /* The floating button is drawn above the bar's own box. */
    overflow: 'visible',
  },
  tabRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 1 },
  tabLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.1, textAlign: 'center' },
  /* Floated fully clear of the bar, not straddling it, and lifted off it.
     `bottom: metric.tabbar + inset + 12` puts the circle's underside 12px above
     the bar's top edge (the app's usual gap), so it sits entirely in the content
     area, cannot cover a tab, and reads as floating rather than resting on the
     bar — no notch, no gutter, and nothing to re-measure when the button size
     changes. `right: metric.pad` matches the screen padding the rest of the app
     uses. The bottom offset is set at render, because it has to include the
     device's bottom inset — the same figure the bar's own height adds. */
  addCircle: {
    position: 'absolute',
    right: metric.pad,
    width: 56,
    height: 56,
    borderRadius: 28,
    /* A ring of the bar's colour lifts the circle off the content behind it. */
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  screenWrap: { flex: 1 },
  screenBody: { flex: 1 },
});
