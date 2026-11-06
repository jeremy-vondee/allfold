/* Allfold — tab bar layout lab (temporary).

   Two ways to lay out the bar's five tabs plus a centre add button, stacked one
   below the other so the difference can be seen rather than argued about:

   A. asymmetric margins — the button is a real cell in the row, and the two
      tabs to its left are given more width than the three to its right, so the
      two groups balance and the button lands on the bar's centre line.
   B. dummy spacer — an even six-cell grid (tab, tab, spacer, tab, tab, tab) with
      the button drawn inside the spacer, so no tab can ever sit under it.

   Each prints what it measured: where the button's centre landed against the
   bar's centre, and whether it overlaps any tab's icon or label. The point of
   the page is those two numbers.

   Reachable at ?lab=tabbar only. Delete this file and the branch in Root.tsx
   once a method is chosen. */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';

const TABS: { label: string; icon: string }[] = [
  { label: 'Wallets', icon: '👛' },
  { label: 'Invest', icon: '📈' },
  { label: 'Budgets', icon: '🎯' },
  { label: 'Reports', icon: '📊' },
  { label: 'Settings', icon: '⚙️' },
];

const FAB = 56;

interface Measured {
  /** Where the button's centre sits, minus where the bar's centre sits. */
  centreOffset: number;
  /** Tabs whose icon or label the button overlaps. */
  overlaps: string[];
  /** Clear space between the button's edge and the nearest tab content. */
  nearestGap: number;
}

export function TabBarLab() {
  const { palette: p } = useTheme();
  const [a, setA] = useState<Measured | null>(null);
  const [b, setB] = useState<Measured | null>(null);

  return (
    <View style={[s.wrap, { backgroundColor: p.bg }]}>
      <Text style={[s.h1, { color: p.text }]}>Tab bar layout lab</Text>
      <Text style={[s.lede, { color: p.text2 }]}>
        Two methods for five tabs and a centre add button. Each prints where its button
        landed and whether it covers a tab, so “solves it” is a number here.
      </Text>

      <Variant
        title="A · asymmetric margins"
        note="The button is a real cell in the row, sitting between tab 2 and tab 3. The two tabs on its left are given 1.5× the width of the three on its right, so the two groups balance and the button falls on the bar's centre line."
        render={() => <AsymmetricBar onMeasure={setA} />}
      />
      <Verdict m={a} />

      <Variant
        title="B · dummy spacer (even six-cell grid)"
        note="Six equal cells: tab, tab, spacer, tab, tab, tab. The button is drawn inside the spacer's cell, so no tab is ever beneath it — but an even number of cells has no middle, so the button sits on the seam between cells 3 and 4."
        render={() => <SpacerBar onMeasure={setB} />}
      />
      <Verdict m={b} />

      <Text style={[s.h2, { color: p.text }]}>What the numbers mean</Text>
      <Text style={[s.note, { color: p.text2 }]}>
        “Off centre” is how far the button's middle is from the bar's middle. Zero is
        perfect. “Gap” is the clear space to the nearest tab's icon or label; negative
        means the button is covering it.
      </Text>
      <Text style={[s.note, { color: p.text2 }]}>
        A five-tab bar cannot have both properties from an even grid, which is the whole
        tension: an odd count of equal columns has a true middle for the button, an even
        count does not.
      </Text>
    </View>
  );
}

function Variant({
  title,
  note,
  render,
}: {
  title: string;
  note: string;
  render: () => React.ReactNode;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.variant}>
      <Text style={[s.vtitle, { color: p.text }]}>{title}</Text>
      <Text style={[s.vnote, { color: p.text3 }]}>{note}</Text>
      {render()}
    </View>
  );
}

