/* Allfold — first run.

   Three questions, each on its own page, all of which the app genuinely needs
   answered before it can show anything:

   1. What is your primary currency? Every figure has to be shown in something,
      and the Wallets hero leads with this one.
   2. Which other currencies do you keep? Each is its own ledger, and the app
      should open on the user's real currencies rather than a demo set.
   3. Do you want large amounts shortened? "24.5m" or "24,479,442.31" is a real
      preference and people feel strongly about it.

   Page 1 advances the moment a currency is tapped. There is no "Continue"
   button to scroll down to: the tap *is* the answer, so asking for a second
   confirmation only made the user scroll past 166 tiles to find it.

   Page 2 is multi-select, so it cannot auto-advance — a "Continue" button is
   pinned to the foot of the screen instead, outside the scrolling list, so it
   is reachable without scrolling however long the list is.

   The flow is a wall, not a dismissible wizard: page 1 has no back button and
   no skip, because there is no state behind it to go back to. It also cannot be
   reached again once done — currency and the switch both live on Settings.

   Theme is deliberately not asked. It follows the device from the start. */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { currencyInfo, currencyPickerOrder } from '../data/currencies';
import { useApp } from '../state/AppState';
import type { CurrencyCode } from '../types';
import { Text, TextInput } from '../ui/Text';

type Step = 'currency' | 'others' | 'amounts';

