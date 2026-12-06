/* Allfold — the screen shown while the ledger is locked.

   The lock drops the data key from memory and the decrypted ledger with it, so
   there is nothing to read behind this screen. What it asks for depends on the
   method the user chose: the phone's own credential (fingerprint, face, or its
   PIN) behind one button, or the app's own PIN typed on the pad. The pad submits
   itself on the last digit, because the length is already known — four digits
   should not need a button press after them.

   The pad is the only control on the normal path. After two wrong PINs the
   fingerprint key appears in the pad's empty corner, which is the way to the
   phone's own check: a forgotten PIN must not be a lost ledger, and that check
   opens the same keystore key.

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Button } from '../ui/forms';
import { PinDots, PinPad } from '../ui/PinPad';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { font, metric, type } from '../ui/theme';

export function LockScreen() {
  const { unlock, unlockWithPin, unlockError, busy, method, pinLength } = useSecurity();
  const { palette: p } = useTheme();
  const t = useT();
  const [pin, setPin] = useState('');
  const [misses, setMisses] = useState(0);

  const type = (next: string) => {
    setPin(next);
    if (next.length < pinLength) return;
    void unlockWithPin(next).then((ok) => {
      // A wrong PIN clears the pad; a right one unmounts this screen.
      if (!ok) {
        setPin('');
        setMisses((n) => n + 1);
      }
    });
  };

  /* The pad is the whole screen while the PIN is being remembered. The way back
     to the phone's own check only appears once the user has missed twice: on the
     ordinary path a button under the digits is noise, but a forgotten PIN must
     not be a lost ledger, so it cannot be unreachable either. */
  const showPhone = misses >= 2;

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
        <Text style={[s.sub, { color: p.text2 }]}>
          {method === 'pin' ? t('l.pinSub') : t('l.lockedSub')}
        </Text>
        {unlockError ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {unlockError}
          </Text>
        ) : null}
        {method === 'pin' ? (
          <>
            <PinDots filled={pin.length} total={pinLength} />
            <PinPad
              value={pin}
              max={pinLength}
              disabled={busy}
              onChange={type}
              onAlt={showPhone ? () => void unlock() : undefined}
              altLabel={t('pin.useDevice')}
            />
          </>
        ) : (
          <Button
            label={busy ? t('l.unlocking') : t('l.unlock')}
            onPress={() => void unlock()}
            disabled={busy}
            style={s.button}
          />
        )}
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
