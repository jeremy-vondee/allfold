/* Allfold — export and restore a backup.

   The page behind Settings' "Export & backup" row, and the mirror of the import
   screen. Two jobs, one page, because they are the two ends of the same file:
   write everything out to a file the user keeps, and read one back to replace
   what is on this device.

   Export is one tap — the app already holds the whole dataset, so there is
   nothing to choose. Restore is the careful half: it *replaces* everything, so
   it reads the file, shows what is in it, and asks before overwriting. Nothing is
   written until the last tap.

   The only web-only piece is handing a file over and reading one back; the
   payload is built and validated by `logic/backup.ts`, which is tested without a
   browser.

   A backup may be **encrypted** with a passphrase. It is optional, because a
   plain file is what every existing backup already is and making encryption
   mandatory would strand them — but it is the recommended choice, and the screen
   says so. An encrypted file is safe to email or drop in cloud storage; a plain
   one is exactly as private as the device it is saved to. */

import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, SectionHead } from '../ui/components';
import { Button, Field, Notice, TextField } from '../ui/forms';
import { saveFile, saveTextFile } from '../ui/download';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import {
  BACKUP_FORMAT, BACKUP_FORMAT_ENCRYPTED, backupCounts, backupFilename, buildBackup,
  buildEncryptedBackup, inspectBackup, readBackup, readEncryptedBackup,
  type BackupCounts,
} from '../logic/backup';
import { MIN_PASSPHRASE_LENGTH } from '../logic/vault';
import { backupSample } from '../logic/samples';
import { logDiagnostic, technicalDetail } from '../logic/diagnostics';
import type { LoadedData } from '../logic/store';

/** Read one file as text. A backup is JSON, so bytes are decoded as UTF-8. */
function pickFile(onText: (name: string, text: string) => void): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onText(file.name, String(reader.result ?? ''));
    reader.readAsText(file);
  };
  input.click();
}

const COUNT_ROWS: { key: keyof BackupCounts; label: string }[] = [
  { key: 'wallets', label: 'Wallets' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'holdings', label: 'Holdings' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'transfers', label: 'Transfers' },
  { key: 'trades', label: 'Trades' },
  { key: 'budgets', label: 'Budgets' },
  { key: 'planned', label: 'Planned payments' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'goals', label: 'Goals' },
];

/** What a dataset holds, so the user can see the file is not empty before saving
    it and see what a restore will put back before it replaces anything. */
function Counts({ counts }: { counts: BackupCounts }) {
  const { palette: p } = useTheme();
  return (
    <View>
      {COUNT_ROWS.map((row) => (
        <View key={row.key} style={[s.countRow, { borderBottomColor: p.border }]}>
          <Text style={[s.countLabel, { color: p.text2 }]}>{row.label}</Text>
          <Text style={[s.countValue, { color: p.text }]}>{counts[row.key]}</Text>
        </View>
      ))}
    </View>
  );
}

