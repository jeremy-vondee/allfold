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
import { Button, Notice, TextField } from '../ui/forms';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { DangerRow, ReadOnlyRow, SettingsPage } from '../ui/settingsRows';
import { checkForUpdate, runningBuild } from '../logic/updatesRuntime';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { type } from '../ui/theme';

export function AccountBackupScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [checking, setChecking] = useState(false);
  const [updateNote, setUpdateNote] = useState<string | null>(null);

  const run = async (op: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    setMessage(null);
    const result = await op();
    setBusy(false);
    setMessage(result.ok ? { ok: true, text: done } : { ok: false, text: result.error ?? 'That did not work.' });
  };

  // What is actually running. A build that cannot take updates, or a browser,
  // says so — this row exists so "I published it and I cannot see it" is answered
  // on the phone rather than guessed at: an update published for one app version
  // is invisible to a phone on another.
  const build = runningBuild();
  const buildLine = build === null
    ? t('update.web')
    : build.embedded
      ? t('update.embedded')
      : `${(build.id ?? '').slice(0, 8)}${build.created ? ` · ${build.created.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`;

  const runCheck = async () => {
    setChecking(true);
    setUpdateNote(null);
    const result = await checkForUpdate();
    setChecking(false);
    setUpdateNote(
      result === 'applied'
        ? t('update.applied')
        : result === 'current'
          ? t('update.current')
          : result === 'unsupported'
            ? t('update.unsupported')
            : t('update.failed'),
    );
  };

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
              onPress={() => run(app.signIn, 'Signed in.')}
              disabled={busy}
            />
          </>
        ) : (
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
            <View style={s.row}>
              <Button
                label={busy ? t('account.working') : t('account.backUpNow')}
                onPress={() => run(() => app.backUpNow(passphrase), 'Backed up to your Drive.')}
                disabled={busy}
              />
            </View>
            <View style={s.row}>
              <Button
                label={t('account.restore')}
                variant="dangerOutline"
                onPress={() => run(() => app.restoreFromDrive(passphrase), 'Restored from your Drive.')}
                disabled={busy}
              />
            </View>
            <View style={s.row}>
              <Button label={t('account.signOut')} variant="ghost" onPress={app.signOut} />
            </View>
          </>
        )}

        {message ? <Notice message={message.text} tone={message.ok ? 'good' : 'bad'} /> : null}
        <ReadOnlyRow
          title={t('account.devices')}
          sub={t('account.devicesSub')}
          action={t('common.notBuilt')}
          last
        />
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
          sub={t('account.syncSub')}
          action={t('common.notBuilt')}
          last
        />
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

      <SectionHead title={t('update.section')} />
      <Card>
        <ReadOnlyRow
          title={t('update.running')}
          sub={buildLine}
          action="—"
          last={build === null}
        />
        {build === null ? null : (
          <View style={s.row}>
            <Button label={t('update.check')} onPress={runCheck} disabled={checking} />
          </View>
        )}
        {updateNote ? (
          <View style={s.row}>
            <Notice message={updateNote} tone={updateNote === t('update.failed') ? 'bad' : 'good'} />
          </View>
        ) : null}
      </Card>
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  para: { fontSize: type.label, lineHeight: 19, marginTop: 8, marginBottom: 10 },
  row: { marginTop: 8 },
});
