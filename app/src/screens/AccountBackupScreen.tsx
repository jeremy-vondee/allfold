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
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { font, type } from '../ui/theme';

export function AccountBackupScreen() {
  const app = useApp();
  const nav = useNav();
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
    <SettingsPage>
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

      <SectionHead title="BACKUP" />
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
            <View style={s.row}>
              <Button
                label={busy ? 'Working…' : 'Back up now'}
                onPress={() => run(() => app.backUpNow(passphrase), 'Backed up to your Drive.')}
                disabled={busy}
              />
            </View>
            <View style={s.row}>
              <Button
                label="Restore from Drive"
                variant="dangerOutline"
                onPress={() => run(() => app.restoreFromDrive(passphrase), 'Restored from your Drive.')}
                disabled={busy}
              />
            </View>
            <View style={s.row}>
              <Button label="Sign out" variant="ghost" onPress={app.signOut} />
            </View>
          </>
        )}

        {message ? <Notice message={message.text} tone={message.ok ? 'good' : 'bad'} /> : null}
        <ReadOnlyRow title="Devices" sub="Sync arrives with accounts" action="Not built" last />
      </Card>

      <SectionHead title="DATA" />
      <Card>
        <ReadOnlyRow
          title="Import from another app"
          sub="Wallet by BudgetBakers, Money Manager, CSV, QIF, OFX, Excel, JSON"
          onPress={() => nav.push({ name: 'import', id: '' })}
        />
        <ReadOnlyRow
          title="Export & backup"
          sub="Save everything to a file, or restore one"
          onPress={() => nav.push({ name: 'backup', id: '' })}
        />
        <ReadOnlyRow title="Sync" sub="Automatic · end-to-end encrypted" action="Not built" last />
      </Card>

      <SectionHead title="START OVER" />
      <Card>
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
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 14, fontFamily: font.bold },
  sub: { fontSize: type.label, marginTop: 2, marginBottom: 8 },
  para: { fontSize: type.label, lineHeight: 19, marginTop: 8, marginBottom: 10 },
  row: { marginTop: 8 },
});
