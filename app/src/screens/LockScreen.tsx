/* Allfold — the screen in front of the ledger.

   The biometric prompt is the **phone's own dialog** — `BiometricPrompt` on
   Android, the LocalAuthentication prompt on iOS — so the app draws no prompt of
   its own: no "use biometrics" card, no scan line. It raises the system dialog as
   it appears, the way other apps do, and behind it sits the thing a person can
   actually act on:

   - **A PIN exists** — the pad, whose corner key asks the phone again.
   - **No PIN** — one button, which asks the phone again.

   Duplicating the system dialog in Allfold's own words was two prompts for one
   question, and the second one could not scan anything.

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { PinDots, PinPad } from '../ui/PinPad';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { font, metric, type } from '../ui/theme';

export function LockScreen() {
  const { unlock, unlockWithPin, unlockError, busy, biometrics, hasPin, pinLength } =
    useSecurity();
  const { palette: p } = useTheme();
  const t = useT();
  const [pin, setPin] = useState('');

  /* Ask the phone as the screen appears, once. `asked` keeps a re-render from
     raising a second dialog over the first; the pad's corner key and the button
     below re-ask deliberately. */
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !biometrics) return;
    asked.current = true;
    void unlock();
  }, [biometrics, unlock]);

  const type = (next: string) => {
    setPin(next);
    if (next.length < pinLength) return;
    void unlockWithPin(next).then((ok) => {
      // A wrong PIN clears the pad; a right one unmounts this screen.
      if (!ok) setPin('');
    });
  };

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
        {hasPin ? <Text style={[s.sub, { color: p.text2 }]}>{t('l.pinSub')}</Text> : null}
        {unlockError ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {unlockError}
          </Text>
        ) : null}
        {hasPin ? (
          <>
            <PinDots filled={pin.length} total={pinLength} />
            <PinPad
              value={pin}
              max={pinLength}
              disabled={busy}
              onChange={type}
              onAlt={biometrics ? () => void unlock() : undefined}
              altLabel={t('lock.useBiometrics')}
            />
          </>
        ) : (
          <Pressable
            onPress={() => void unlock()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('lock.useBiometrics')}
            style={({ pressed }) => [s.ask, { opacity: pressed || busy ? 0.6 : 1 }]}
          >
            <Text style={[s.askText, { color: p.accent }]}>{t('lock.useBiometrics')}</Text>
          </Pressable>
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
  ask: { marginTop: 24, alignSelf: 'stretch', alignItems: 'center' },
  askText: { fontFamily: font.medium, fontSize: type.body },
});
