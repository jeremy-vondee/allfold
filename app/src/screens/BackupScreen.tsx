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
   browser. Encryption is not here yet — a backup is a plain JSON file, exactly as
   private as the device it is saved to. See AGENTS.md. */

import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, SectionHead } from '../ui/components';
import { Button, Notice } from '../ui/forms';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import {
  BACKUP_FORMAT, backupCounts, backupFilename, buildBackup, readBackup,
  type BackupCounts,
} from '../logic/backup';
import type { LoadedData } from '../logic/store';

/** Save a text file from the browser. An anchor with a `download` attribute and a
    blob URL is the standard way to hand a file to the user without a server, and
    it is the only way this app — which has no server — can write one out. */
function downloadFile(name: string, text: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoked on the next tick, not at once: Safari has been known to cancel a
    // download whose URL is revoked in the same turn as the click.
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  } catch {
    return false;
  }
}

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

  const counts = backupCounts(app.data);

  const save = () => {
    setError(null);
    setRestored(false);
    const text = buildBackup(app.data);
    if (downloadFile(backupFilename(), text)) {
      setSaved(true);
    } else {
      setSaved(false);
      setError('Saving a file needs the web build — file access arrives with the native build.');
    }
  };

  const choose = () => {
    setError(null);
    setSaved(false);
    setRestored(false);
    setPicked(null);
    if (Platform.OS !== 'web') {
      setError('Reading a file needs the web build — file access arrives with the native build.');
      return;
    }
    pickFile((name, text) => {
      const result = readBackup(text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPicked({ name, data: result.data, savedAt: result.savedAt });
    });
  };

  const restore = () => {
    if (!picked) return;
    app.restoreData(picked.data);
    setRestored(true);
    setPicked(null);
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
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
          <Button label="Save a backup file" onPress={save} />
        </View>
        {saved ? (
          <Text style={[s.note, { color: p.pos }]}>
            Saved. Keep the file somewhere you can find it.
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

      {error ? <Notice message={error} /> : null}

      <Text style={[s.note, { color: p.text3 }]}>
        This file is not encrypted. Anyone who can open it can read your figures, so keep it
        somewhere private. Encrypted backups arrive with the security work.
      </Text>
      <Text style={[s.note, { color: p.text3 }]}>
        Format {BACKUP_FORMAT} · a backup written by a newer version of Allfold will not restore in
        this one.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 96 },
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
