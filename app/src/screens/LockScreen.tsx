/* Allfold — the screen in front of the ledger.

   **The screen draws the doors that exist.** With no PIN and biometrics on, the
   phone's own dialog — `BiometricPrompt` on Android, the LocalAuthentication
   prompt on iOS — is the whole lock screen: Allfold raises it as the screen
   appears and again on a tap, and draws nothing behind it. With a PIN the pad is
   drawn, and while biometrics are on its empty cell carries the fingerprint key,
   so both doors are one tap apart. There is never a text button: no "Use
   biometrics" line, no card of its own.

   Five wrong PINs start a wait, and each one after doubles it — a 4-digit PIN is
   10,000 combinations, so the limit is what stands in for the slow hash a phone
   cannot afford (see `logic/attempts.ts`).

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, StyleSheet, View } from 'react-native';

import { waitLabel, waitLeft } from '../logic/attempts';
import { PinDots, PinPad } from '../ui/PinPad';
import { Text } from '../ui/Text';
import { useSecurity } from '../state/Security';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { font, metric, type } from '../ui/theme';

export function LockScreen() {
  const { unlock, unlockWithPin, unlockError, busy, biometrics, pinLength, attempts } =
    useSecurity();
  const { palette: p } = useTheme();
  const t = useT();
  const [pin, setPin] = useState('');

  /* Five wrong PINs buy a wait, and each wrong one after that doubles it. A
     4-digit PIN is 10,000 combinations, so the wait is the only thing between a
     script and the ledger. The count is stored, so closing the app does not clear
     it. `now` ticks once a second only while a wait is running. */
  const [now, setNow] = useState(() => Date.now());
  const left = waitLeft(attempts, now);
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [left > 0]);

  /* Ask the phone as the screen appears, once — but **only while the app is in
     front of the user**, and only after it has settled. Locking happens on the
     way out (`background`), so the screen mounts while the phone is showing its
     home page; raising the dialog there flashed it across the home screen. And a
     platform reports `active` a moment before the window can host a dialog, so
     asking on that same tick made `BiometricPrompt` drop the request silently —
     the screen sat blank until the user tapped it. The delay is what makes the
     prompt appear on its own; a tap still asks at once. */
  const asked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!biometrics) return;
    const ask = () => {
      if (asked.current || AppState.currentState !== 'active') return;
      asked.current = true;
      timer.current = setTimeout(() => void unlock(), 350);
    };
    ask();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        ask();
      } else {
        asked.current = false;
        if (timer.current) clearTimeout(timer.current);
      }
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [biometrics, unlock]);

  const type = (next: string) => {
    if (left > 0) return;
    setPin(next);
    if (next.length < pinLength) return;
    void unlockWithPin(next).then((ok) => {
      // A wrong PIN clears the pad; a right one unmounts this screen.
      if (!ok) setPin('');
    });
  };

  /* No PIN: the system dialog is the whole lock screen, and the blank surface is
     only a way to ask again. With a PIN, the pad is drawn — and while biometrics
     are on it carries the fingerprint key in the cell beside the 0, so the two
     doors sit side by side instead of one hiding the other. */
  if (biometrics && pinLength === 0) {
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
        {left > 0 ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {(() => {
              const { n, unit } = waitLabel(left);
              return unit === 's' ? t('lock.waitSec', { n }) : t('lock.waitMin', { n });
            })()}
          </Text>
        ) : unlockError ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {unlockError}
          </Text>
        ) : null}
        <PinDots filled={pin.length} total={pinLength} />
        <PinPad
          value={pin}
          max={pinLength}
          disabled={busy || left > 0}
          onChange={type}
          onAlt={biometrics ? () => void unlock() : undefined}
          altLabel={t('lock.useBiometrics')}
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
    padding: 24,
    alignItems: 'center',
  },
  logo: { width: 64, height: 64, borderRadius: 15, marginBottom: 16 },
  title: { fontFamily: font.bold, fontSize: type.title, textAlign: 'center' },
  sub: { fontSize: type.body, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  error: { fontSize: type.small, textAlign: 'center', marginTop: 12 },
});
