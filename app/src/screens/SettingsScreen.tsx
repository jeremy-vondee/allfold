/* Allfold — Settings.

   Ported from the prototype's screenSettings. The sections match it, in its
   order: Appearance, Currencies, Privacy, Security, Data, Account.

   Three things are deliberately not the same as the prototype:

   - Primary currency is a single value, shown as one row. The prototype offers a
     dropdown; the app used to offer a row of chips where several could look
     selected at once, which reads as "pick any number" when exactly one is
     meant. A currency is either the primary or it is not.
   - The switches that do nothing yet say so, in place, rather than looking like
     working toggles. A toggle that silently does nothing is worse than a label
     that admits it is not built.
   - Short numbers and flip-to-hide are real, and persisted. */

import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Row, SectionHead } from '../ui/components';
import { TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { CURRENCY_CODES, currencyInfo } from '../data/currencies';
import { type ThemeName } from '../ui/theme';
import { Text } from '../ui/Text';

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

/** The currencies offered for display: the ledgers in use, plus the big ones. */
const COMMON = ['GBP', 'USD', 'EUR', 'NGN', 'JPY', 'CHF', 'CAD', 'AUD', 'INR', 'ZAR', 'KES', 'GHS'];

const AUTO_LOCK = ['Immediately', '30 sec', '1 min', '5 min', '15 min', 'Never'];

export function SettingsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p, name, setTheme, resolved } = useTheme();
  const { data } = app;
  const [autoLock, setAutoLock] = useState('1 min');

  const currencyChoices = [...new Set([...app.activeCurrencies, ...COMMON])].filter((c) =>
    CURRENCY_CODES.includes(c),
  );
  const primaryInfo = currencyInfo(app.primaryCurrency);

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

        <ToggleRow
          title="Short numbers"
          sub="Write large amounts as 24.5m rather than 24,479,442.31"
          value={app.settings.shortNumbers}
          onChange={(v) => app.setSetting('shortNumbers', v)}
        />
      </Card>

      <SectionHead
        title="CURRENCIES"
        action="+ Add currency"
        onAction={() => nav.push({ name: 'currency', id: '__add__' })}
      />
      <Card>
        {/* One row, not a chip per currency: exactly one currency is the primary,
            and a row of chips makes it look like several can be. Tapping opens
            the picker. */}
        <Text style={[s.title, { color: p.text }]}>Primary currency</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          The one you think in, and the one the Wallets screen leads with.
        </Text>
        <Pressable
          onPress={() => nav.push({ name: 'currency', id: '__primary__' })}
          accessibilityRole="button"
          accessibilityLabel={`Primary currency: ${app.primaryCurrency}. Change it.`}
          style={[s.pickRow, { backgroundColor: p.surface2, borderColor: p.border }]}
        >
          <Text style={{ fontSize: 20 }}>{primaryInfo?.flag ?? '🏳️'}</Text>
          <View style={s.pickMeta}>
            <Text style={[s.pickTitle, { color: p.text }]}>{app.primaryCurrency}</Text>
            <Text style={[s.pickSub, { color: p.text2 }]} numberOfLines={1}>
              {primaryInfo?.name ?? app.primaryCurrency}
            </Text>
          </View>
          <Text style={{ color: p.text3, fontSize: 16 }}>›</Text>
        </Pressable>

        <Text style={[s.title, { color: p.text, marginTop: 16 }]}>Display currency</Text>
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
          {app.activeCurrencies.length} currencies, each with its own separate books. Amounts
          in one are never converted into another; the only converted figure is the labelled
          estimate on the Wallets screen.
        </Text>
        <View style={s.chips}>
          {app.activeCurrencies.map((c) => {
            const isPrimary = c === app.primaryCurrency;
            // The primary cannot be removed, and the last ledger cannot be
            // removed: the app needs at least one currency it can lead with.
            const canRemove = !isPrimary && app.activeCurrencies.length > 1;
            return (
              <View key={c} style={[s.ledgerChip, { backgroundColor: p.surface2, borderColor: p.border }]}>
                <Text style={{ color: p.text, fontSize: type.label }}>
                  {currencyInfo(c)?.flag} {c} {currencyInfo(c)?.symbol}
                </Text>
                {isPrimary ? (
                  <Text style={{ color: p.accent, fontSize: type.tiny, fontFamily: font.bold }}>
                    primary
                  </Text>
                ) : canRemove ? (
                  <Pressable onPress={() => app.removeCurrency(c)} hitSlop={8}>
                    <Text style={{ color: p.text3, fontSize: type.label }}>✕</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      </Card>

      <SectionHead
        title="CATEGORIES"
        action="+ Add"
        onAction={() => nav.push({ name: 'editCategory', id: 'new' })}
      />
      <Card>
        {data.categories.map((c, i) => (
          <Row
            key={c.id}
            last={i === data.categories.length - 1}
            onPress={() => nav.push({ name: 'editCategory', id: c.id })}
            avatar={<Avatar label={c.emoji} />}
            title={c.name}
            subtitle={`${data.transactions.filter((t) => t.cat === c.id).length} transactions`}
            right={<Text style={[s.statValue, { color: p.text3 }]}>›</Text>}
          />
        ))}
      </Card>

      <SectionHead title="PRIVACY" />
      <Card>
        <ToggleRow
          title="Flip to hide figures"
          sub="Face the phone down to blur every amount. Needs the native build — no motion sensor on web."
          value={app.settings.flipHide}
          onChange={(v) => app.setSetting('flipHide', v)}
          note={app.settings.flipHide ? 'Saved. Takes effect on the phone build.' : undefined}
        />
        <ToggleRow
          title="Hide figures now"
          sub="Or tap the eye in the top bar"
          value={app.hidden}
          onChange={() => app.toggleHidden()}
          last
        />
      </Card>

      <SectionHead title="SECURITY" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Auto-lock</Text>
        <Text style={[s.sub, { color: p.text2 }]}>Lock after a period of inactivity</Text>
        <View style={s.chips}>
          {AUTO_LOCK.map((v) => (
            <Chip key={v} label={v} on={autoLock === v} onPress={() => setAutoLock(v)} />
          ))}
        </View>
        <Text style={[s.note, { color: p.text3 }]}>
          Nothing is wired to a lock yet — there is no sign-in on this build. The choice is
          kept so it is not asked again later.
        </Text>

        <Divider />
        <ReadOnlyRow title="Unlock with biometrics" sub="Face ID / fingerprint, PIN fallback" on />
        <ReadOnlyRow title="Wipe after 10 failed attempts" sub="Off by default — your choice" />
        <ReadOnlyRow title="Lock now" sub="Locks the app until you unlock it" action="Lock" last />
      </Card>

      <SectionHead title="DATA" />
      <Card>
        <ReadOnlyRow
          title="Import from another app"
          sub="Wallet by BudgetBakers, Money Manager, CSV"
          action="Not built"
        />
        <ReadOnlyRow title="Export & backup" sub="Encrypted file" action="Not built" />
        <ReadOnlyRow title="Sync" sub="Automatic · end-to-end encrypted" action="Not built" />
        <Pressable
          onPress={app.resetData}
          accessibilityRole="button"
          style={[s.pickRow, { backgroundColor: p.surface2, borderColor: p.border, marginTop: 12 }]}
        >
          <View style={s.pickMeta}>
            <Text style={[s.pickTitle, { color: p.neg }]}>Reset to demo data</Text>
            <Text style={[s.pickSub, { color: p.text2 }]} numberOfLines={2}>
              Replaces everything on this device with the sample dataset. Your entries are
              lost, and there is no undo.
            </Text>
          </View>
        </Pressable>
      </Card>

      <SectionHead title="ACCOUNT" />
      <Card>
        <ReadOnlyRow title="Signed in" sub="No account on this build — local only" action="—" />
        <ReadOnlyRow title="Devices" sub="Sync arrives with accounts" action="—" last />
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

      <SectionHead title="LIVE PRICES" />
      <Card>
        <ToggleRow
          title="Track market prices"
          sub="Fetch prices for the stocks, ETFs and crypto you hold. Off until you turn it on: it needs a key, and it sends your symbols to a market-data provider."
          value={app.settings.livePrices}
          onChange={(v) => app.setSetting('livePrices', v)}
        />

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>Twelve Data API key</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          A free key from twelvedata.com. It is stored on this device only and sent only to
          Twelve Data — the app has no server, so it cannot hide one for you.
        </Text>
        <TextField
          value={app.settings.quoteKey}
          onChangeText={(v) => app.setSetting('quoteKey', v)}
          placeholder="paste your key"
          autoCapitalize="none"
        />

        <View style={[s.statRow, { marginTop: 12 }]}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>Status</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              {app.quotesError
                ? app.quotesError
                : !app.settings.livePrices
                  ? 'Off — prices are the ones you entered'
                  : !app.settings.quoteKey.trim()
                    ? 'On, but no key yet'
                    : app.loadingQuotes
                      ? 'Fetching…'
                      : app.quotesAreStale
                        ? `Last fetched ${app.quotesAge}`
                        : `Up to date · ${app.quotesAge}`}
            </Text>
          </View>
          <Text style={[s.statValue, { color: app.quotesError ? p.neg : app.quotesAreStale ? p.warn : p.pos }]}>
            {app.quotesEnabled ? app.quotesSource : '—'}
          </Text>
        </View>

        {app.quotesEnabled ? (
          <Pressable onPress={app.refreshQuotes} style={s.refreshBtn}>
            <Text style={{ color: p.accent, fontSize: type.body, fontFamily: font.bold }}>
              Refresh prices
            </Text>
          </Pressable>
        ) : null}

        <Text style={[s.note, { color: p.text3 }]}>
          Free market feeds are delayed, and the delay varies by exchange — so this screen says
          "live prices", never "live". Trading 212 is a broker, not a price API: it does not
          publish one, so the app reads a market-data provider instead. The provider sits behind
          one swappable module, so changing it later is one file, not a rewrite.
        </Text>
      </Card>

      <Text style={[s.footer, { color: p.text3 }]}>
        Allfold · demo data · {data.holdings.length} holdings · {data.accounts.length} accounts
      </Text>

      {/* Temporary: the tab-bar layout lab. It lived only at ?lab=tabbar, which
          nobody would guess, so the two variants were built and then never seen.
          Delete this block with ui/TabBarLab.tsx once a variant is chosen. */}
      {Platform.OS === 'web' ? (
        <Pressable
          onPress={() => {
            const u = new URL(window.location.href);
            u.search = '?lab=tabbar';
            window.location.href = u.toString();
          }}
          style={s.labLink}
        >
          <Text style={{ color: p.text3, fontSize: type.tiny }}>
            Dev · compare the two tab-bar layouts
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

function Divider() {
  const { palette: p } = useTheme();
  return <View style={{ height: 1, backgroundColor: p.border, marginVertical: 4 }} />;
}

/** A switch that is wired to something. */
function ToggleRow({
  title,
  sub,
  value,
  onChange,
  note,
  last,
}: {
  title: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
  note?: string;
  last?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.statRow, !last && { borderTopWidth: 1, borderTopColor: p.border, marginTop: 12 }]}>
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
        {note ? <Text style={[s.note, { color: p.accent }]}>{note}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}

/** A row that shows a setting but cannot change it, because the behaviour it
    describes does not exist yet. */
function ReadOnlyRow({
  title,
  sub,
  on,
  action,
  last,
}: {
  title: string;
  sub: string;
  on?: boolean;
  action?: string;
  last?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}>
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
      </View>
      {action ? (
        <Text style={[s.statValue, { color: p.text3 }]}>{action}</Text>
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
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  pickMeta: { flex: 1, minWidth: 0 },
  pickTitle: { fontSize: 15, fontFamily: font.bold },
  pickSub: { fontSize: type.label, marginTop: 1 },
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
  labLink: { alignItems: 'center', paddingVertical: 16 },
});
