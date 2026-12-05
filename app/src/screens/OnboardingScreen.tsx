/* Allfold — first run.

   Two questions, then the app is theirs.

   **1. Which currencies do you keep?** The two currency questions are really one
   — "which currencies do you keep?" — so they share a single grid: the first
   tap claims the primary (badged "Primary"), and every tap after that adds or
   removes another ledger. Splitting them across pages made the user pick a
   currency, tap through, and then scan the same 166 tiles again to say "and
   also these", which is the seam this removes. The first tap cannot be un-done:
   a primary is required, so re-tapping it is a no-op.

   **2. Where is your money now?** The one thing the app cannot infer, and the
   answer decides what setup leaves behind — the importer, a first wallet, the
   sample, or an empty ledger. `logic/firstRun.ts` owns those consequences; this
   screen only carries them out.

   What is deliberately absent: a tour (the first entry teaches the loop by
   being done), a theme step (it follows the device), and a sign-in step
   (sign-in is offered once there is something to lose, on Wallets and in
   Settings). Setup asks nothing it does not need.

   "Shorten large amounts" stays on the first page, above the grid: below 166
   tiles it was six screens down and never answered. */

import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { currencyInfo, currencyPickerOrder, suggestedCurrency } from '../data/currencies';
import { WALLET_TEMPLATES, type WalletTemplate } from '../data/walletTemplates';
import { useApp } from '../state/AppState';
import type { CurrencyCode } from '../types';
import type { SetupChoice } from '../logic/firstRun';
import { Button, TextField } from '../ui/forms';
import { Text, TextInput } from '../ui/Text';