function Verdict({ m }: { m: Measured | null }) {
  const { palette: p } = useTheme();
  if (!m) return <Text style={[s.verdict, { color: p.text3 }]}>measuring…</Text>;
  const ok = m.overlaps.length === 0 && Math.abs(m.centreOffset) < 1;
  return (
    <View style={[s.verdictBox, { backgroundColor: p.surface2, borderColor: p.border }]}>
      <Text style={[s.verdictLine, { color: p.text2 }]}>
        button off centre by {m.centreOffset.toFixed(1)}px
      </Text>
      <Text style={[s.verdictLine, { color: p.text2 }]}>
        gap to nearest tab: {m.nearestGap.toFixed(1)}px
      </Text>
      <Text style={[s.verdictLine, { color: m.overlaps.length ? p.neg : p.pos }]}>
        {m.overlaps.length ? `OVERLAP: ${m.overlaps.join(', ')}` : 'no overlap'}
      </Text>
      <Text style={[s.verdictLine, { color: ok ? p.pos : p.warn, fontFamily: font.bold }]}>
        {ok ? 'centred and clear — solves it' : 'does not solve it'}
      </Text>
    </View>
  );
}

/** Reads the painted geometry of a bar off the DOM.

    Deliberately blunt: `getBoundingClientRect` on the real nodes, which is what
    the browser drew, rather than the style values we handed in. A lab that
    measured its own inputs would prove nothing. */
function useMeasure(onMeasure: (m: Measured) => void) {
  const rowRef = React.useRef<any>(null);
  const fabRef = React.useRef<any>(null);
  const tabRefs = React.useRef<any[]>([]);

  React.useEffect(() => {
    const id = setTimeout(() => {
      const rect = (n: any) => n?.getBoundingClientRect?.();
      const row = rect(rowRef.current);
      const fab = rect(fabRef.current);
      if (!row || !fab) return;

      const content = tabRefs.current
        .map((n, i) => ({ label: TABS[i].label, r: rect(n) }))
        .filter((t) => t.r)
        .map((t) => ({ label: t.label, left: t.r.left, right: t.r.right }));

      const overlaps = content
        .filter((c) => c.left < fab.right && c.right > fab.left)
        .map((c) => c.label);

      const nearestGap = content.length
        ? Math.min(
            ...content.map((c) => {
              if (c.right <= fab.left) return fab.left - c.right;
              if (c.left >= fab.right) return c.left - fab.right;
              return -(Math.min(fab.right, c.right) - Math.max(fab.left, c.left));
            }),
          )
        : 0;

      onMeasure({
        centreOffset: (fab.left + fab.right) / 2 - (row.left + row.right) / 2,
        overlaps,
        nearestGap,
      });
    }, 250);
    return () => clearTimeout(id);
  }, [onMeasure]);

  return { rowRef, fabRef, tabRefs };
}

