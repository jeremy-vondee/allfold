/* Allfold — first run.

   Two questions, on two pages, both of which the app genuinely needs answered
   before it can show anything, so neither is padding:

   1. What is your primary currency? Every figure has to be shown in something,
      and the Wallets hero leads with this one. Without it there is no sensible
      first screen.
   2. Do you want large amounts shortened? "24.5m" or "24,479,442.31" is a real
      preference and people feel strongly about it, so it is asked rather than
      guessed.

   They are split across two steps because the first is a long, searchable list
   and the second is a single either/or. On one page the switch sat below 166
   currency tiles, so most people never saw it before tapping Start; as its own
   step it is actually read.

   The flow is a wall, not a dismissible wizard: the first page has no back
   button and no skip, because there is no state behind it to go back to. It
   also cannot be reached again once done — the currency and the switch both
   live on Settings.

   Theme is deliberately not asked. It follows the device from the start, which
   is what most people want and what the rest of their phone does. */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { currencyInfo, currencyPickerOrder } from '../data/currencies';
import { useApp } from '../state/AppState';
import type { CurrencyCode } from '../types';
import { Text, TextInput } from '../ui/Text';

type Step = 'currency' | 'amounts';

export function OnboardingScreen() {
  const app = useApp();
  const { palette: p } = useTheme();

  const [step, setStep] = useState<Step>('currency');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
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
    app.completeOnboarding(picked);
  };

  if (step === 'amounts') {
    return (
      <View style={[s.screen, { backgroundColor: p.bg }]}>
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

          {/* Back is safe here: the currency is already chosen, so returning to
              change it loses nothing. */}
          <Pressable onPress={() => setStep('currency')} style={s.backBtn}>
            <Text style={[s.backText, { color: p.text2 }]}>‹ Change currency</Text>
          </Pressable>

          <Text style={[s.foot, { color: p.text3 }]}>
            Nothing is uploaded. Rates are a daily reference feed, not a live
            trading rate.
          </Text>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[s.screen, { backgroundColor: p.bg }]}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.intro}>
          <Text style={s.mark}>👛</Text>
          <Text style={[s.h1, { color: p.text }]}>Welcome to Allfold</Text>
          <Text style={[s.lede, { color: p.text2 }]}>
            Two quick questions. You can change both later in Settings.
          </Text>
        </View>

        <Text style={[s.q, { color: p.text }]}>What is your primary currency?</Text>
        <Text style={[s.qsub, { color: p.text2 }]}>
          The one you think in, and the one Allfold opens on. You can add more
          later — each gets its own separate ledger, and they are never mixed.
        </Text>

        <View style={[s.search, { backgroundColor: p.surface2, borderColor: p.border }]}>
          <Text style={{ color: p.text3 }}>🔍</Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search currencies…"
            placeholderTextColor={p.text3}
            style={[s.searchInput, { color: p.text }]}
            autoCapitalize="characters"
          />
        </View>

        {/* A grid rather than a list: this is a one-time choice from a long set,
            and flags are easier to scan than 166 rows of text. */}
        <View style={s.grid}>
          {matches.map((c) => {
            const info = currencyInfo(c);
            const on = picked === c;
            return (
              <Pressable
                key={c}
                onPress={() => setPicked(c)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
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
              </Pressable>
            );
          })}
        </View>
        {matches.length === 0 ? (
          <Text style={[s.none, { color: p.text3 }]}>No currency matches “{q}”.</Text>
        ) : null}

        <Pressable
          onPress={() => setStep('amounts')}
          disabled={!picked}
          accessibilityRole="button"
          accessibilityLabel="Continue"
          style={[
            s.cta,
            { backgroundColor: picked ? p.accent : p.surface2, borderColor: p.border },
          ]}
        >
          <Text style={[s.ctaText, { color: picked ? p.accentInk : p.text3 }]}>
            {picked ? `Continue with ${picked}` : 'Pick a currency to continue'}
          </Text>
        </Pressable>

        <Text style={[s.foot, { color: p.text3 }]}>
          Nothing is uploaded. Rates are a daily reference feed, not a live
          trading rate.
        </Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 24, paddingBottom: 40 },
  intro: { alignItems: 'center', marginBottom: 22 },
  mark: { fontSize: 44 },
  h1: { fontSize: 26, fontFamily: font.bold, letterSpacing: -0.6, marginTop: 10, marginBottom: 6 },
  lede: { fontSize: type.label, textAlign: 'center', maxWidth: 300 },
  q: { fontSize: 15, fontFamily: font.bold, marginBottom: 4 },
  qsub: { fontSize: type.label, marginBottom: 12, lineHeight: 18 },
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
});