export function OnboardingScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  // The device draws over the bottom edge — home indicator, gesture pill,
  // three-button bar — so the pinned footer rises by that inset, as the tab bar
  // does. Without it the CTA sits underneath the system buttons.
  const bottom = useSafeAreaInsets().bottom;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const [others, setOthers] = useState<CurrencyCode[]>([]);
  const [shortNumbers, setShortNumbers] = useState(false);
  const [template, setTemplate] = useState<WalletTemplate | null>(null);
  const [accountName, setAccountName] = useState('');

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

  const finish = (choice: SetupChoice, chosen?: WalletTemplate) => {
    if (!picked) return;
    app.setSetting('shortNumbers', shortNumbers);
    // The typed name is the account's; the template names the wallet. Blank
    // falls back to the template's name, so the common path never needs typing.
    app.completeOnboarding(
      picked,
      others,
      choice,
      chosen ? { template: chosen, accountName: accountName.trim() || chosen.name } : undefined,
    );
  };

  const pickTemplate = (t: WalletTemplate) => {
    setTemplate(t);
    setAccountName(t.name);
  };

  const chosenCount = picked ? others.length + 1 : 0;

  return (
    <Page>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {step === 1 ? (
          <>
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
              Nothing is uploaded. Rates are a reference feed, updated hourly.
            </Text>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Back onPress={() => setStep(1)} />
            <Text style={[s.h2, { color: p.text }]}>Where is your money now?</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              This decides what Allfold shows you first. You can do the others later.
            </Text>

            <Door
              icon="📥"
              title="Import a bank file"
              sub="Years of history in one go. The currency and the accounts are read from the file."
              onPress={() => finish('import')}
            />
            <Door
              icon="✏️"
              title="Tell it myself"
              sub="A wallet and an account in your primary currency. About thirty seconds."
              onPress={() => setStep(3)}
            />
            <Door
              icon="👀"
              title="Look around first"
              sub="A demo ledger you can clear in one tap. Not your money."
              onPress={() => finish('sample')}
            />

            <Text style={[s.foot, { color: p.text3 }]}>
              Nothing is created until you choose. Skipping leaves an empty app, which
              is a fine place to start.
            </Text>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Back onPress={() => setStep(2)} />
            <Text style={[s.h2, { color: p.text }]}>Your first wallet</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              Pick the one you spend from. It fills in a name, an icon, a colour and an
              account type — all editable afterwards.
            </Text>

            <View style={s.templates}>
              {WALLET_TEMPLATES.map((t) => {
                const on = template?.name === t.name;
                return (
                  <Pressable
                    key={t.name}
                    onPress={() => pickTemplate(t)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${t.name}. ${t.note}.`}
                    style={[
                      s.template,
                      { backgroundColor: on ? p.accentSoft : p.surface, borderColor: on ? p.accent : p.border },
                    ]}
                  >
                    <Text style={s.templateEmoji}>{t.emoji}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.templateName, { color: p.text }]}>{t.name}</Text>
                      <Text style={[s.templateNote, { color: p.text2 }]} numberOfLines={1}>
                        {t.note}
                      </Text>
                    </View>
                    {on ? <Text style={{ color: p.accent }}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            <Text style={[s.section, { color: p.text, marginTop: 18 }]}>Account name</Text>
            <TextField
              value={accountName}
              onChangeText={setAccountName}
              placeholder="Monzo, Barclays, Cash…"
            />
            <Text style={[s.foot, { color: p.text3 }]}>
              A balance is not asked for: your import or your first transactions fill it.
            </Text>
          </>
        ) : null}
      </ScrollView>

      {/* Pinned, so it is reachable without scrolling however long the grid is. */}
      <View
        style={[
          s.footer,
          { backgroundColor: p.bg, borderColor: p.border, paddingBottom: FOOTER_PAD + bottom },
        ]}
      >
        {step === 1 ? (
          <Button
            label={
              picked
                ? `Continue with ${chosenCount} ${chosenCount === 1 ? 'currency' : 'currencies'}`
                : 'Pick a primary currency to start'
            }
            onPress={() => setStep(2)}
            disabled={!picked}
            hint="Every figure needs a currency to be shown in."
          />
        ) : null}

        {step === 2 ? (
          <Button label="Skip for now" variant="ghost" onPress={() => finish('skip')} />
        ) : null}

        {step === 3 ? (
          <>
            <Button
              label="Create it"
              onPress={() => template && finish('wallet', template)}
              disabled={!template}
              hint="Pick a wallet above."
            />
            <Button label="I’ll do this later" variant="ghost" onPress={() => finish('skip')} />
          </>
        ) : null}
      </View>
    </Page>
  );
}

function Back({ onPress }: { onPress: () => void }) {
  const t = useT();
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={s.back}
      hitSlop={10}
    >
      <Text style={{ color: p.text2, fontSize: 14 }}>‹ Back</Text>
    </Pressable>
  );
}

function Door({
  icon,
  title,
  sub,
  onPress,
}: {
  icon: string;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      style={[s.door, { backgroundColor: p.surface, borderColor: p.border }]}
    >
      <View style={[s.doorIcon, { backgroundColor: p.accentSoft }]}>
        <Text style={s.doorEmoji}>{icon}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.doorTitle, { color: p.text }]}>{title}</Text>
        <Text style={[s.doorSub, { color: p.text2 }]}>{sub}</Text>
      </View>
      <Text style={{ color: p.text3 }}>›</Text>
    </Pressable>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  const { palette: p } = useTheme();
  /* The phone's status bar is drawn over the top of the screen, so the welcome
     page starts below it — the same inset the app bar takes. Without it the logo
     sat under the clock on a device whose bar is taller than the padding. */
  const top = useSafeAreaInsets().top;
  return <View style={[s.screen, { backgroundColor: p.bg, paddingTop: top }]}>{children}</View>;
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
  h2: { fontSize: 24, fontFamily: font.bold, letterSpacing: -0.5, marginTop: 4, marginBottom: 6 },
  sub: { fontSize: type.label, lineHeight: 20, marginBottom: 16 },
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
  back: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 6 },
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  doorIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  doorEmoji: { fontSize: 18 },
  doorTitle: { fontSize: 15, fontFamily: font.bold, marginBottom: 2 },
  doorSub: { fontSize: type.label, lineHeight: 18 },
  templates: { gap: 8 },
  template: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  templateEmoji: { fontSize: 20 },
  templateName: { fontSize: 15, fontFamily: font.bold },
  templateNote: { fontSize: type.label, marginTop: 1 },
  foot: { fontSize: type.label, textAlign: 'center', marginTop: 18, lineHeight: 17 },
  footer: { paddingHorizontal: metric.pad, paddingTop: 10, paddingBottom: FOOTER_PAD, borderTopWidth: 1, gap: 8 },
});
