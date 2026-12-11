/* Allfold — the account, and the one job it has: a backup in the user's own
   Drive.

   Sign-in is deliberately not asked for at setup. It is offered here, and on
   Wallets once there is something to lose, because "back up your ledger" means
   nothing to someone with an empty one.

   The build may carry no OAuth client id, and then this says so rather than
   opening a blank browser: a row that admits it is not configured is honest, and
   a button that silently does nothing is the thing to avoid. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, SectionHead } from '../ui/components';
import { Button, Choice, Notice, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { DangerRow, ReadOnlyRow, SettingsPage, ToggleRow } from '../ui/settingsRows';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { MIN_PASSPHRASE_LENGTH } from '../logic/vault';
import { useT } from '../ui/useT';
import { font, type } from '../ui/theme';
import { BACKUP_FREQUENCIES, type BackupFrequency } from '../logic/autoBackup';
import type { Key } from '../logic/i18n';

const FREQ_LABEL: Record<BackupFrequency, Key> = {
  never: 'account.freqNever',
  daily: 'account.freqDaily',
  weekly: 'account.freqWeekly',
};

export function AccountBackupScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [passphrase, setPassphrase] = useState(app.backupPassphrase);
  const [encrypt, setEncrypt] = useState(app.backupPassphrase !== '');
  /* On means sealed, so a blank or short passphrase cannot save: `''` would
     write a plain file while the switch reads "Encrypt backups". */
  const passTooShort = encrypt && passphrase.length < MIN_PASSPHRASE_LENGTH;
  const [syncPass, setSyncPass] = useState('');

  /* A success is a receipt, not a state: it says what just happened and has
     nothing left to act on, so it goes to the toast and clears itself. A
     failure stays on screen, because the user has to read it and do something. */
  const run = async (op: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    setMessage(null);
    const result = await op();
    setBusy(false);
    if (result.ok) app.showToast(done);
    else setMessage({ text: result.error ?? t('bk.notWorked') });
  };

  /* Sync has no button: it is automatic, so enabling it and submitting the
     passphrase are the two moments it can start. */
  const runSync = () => void app.syncNow(syncPass).then((r) => {
    if (r.ok) app.showToast(t('account.syncDone'));
  });

  const backedUp = app.backedUpAt
    ? new Date(app.backedUpAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : t('account.never');

  return (
    <SettingsPage>
      <SectionHead title={t('account.backup')} />
      <Card>
        <ReadOnlyRow
          title={t('account.signedIn')}
          sub={app.signedIn ? app.accountEmail : t('account.noAccount')}
          action="—"
        />
        <ReadOnlyRow
          title={t('account.drive')}
          sub={app.signedIn ? t('account.lastBackedUp', { when: backedUp }) : t('account.signInToBackUp')}
          action="—"
          last={!app.signedIn}
        />

        {!app.signedIn ? (
          <>
            <Text style={[s.para, { color: p.text2 }]}>
              {t('account.signInPara')}
            </Text>
            <Button
              label={busy ? t('account.signingIn') : t('account.signIn')}
              onPress={() => run(app.signIn, t('bk.signedIn'))}
              disabled={busy}
            />
          </>
        ) : (
          <>
            <ToggleRow
              title={t('account.encrypt')}
              value={encrypt}
              onChange={(v) => {
                setEncrypt(v);
                if (!v) {
                  setPassphrase('');
                  app.setBackupPassphrase('');
                }
              }}
            />
            {encrypt ? (
              <>
                <Text style={[s.para, { color: p.text2 }]}>
                  {t('account.sealPara')}
                </Text>
                <TextField
                  value={passphrase}
                  onChangeText={setPassphrase}
                  placeholder={t('account.passphrasePlaceholder')}
                  autoCapitalize="none"
                  secureTextEntry
                />
              </>
            ) : null}
            <View style={s.row}>
              <Button
                label={busy ? t('account.working') : t('account.backUpNow')}
                onPress={() => run(() => app.backUpNow(encrypt ? passphrase : ''), t('bk.backedUp'))}
                disabled={busy || passTooShort}
                hint={passTooShort ? t('account.passShort', { n: MIN_PASSPHRASE_LENGTH }) : undefined}
              />
            </View>
            <View style={s.row}>
              <Button
                label={t('account.restore')}
                variant="dangerOutline"
                onPress={() => run(() => app.restoreFromDrive(passphrase), t('bk.restored'))}
                disabled={busy}
              />
            </View>
            <View style={s.row}>
              <Button label={t('account.signOut')} variant="ghost" onPress={app.signOut} />
            </View>
          </>
        )}

        {/* The frequency is a setting, not a switch, because "on" needs a
              period: a backup with no interval is either never or every save. */}
          <View style={[s.auto, { borderTopColor: p.border }]}>
            <Text style={[s.autoTitle, { color: p.text }]}>{t('account.autoBackup')}</Text>
            <Text style={[s.autoSub, { color: p.text2 }]}>{t('account.autoBackupSub')}</Text>
            <Choice<BackupFrequency>
              options={BACKUP_FREQUENCIES.map((f) => ({
                value: f,
                label: t(FREQ_LABEL[f]),
              }))}
              value={app.backupFrequency}
              onChange={app.setBackupFrequency}
            />
        </View>
        {message ? <Notice message={message.text} /> : null}
      </Card>

      <SectionHead title={t('account.data')} />
      <Card>
        <ReadOnlyRow
          title={t('account.import')}
          sub={t('account.importSub')}
          onPress={() => nav.push({ name: 'import', id: '' })}
        />
        <ReadOnlyRow
          title={t('account.export')}
          sub={t('account.exportSub')}
          onPress={() => nav.push({ name: 'backup', id: '' })}
        />
        <ReadOnlyRow
          title={t('account.sync')}
          sub={app.syncState.enabled ? t('account.syncOn') : t('account.syncOff')}
          action="—"
          last={!app.syncAvailable}
        />
        {app.syncAvailable ? (
          <>
            <Choice<'off' | 'on'>
              options={[
                { value: 'off', label: t('account.freqNever') },
                { value: 'on', label: t('account.syncAuto') },
              ]}
              value={app.syncState.enabled ? 'on' : 'off'}
              onChange={(v) => {
                app.setSyncEnabled(v === 'on');
                if (v === 'on') runSync();
              }}
            />
            <Text style={[s.para, { color: p.text2, marginTop: 10 }]}>{t('account.syncPara')}</Text>
            <TextField
              value={syncPass}
              onChangeText={setSyncPass}
              placeholder={t('account.syncPass')}
              autoCapitalize="none"
              secureTextEntry
              onSubmit={runSync}
            />
            {app.syncError ? <Notice message={app.syncError} /> : null}
          </>
        ) : (
          <Text style={[s.para, { color: p.text2 }]}>{t('account.syncNoServer')}</Text>
        )}
      </Card>

      <SectionHead title={t('account.startOver')} />
      <Card>
        <DangerRow
          title={t('account.clear')}
          sub={t('account.clearSub')}
          confirmLabel={t('account.clearConfirm')}
          done={t('account.cleared')}
          onConfirm={app.startEmpty}
        />
        <DangerRow
          title={t('account.reset')}
          sub={t('account.resetSub')}
          confirmLabel={t('account.resetConfirm')}
          done={t('account.restored')}
          onConfirm={app.resetData}
        />
      </Card>
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  auto: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 18, paddingTop: 16 },
  autoTitle: { fontSize: type.body, fontFamily: font.bold },
  autoSub: { fontSize: type.label, marginTop: 4, marginBottom: 12 },
  para: { fontSize: type.label, lineHeight: 19, marginTop: 8, marginBottom: 10 },
  row: { marginTop: 8 },
});
