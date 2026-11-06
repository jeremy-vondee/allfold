/* Allfold — Settings.

   Ported from the prototype's screenSettings. Three things matter here:

   - the theme picker, which the app was missing entirely. Light, dark or system,
     with system following the device.
   - the display currency, so every converted estimate is shown in the currency
     you think in.
   - the primary currency, which decides the hero total on the Wallets screen.

   The security switches are present but deliberately read-only. They are not
   wired to anything, and showing them as working toggles would be a lie — the
   prototype's own labels say the behaviour lands later. */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Chip, SectionHead } from '../ui/components';
import { useApp } from '../state/AppState';
import { currencyInfo } from '../data/currencies';
import { CURRENCY_CODES } from '../data/currencies';
import { type ThemeName } from '../ui/theme';
import { Text } from '../ui/Text';

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

/** The currencies offered in settings: the ledgers in use, plus the big ones. */
const COMMON = ['GBP', 'USD', 'EUR', 'NGN', 'JPY', 'CHF', 'CAD', 'AUD', 'INR', 'ZAR', 'KES', 'GHS'];

export function SettingsScreen() {
  const app = useApp();
  const { palette: p, name, setTheme, resolved } = useTheme();
  const { data } = app;

  const currencyChoices = [...new Set([...app.activeCurrencies, ...COMMON])].filter((c) =>
    CURRENCY_CODES.includes(c),
  );

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <SectionHead title="APPEARANCE" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Theme</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {name === 'system' ? `Following your device · ${resolved}` : `Always ${name}`}
        </Text>
        <View style={s.chips}>
          {THEMES.map((t) => (
            <Chip key={t.id} label={t.label} on={name === t.id} onPress={() => setTheme(t.id)} />
          ))}
        </View>
      </Card>

      <SectionHead title="CURRENCIES" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Primary currency</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          The one you think in. The Wallets screen leads with its balance.
        </Text>
        <View style={s.chips}>
          {currencyChoices.map((c) => (
            <Chip
              key={c}
              label={c}
              on={app.primaryCurrency === c}
              onPress={() => app.setPrimaryCurrency(c)}
            />
          ))}
        </View>
      </Card>

      <Card>
        <Text style={[s.title, { color: p.text }]}>Display currency</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Converted estimates are shown in this currency. The underlying amounts are never
          changed.
        </Text>
        <View style={s.chips}>
          {currencyChoices.map((c) => (
            <Chip
              key={c}
              label={c}
              on={app.displayCurrency === c}
              onPress={() => app.setDisplayCurrency(c)}
            />
          ))}
        </View>
      </Card>

      <Card>
        <Text style={[s.title, { color: p.text }]}>Ledgers in use</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {app.activeCurrencies.length} currencies, each with its own separate books.
          Amounts in one are never converted into another; the only converted figure
          is the labelled estimate on the Wallets screen.
        </Text>
        <View style={s.chips}>
          {app.activeCurrencies.map((c) => (
            <View key={c} style={[s.ledgerChip, { backgroundColor: p.surface2, borderColor: p.border }]}>
              <Text style={{ color: p.text, fontSize: type.label }}>
                {currencyInfo(c)?.flag} {c} {currencyInfo(c)?.symbol}
              </Text>
              {app.activeCurrencies.length > 1 ? (
                <Pressable onPress={() => app.removeCurrency(c)} hitSlop={8}>
                  <Text style={{ color: p.text3, fontSize: type.label }}>✕</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      </Card>

      <SectionHead title="RATES" />
      <Card>
        <View style={s.statRow}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>Reference rate</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              A daily reference feed, not a live trading rate
            </Text>
          </View>
          <Text style={[s.statValue, { color: app.ratesAreStale ? p.warn : p.text }]}>
            {app.ratesAge}
          </Text>
        </View>
        <Pressable onPress={app.refreshRates} style={s.refreshBtn}>
          <Text style={{ color: p.accent, fontSize: type.body, fontFamily: font.bold }}>
            Refresh rates
          </Text>
        </Pressable>
      </Card>

      <SectionHead title="SECURITY" />
      <Card>
        <SecurityRow
          title="Auto-lock"
          sub="Lock after a period of inactivity"
          value="1 min"
        />
        <SecurityRow title="Biometric unlock" sub="Face or fingerprint" on />
        <SecurityRow
          title="Hide figures when face-down"
          sub="Uses the motion sensor"
          on
        />
        <SecurityRow title="Wipe data after 10 failed attempts" sub="Off by default" last />
        <Text style={[s.note, { color: p.text3 }]}>
          These are not wired up yet. They are shown so the shape of the setting is visible,
          not because they do anything.
        </Text>
      </Card>

      <SectionHead title="DATA" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Import from another app</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Not built yet. Planned: Wallet by BudgetBakers, Money Manager, and CSV.
        </Text>
      </Card>

      <Text style={[s.footer, { color: p.text3 }]}>
        Allfold · demo data · {data.holdings.length} holdings · {data.accounts.length} accounts
      </Text>
    </ScrollView>
  );
}

function SecurityRow({
  title,
  sub,
  value,
  on,
  last,
}: {
  title: string;
  sub: string;
  value?: string;
  on?: boolean;
  last?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}>
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
      </View>
      {value ? (
        <Text style={[s.statValue, { color: p.text2 }]}>{value}</Text>
      ) : (
        <Switch value={!!on} disabled />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96 },
  title: { fontSize: 14, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  ledgerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 13,
  },
  statMeta: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 14, fontFamily: font.bold },
  refreshBtn: { paddingVertical: 12, alignItems: 'center' },
  note: { fontSize: type.tiny, marginTop: 10 },
  footer: { fontSize: type.tiny, textAlign: 'center', marginTop: 18 },
});
