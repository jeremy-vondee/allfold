/* Allfold — the unlock screen.

   Shown in place of the app while a passphrase is set and the data key is not
   held. It is deliberately the whole screen rather than a sheet over the app: the
   ledger is not loaded at all while locked, so there is nothing behind it to
   show, and drawing a blurred "app" would be theatre.

   The passphrase field does not capitalise — `TextField` capitalises by default,
   which would silently alter a secret (the same trap the backup screen hit). */

import { useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Text, TextInput } from '../ui/Text';
import { Card } from '../ui/components';
import { Button } from '../ui/forms';
import { attemptsWarning } from '../logic/attempts';
import { MIN_PASSPHRASE_LENGTH } from '../logic/vault';
import { useSecurity } from '../state/Security';

export function LockScreen() {
  const t = useT();
  const { palette: p } = useTheme();
  const { unlock, error, busy, failures, wipeEnabled } = useSecurity();
  const [passphrase, setPassphrase] = useState('');

  const canSubmit = passphrase.length >= MIN_PASSPHRASE_LENGTH && !busy;
  const warning = attemptsWarning(failures, wipeEnabled);

  const submit = () => {
    if (!canSubmit) return;
    void unlock(passphrase);
  };

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
        backgroundColor: p.bg,
      }}
    >
      <Card style={{ width: '100%', maxWidth: 420 }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: p.text }}>Allfold is locked</Text>
        <Text style={{ marginTop: 6, fontSize: 14, color: p.text2 }}>
          Enter your passphrase to open your ledger.
        </Text>

        <View style={{ marginTop: 18 }}>
          <TextInput
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder="Passphrase"
            placeholderTextColor={p.text3}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={t('a.passphrase')}
            onSubmitEditing={submit}
            style={{
              borderWidth: 1,
              borderColor: p.border,
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              fontSize: 16,
              color: p.text,
              backgroundColor: p.surface,
            }}
          />
        </View>

        {error ? (
          <Text style={{ marginTop: 10, fontSize: 13, color: p.neg }} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        {/* Warned before the last guess, not after it. Silence when the setting
            is off or nothing has failed yet. */}
        {warning ? (
          <Text style={{ marginTop: 8, fontSize: 13, color: p.neg }} accessibilityRole="alert">
            {warning}
          </Text>
        ) : null}

        <View style={{ marginTop: 16 }}>
          <Button label={busy ? 'Unlocking…' : 'Unlock'} onPress={submit} disabled={!canSubmit} />
        </View>
      </Card>
    </View>
  );
}
