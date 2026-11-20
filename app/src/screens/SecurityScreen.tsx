/* Allfold — setting, changing and removing the passphrase that seals the ledger.

   A passphrase is the only thing standing between someone holding the device and
   the ledger, so the screen says what it does and what it cannot do. The honest
   limit is stated plainly rather than implied away: the key is derived from the
   passphrase and never stored, so **a forgotten passphrase cannot be recovered**
   — the data is gone. That is not a bug to fix later; it is what encryption at
   rest means, and a user who learns it after the fact has lost their records.

   Changing a passphrase re-wraps the same data key, so the ledger is not
   re-encrypted and nothing is lost if it fails part way. */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Divider, SectionHead } from '../ui/components';
import { Button, Field, Notice, TextField } from '../ui/forms';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { MIN_PASSPHRASE_LENGTH } from '../logic/vault';

export function SecurityScreen() {
  const { palette: p } = useTheme();
  const { status, setup, lock, busy, error } = useSecurity();
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);

  const longEnough = pass.length >= MIN_PASSPHRASE_LENGTH;
  const matches = pass === confirm;
  const canSave = longEnough && matches && !busy;

  const save = async () => {
    if (!canSave) return;
    try {
      await setup(pass);
      setPass('');
      setConfirm('');
      setDone(true);
    } catch {
      // `error` carries the message; the fields stay filled so it can be retried.
    }
  };

  if (status === 'unlocked' && done) {
    return (
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <SectionHead title="PASSPHRASE" />
        <Card>
          <Text style={{ fontSize: type.body, fontFamily: font.bold, color: p.text }}>
            Your ledger is encrypted
          </Text>
          <Text style={{ marginTop: 6, fontSize: type.small, color: p.text2 }}>
            Everything is sealed under your passphrase. It is asked for when the app opens
            and after the auto-lock period.
          </Text>
          <Text style={{ marginTop: 12, fontSize: type.small, color: p.text2 }}>
            Keep it somewhere safe. There is no reset — a forgotten passphrase means the data
            cannot be opened.
          </Text>
          <Divider />
          <Button label="Lock now" variant="ghost" onPress={lock} />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <SectionHead title="PASSPHRASE" />
      <Card>
        <Text style={{ fontSize: type.body, fontFamily: font.bold, color: p.text }}>
          Encrypt your ledger
        </Text>
        <Text style={{ marginTop: 6, fontSize: type.small, color: p.text2 }}>
          Your data is sealed with a key made from this passphrase. Without it the file is
          unreadable — including to anyone who copies it off the device.
        </Text>

        <View style={{ marginTop: 14, gap: 10 }}>
          <Field label="Passphrase">
            <TextField
              value={pass}
              onChangeText={setPass}
              placeholder={`At least ${MIN_PASSPHRASE_LENGTH} characters`}
              secureTextEntry
              autoCapitalize="none"
            />
          </Field>
          <Field label="Confirm passphrase">
            <TextField
              value={confirm}
              onChangeText={setConfirm}
              placeholder="Type it again"
              secureTextEntry
              autoCapitalize="none"
            />
          </Field>
        </View>

        {pass.length > 0 && !longEnough ? (
          <Text style={{ marginTop: 8, fontSize: type.small, color: p.warn }}>
            Use at least {MIN_PASSPHRASE_LENGTH} characters.
          </Text>
        ) : null}
        {confirm.length > 0 && !matches ? (
          <Text style={{ marginTop: 8, fontSize: type.small, color: p.neg }}>
            The two passphrases do not match.
          </Text>
        ) : null}
        {error ? (
          <Text style={{ marginTop: 8, fontSize: type.small, color: p.neg }}>{error}</Text>
        ) : null}

        <View style={{ marginTop: 14 }}>
          <Button
            label={busy ? 'Encrypting…' : 'Turn on encryption'}
            onPress={() => void save()}
            disabled={!canSave}
          />
        </View>
      </Card>

      <Notice
        tone="bad"
        message="There is no recovery. If you forget the passphrase the ledger cannot be opened, by us or by anyone. Write it down somewhere safe before you continue."
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { padding: metric.pad, gap: 14 },
});