export function OnboardingScreen() {
  const app = useApp();
  const { palette: p } = useTheme();

  const [step, setStep] = useState<Step>('currency');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const [others, setOthers] = useState<CurrencyCode[]>([]);
  const [shortNumbers, setShortNumbers] = useState(false);

  const order = useMemo(() => currencyPickerOrder(), []);
  const needle = q.trim().toLowerCase();
  const matches = order.filter((c) => {
    const info = currencyInfo(c);
    if (!needle) return true;
    return c.toLowerCase().includes(needle) || (info?.name.toLowerCase().includes(needle) ?? false);
  });

  const finish = () => {
    if (!picked) return;
    app.setSetting('shortNumbers', shortNumbers);
    app.completeOnboarding(picked, others);
  };

  if (step === 'amounts') {
    return (
      <Page>
        <ScrollView contentContainerStyle={s.content}>
          <View style={s.intro}>
            <Text style={s.mark}>👛</Text>
            <Text style={[s.h1, { color: p.text }]}>Shorten large amounts?</Text>
            <Text style={[s.lede, { color: p.text2 }]}>
              One last thing. Amounts under 1,000 stay exact either way.
            </Text>
          </View>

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

          <Pressable
            onPress={finish}
            accessibilityRole="button"
            accessibilityLabel="Start using Allfold"
            style={[s.cta, { backgroundColor: p.accent, borderColor: p.border }]}
          >
            <Text style={[s.ctaText, { color: p.accentInk }]}>Start with {picked}</Text>
          </Pressable>

          {/* Back is safe here: the currencies are already chosen, so returning
              to change them loses nothing. */}
          <Pressable onPress={() => setStep('others')} style={s.backBtn}>
            <Text style={[s.backText, { color: p.text2 }]}>‹ Change currencies</Text>
          </Pressable>

          <Text style={[s.foot, { color: p.text3 }]}>
            Nothing is uploaded. Rates are a daily reference feed, not a live
            trading rate.
          </Text>
        </ScrollView>
      </Page>
    );
  }

  if (step === 'others') {
    const toggle = (c: CurrencyCode) =>
      setOthers((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
    const rest = matches.filter((c) => c !== picked);
    return (
      <Page>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <View style={s.intro}>
            <Text style={[s.h1, { color: p.text }]}>Any other currencies?</Text>
            <Text style={[s.lede, { color: p.text2 }]}>
              Pick every currency you keep money in. Each gets its own separate
              ledger — amounts are never mixed or converted between them.
            </Text>
          </View>

          <View style={[s.primaryRow, { backgroundColor: p.accentSoft, borderColor: p.accent }]}>
            <Text style={{ fontSize: 20 }}>{currencyInfo(picked!)?.flag ?? '🏳️'}</Text>
            <Text style={[s.primaryText, { color: p.text }]}>
              {picked} · {currencyInfo(picked!)?.name ?? picked} — your primary, always included
            </Text>
          </View>

          <Search value={q} onChange={setQ} placeholder="Search currencies…" />

          <View style={s.grid}>
            {rest.map((c) => {
              const info = currencyInfo(c);
              const on = others.includes(c);
              return (
                <Pressable
                  key={c}
                  onPress={() => toggle(c)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${c} ${info?.name ?? ''}`}
                  style={[
                    s.cell,
                    { backgroundColor: on ? p.accentSoft : p.surface, borderColor: on ? p.accent : p.border },
                  ]}
                >
                  <Text style={s.cellFlag}>{info?.flag ?? '🏳️'}</Text>
                  <Text style={[s.cellCode, { color: p.text }]} numberOfLines={1}>
                    {c}
                  </Text>
                  <Text style={[s.cellName, { color: p.text3 }]} numberOfLines={1}>
                    {info?.name ?? c}
                  </Text>
                  {on ? (
                    <View style={[s.tick, { backgroundColor: p.accent }]}>
                      <Text style={[s.tickText, { color: p.accentInk }]}>✓</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {rest.length === 0 ? (
            <Text style={[s.none, { color: p.text3 }]}>No currency matches “{q}”.</Text>
          ) : null}
        </ScrollView>

        {/* Pinned, so it is reachable without scrolling however long the grid is. */}
        <View style={[s.footer, { backgroundColor: p.bg, borderColor: p.border }]}>
          <Pressable
            onPress={() => setStep('amounts')}
            accessibilityRole="button"
            accessibilityLabel="Continue"
            style={[s.cta, { backgroundColor: p.accent, borderColor: p.border }]}
          >
            <Text style={[s.ctaText, { color: p.accentInk }]}>
              {others.length ? `Continue with ${others.length} more` : 'None — continue'}
            </Text>
          </Pressable>
          <Pressable onPress={() => setStep('currency')} style={s.backBtn}>
            <Text style={[s.backText, { color: p.text2 }]}>‹ Change primary currency</Text>
          </Pressable>
        </View>
      </Page>
    );
  }

  return (
    <Page>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.intro}>
          <Text style={s.mark}>👛</Text>
          <Text style={[s.h1, { color: p.text }]}>Welcome to Allfold</Text>
          <Text style={[s.lede, { color: p.text2 }]}>
            Three quick questions. You can change all of them later in Settings.
          </Text>
        </View>

        <Text style={[s.q, { color: p.text }]}>What is your primary currency?</Text>
        <Text style={[s.qsub, { color: p.text2 }]}>
          The one you think in, and the one Allfold opens on. Tap it to carry on —
          you can add more on the next page.
        </Text>

        <Search value={q} onChange={setQ} placeholder="Search currencies…" />

        {/* A grid rather than a list: this is a one-time choice from a long set,
            and flags are easier to scan than 166 rows of text. Tapping advances
            straight away, so there is no button below the grid to scroll to. */}
        <View style={s.grid}>
          {matches.map((c) => {
            const info = currencyInfo(c);
            return (
              <Pressable
                key={c}
                onPress={() => {
                  setPicked(c);
                  setQ('');
                  setStep('others');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${c} ${info?.name ?? ''}. Use as primary currency.`}
                style={[s.cell, { backgroundColor: p.surface, borderColor: p.border }]}
              >
                <Text style={s.cellFlag}>{info?.flag ?? '🏳️'}</Text>
                <Text style={[s.cellCode, { color: p.text }]} numberOfLines={1}>
                  {c}
                </Text>
                <Text style={[s.cellName, { color: p.text3 }]} numberOfLines={1}>
                  {info?.name ?? c}
                </Text>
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
        autoCapitalize="characters"
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 24, paddingBottom: 40 },
  intro: { alignItems: 'center', marginBottom: 22 },
  mark: { fontSize: 44 },
  h1: { fontSize: 26, fontFamily: font.bold, letterSpacing: -0.6, marginTop: 10, marginBottom: 6 },
  lede: { fontSize: type.label, textAlign: 'center', maxWidth: 320 },
  q: { fontSize: 15, fontFamily: font.bold, marginBottom: 4 },
  qsub: { fontSize: type.label, marginBottom: 12, lineHeight: 18 },
  primaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: metric.radiusSm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  primaryText: { flex: 1, fontSize: type.label, fontFamily: font.bold },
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
  cellName: { fontSize: 9.5, textAlign: 'center' },
  tick: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickText: { fontSize: 10, fontFamily: font.bold, lineHeight: 12 },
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
  backBtn: { alignItems: 'center', paddingVertical: 14 },
  backText: { fontSize: type.label, fontFamily: font.bold },
  foot: { fontSize: type.tiny, textAlign: 'center', marginTop: 18, lineHeight: 16 },
  footer: { paddingHorizontal: metric.pad, paddingTop: 10, paddingBottom: 14, borderTopWidth: 1 },
});
