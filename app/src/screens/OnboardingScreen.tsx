/* Allfold — first run.

   One screen, not three. The two currency questions are really one question —
   "which currencies do you keep?" — so they share a single grid: the first
   currency tapped becomes the primary (drawn in the accent colour, badged
   "Primary"), and every tap after that adds or removes another ledger. Splitting
   them across two pages made the user pick a currency, tap through, and then
   scan the same 166 tiles again to say "and also these", which is the seam this
   removes.

   The first tap cannot be un-done by tapping again: a primary is required
   (every figure has to be shown in something, and the Wallets hero leads with
   it), so re-tapping the primary is a no-op rather than a way to end up with
   none. Changing it is a Settings job.

   Shortening large amounts is the one genuine second question, so it sits on
   the same screen as a small switch rather than a page of its own.

   The flow is a wall, not a dismissible wizard: it has no back button and no
   skip, because there is no state behind it to go back to. It also cannot be
   reached again once done — currency and the switch both live on Settings.

   Theme is deliberately not asked. It follows the device from the start. */

import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { currencyInfo, currencyPickerOrder, suggestedCurrency } from '../data/currencies';
import { useApp } from '../state/AppState';
import type { CurrencyCode } from '../types';
import { Text, TextInput } from '../ui/Text';

export function OnboardingScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  // The device draws over the bottom edge — home indicator, gesture pill,
  // three-button bar — so the pinned footer rises by that inset, as the tab bar
  // does. Without it the CTA sits underneath the system buttons.
  const bottom = useSafeAreaInsets().bottom;

  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const [others, setOthers] = useState<CurrencyCode[]>([]);
  const [shortNumbers, setShortNumbers] = useState(false);
  // Default to an empty ledger. Opening someone's brand-new app on £31k of
  // invented balances, presented as if it were theirs, is the one thing a money
  // app must not do — so the sample data is opt-in and labelled.
  const [sample, setSample] = useState(false);

  const order = useMemo(() => currencyPickerOrder(), []);
  const suggestion = useMemo(() => suggestedCurrency(), []);
  const needle = q.trim().toLowerCase();
  const matches = order.filter((c) => {
    const info = currencyInfo(c);
    if (!needle) return true;
    return c.toLowerCase().includes(needle) || (info?.name.toLowerCase().includes(needle) ?? false);
  });

  // One tap handler for the whole grid: the first tap claims the primary, and
  // every tap after that toggles an extra ledger. Tapping the primary itself
  // does nothing — see the note at the top of the file.
  const onTap = (c: CurrencyCode) => {
    if (picked === null) {
      setPicked(c);
      return;
    }
    if (c === picked) return;
    setOthers((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const finish = () => {
    if (!picked) return;
    app.setSetting('shortNumbers', shortNumbers);
    app.completeOnboarding(picked, others, sample);
  };

  const chosenCount = picked ? others.length + 1 : 0;

  return (
    <Page>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.intro}>
          <Image
            source={require('../../assets/icon.png')}
            style={s.logo}
            resizeMode="contain"
            accessibilityLabel="Allfold"
          />
          <Text style={[s.h1, { color: p.text }]}>Welcome to Allfold</Text>
          <Text style={[s.lede, { color: p.text2 }]}>
            Tap one currency to make it your primary — the one you think in. Tap
            any others you keep. Each is its own ledger; amounts are never mixed
            between them.
          </Text>
          <Text style={[s.lede, { color: p.text2, marginTop: 8 }]}>
            You start with an empty app. Nothing is added for you.
          </Text>
        </View>

        {suggestion && !needle ? (
          <Pressable
            onPress={() => onTap(suggestion)}
            accessibilityRole="button"
            accessibilityLabel={`Use ${suggestion}, suggested for your region`}
            style={[s.suggest, { backgroundColor: p.accentSoft, borderColor: p.accent }]}
          >
            <Text style={[s.suggestText, { color: p.text }]}>
              {currencyInfo(suggestion)?.flag ?? '🏳️'}  Use {suggestion}
              {' — '}
              {currencyInfo(suggestion)?.name ?? suggestion}
            </Text>
            <Text style={[s.suggestHint, { color: p.text2 }]}>Suggested for your region</Text>
          </Pressable>
        ) : null}

        <Search value={q} onChange={setQ} placeholder="Search currencies…" />

        {/* Above the grid, not below it. Below, it sat past 166 tiles — six
            screens down, which is the same as not asking at all. A preference
            has to be seen to be answered. */}
        <Text style={[s.section, { color: p.text }]}>Shorten large amounts?</Text>
        <View style={s.seg}>
          {[
            { on: false, label: 'Full', sample: '£24,479,442.31' },
            { on: true, label: 'Short', sample: '£24.5m' },
          ].map((o) => {
            const active = shortNumbers === o.on;
            return (
              <Pressable
                key={o.label}
                onPress={() => setShortNumbers(o.on)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${o.label} amounts, for example ${o.sample}`}
                style={[
                  s.segBtn,
                  { backgroundColor: active ? p.accentSoft : p.surface, borderColor: active ? p.accent : p.border },
                ]}
              >
                <Text style={[s.segLabel, { color: p.text }]}>{o.label}</Text>
                <Text style={[s.segSample, { color: p.text2 }]}>{o.sample}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[s.section, { color: p.text }]}>Your currencies</Text>

        {/* A grid rather than a list: this is a one-time choice from a long set,
            and flags are easier to scan than 166 rows of text. */}
        <View style={s.grid}>
          {matches.map((c) => {
            const info = currencyInfo(c);
            const isPrimary = picked === c;
            const on = others.includes(c);
            return (
              <Pressable
                key={c}
                onPress={() => onTap(c)}
                accessibilityRole={isPrimary ? 'button' : 'checkbox'}
                accessibilityState={{ checked: isPrimary || on }}
                accessibilityLabel={
                  isPrimary
                    ? `${c} ${info?.name ?? ''}. Your primary currency.`
                    : on
                      ? `${c} ${info?.name ?? ''}. Selected.`
                      : `${c} ${info?.name ?? ''}. Add as another currency.`
                }
                style={[
                  s.cell,
                  {
                    backgroundColor: isPrimary || on ? p.accentSoft : p.surface2,
                    borderColor: isPrimary || on ? p.accent : 'transparent',
                    borderWidth: isPrimary ? 2 : 1,
                  },
                ]}
              >
                <Text style={s.cellFlag}>{info?.flag ?? '🏳️'}</Text>
                <Text style={[s.cellCode, { color: p.text }]} numberOfLines={1}>
                  {c}
                </Text>
                <Text style={[s.cellName, { color: p.text3 }]} numberOfLines={1}>
                  {info?.name ?? c}
                </Text>
                {isPrimary ? (
                  <View style={[s.badge, { backgroundColor: p.accent }]}>
                    <Text style={[s.badgeText, { color: p.accentInk }]}>Primary</Text>
                  </View>
                ) : on ? (
                  <View style={[s.tick, { backgroundColor: p.accent }]}>
                    <Text style={[s.tickText, { color: p.accentInk }]}>✓</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        {matches.length === 0 ? (
          <Text style={[s.none, { color: p.text3 }]}>No currency matches “{q}”.</Text>
        ) : null}

        <Text style={[s.foot, { color: p.text3 }]}>
          Nothing is uploaded. Rates are a daily reference feed, not a live
          trading rate.
        </Text>
      </ScrollView>

      {/* Pinned, so it is reachable without scrolling however long the grid is. */}
      <View
        style={[
          s.footer,
          { backgroundColor: p.bg, borderColor: p.border, paddingBottom: FOOTER_PAD + bottom },
        ]}
      >
        <Pressable
          onPress={() => setSample((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: sample }}
          accessibilityLabel="Explore with sample data"
          style={s.sampleRow}
        >
          <View
            style={[
              s.sampleBox,
              { borderColor: sample ? p.accent : p.border, backgroundColor: sample ? p.accent : 'transparent' },
            ]}
          >
            {sample ? <Text style={[s.sampleTick, { color: p.accentInk }]}>✓</Text> : null}
          </View>
          <View style={s.sampleMeta}>
            <Text style={[s.sampleLabel, { color: p.text }]}>Explore with sample data</Text>
            <Text style={[s.sampleSub, { color: p.text2 }]}>
              Adds example wallets, accounts and history so you can look around.
              Not your money. You can reset it any time.
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={finish}
          disabled={!picked}
          accessibilityRole="button"
          accessibilityState={{ disabled: !picked }}
          accessibilityLabel="Start using Allfold"
          style={[
            s.cta,
            {
              backgroundColor: picked ? p.accent : p.surface3,
              borderColor: picked ? p.border : p.border,
            },
          ]}
        >
          <Text style={[s.ctaText, { color: picked ? p.accentInk : p.text2 }]}>
            {picked
              ? `Start with ${chosenCount} ${chosenCount === 1 ? 'currency' : 'currencies'}`
              : 'Pick a primary currency to start'}
          </Text>
        </Pressable>
      </View>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return <View style={[s.screen, { backgroundColor: p.bg }]}>{children}</View>;
}

function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.search, { backgroundColor: p.surface2, borderColor: p.border }]}>
      <Text style={{ color: p.text3 }}>🔍</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={p.text3}
        style={[s.searchInput, { color: p.text }]}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );
}

// The air under the CTA. The device inset is added to it at render time, so the
// button never lands on the home indicator.
const FOOTER_PAD = 14;

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 24, paddingBottom: 40 },
  intro: { alignItems: 'center', marginBottom: 22 },
  // The app icon, not a glyph: the welcome page is the one place a first-time
  // user sees the brand, and the wallet emoji read as a placeholder.
  logo: { width: 84, height: 84, borderRadius: 20 },
  h1: { fontSize: 26, fontFamily: font.bold, letterSpacing: -0.6, marginTop: 10, marginBottom: 6 },
  lede: { fontSize: type.label, textAlign: 'center', maxWidth: 320 },
  section: { fontSize: type.label, fontFamily: font.bold, marginBottom: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  suggest: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  suggestText: { fontSize: 14, fontFamily: font.bold },
  suggestHint: { fontSize: type.label },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 22 },
  cell: {
    width: '31.5%',
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 1,
  },
  cellFlag: { fontSize: 20 },
  cellCode: { fontSize: 13, fontFamily: font.bold },
  cellName: { fontSize: type.label, textAlign: 'center' },
  // The primary badge is wider than the tick, so it sits centred along the top
  // edge rather than in the corner where the tick lives.
  badge: {
    position: 'absolute',
    top: -8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  badgeText: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.2 },
  tick: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { fontSize: type.tiny, fontFamily: font.bold, lineHeight: 14 },
  none: { fontSize: type.label, marginBottom: 22 },
  seg: { flexDirection: 'row', gap: 10, marginBottom: 26 },
  segBtn: {
    flex: 1,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 3,
  },
  segLabel: { fontSize: 14, fontFamily: font.bold },
  segSample: { fontSize: type.label },
  cta: { borderRadius: metric.radiusSm, borderWidth: 1, paddingVertical: 15, alignItems: 'center' },
  ctaText: { fontSize: 15, fontFamily: font.bold },
  sampleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingBottom: 12 },
  sampleBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  sampleTick: { fontSize: 13, fontFamily: font.bold, lineHeight: 16 },
  sampleMeta: { flex: 1 },
  sampleLabel: { fontSize: 14, fontFamily: font.bold },
  sampleSub: { fontSize: type.label, marginTop: 2, lineHeight: 18 },
  foot: { fontSize: type.label, textAlign: 'center', marginTop: 18, lineHeight: 17 },
  footer: { paddingHorizontal: metric.pad, paddingTop: 10, paddingBottom: FOOTER_PAD, borderTopWidth: 1 },
});
