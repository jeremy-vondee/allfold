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
import { useT } from '../ui/useT';
import { languageName, themeModeKey, type Key, type Lang } from '../logic/i18n';
import { Avatar, Card, Row, SectionHead } from '../ui/components';
import { Button, ListPicker, Notice, Sheet, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useSecureStore } from '../state/Security';
import { ReadOnlyRow, ToggleRow, settingsRowStyles as row } from '../ui/settingsRows';
import { useNav } from '../state/nav';
import { currencyInfo } from '../data/currencies';
import { applyUpdate, checkForUpdate, runningUpdateDetail } from '../ui/updates';
import { Text } from '../ui/Text';
import { saveTextFile } from '../ui/download';
import { clearDiagnostics, diagnosticEntries, diagnosticText } from '../logic/diagnostics';
import { UNLOCK_METHODS, type UnlockMethod } from '../logic/unlock';
import { AUTO_LOCK_CHOICES, type AutoLockChoice } from '../logic/autoLock';
import { DELAY_NOTE } from '../logic/quotes';
import { APP_VERSION } from '../data/build';


/** The auto-lock choices, in the words the app uses for them. */
const LOCK_LABEL: Record<AutoLockChoice, Key> = {
  Off: 'security.lock.off',
  Immediately: 'security.lock.immediately',
  '30 sec': 'security.lock.30sec',
  '1 min': 'security.lock.1min',
  '5 min': 'security.lock.5min',
  '15 min': 'security.lock.15min',
};

/** The unlock methods, in the words the app uses for them. */
const UNLOCK_LABEL: Record<UnlockMethod, Key> = {
  either: 'security.unlockEither',
  biometric: 'security.unlockBiometric',
  pin: 'security.unlockPin',
};