function TabCell({
  label,
  icon,
  on,
  flex,
  register,
}: {
  label: string;
  icon: string;
  on: boolean;
  flex: number;
  register: (node: any) => void;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.tab, { flex }]}>
      <View ref={register as never} style={s.tabInner} collapsable={false}>
        <Text style={[s.tabIcon, { color: on ? p.accent : p.text3 }]}>{icon}</Text>
        <Text style={[s.tabLabel, { color: on ? p.accent : p.text3 }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

function Fab() {
  const { palette: p } = useTheme();
  return (
    <View style={[s.fab, { backgroundColor: p.accent, borderColor: p.surface }]}>
      <Text style={[s.fabPlus, { color: p.accentInk }]}>+</Text>
    </View>
  );
}

/* ---- A · asymmetric margins ---- */

function AsymmetricBar({ onMeasure }: { onMeasure: (m: Measured) => void }) {
  const { palette: p } = useTheme();
  const { rowRef, fabRef, tabRefs } = useMeasure(onMeasure);

  // Tabs 1-2 get weight 1.5, tabs 3-5 get weight 1. Left group = 3, right group
  // = 3, so the button between them is centred. Without the weighting the two
  // groups would be 2 against 3 and the button would sit left of centre.
  const WEIGHT = [1.5, 1.5, 1, 1, 1];

  return (
    <View style={[s.bar, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={[s.notch, { backgroundColor: p.bg }]} pointerEvents="none" />
      <View ref={rowRef as never} style={s.row} collapsable={false}>
        {TABS.slice(0, 2).map((t, i) => (
          <TabCell
            key={t.label}
            label={t.label}
            icon={t.icon}
            on={i === 0}
            flex={WEIGHT[i]}
            register={(n) => (tabRefs.current[i] = n)}
          />
        ))}
        {/* The button is in the flow, so the row makes room for it by itself.
            No absolute positioning and no hand-tuned gutter. */}
        <View style={s.fabCell}>
          <View ref={fabRef as never} collapsable={false}>
            <Fab />
          </View>
        </View>
        {TABS.slice(2).map((t, i) => (
          <TabCell
            key={t.label}
            label={t.label}
            icon={t.icon}
            on={false}
            flex={WEIGHT[i + 2]}
            register={(n) => (tabRefs.current[i + 2] = n)}
          />
        ))}
      </View>
    </View>
  );
}

/* ---- B · dummy spacer ---- */

function SpacerBar({ onMeasure }: { onMeasure: (m: Measured) => void }) {
  const { palette: p } = useTheme();
  const { rowRef, fabRef, tabRefs } = useMeasure(onMeasure);

  // Six equal cells. The third is empty and holds the button; the three real
  // tabs after it shift one cell right, so the mapping is
  // 0→Wallets, 1→Invest, 2→(spacer), 3→Budgets, 4→Reports, 5→Settings.
  const cells: (number | null)[] = [0, 1, null, 2, 3, 4];

  return (
    <View style={[s.bar, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={[s.notch, { backgroundColor: p.bg }]} pointerEvents="none" />
      <View ref={rowRef as never} style={s.row} collapsable={false}>
        {cells.map((tabIdx) => {
          if (tabIdx === null) {
            return (
              <View key="spacer" style={s.fabCell}>
                <View ref={fabRef as never} collapsable={false}>
                  <Fab />
                </View>
              </View>
            );
          }
          const t = TABS[tabIdx];
          return (
            <TabCell
              key={t.label}
              label={t.label}
              icon={t.icon}
              on={tabIdx === 0}
              flex={1}
              register={(n) => (tabRefs.current[tabIdx] = n)}
            />
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40 },
  h1: { fontSize: 20, fontFamily: font.bold, letterSpacing: -0.4 },
  h2: { fontSize: 15, fontFamily: font.bold, marginTop: 30 },
  lede: { fontSize: type.label, marginTop: 6, lineHeight: 18 },
  variant: { marginTop: 36 },
  vtitle: { fontSize: 14, fontFamily: font.bold },
  vnote: { fontSize: type.label, marginTop: 4, marginBottom: 14, lineHeight: 17 },

  bar: {
    height: metric.tabbar,
    paddingBottom: 10,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'visible',
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  /* No horizontal padding: the prototype's `padding: 0 1px` is harmless when
     every tab is equal, but with unequal weights the groups hold different
     numbers of tabs, so their total padding differs and the button drifts by
     half that difference. The content is centred anyway. */
  tab: { alignItems: 'center', justifyContent: 'center' },
  tabInner: { alignItems: 'center', gap: 3 },
  tabIcon: { fontSize: 19, lineHeight: 22 },
  tabLabel: { fontSize: 9.5, fontFamily: font.bold },
  // The button's own cell, sized to the circle so the flex row leaves exactly
  // the right gap around it.
  fabCell: { width: FAB, alignItems: 'center', justifyContent: 'center' },
  notch: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -45,
    width: 90,
    height: 45,
    borderBottomLeftRadius: 45,
    borderBottomRightRadius: 45,
  },
  fab: {
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
  },
  fabPlus: { fontSize: 26, fontFamily: font.bold, lineHeight: 28 },

  verdict: { fontSize: type.label, marginTop: 12 },
  verdictBox: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: metric.radiusSm,
    padding: 12,
    gap: 3,
  },
  verdictLine: { fontSize: 11.5 },
  note: { fontSize: type.label, marginTop: 8, lineHeight: 18 },
});
