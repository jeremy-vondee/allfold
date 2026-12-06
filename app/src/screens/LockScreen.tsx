/* Allfold — the screen shown while the ledger is locked.

   The lock drops the data key from memory and the decrypted ledger with it, so
   there is nothing to read behind this screen. Unlocking asks the device to
   confirm its owner (fingerprint, face, or the device PIN) and only then reads
   the key back from the keystore.

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { Image, StyleSheet, View } from 'react-native';

import { Button } from '../ui/forms';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { font, metric, type } from '../ui/theme';

export function LockScreen() {
  const { unlock, unlockError, busy } = useSecurity();
  const { palette: p } = useTheme();
  const t = useT();

  return (
    <View style={[s.page, { backgroundColor: p.bg }]}>
      <View style={[s.card, { backgroundColor: p.surface, borderColor: p.border }]}>
        <Image
          source={require('../../assets/icon.png')}
          style={s.logo}
          resizeMode="contain"
          accessibilityLabel="Allfold"
        />
        <Text style={[s.title, { color: p.text }]}>{t('l.locked')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{t('l.lockedSub')}</Text>
        {unlockError ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {unlockError}
          </Text>
        ) : null}
        <Button
          label={busy ? t('l.unlocking') : t('l.unlock')}
          onPress={() => void unlock()}
          disabled={busy}
          style={s.button}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: metric.pad * 2 },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: metric.radius,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    alignItems: 'center',
  },
  logo: { width: 64, height: 64, borderRadius: 15, marginBottom: 14 },
  title: { fontFamily: font.bold, fontSize: type.title, textAlign: 'center' },
  sub: { fontSize: type.body, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  error: { fontSize: type.small, textAlign: 'center', marginTop: 12 },
  button: { marginTop: 20, alignSelf: 'stretch' },
});