export function BackupScreen() {
  const app = useApp();
  const { palette: p } = useTheme();

  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ name: string; data: LoadedData; savedAt: string } | null>(null);
  const [restored, setRestored] = useState(false);

  // The passphrase the user is saving with. Empty means a plain file, which is
  // the default so an existing habit keeps working.
  const [savePass, setSavePass] = useState('');
  // A chosen file that turned out to be encrypted waits here for its passphrase,
  // rather than prompting before the user knows what they picked.
  const [locked, setLocked] = useState<{ name: string; text: string; savedAt: string } | null>(null);
  const [openPass, setOpenPass] = useState('');
  // Deriving a key takes ~2s, so both directions show that something is happening
  // rather than appearing to ignore the tap.
  const [working, setWorking] = useState(false);

  const counts = backupCounts(app.data);

  const save = async () => {
    setError(null);
    setRestored(false);
    setSaved(false);
    const pass = savePass;
    if (pass && pass.length < MIN_PASSPHRASE_LENGTH) {
      setError(`A passphrase needs at least ${MIN_PASSPHRASE_LENGTH} characters.`);
      return;
    }
    setWorking(true);
    try {
      const text = pass
        ? await buildEncryptedBackup(app.data, pass)
        : buildBackup(app.data);
      const name = pass
        ? backupFilename().replace(/\.json$/, '.allfold')
        : backupFilename();
      if (saveTextFile(name, text)) {
        setSaved(true);
        setSavePass('');
      } else {
        setError('Saving a file needs the web build — file access arrives with the native build.');
      }
    } catch (err) {
      logDiagnostic('backup', technicalDetail(err));
      setError(err instanceof Error ? err.message : 'The backup could not be written.');
    } finally {
      setWorking(false);
    }
  };

  const choose = () => {
    setError(null);
    setSaved(false);
    setRestored(false);
    setPicked(null);
    setLocked(null);
    setOpenPass('');
    if (Platform.OS !== 'web') {
      setError('Reading a file needs the web build — file access arrives with the native build.');
      return;
    }
    pickFile((name, text) => {
      // Only the envelope is read here, so an encrypted file is recognised before
      // asking for a passphrase, and a file that is not a backup is refused
      // without a pointless 2-second derivation first.
      const type = inspectBackup(text);
      if (type.type === 'invalid') {
        setError(type.error);
        return;
      }
      if (type.type === 'encrypted') {
        setLocked({ name, text, savedAt: type.savedAt });
        return;
      }
      const result = readBackup(text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPicked({ name, data: result.data, savedAt: result.savedAt });
    });
  };

  const openLocked = async () => {
    if (!locked) return;
    setError(null);
    setWorking(true);
    try {
      const result = await readEncryptedBackup(locked.text, openPass);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPicked({ name: locked.name, data: result.data, savedAt: result.savedAt });
      setLocked(null);
      setOpenPass('');
    } finally {
      setWorking(false);
    }
  };

  const restore = () => {
    if (!picked) return;
    // A refused write means nothing changed, so the screen must not say it did.
    if (!app.restoreData(picked.data)) {
      setError('Could not restore. Storage is full or locked.');
      return;
    }
    setRestored(true);
    setPicked(null);
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={[s.lede, { color: p.text2 }]}>
        A backup is a file holding everything in Allfold — every wallet, account, transaction,
        holding and budget. Keep it somewhere safe: it is the only copy that survives losing this
        device.
      </Text>

      <SectionHead title="SAVE A BACKUP" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Everything on this device</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Written as a single file you choose where to keep. Nothing is sent anywhere.
        </Text>
        <View style={{ marginTop: 12 }}>
          <Counts counts={counts} />
        </View>

        <View style={{ marginTop: 16 }}>
          <Field label="Passphrase (recommended)">
            <TextField
              value={savePass}
              onChangeText={setSavePass}
              placeholder="Leave blank for an unencrypted file"
              autoCapitalize="none"
              secureTextEntry
            />
          </Field>
          <Text style={[s.sub, { color: p.text2 }]}>
            With a passphrase the file is encrypted, so it is safe to email or keep in cloud
            storage. Without one, anyone who opens it reads your figures.
          </Text>
        </View>

        <View style={{ marginTop: 16 }}>
          <Button
            label={working ? 'Encrypting…' : savePass ? 'Save an encrypted backup' : 'Save a backup file'}
            onPress={save}
            disabled={working}
          />
        </View>
        {saved ? (
          <Text style={[s.note, { color: p.pos }]}>
            Saved. Keep the file somewhere you can find it.
          </Text>
        ) : null}
        {savePass ? (
          <Text style={[s.note, { color: p.text2 }]}>
            There is no way to recover an encrypted backup if you forget the passphrase. Not
            even Allfold can open it.
          </Text>
        ) : null}
      </Card>

      <SectionHead title="RESTORE FROM A BACKUP" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Replace everything</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          Choose a backup file to read. Restoring replaces every wallet, account and transaction on
          this device with the ones in the file. This cannot be undone.
        </Text>
        <View style={{ marginTop: 16 }}>
          <Button label="Choose a backup file" variant="ghost" onPress={choose} />
        </View>

        {locked ? (
          <View style={[s.picked, { borderTopColor: p.border }]}>
            <Text style={[s.title, { color: p.text }]} numberOfLines={1}>
              {locked.name}
            </Text>
            <Text style={[s.fileMeta, { color: p.text3 }]}>
              {locked.savedAt ? `Saved ${locked.savedAt.slice(0, 10)} · ` : ''}Encrypted
            </Text>
            <Text style={[s.sub, { color: p.text2 }]}>
              This backup is encrypted. Enter the passphrase it was saved with.
            </Text>
            <View style={{ marginTop: 12 }}>
              <TextField
                value={openPass}
                onChangeText={setOpenPass}
                placeholder="Passphrase"
                autoCapitalize="none"
                secureTextEntry
              />
            </View>
            <View style={{ marginTop: 12 }}>
              <Button
                label={working ? 'Opening…' : 'Open this backup'}
                onPress={openLocked}
                disabled={working || openPass.length === 0}
              />
            </View>
          </View>
        ) : null}

        {picked ? (
          <View style={[s.picked, { borderTopColor: p.border }]}>
            <Text style={[s.title, { color: p.text }]} numberOfLines={1}>
              {picked.name}
            </Text>
            {picked.savedAt ? (
              <Text style={[s.fileMeta, { color: p.text3 }]}>
                Saved {picked.savedAt.slice(0, 10)}
              </Text>
            ) : null}
            <Counts counts={backupCounts(picked.data)} />
            <View style={{ marginTop: 16 }}>
              <Button label="Restore this backup" variant="danger" onPress={restore} />
            </View>
          </View>
        ) : null}

        {restored ? (
          <Text style={[s.note, { color: p.pos }]}>Restored. Everything now comes from the file.</Text>
        ) : null}
      </Card>

      <SectionHead title="TRY IT" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Download a sample backup</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {backupSample().description}. Save your own backup first if you want to keep what is on this
          device, then choose this file above to see a restore replace it.
        </Text>
        <Text style={[s.fileMeta, { color: p.text3 }]}>{backupSample().name}</Text>
        <View style={{ marginTop: 8 }}>
          <Button
            label="Download sample backup"
            variant="ghost"
            onPress={() => {
              const sample = backupSample();
              if (!saveFile(sample.name, sample.bytes)) {
                setError('Saving a file needs the web build — file access arrives with the native build.');
              }
            }}
          />
        </View>
      </Card>

      {error ? <Notice message={error} /> : null}

      <Text style={[s.note, { color: p.text3 }]}>
        A plain backup (format {BACKUP_FORMAT}) is not encrypted — anyone who opens it reads your
        figures, so keep it private. A backup saved with a passphrase (format{' '}
        {BACKUP_FORMAT_ENCRYPTED}) is sealed, and only that passphrase opens it. Older plain
        backups still restore.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  lede: { fontSize: type.label, lineHeight: 18, marginBottom: 12 },
  title: { fontSize: type.body },
  sub: { fontSize: type.label, lineHeight: 18, marginTop: 4 },
  note: { fontSize: type.tiny, lineHeight: 16, marginTop: 12 },
  fileMeta: { fontSize: type.tiny, marginTop: 2, marginBottom: 8 },

  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1 },
  countLabel: { fontSize: type.label },
  countValue: { fontSize: type.label },

  picked: { borderTopWidth: 1, marginTop: 16, paddingTop: 12 },
});
