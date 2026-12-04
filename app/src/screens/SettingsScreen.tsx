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
   - Short numbers and flip-to-hide are real, and persisted. */

import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useEffect, useState } from 'react';


import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Divider, Row, SectionHead } from '../ui/components';
import { Button, ListPicker, Notice, Sheet, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useSecureStore, useSecurity } from '../state/Security';
import { WIPE_AFTER_ATTEMPTS } from '../logic/attempts';
import { useNav } from '../state/nav';
import { currencyInfo } from '../data/currencies';
import { applyUpdate, checkForUpdate, runningUpdate } from '../ui/updates';
import { watchReading } from '../ui/flip';
import { type ThemeName } from '../ui/theme';
import { Text } from '../ui/Text';
import { saveTextFile } from '../ui/download';
import { clearDiagnostics, diagnosticEntries, diagnosticText } from '../logic/diagnostics';
import { DELAY_NOTE } from '../logic/quotes';
import { APP_VERSION } from '../data/build';
import { LEAD_TIMES, type LeadTime } from '../logic/notify';

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

const AUTO_LOCK = ['Immediately', '30 sec', '1 min', '5 min', '15 min', 'Never'];

export function SettingsScreen() {
  const app = useApp();
  const security = useSecurity();
  const secure = useSecureStore();
  const securityEnabled = security.enabled;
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
        />
        {app.settings.flipHide && !app.flipSensorMissing ? <MotionReadout /> : null}
        <ToggleRow
          title="Hide figures now"
          sub="Or tap the eye in the top bar"
          value={app.hidden}
          onChange={() => app.toggleHidden()}
          last
        />
      </Card>

      <SectionHead title="NOTIFICATIONS" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>What to be told about</Text>
        <Text style={[s.sub, { color: p.text2, marginTop: 4 }]}>
          {!app.canNotify
            ? 'This build cannot show system notifications, so notices appear only inside the app.'
            : Platform.OS === 'web'
              ? 'Notices appear while Allfold is open. There is no server to wake the app in the background, so a notice is raised the next time you open it.'
              : 'A reminder with a date — a payment, a maturity, an ex-dividend day — is scheduled with the phone, so it arrives even when Allfold is closed. A budget turning amber can only be noticed while the app is open.'}
        </Text>

        <ToggleRow
          title="Budget alerts"
          sub="When a budget turns amber near its limit, and again when it goes red"
          value={app.settings.notifyBudget}
          onChange={(v) => {
            app.setSetting('notifyBudget', v);
            if (v) void app.askNotifyPermission();
          }}
        />
        <ToggleRow
          title="Upcoming payments"
          sub="A reminder before a planned payment falls due"
          value={app.settings.notifyPlanned}
          onChange={(v) => {
            app.setSetting('notifyPlanned', v);
            if (v) void app.askNotifyPermission();
          }}
        />
        <ToggleRow
          title="Savings goals"
          sub="When a month goes by without a top-up, and when a goal's date arrives"
          value={app.settings.notifyGoals}
          onChange={(v) => {
            app.setSetting('notifyGoals', v);
            if (v) void app.askNotifyPermission();
          }}
        />

        {app.settings.notifyPlanned ? (
          <>
            <Text style={[s.title, { color: p.text, marginTop: 14 }]}>How early</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              How long before a payment is due the reminder arrives.
            </Text>
            <ListPicker
              options={LEAD_TIMES.map((v) => ({ value: v, label: v }))}
              value={app.settings.notifyLead}
              onChange={(v) => app.setSetting('notifyLead', v as LeadTime)}
              placeholder="Pick a time"
              searchPlaceholder="Search"
              accessibilityLabel="Reminder lead time"
            />
          </>
        ) : null}

        {/* Permission is the one thing the app cannot grant itself. On the web
            it is the browser's per-site switch; on a phone it is Android's own —
            and once Android has been told "no", the app may not ask again, so the
            only way back is the system screen. Saying "blocked" with no way out
            is what this row exists to avoid. */}
        {app.canNotify && app.notifyPermission !== 'granted' ? (
          <>
            <Notice
              tone={app.notifyPermission === 'denied' ? 'bad' : 'good'}
              message={
                app.notifyPermission === 'denied'
                  ? Platform.OS === 'web'
                    ? 'Notifications are blocked for this site. Allow them in your browser’s settings, then reload.'
                    : 'Notifications are blocked for Allfold. Turn them on in Settings › Apps › Allfold › Notifications.'
                  : 'Allow notifications to have these arrive as system notices.'
              }
            />
            <Button
              variant="ghost"
              label={app.notifyPermission === 'denied' ? 'Open notification settings' : 'Allow notifications'}
              onPress={() => {
                if (app.notifyPermission === 'denied') {
                  if (Platform.OS === 'web') return;
                  // Android's app-info screen, then come back: the store re-reads
                  // the permission on returning to the foreground.
                  void Linking.openSettings();
                  return;
                }
                void app.askNotifyPermission();
              }}
              style={{ marginTop: 10 }}
            />
          </>
        ) : null}
      </Card>

      <SectionHead title="SECURITY" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Auto-lock</Text>
        <Text style={[s.sub, { color: p.text2 }]}>Lock after a period of inactivity</Text>
        <ListPicker
          options={AUTO_LOCK.map((v) => ({ value: v, label: v }))}
          value={app.settings.autoLock}
          onChange={(v) => app.setSetting('autoLock', v)}
          placeholder="Pick a time"
          searchPlaceholder="Search"
          accessibilityLabel="Auto-lock"
        />
        <Text style={[s.note, { color: p.text3 }]}>
          {securityEnabled
            ? 'The app locks after this period, and whenever you leave it.'
            : 'Saved for when a passphrase is set. A device key encrypts the ledger but cannot ask you for anything, so there is nothing to lock.'}
        </Text>

        <Divider />
        {/* Encryption and the passphrase are two different promises, and saying
            "off" beside a ledger that *is* sealed with a keystore key would be
            the same kind of lie as calling a daily rate "live". The passphrase
            is what makes the app ask for something; the device key is what keeps
            the file shut. */}
        <ReadOnlyRow
          title="Encrypted at rest"
          sub={
            secure.hasDeviceKey()
              ? 'On — your ledger is sealed with a key in this device’s keystore'
              : 'Not on the web — a browser has no keystore, so the ledger sits in its storage'
          }
          action={secure.hasDeviceKey() ? 'On' : 'No'}
        />
        <ReadOnlyRow
          title="Passphrase"
          sub={
            securityEnabled
              ? 'On — the app asks for it every time it opens'
              : 'Off — the app opens without asking. A passphrase adds that'
          }
          action={securityEnabled ? 'Change' : 'Set up'}
          onPress={() => nav.push({ name: 'security', id: '' })}
        />
        {/* These describe behaviour that does not exist yet. They are shown as
            unavailable, not as switches that flip and do nothing — a control
            that lies about what it does is the thing this section is fixing. */}
        <ReadOnlyRow title="Unlock with biometrics" sub="Face ID / fingerprint, PIN fallback" action="Not built" />
        {/* Only meaningful with a passphrase set: with nothing sealed there is
            no ledger to erase, so the switch would do nothing. Shown disabled
            rather than hidden, so the setting is discoverable. */}
        {securityEnabled ? (
          <ToggleRow
            title={`Wipe after ${WIPE_AFTER_ATTEMPTS} failed attempts`}
            sub="Erase the ledger after that many wrong passphrases in a row. Off by default, and it cannot be undone."
            value={security.wipeEnabled}
            onChange={(v) => security.setWipeEnabled(v)}
            note={security.wipeEnabled ? `On. ${WIPE_AFTER_ATTEMPTS} wrong guesses in a row erases everything.` : undefined}
            last
          />
        ) : (
          <ReadOnlyRow
            title={`Wipe after ${WIPE_AFTER_ATTEMPTS} failed attempts`}
            sub="Set a passphrase first — with nothing encrypted there is nothing to erase."
            action="Off"
            last
          />
        )}
      </Card>

      <SectionHead title="DATA" />
      <Card>
        <ReadOnlyRow
          title="Import from another app"
          sub="Wallet by BudgetBakers, Money Manager, CSV, QIF, OFX, Excel, JSON"
          action="Open"
          onPress={() => nav.push({ name: 'import', id: '' })}
        />
        <ReadOnlyRow
          title="Export & backup"
          sub="Save everything to a file, or restore one"
          action="Open"
          onPress={() => nav.push({ name: 'backup', id: '' })}
        />
        <ReadOnlyRow title="Sync" sub="Automatic · end-to-end encrypted" action="Not built" />
        {/* Two ways to start over, side by side so the difference is plain:
            Clear all data leaves you an empty app, Reset to demo data puts the
            sample back. Both are destructive and neither is undoable, so each
            asks first — a confirm row, not a nested modal (see DeleteButton). */}
        <DangerRow
          title="Clear all data"
          sub="Removes every wallet, account, holding and entry, leaving an empty app with just your primary currency. This cannot be undone."
          confirmLabel="Yes, clear everything"
          done="All data cleared"
          onConfirm={app.startEmpty}
        />
        <DangerRow
          title="Reset to demo data"
          sub="Replaces everything on this device with the sample dataset. Your entries are lost, and there is no undo."
          confirmLabel="Yes, replace with the sample"
          done="Sample data restored"
          onConfirm={app.resetData}
        />
      </Card>

      <SectionHead title="DIAGNOSTICS" />
      <DiagnosticsCard />

      <SectionHead title="ACCOUNT & BACKUP" />
      <AccountCard />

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

/** What the motion sensor is reading right now, under the flip switch.

    A sensor feature that does nothing looks exactly like a rule that is wrong,
    and only the device can say which it is: this line says whether readings are
    arriving at all and which way up the phone is. Its state lives here, not in
    `AppState`, so a tick every quarter second re-renders one line and not the
    whole app. */
function MotionReadout() {
  const { palette: p } = useTheme();
  const [z, setZ] = useState<number | null>(null);
  useEffect(() => watchReading(setZ), []);
  const text =
    z === null
      ? 'Sensor: waiting for a reading. If this never changes, this phone is not reporting motion.'
      : z <= -0.7
        ? `Sensor: face down (${z.toFixed(2)} g) — figures hidden.`
        : z >= 0.7
          ? `Sensor: face up (${z.toFixed(2)} g).`
          : `Sensor: on its edge (${z.toFixed(2)} g).`;
  return <Text style={[s.note, { color: p.text3 }]}>{text}</Text>;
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

/** A percent field for the FX fee, kept in local text so a half-typed value
    ("0.") does not get reformatted under the cursor. It commits a fraction on
    every valid keystroke and ignores the rest. */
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
function ReadOnlyRow({
  title,
  sub,
  action,
  last,
  onPress,
}: {
  title: string;
  sub: string;
  action?: string;
  last?: boolean;
  /** When set, the row is tappable and pushes to that screen. Used for the rows
      that open a page of their own rather than only reporting a state. */
  onPress?: () => void;
}) {
  const { palette: p } = useTheme();
  const body = (
    <>
      <View style={s.statMeta}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
      </View>
      <Text style={[s.statValue, { color: onPress ? p.accent : p.text3 }]}>{action ?? 'Not built'}</Text>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={[s.statRow, !last && { borderBottomColor: p.border, borderBottomWidth: 1 }]}>
      {body}
    </View>
  );
}

/** A destructive action that asks first. Pressing the row swaps in a confirm
    row — the same shape `DeleteButton` uses, so a nested modal is avoided and a
    mistaken tap costs one more tap rather than every entry on the device. */
function DangerRow({
  title,
  sub,
  confirmLabel,
  done,
  onConfirm,
}: {
  title: string;
  sub: string;
  confirmLabel: string;
  /** Said in a toast once it has worked. An empty ledger and a sample dataset
      both leave a screen that looks much the same as before, so the action
      needs a word of confirmation of its own. */
  done: string;
  onConfirm: () => boolean;
}) {
  const { palette: p } = useTheme();
  const { showToast } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  if (confirming) {
    return (
      <View style={[s.dangerRow, { backgroundColor: p.surface2, borderColor: p.border }]}>
        <Text style={[s.pickSub, { color: p.text2 }]}>
          {title} — this cannot be undone.
        </Text>
        {failed ? (
          <Text style={[s.pickSub, { color: p.neg, marginTop: 8 }]}>
            Could not do that. Storage is full or locked.
          </Text>
        ) : null}
        {/* Stacked, not side by side. These confirmations carry a full sentence
            ("Yes, clear everything"), and half a card's width is not enough for
            it: the label overflowed its button and ran past the border. One
            button per line is the shape that cannot run out of room. */}
        <View style={s.confirmRow}>
          <Button
            label={confirmLabel}
            variant="danger"
            onPress={() => {
              setConfirming(false);
              const ok = onConfirm();
              setFailed(!ok);
              if (ok) showToast(done);
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirming(false)} />
        </View>
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => {
        setFailed(false);
        setConfirming(true);
      }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[s.pickRow, { backgroundColor: p.surface2, borderColor: p.border, marginTop: 12 }]}
    >
      <View style={s.pickMeta}>
        <Text style={[s.pickTitle, { color: p.neg }]}>{title}</Text>
        <Text style={[s.pickSub, { color: p.text2 }]} numberOfLines={3}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
}

/* Google sign-in, and the one job it has: a backup in the user's own Drive.

   Sign-in is deliberately not asked for at setup. It is offered here, and on
   Wallets once there is something to lose, because "back up your ledger" means
   nothing to someone with an empty one.

   The build may carry no OAuth client id, and then this says so rather than
   opening a blank browser: a row that admits it is not configured is honest, and
   a button that silently does nothing is the thing to avoid. */
function AccountCard() {
  const app = useApp();
  const { palette: p } = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [passphrase, setPassphrase] = useState('');

  const run = async (op: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    setMessage(null);
    const result = await op();
    setBusy(false);
    setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.error ?? 'That did not work.' });
  };

  const backedUp = app.backedUpAt
    ? new Date(app.backedUpAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'Never';

  return (
    <Card>
      <ReadOnlyRow
        title="Signed in"
        sub={app.signedIn ? app.accountEmail : 'No account — everything stays on this device'}
        action="—"
      />
      <ReadOnlyRow
        title="Drive backup"
        sub={app.signedIn ? `Last backed up — ${backedUp}` : 'Sign in to keep a copy in your own Drive'}
        action="—"
        last={!app.signedIn}
      />

      {!app.signedIn ? (
        <>
          <Text style={[s.para, { color: p.text2 }]}>
            Signing in gives Allfold one hidden folder in your Google Drive, and
            nothing else. The backup is the same file Export writes; with a
            passphrase it is sealed before it leaves the device.
          </Text>
          <Button
            label={busy ? 'Signing in…' : 'Sign in with Google'}
            onPress={() => run(app.signIn, 'Signed in.')}
            disabled={busy}
          />
        </>
      ) : (
        <>
          <Text style={[s.para, { color: p.text2 }]}>
            A passphrase seals the backup before it is uploaded, so Google holds
            ciphertext it cannot read. Leave it blank for a plain file.
          </Text>
          <TextField
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder="Backup passphrase (optional)"
            autoCapitalize="none"
            secureTextEntry
          />
          <View style={s.accountRow}>
            <Button
              label={busy ? 'Working…' : 'Back up now'}
              onPress={() => run(() => app.backUpNow(passphrase), 'Backed up to your Drive.')}
              disabled={busy}
            />
          </View>
          <View style={s.accountRow}>
            <Button
              label="Restore from Drive"
              variant="dangerOutline"
              onPress={() => run(() => app.restoreFromDrive(passphrase), 'Restored from your Drive.')}
              disabled={busy}
            />
          </View>
          <View style={s.accountRow}>
            <Button label="Sign out" variant="ghost" onPress={app.signOut} />
          </View>
        </>
      )}

      {message ? (
        <Notice message={message.text} tone={message.ok ? 'good' : 'bad'} />
      ) : null}
      <ReadOnlyRow title="Devices" sub="Sync arrives with accounts" action="Not built" last />
    </Card>
  );
}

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