export function SettingsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p, name, resolved } = useTheme();
  const t = useT();
  // Whether this platform has a keystore at all decides whether a lock can mean
  // anything here, so the note under the picker reads it.
  const encrypted = useSecureStore().hasDeviceKey();
  const { data } = app;

  const primaryInfo = currencyInfo(app.primaryCurrency);

  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const checkNow = async () => {
    setUpdateBusy(true);
    setUpdateNote(null);
    const result = await checkForUpdate();
    if (result === 'downloaded') {
      setUpdateNote(t('update.applied'));
      await applyUpdate();
      return;
    }
    setUpdateNote(
      result === 'none'
        ? t('update.current')
        : Platform.OS === 'web'
          ? t('update.web')
          : t('update.unsupported'),
    );
    setUpdateBusy(false);
  };

  /* What is actually running: the update's id and the day it was published, or
     the bundle baked into the build. This is the answer to "I published it and I
     cannot see it" — a published update is offered only to a phone on the same
     app version, and nothing on screen used to say which bundle was running. */
  const running = runningUpdateDetail();
  const runningLine = running === null
    ? t('update.web')
    : running.embedded
      ? t('update.embedded')
      : `${(running.id ?? '').slice(0, 8)}${running.created ? ` · ${running.created.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`;

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <SectionHead
        title={t('settings.currencies')}
        action={t('settings.addCurrency')}
        onAction={() => nav.push({ name: 'currency', id: '__add__' })}
      />
      <Card>
        {/* One row, not a chip per currency: exactly one currency is the primary,
            and a row of chips makes it look like several can be. Tapping opens
            the picker. */}
        <Text style={[s.title, { color: p.text }]}>{t('settings.primaryCurrency')}</Text>
        <Pressable
          onPress={() => nav.push({ name: 'currency', id: '__primary__' })}
          accessibilityRole="button"
          accessibilityLabel={t('st.primaryCurrency', { cur: app.primaryCurrency })}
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
        title={t('settings.categories')}
        action={t('common.manage')}
        onAction={() => nav.push({ name: 'categories', id: '' })}
      />
      <Card>
        <Row
          last
          onPress={() => nav.push({ name: 'categories', id: '' })}
          avatar={<Avatar label="🏷️" />}
          title={t('settings.categoriesRow')}
          subtitle={t('st.categoriesLine', { n: data.categories.filter((c) => !c.parentId && !c.deleted).length, t: data.categories.filter((c) => c.parentId && !c.deleted).length })}
          right={<Text style={[s.statValue, { color: p.text3 }]}>›</Text>}
        />
      </Card>

      <SectionHead title={t('settings.privacy')} />
      <Card>
        <ToggleRow
          title={t('settings.flipTitle')}
          sub={t('settings.flipSub')}
          value={app.settings.flipHide}
          onChange={(v) => app.setSetting('flipHide', v)}
          last
        />
      </Card>

      {/* Settings is an index. Each of these opens a page of its own, so the
          controls — a switch, a passphrase, a wipe — are one tap away instead of
          stacked under the thing that explains them. */}
      <SectionHead title={t('settings.preferences')} />
      <Card>
        <ReadOnlyRow
          title={t('settings.theme')}
          sub={
            name === 'system'
              ? t('settings.themeSystem', { mode: t(themeModeKey(resolved)) })
              : t('settings.themeAlways', { mode: t(themeModeKey(name)) })
          }
          icon="sun"
          onPress={() => nav.push({ name: 'theme', id: '' })}
        />
        <ReadOnlyRow
          title={t('settings.notifications')}
          sub={t('settings.notificationsSub')}
          icon="bell"
          onPress={() => nav.push({ name: 'notifications', id: '' })}
        />
        <ReadOnlyRow
          title={t('settings.language')}
          sub={languageName(app.settings.language, app.settings.language as Lang)}
          icon="globe"
          onPress={() => nav.push({ name: 'languages', id: '' })}
        />
        <ReadOnlyRow
          title={t('settings.shorten')}
          sub={t('settings.shortenSub')}
          icon="hash"
          onPress={() => nav.push({ name: 'shortNumbers', id: '' })}
          last
        />
      </Card>

      {/* Security is not a preference like the theme or the language: it
          describes how the data is stored, and there is nothing to choose. It
          gets its own section so it reads as a fact about the app rather than
          as one more switch. */}
      <SectionHead title={t('settings.security')} />
      <Card>
        <Text style={[row.title, { color: p.text }]}>{t('security.autoLock')}</Text>
        <Text style={[row.sub, { color: p.text2 }]}>{t('security.autoLockSub')}</Text>
        <ListPicker
          options={AUTO_LOCK_CHOICES.map((v) => ({ value: v, label: t(LOCK_LABEL[v]) }))}
          value={app.settings.autoLock}
          onChange={(v) => app.setSetting('autoLock', v)}
          placeholder={t('security.autoLock')}
          searchPlaceholder={t('security.autoLock')}
          accessibilityLabel={t('security.autoLock')}
        />
        <Text style={[row.note, { color: p.text3 }]}>
          {encrypted
            ? app.settings.autoLock === 'Off'
              ? t('security.autoLockIdle')
              : t('security.autoLockOn')
            : t('security.autoLockOff')}
        </Text>
        {/* The prompt is the phone's, so the only thing to choose is whether its
            PIN may stand in. Two options, not three: Allfold has no passcode of
            its own to offer, and a row implying otherwise would be a lie. */}
        <View style={[s.rule, { backgroundColor: p.border }]} />
        <Text style={[row.title, { color: p.text }]}>{t('security.unlock')}</Text>
        <Text style={[row.sub, { color: p.text2 }]}>{t('security.unlockSub')}</Text>
        <ListPicker
          options={UNLOCK_METHODS.map((v) => ({ value: v, label: t(UNLOCK_LABEL[v]) }))}
          value={app.settings.unlock}
          onChange={(v) => {
            // A method pointing at a PIN that does not exist would be a switch
            // that does nothing, so choosing it opens the screen that makes one;
            // that screen saves the choice itself once the PIN is written.
            if (v === 'pin' && !app.pinSet) {
              nav.push({ name: 'pin', id: '' });
              return;
            }
            app.setSetting('unlock', v);
          }}
          placeholder={t('security.unlock')}
          searchPlaceholder={t('security.unlock')}
          accessibilityLabel={t('security.unlock')}
        />
        {app.pinSet ? (
          <View style={s.pinRow}>
            <ReadOnlyRow
              title={t('pin.change')}
              sub={t('pin.changeSub')}
              action={t('pin.changeAction')}
              onPress={() => nav.push({ name: 'pin', id: '' })}
              last
            />
          </View>
        ) : null}
      </Card>

      <SectionHead title={t('settings.accountSection')} />
      <Card>
        <ReadOnlyRow
          title={t('settings.account')}
          sub={t('settings.accountSub')}
          icon="user"
          onPress={() => nav.push({ name: 'accountBackup', id: '' })}
          last
        />
      </Card>

      <SectionHead title={t('settings.diagnostics')} />
      <DiagnosticsCard />


      <SectionHead title={t('settings.rates')} />
      <Card>
        <View style={s.statRow}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>{t('settings.referenceRate')}</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              {t('settings.referenceRateSub')}
            </Text>
          </View>
          <Text style={[s.statValue, { color: app.ratesAreStale ? p.warn : p.text }]}>
            {app.ratesAge}
          </Text>
        </View>
        <Button label={t('settings.refreshRates')} variant="ghost" onPress={app.refreshRates} />
      </Card>

      <SectionHead title={t('settings.conversion')} />
      <Card>
        <Text style={[s.title, { color: p.text }]}>{t('settings.fxFee')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {t('settings.fxFeeSub')}
        </Text>
        <View style={s.statRow}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>{t('settings.fxRate')}</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              {app.settings.fxFeeRate > 0
                ? t('settings.fxRateYours')
                : t('settings.fxRateUnset')}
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

      <SectionHead title={t('settings.livePrices')} />
      <Card>
        <Text style={[s.title, { color: p.text }]}>{t('settings.livePricesTitle')}</Text>
        <Text style={[s.sub, { color: p.text2, marginTop: 4 }]}>
          {t('settings.livePricesSub')}
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>{t('st.pricesFrom')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {t('st.pricesFromBody')}
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>{t('st.pricesWhere')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {t('st.pricesWhereBody')}
        </Text>

        <Text style={[s.title, { color: p.text, marginTop: 14 }]}>{t('st.apiKey')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {t('st.apiKeyBody')}
        </Text>
        <TextField
          value={app.settings.quoteKey}
          onChangeText={(v) => app.setSetting('quoteKey', v)}
          placeholder={t('st.pasteKey')}
          autoCapitalize="none"
        />

        <View style={[s.statRow, { marginTop: 12 }]}>
          <View style={s.statMeta}>
            <Text style={[s.title, { color: p.text }]}>{t('st.status')}</Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              {app.quotesError
                ? app.quotesError
                : !app.quotesEnabled
                  ? t('st.noFeed')
                  : app.loadingQuotes
                    ? t('st.fetching')
                    : app.quotesAreStale
                      ? t('st.lastFetched', { age: app.quotesAge })
                      : t('st.upToDate', { age: app.quotesAge })}
            </Text>
          </View>
          <Text style={[s.statValue, { color: app.quotesError ? p.neg : app.quotesAreStale ? p.warn : p.pos }]}>
            {app.quotesEnabled ? app.quotesSource : '—'}
          </Text>
        </View>

        {app.quotesEnabled ? (
          <Button label={t('st.refreshPrices')} variant="ghost" onPress={app.refreshQuotes} />
        ) : null}

        <Text style={[s.note, { color: p.text3 }]}>
          {DELAY_NOTE} {t('st.delayBody')}
        </Text>
      </Card>

      <SectionHead title={t('update.section')} />
      <Card>
        <ReadOnlyRow
          title={t('update.version')}
          sub={t('update.versionSub')}
          action={APP_VERSION}
        />
        {/* A JS change can reach an installed copy without a new install. The
            default policy applies one on the *next* launch, which is invisible —
            so the app can be asked to look now and restart into it. */}
        {/* The title says what a tap does — the row is a button, and a chevron
            under "Running build" would not say that. The sub-line carries what is
            actually running. */}
        <ReadOnlyRow
          title={t('update.check')}
          sub={updateNote ?? `${t('update.running')}: ${runningLine}`}
          onPress={updateBusy ? undefined : checkNow}
          last
        />
      </Card>

      <Text style={[s.footer, { color: p.text3 }]}>
        {app.seeded
          ? t('st.footerSample', { h: data.holdings.length, a: data.accounts.length })
          : t('st.footer', { h: data.holdings.length, a: data.accounts.length })}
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
  const t = useT();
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
          <Text style={[s.title, { color: p.text }]}>{t('st.problemLog')}</Text>
          <Text style={[s.sub, { color: p.text2 }]}>
            {count === 0
              ? t('st.nothingRecordedYet')
              : t(count === 1 ? 'st.entriesOne' : 'st.entriesMany', { n: count })}
          </Text>
        </View>
      </View>
      {saved ? <Notice tone="good" message={t('st.savedDownloads')} /> : null}
      {needsWeb ? <Notice message={t('st.needsWeb')} /> : null}
      {cleared ? <Notice tone="good" message={t('st.logCleared')} /> : null}
      <View style={s.confirmRow}>
        <View style={{ flex: 1 }}>
          <Button label={t('st.showLog')} variant="ghost" onPress={() => setShowing(true)} disabled={count === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('st.saveLog')} variant="ghost" onPress={save} disabled={count === 0} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('st.clearLog')} variant="ghost" onPress={clear} disabled={count === 0} />
        </View>
      </View>
      {/* The log on the phone, where there is no downloads folder to save into:
          a failing feed is diagnosed by reading it, not by exporting it. */}
      {showing ? (
        <Sheet
          title={t('st.problemLog')}
          subtitle={t('st.problemLogSub')}
          onClose={() => setShowing(false)}
        >
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            <Text selectable style={{ color: p.text2, fontSize: 12, lineHeight: 18 }}>
              {diagnosticText() || t('st.nothingRecorded')}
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
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 18 },
  pinRow: { marginTop: 10 },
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
