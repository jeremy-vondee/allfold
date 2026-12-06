/* Allfold — the screen in front of the ledger.

   Two faces, and the settings decide which one is drawn:

   - **Biometrics** — a card with the mark, the app's name, "Use biometrics to
     access the app" and the scan line, asking the phone as it appears the way
     other apps do. A "Use PIN" row sits under it when the owner has a PIN, so the
     second door is one tap away rather than a link buried in a corner.
   - **The PIN pad** — the dots and the digits, which submit themselves. The
     fingerprint key in the pad's corner goes back to the prompt, and is only
     there when biometrics are on: a key that leads nowhere is worse than none.

   It draws with no `AppProvider` above it — the store must not mount against a
   sealed ledger — so it reads the theme and the language through providers that
   sit above the gate, and it must not call `useApp`. */

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { PinDots, PinPad } from '../ui/PinPad';
import { Text } from '../ui/Text';
import { biometricKind, type BiometricKind } from '../ui/biometrics';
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
  const [onPad, setOnPad] = useState(!biometrics);
  const [kind, setKind] = useState<BiometricKind>(null);

  useEffect(() => {
    void biometricKind().then(setKind);
  }, []);

  /* Ask the phone as the screen appears, once. Every app that locks this way
     raises the prompt itself; a card waiting to be tapped reads as a dead
     screen. `asked` keeps a re-render from raising a second prompt over the
     first. */
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !biometrics || onPad) return;
    asked.current = true;
    void unlock();
  }, [biometrics, onPad, unlock]);

  const type = (next: string) => {
    setPin(next);
    if (next.length < pinLength) return;
    void unlockWithPin(next).then((ok) => {
      // A wrong PIN clears the pad; a right one unmounts this screen.
      if (!ok) setPin('');
    });
  };

  const scan =
    kind === 'face' ? t('lock.bioScanFace') : kind === 'fingerprint' ? t('lock.bioScan') : t('lock.bioScanAny');

  return (
    <View style={[s.page, { backgroundColor: p.bg }]}>
      <View style={[s.card, { backgroundColor: p.surface, borderColor: p.border }]}>
        <Image
          source={require('../../assets/icon.png')}
          style={s.logo}
          resizeMode="contain"
          accessibilityLabel="Allfold"
        />
        {onPad ? (
          <>
            <Text style={[s.title, { color: p.text }]}>{t('l.locked')}</Text>
            <Text style={[s.sub, { color: p.text2 }]}>{t('l.pinSub')}</Text>
            {unlockError ? (
              <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
                {unlockError}
              </Text>
            ) : null}
            <PinDots filled={pin.length} total={pinLength} />
            <PinPad
              value={pin}
              max={pinLength}
              disabled={busy}
              onChange={type}
              onAlt={biometrics ? () => setOnPad(false) : undefined}
              altLabel={t('lock.useBiometrics')}
            />
          </>
        ) : (
          <>
            <Text style={[s.brand, { color: p.text }]}>Allfold</Text>
            <Text style={[s.sub, { color: p.text2 }]}>{t('lock.bioUse')}</Text>
            {unlockError ? (
              <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
                {unlockError}
              </Text>
            ) : null}
            <Pressable
              onPress={() => void unlock()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={scan}
              style={({ pressed }) => [s.scan, { opacity: pressed || busy ? 0.6 : 1 }]}
            >
              <Text style={[s.scanText, { color: p.accent }]}>{scan}</Text>
            </Pressable>
            {hasPin ? (
              <Pressable
                onPress={() => setOnPad(true)}
                accessibilityRole="button"
                accessibilityLabel={t('lock.usePin')}
                style={({ pressed }) => [s.altRow, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={[s.altText, { color: p.text2 }]}>{t('lock.usePin')}</Text>
              </Pressable>
            ) : null}
          </>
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
  brand: { fontFamily: font.bold, fontSize: type.title },
  title: { fontFamily: font.bold, fontSize: type.title, textAlign: 'center' },
  sub: { fontSize: type.body, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  error: { fontSize: type.small, textAlign: 'center', marginTop: 12 },
  scan: { marginTop: 22, alignSelf: 'stretch', alignItems: 'center' },
  scanText: { fontFamily: font.medium, fontSize: type.body },
  altRow: { marginTop: 18, alignSelf: 'stretch', alignItems: 'center' },
  altText: { fontFamily: font.regular, fontSize: type.body },
});
