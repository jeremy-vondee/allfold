/* Allfold — Settings.

   Ported from the prototype's screenSettings. The sections match it, in its
   order: Appearance, Currencies, Privacy, Notifications, Security, Data, Account.

   Three things are deliberately not the same as the prototype:

   - Primary currency is a single value, shown as one row. The prototype offers a
     dropdown; the app used to offer a row of chips where several could look
     selected at once, which reads as "pick any number" when exactly one is
     meant. A currency is either the primary or it is not.
   - The switches that do nothing yet say so, in place, rather than looking like
     working toggles. A toggle that silently does nothing is worse than a label
     that admits it is not built.
   - Short numbers is real, and persisted. */

import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useState } from 'react';


import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Row, SectionHead } from '../ui/components';
import { Button, Notice, Sheet, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { ReadOnlyRow, ToggleRow } from '../ui/settingsRows';
import { useNav } from '../state/nav';
import { currencyInfo } from '../data/currencies';
import { applyUpdate, checkForUpdate, runningUpdate } from '../ui/updates';
import { type ThemeName } from '../ui/theme';
import { Text } from '../ui/Text';
import { saveTextFile } from '../ui/download';
import { clearDiagnostics, diagnosticEntries, diagnosticText } from '../logic/diagnostics';
import { DELAY_NOTE } from '../logic/quotes';
import { APP_VERSION } from '../data/build';

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export function SettingsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p, name, setTheme, resolved } = useTheme();
  const { data } = app;

  const primaryInfo = currencyInfo(app.primaryCurrency);

  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const checkNow = async () => {
    setUpdateBusy(true);
    setUpdateNote(null);
    const result = await checkForUpdate();
    if (result === 'downloaded') {
      setUpdateNote('Update downloaded — restarting…');
      await applyUpdate();
      return;
    }
    setUpdateNote(
      result === 'none'
        ? 'You are on the newest version.'
        : Platform.OS === 'web'
          ? 'The web build reloads from the server — nothing to fetch.'
          : 'This build cannot check for updates. Reinstall the file you were sent.',
    );
    setUpdateBusy(false);
  };

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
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
      </Card>

      <SectionHead
        title="CATEGORIES"
        action="Manage"
        onAction={() => nav.push({ name: 'categories', id: '' })}
      />
      <Card>
        <Row
          last
          onPress={() => nav.push({ name: 'categories', id: '' })}
          avatar={<Avatar label="🏷️" />}
          title="Categories & subcategories"
          subtitle={`${data.categories.filter((c) => !c.parentId && !c.deleted).length} categories · ${data.categories.filter((c) => c.parentId && !c.deleted).length} subcategor${data.categories.filter((c) => c.parentId && !c.deleted).length === 1 ? 'y' : 'ies'}`}
          right={<Text style={[s.statValue, { color: p.text3 }]}>›</Text>}
        />
      </Card>

      <SectionHead title="PRIVACY" />
      <Card>
        <ToggleRow
          title="Flip to hide figures"
          sub="Face the phone down and every amount blurs. Works on a phone; a desktop browser has no motion sensor."
          value={app.settings.flipHide}
          onChange={(v) => app.setSetting('flipHide', v)}
          note={
            app.settings.flipHide
              ? app.flipSensorMissing
                ? 'This device reports no motion sensor, so a flip cannot be detected. Use the eye in the top bar.'
                : 'On. Each flip hides or shows your figures — flip again to bring them back.'
              : undefined
          }
          last
        />
      </Card>

      {/* Settings is an index. Each of these opens a page of its own, so the
          controls — a switch, a passphrase, a wipe — are one tap away instead of
          stacked under the thing that explains them. */}
      <SectionHead title="PREFERENCES" />
      <Card>
        <ReadOnlyRow
          title="Notifications"
          sub="Configure notifications you want to receive"
          action="Open"
          onPress={() => nav.push({ name: 'notifications', id: '' })}
        />
        <ReadOnlyRow
          title="Security"
          sub="Auto-lock, passphrase and the wipe"
          action="Open"
          onPress={() => nav.push({ name: 'securitySettings', id: '' })}
        />
        <ReadOnlyRow
          title="Data"
          sub="Import, export, backup and starting over"
          action="Open"
          onPress={() => nav.push({ name: 'data', id: '' })}
        />
        <ReadOnlyRow
          title="Account & backup"
          sub="Sign in, and keep a copy in your own Drive"
          action="Open"
          onPress={() => nav.push({ name: 'accountBackup', id: '' })}
          last
        />
      </Card>

      <SectionHead title="DIAGNOSTICS" />
      <DiagnosticsCard />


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
        <Button label="Refresh rates" variant="ghost" onPress={app.refreshRates} />
      </Card>

      <SectionHead title="CURRENCY CONVERSION" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Default FX fee</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          What your provider charges to convert currency, as a percentage of the converted
          amount. It pre-fills the fee on a cross-currency trade, where you can still change
          it for that trade alone.
        </Text>
        <View style={s.statRow}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>Rate</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              {app.settings.fxFeeRate > 0
                ? 'Your own rate'
                : 'Not set yet — enter the rate your provider charges'}
            </Text>
          </View>
          <View style={s.fxInput}>
            <FxFeeField
              value={app.settings.fxFeeRate}
              onChange={(rate) => app.setSetting('fxFeeRate', rate)}
            />
          </View>
        </View>
      </Card>

      <SectionHead title="YOUR DETAILS" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Your name</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Written at the top of an invoice you save as a PDF to send on. Optional — leave it
          blank and the invoice still carries everything the person who owes you needs.
        </Text>
        <TextField
          value={app.settings.issuerName}
          onChangeText={(v) => app.setSetting('issuerName', v)}
          placeholder="e.g. Your name or business"
        />
      </Card>

      <SectionHead title="LIVE PRICES" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Market prices are always on</Text>
        <Text style={[s.sub, { color: p.text2, marginTop: 4 }]}>
          Allfold tracks the stocks, ETFs and crypto you hold. There is nothing to switch
          on — it needs a price feed, and it sends your symbols to one.
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>Prices from</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Yahoo first, and anything it cannot price — a ticker it does not know, or the proxy
          being down — is asked of Twelve Data instead. There is nothing to choose: a feed that
          is switched to one that cannot answer is a portfolio with no prices.
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>Where the prices come from</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Yahoo, through Allfold's own proxy — built in, nothing to set up. It covers
          NASDAQ, the LSE and XETR, and it is the exchange's own last trade.
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>Twelve Data API key (backup)</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          A free key from twelvedata.com, used for anything Yahoo cannot price and for the
          dividend calendar. Stored on this device only and sent only to Twelve Data — the
          app has no server, so it cannot hide one for you.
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
                : !app.quotesEnabled
                  ? 'No feed yet — prices are the ones you entered'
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
          <Button label="Refresh prices" variant="ghost" onPress={app.refreshQuotes} />
        ) : null}

        <Text style={[s.note, { color: p.text3 }]}>
          {DELAY_NOTE} The delay varies by exchange, which is why this screen says "live
          prices", never "live". Yahoo is tried first and Twelve Data fills in whatever it
          cannot price; both sit behind one swappable module.
        </Text>
      </Card>

      <SectionHead title="THIS BUILD" />
      <Card>
        <ReadOnlyRow
          title="Version"
          sub="If this is not the number you were told to look for, this is an older copy — reopen the link, or reinstall the file."
          action={APP_VERSION}
        />
        {/* A JS change can reach an installed copy without a new install. The
            default policy applies one on the *next* launch, which is invisible —
            so the app can be asked to look now and restart into it. */}
        <ReadOnlyRow
          title="Check for updates"
          sub={updateNote ?? `Running ${runningUpdate()}.`}
          action={updateBusy ? 'Checking…' : 'Check'}
          onPress={updateBusy ? undefined : checkNow}
          last
        />
      </Card>

      <Text style={[s.footer, { color: p.text3 }]}>
        {app.seeded
          ? `Allfold · sample data · ${data.holdings.length} holdings · ${data.accounts.length} accounts`
          : `Allfold · ${data.holdings.length} holdings · ${data.accounts.length} accounts`}
      </Text>
    </ScrollView>
  );
}


