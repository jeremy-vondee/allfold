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


import { font, metric, type, type ThemeName } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { analyticsAvailable, captureException, flushAnalytics } from '../ui/analytics';
import { languageName, themeModeKey, type Key, type Lang } from '../logic/i18n';
import { Avatar, Card, Row, SectionHead } from '../ui/components';
import { Button, Choice, Notice, Sheet, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { readPinRecord } from '../logic/pin';
import { AccordionRow, ReadOnlyRow, ToggleRow, settingsRowStyles as row } from '../ui/settingsRows';
import { useNav } from '../state/nav';
import { useSecureStore } from '../state/Security';
import type { CurrencyCode } from '../types';
import { currencyInfo } from '../data/currencies';
import { applyUpdate, checkForUpdate, lastLaunchCheck, runningUpdateDetail, updatesInfo } from '../ui/updates';
import { Text } from '../ui/Text';
import type { IconName } from '../ui/Icon';
import { saveTextFile } from '../ui/download';
import { clearDiagnostics, diagnosticEntries, diagnosticText } from '../logic/diagnostics';

import { AUTO_LOCK_CHOICES, type AutoLockChoice } from '../logic/autoLock';
import { DELAY_NOTE } from '../logic/quotes';
import { APP_VERSION } from '../data/build';
import { CHANGELOG } from '../data/changelog';


/** The auto-lock choices, in the words the app uses for them. */
const LOCK_LABEL: Record<AutoLockChoice, Key> = {
  Off: 'security.lock.off',
  Immediately: 'security.lock.immediately',
  '30 sec': 'security.lock.30sec',
  '1 min': 'security.lock.1min',
  '5 min': 'security.lock.5min',
  '15 min': 'security.lock.15min',
};

const THEMES: ThemeName[] = ['light', 'dark', 'system'];

/** One glyph per theme, so the three choices read without a word each. */
const THEME_ICON: Record<ThemeName, IconName> = { light: 'sun', dark: 'moon', system: 'device' };

export function SettingsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p, name, resolved, setTheme } = useTheme();
  const [openAccordion, setOpenAccordion] = useState<'theme' | 'shorten' | null>(null);
  const t = useT();
  const { data } = app;

  const primaryInfo = currencyInfo(app.primaryCurrency);
  const secondary = app.activeCurrencies.filter((c) => c !== app.primaryCurrency);
  const [confirming, setConfirming] = useState<CurrencyCode | null>(null);

  const [updateBusy, setUpdateBusy] = useState(false);
  /** What the test row says after it is tapped: sent, or why not. */
  const [tested, setTested] = useState<'sent' | 'off' | null>(null);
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
  const store = useSecureStore();
  const info = updatesInfo();
  const asked = lastLaunchCheck(store.store);
  /* The two numbers that decide whether a published update is offered at all:
     the channel this copy was built for, and the runtime it reports. An update
     published at a different runtime is never even considered, however many
     times the app asks — so the row says which copy this is. */
  const buildLine = [info?.channel ? `channel ${info.channel}` : null, info?.runtime ? `runtime ${info.runtime}` : null]
    .filter(Boolean)
    .join(' · ');
  const askedLine = asked
    ? `${asked.outcome === 'downloaded'
      ? t('update.applied')
      : asked.outcome === 'none'
        ? t('update.current')
        : t('update.unsupported')} ${new Date(asked.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    : '';
  const running = runningUpdateDetail();
  const runningLine = running === null
    ? info && !info.enabled
      ? t('update.unsupported')
      : t('update.web')
    : running.embedded
      ? t('update.embedded')
      : `${(running.id ?? '').slice(0, 8)}${running.created ? ` · ${running.created.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`;
  /* What the app knows before it is asked anything: the channel and runtime this
     copy was built for, and what the last launch check heard. That answers "is it
     even looking?" without a laptop. */
  const checkSub = updateNote ?? ([buildLine, askedLine].filter(Boolean).join(' · ') || `${t('update.running')}: ${runningLine}`);

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <SectionHead title={t('settings.preferences')} />
      <Card>
        {/* Theme and Shorten figures are a tap's worth of choice, so they open
            in place instead of pushing a page to hold three chips or one
            switch. Notifications and Language are real pages and stay rows. */}
        <AccordionRow
          title={t('settings.theme')}
          icon="sun"
          sub={
            name === 'system'
              ? t('settings.themeSystem', { mode: t(themeModeKey(resolved)) })
              : t('settings.themeAlways', { mode: t(themeModeKey(name)) })
          }
          open={openAccordion === 'theme'}
          onToggle={() => setOpenAccordion(openAccordion === 'theme' ? null : 'theme')}
        >
          <Choice
            options={THEMES.map((id) => ({
              value: id,
              label: t(themeModeKey(id)),
              icon: THEME_ICON[id],
            }))}
            value={name}
            onChange={(v) => setTheme(v)}
          />
        </AccordionRow>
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
        <AccordionRow
          title={t('settings.shorten')}
          icon="hash"
          sub={t('settings.shortenSub')}
          open={openAccordion === 'shorten'}
          onToggle={() => setOpenAccordion(openAccordion === 'shorten' ? null : 'shorten')}
          last
        >
          <Choice
            options={[
              { value: 'off', label: t('common.off') },
              { value: 'on', label: t('common.on') },
            ]}
            value={app.settings.shortNumbers ? 'on' : 'off'}
            onChange={(v) => app.setSetting('shortNumbers', v === 'on')}
          />
        </AccordionRow>
      </Card>

      {/* Security is not a preference like the theme or the language: it
          describes how the data is stored, and there is nothing to choose. It
          gets its own section so it reads as a fact about the app rather than
          as one more switch. */}
      <SectionHead title={t('settings.privacy')} />
      {/* No dividers between these switches: they are three states of one
          decision, and the owner read a line between them as a section break
          that was not there. */}
      <Card>
        <ToggleRow
          title={t('settings.flipTitle')}
          sub={t('settings.flipSub')}
          value={app.settings.flipHide}
          onChange={(v) => app.setSetting('flipHide', v)}
          last
        />
        {/* Drawn only on a build that carries a project key: a switch with
            nothing to send to is a switch that does nothing. */}
        {analyticsAvailable() && (
          <>
            <ToggleRow
              title={t('settings.analyticsTitle')}
              sub={t('settings.analyticsSub')}
              value={app.settings.analytics}
              onChange={(v) => app.setAnalyticsConsent(v)}
              last
            />
            <ToggleRow
              title={t('settings.crashTitle')}
              sub={t('settings.crashSub')}
              value={app.settings.crashReports}
              onChange={(v) => app.setCrashConsent(v)}
              last
            />
            <Row
              title={t('settings.testReport')}
              subtitle={
                tested === 'sent'
                  ? t('settings.testReportSent')
                  : tested === 'off'
                    ? t('settings.testReportOff')
                    : t('settings.testReportSub')
              }
              right={<Text style={[s.statValue, { color: p.text3 }]}>›</Text>}
              onPress={() => {
                if (!app.settings.crashReports) {
                  setTested('off');
                  return;
                }
                captureException(new Error('allfold test crash report'), 'test');
                flushAnalytics();
                setTested('sent');
              }}
              last
            />
          </>
        )}
      </Card>

      <SectionHead
        title={t('settings.currencies')}
        action={t('settings.addCurrency')}
        onAction={() => nav.push({ name: 'currency', id: '__add__' })}
      />
      <Card>
        {/* One row for the primary, then a hairline, then the rest as secondary
            ledgers — each removable. A chip per currency made it look as though
            several could be primary, and the outlined box read as a selected
            choice rather than a label. */}
        <Text style={[s.title, { color: p.text }]}>{t('settings.primaryCurrency')}</Text>
        <Pressable
          onPress={() => nav.push({ name: 'currency', id: '__primary__' })}
          accessibilityRole="button"
          accessibilityLabel={t('st.primaryCurrency', { cur: app.primaryCurrency })}
          style={[s.pickRow, { backgroundColor: p.surface2 }]}
        >
          <Text style={{ fontSize: 20 }}>{primaryInfo?.flag ?? '🏳️'}</Text>
          <View style={s.pickMeta}>
            <Text style={[s.pickTitle, { color: p.text }]}>{app.primaryCurrency}</Text>
            <Text style={[s.pickSub, { color: p.text2 }]} numberOfLines={1}>
              {primaryInfo?.name ?? app.primaryCurrency}
            </Text>
          </View>
          <Text style={{ color: p.text3, fontSize: type.heading }}>›</Text>
        </Pressable>

        {secondary.length ? (
          <>
            <View style={[s.rule, { backgroundColor: p.border }]} />
            <Text style={[s.title, { color: p.text }]}>{t('settings.secondaryCurrencies')}</Text>
            {secondary.map((c) => {
              const info = currencyInfo(c);
              // A currency holding money is deleted, not hidden, so the ✕ asks
              // first — and the ask is a red button, because it is the one
              // action on this page that destroys records.
              if (confirming === c) {
                return (
                  <View key={c} style={s.confirmBlock}>
                    <Text style={[s.confirmAsk, { color: p.text }]}>
                      {t('settings.deleteCurrencyAsk', { cur: c })}
                    </Text>
                    <View style={s.confirmBtns}>
                      <View style={{ flex: 1 }}>
                        <Button label={t('common.no')} variant="ghost" onPress={() => setConfirming(null)} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          label={t('settings.deleteCurrencyYes')}
                          variant="danger"
                          onPress={() => {
                            const result = app.deleteCurrency(c);
                            setConfirming(null);
                            if (!result.ok) app.showToast(result.error);
                          }}
                        />
                      </View>
                    </View>
                  </View>
                );
              }
              return (
                <View key={c} style={s.secRow}>
                  <Text style={{ fontSize: 20 }}>{info?.flag ?? '🏳️'}</Text>
                  <View style={s.pickMeta}>
                    <Text style={[s.pickTitle, { color: p.text }]}>{c}</Text>
                    <Text style={[s.pickSub, { color: p.text2 }]} numberOfLines={1}>
                      {info?.name ?? c}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      // Nothing filed in it: no confirm, nothing to lose.
                      if (data.accounts.some((a) => a.currency === c)) setConfirming(c);
                      else app.removeCurrency(c);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.removeCurrency', { cur: c })}
                    hitSlop={10}
                    style={s.removeX}
                  >
                    <Text style={{ color: p.text3, fontSize: type.heading }}>✕</Text>
                  </Pressable>
                </View>
              );
            })}
          </>
        ) : null}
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

      <SectionHead title={t('settings.security')} />
      <Card>
        {/* A choice of six, not a field: a dropdown box with a search box behind
            it read as a form input in a page of switches. */}
        <Text style={[row.title, { color: p.text }]}>{t('security.autoLock')}</Text>
        <View style={s.lockChoices}>
          <Choice
            options={AUTO_LOCK_CHOICES.map((v) => ({ value: v, label: t(LOCK_LABEL[v]) }))}
            value={app.settings.autoLock}
            onChange={(v) => app.setSetting('autoLock', v)}
          />
        </View>
        {/* Two doors, one switch. The PIN is the app's own; biometrics is the
            phone's, and covers a fingerprint and a face alike — one toggle,
            because they are one thing to the person using them. Turning
            biometrics off with no PIN would leave nothing to open the app with,
            so the switch asks for the PIN first. */}
        <View style={[s.rule, { backgroundColor: p.border }]} />
        <ReadOnlyRow
          title={t('security.pin')}
          sub={
            app.pinSet
              ? t('security.pinLen', { n: readPinRecord(app.settings.pin)?.length ?? 0 })
              : t('security.pinSub')
          }
          action={app.pinSet ? t('pin.changeAction') : t('pin.setAction')}
          onPress={() => nav.push({ name: 'pin', id: '' })}
        />
        <ToggleRow
          title={t('security.biometrics')}
          sub={t('security.biometricsSub')}
          value={app.settings.unlock !== 'pin'}
          onChange={(on) => {
            app.setSetting('unlock', on ? 'biometric' : 'pin');
            // With no PIN there is nothing left to open the app with, so it
            // simply does not lock — which is a choice, not an error. Say it,
            // because a switch that quietly stops the lock would look broken.
            if (on) app.showToast(t('security.lockOn'));
            else if (!app.pinSet) app.showToast(t('security.noLock'));
          }}
          last
        />
      </Card>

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
        <Text style={[s.sub, { color: p.text2, marginTop: 16 }]}>
          {t('settings.livePricesSub')}
        </Text>

        <View style={[s.statRow, { marginTop: 16 }]}>
          <Text style={[s.title, { color: p.text }]}>{t('st.pricesFrom')}</Text>
          <Text style={[s.statValue, { color: p.text }]}>Yahoo</Text>
        </View>

        <Text style={[s.title, { color: p.text, marginTop: 16 }]}>{t('st.pricesWhere')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {t('st.pricesWhereBody')}
        </Text>

        <View style={[s.statRow, { marginTop: 16 }]}>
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

      <SectionHead title={t('settings.diagnostics')} />
      <DiagnosticsCard />


      <SectionHead title={t('update.section')} />
      <Card>
        <ReadOnlyRow
          title={t('update.version')}
          sub={t('update.versionSub')}
          action={APP_VERSION}
        />
        {/* What has landed, above the button that asks for it. A phone on an old
            bundle cannot see a newer one, so the shortest honest answer to "is
            this the new build?" is to list what the new build changed. */}
        <View style={s.changeLog}>
          {CHANGELOG[0]?.lines.map((line) => (
            <Text key={line} style={[s.changeLine, { color: p.text2 }]}>
              · {line}
            </Text>
          ))}
        </View>
        {/* A JS change can reach an installed copy without a new install. The
            default policy applies one on the *next* launch, which is invisible —
            so the app can be asked to look now and restart into it. */}
        {/* The title says what a tap does — the row is a button, and a chevron
            under "Running build" would not say that. The sub-line carries what is
            actually running. */}
        <ReadOnlyRow
          title={t('update.check')}
          sub={checkSub}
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
            <Text selectable style={{ color: p.text2, fontSize: type.tiny, lineHeight: 18 }}>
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
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 16 },
  para: { fontSize: type.label, lineHeight: 19, marginTop: 8, marginBottom: 16 },
  accountRow: { marginTop: 8 },
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 160 },
  title: { fontSize: type.small, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginTop: 16,
  },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16 },
  lockChoices: { marginTop: 16 },
  confirmBlock: { gap: 16, paddingVertical: 16 },
  confirmAsk: { fontSize: type.label, fontFamily: font.bold },
  confirmBtns: { flexDirection: 'row', gap: 16 },
  removeX: { paddingHorizontal: 16, paddingVertical: 16 },
  pickMeta: { flex: 1, minWidth: 0 },
  pickTitle: { fontSize: type.body, fontFamily: font.bold },
  pickSub: { fontSize: type.label, marginTop: 1 },
  dangerRow: {
    gap: 16,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginTop: 16,
  },
  confirmRow: { gap: 8 },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 16,
  },
  statMeta: { flex: 1, minWidth: 0 },
  statValue: { fontSize: type.small, fontFamily: font.bold },
  fxInput: { width: 96 },
  note: { fontSize: type.tiny, marginTop: 16 },
  changeLog: { paddingBottom: 16, paddingLeft: 2 },
  changeLine: { fontSize: type.tiny, lineHeight: 17 },
  footer: { fontSize: type.tiny, textAlign: 'center', marginTop: 16, lineHeight: 16 },
});
