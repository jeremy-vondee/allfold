/* Allfold — the screen in front of the ledger.

   **With biometrics on, the app draws nothing.** The phone's own dialog —
   `BiometricPrompt` on Android, the LocalAuthentication prompt on iOS — is the
   whole lock screen: Allfold raises it as the screen appears and again on a tap,
   and puts nothing of its own behind it. No mark, no title, no card, no pad, no
   second wording of a question the system already asks.

   With biometrics off the pad is the door, and it is the only thing drawn.

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, StyleSheet, View } from 'react-native';

import { PinDots, PinPad } from '../ui/PinPad';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { font, metric, type } from '../ui/theme';

export function LockScreen() {
  const { unlock, unlockWithPin, unlockError, busy, biometrics, pinLength } = useSecurity();
  const { palette: p } = useTheme();
  const t = useT();
  const [pin, setPin] = useState('');

  /* Ask the phone as the screen appears, once — but **only while the app is in
     front of the user**. Locking happens on the way out (`background`), so the
     screen mounts while the phone is showing its home page; raising the dialog
     then made the system prompt flash across the home screen as the app went
     away. Waiting for `active` means the prompt belongs to the moment the user
     is actually looking at Allfold, and coming back asks again. */
  const asked = useRef(false);
  useEffect(() => {
    if (!biometrics) return;
    const ask = () => {
      if (asked.current || AppState.currentState !== 'active') return;
      asked.current = true;
      void unlock();
    };
    ask();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') ask();
      else asked.current = false;
    });
    return () => sub.remove();
  }, [biometrics, unlock]);

  const type = (next: string) => {
    setPin(next);
    if (next.length < pinLength) return;
    void unlockWithPin(next).then((ok) => {
      // A wrong PIN clears the pad; a right one unmounts this screen.
      if (!ok) setPin('');
    });
  };

  if (biometrics) {
    return (
      <Pressable
        style={[s.page, { backgroundColor: p.bg }]}
        onPress={() => void unlock()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('lock.useBiometrics')}
      />
    );
  }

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
        <Text style={[s.sub, { color: p.text2 }]}>{t('l.pinSub')}</Text>
        {unlockError ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {unlockError}
          </Text>
        ) : null}
        <PinDots filled={pin.length} total={pinLength} />
        <PinPad value={pin} max={pinLength} disabled={busy} onChange={type} />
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
});