/** A switch that is wired to something. */
function FxFeeField({ value, onChange }: { value: number; onChange: (rate: number) => void }) {
  const [text, setText] = useState(String(value * 100));
  const onText = (v: string) => {
    setText(v);
    const n = Number.parseFloat(v.replace(/[^0-9.]/g, ''));
    if (Number.isFinite(n) && n >= 0) onChange(n / 100);
  };
  return (
    <TextField
      value={text}
      onChangeText={onText}
      keyboardType="decimal-pad"
      placeholder="0"
    />
  );
}

/** The technical log, for when a message on screen is not enough.

    A short message is the right thing to *show*, but it cannot carry the detail
    that explains a failure — an HTTP status, the symbol with no price, the part
    of a workbook that was too large. That detail is recorded in
    `logic/diagnostics.ts` and read here, so the screen stays readable and nothing
    is lost. It holds no money and no personal detail, which is what makes it
    safe to save and send on. */
function DiagnosticsCard() {
  const { palette: p } = useTheme();
  const [count, setCount] = useState(() => diagnosticEntries().length);
  const [saved, setSaved] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [needsWeb, setNeedsWeb] = useState(false);
  const [showing, setShowing] = useState(false);

  const save = () => {
    setSaved(false);
    setNeedsWeb(false);
    const ok = saveTextFile('allfold-diagnostics.txt', diagnosticText(), 'text/plain');
    if (ok) setSaved(true);
    else setNeedsWeb(true);
  };

  const clear = () => {
    clearDiagnostics();
    setCount(0);
    setSaved(false);
    setCleared(true);
  };

  return (
    <Card>
      <View style={s.statRow}>
        <View style={s.statMeta}>
          <Text style={[s.title, { color: p.text }]}>Problem log</Text>
          <Text style={[s.sub, { color: p.text2 }]}>
            {count === 0
              ? 'Nothing recorded. Technical detail appears here when something fails.'
              : `${count} ${count === 1 ? 'entry' : 'entries'}. No amounts or personal detail.`}
          </Text>
        </View>
      </View>
      {saved ? <Notice tone="good" message="Saved to your downloads." /> : null}
      {needsWeb ? <Notice message="Saving a file needs the web build." /> : null}
      {cleared ? <Notice tone="good" message="Log cleared." /> : null}
      <View style={s.confirmRow}>
        <View style={{ flex: 1 }}>
          <Button label="Show log" variant="ghost" onPress={() => setShowing(true)} disabled={count === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Save log" variant="ghost" onPress={save} disabled={count === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Clear log" variant="ghost" onPress={clear} disabled={count === 0} />
        </View>
      </View>
      {/* The log on the phone, where there is no downloads folder to save into:
          a failing feed is diagnosed by reading it, not by exporting it. */}
      {showing ? (
        <Sheet
          title="Problem log"
          subtitle="Technical detail only — no amounts, no personal detail."
          onClose={() => setShowing(false)}
        >
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            <Text selectable style={{ color: p.text2, fontSize: 12, lineHeight: 18 }}>
              {diagnosticText() || 'Nothing recorded.'}
            </Text>
          </ScrollView>
        </Sheet>
      ) : null}
    </Card>
  );
}

/** A row that shows a setting but cannot change it, because the behaviour it
    describes does not exist yet. */
/* Google sign-in, and the one job it has: a backup in the user's own Drive.

   Sign-in is deliberately not asked for at setup. It is offered here, and on
   Wallets once there is something to lose, because "back up your ledger" means
   nothing to someone with an empty one.

   The build may carry no OAuth client id, and then this says so rather than
   opening a blank browser: a row that admits it is not configured is honest, and
   a button that silently does nothing is the thing to avoid. */
const s = StyleSheet.create({
  para: { fontSize: type.label, lineHeight: 19, marginTop: 8, marginBottom: 10 },
  accountRow: { marginTop: 8 },
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 96 },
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
    paddingVertical: 12,
    marginTop: 12,
  },
  pickMeta: { flex: 1, minWidth: 0 },
  pickTitle: { fontSize: 15, fontFamily: font.bold },
  pickSub: { fontSize: type.label, marginTop: 1 },
  dangerRow: {
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 12,
  },
  confirmRow: { gap: 8 },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
  },
  statMeta: { flex: 1, minWidth: 0 },
  statValue: { fontSize: 14, fontFamily: font.bold },
  fxInput: { width: 96 },
  note: { fontSize: type.tiny, marginTop: 10 },
  footer: { fontSize: type.tiny, textAlign: 'center', marginTop: 18, lineHeight: 16 },
});
