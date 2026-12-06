/* Allfold — app entry.

   Fonts load before the first render, so a figure is never drawn in a fallback
   face and then reflowed. The prototype self-hosts Satoshi; so does the app.

   But a font that fails to load must not brick the app. `useFonts` reports an
   error as well as a loaded flag, and if the asset 404s — a bad build, a blocked
   request — the old code sat on the spinner forever with no message and no way
   out. Now a failure (or a load that overruns the timeout) renders the app in
   the system face instead: the type looks different, but every number is still
   on screen and usable. */

import React from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppProvider } from './src/state/AppState';
import { NavProvider } from './src/state/nav';
import { SecurityProvider, useSecurity } from './src/state/Security';
import { LockScreen } from './src/screens/LockScreen';
import { ErrorBoundary } from './src/ui/ErrorBoundary';
import { ThemeProvider, useTheme } from './src/ui/ThemeProvider';
import { Text } from './src/ui/Text';
import { Root } from './src/ui/Root';
import { useNoticeTapListener } from './src/ui/noticeTaps';
import { useRevealFocusedField } from './src/ui/keyboard';
import { FONTS } from './src/ui/fonts';

/** How long to wait for the fonts before giving up and using the system face.
    Long enough that a normal load never trips it, short enough that a broken
    asset does not feel like a hang. */
const FONT_TIMEOUT_MS = 4000;

export default function App() {
  // Installed here rather than in a screen: a text field can be under the
  // on-screen keyboard anywhere, and this covers the lock screen and onboarding
  // as well as every editor. A no-op off the web — see `ui/keyboard.ts`.
  useRevealFocusedField();

  const [loaded, error] = useFonts(FONTS);
  const [timedOut, setTimedOut] = React.useState(false);

  React.useEffect(() => {
    if (loaded || error) return;
    const t = setTimeout(() => setTimedOut(true), FONT_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [loaded, error]);

  // Render once the fonts are ready, or once we know they never will be.
  if (!loaded && !error && !timedOut) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  // `ThemeProvider` sits *inside* `SecurityProvider` because it reads the theme
  // through the one secure store: the lock screen is drawn in the user's theme,
  // and a theme write must go through the same seam as everything else. Both
  // providers are above `Gate`, so the lock screen has a palette and the app
  // itself is still not built until the key is held.
  // `SafeAreaProvider` is outermost: the tab bar reads the device's bottom
  // inset to clear a home indicator or a navigation bar, and the lock screen
  // needs the same figure before any other provider exists.
  return (
    <ErrorBoundary>
      {/* Every gesture in the app — the date wheel, a sheet's drag — is a
          gesture-handler one, and on Android it only works inside a root view.
          Outermost, so a gesture works on the lock screen and in onboarding too.
          A `Modal` is a separate window and does not inherit it; the sheet brings
          its own. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <SecurityProvider>
            <ThemeProvider>
              <Gate />
            </ThemeProvider>
          </SecurityProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

/** The beat before the app may read anything: the data key is on its way from
    the device keystore. A few milliseconds of plain background — **and no
    text**, because a sentence that appears for two frames on a first launch
    reads as the app doing something slow when it is doing nothing. The one
    exception is a failure: a key that cannot be fetched says why here, rather
    than showing an empty app that reads as "my records are gone". */
function Opening({ error }: { error: string | null }) {
  const { palette: p } = useTheme();
  // The mark rather than an empty page: a blank frame is indistinguishable from
  // a crash, and this beat is the one place the app has nothing else to show.
  if (!error) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={require('./assets/icon.png')} style={{ width: 56, height: 56, borderRadius: 13, opacity: 0.5 }} accessibilityLabel="Allfold" />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
      <Text style={{ color: p.neg, fontFamily: 'Satoshi_500Medium', fontSize: 15, textAlign: 'center', lineHeight: 22 }}>
        {error}
      </Text>
    </View>
  );
}

/** Holds the app back until the device key is open.

    The gate is outside `AppProvider` on purpose: `loadData` reads an absent
    dataset as a first run and writes the seed back, so mounting the store against
    a sealed (unreadable) ledger would overwrite the user's data with demo data.
    Nothing below here is built until the key is held. */
function Gate() {
  const { status, store, error } = useSecurity();
  // Above the gate on purpose: a notification tap can open the app, and
  // everything below here is unmounted until the key is open.
  useNoticeTapListener(status === 'ready' ? store : undefined);
  // The device key is fetched from the keystore in this beat. Drawing a blank
  // themed page is deliberate: the ledger is not readable yet, and anything
  // built here would read it as absent and seed the sample over it.
  if (status === 'opening') return <Opening error={error} />;
  // The lock drops the key, so nothing below can read the ledger. It is a gate,
  // not a sheet: there is no app behind it to look at.
  if (status === 'locked') return <LockScreen />;
  return (
    <AppProvider store={store}>
      <NavProvider>
        <Root />
      </NavProvider>
    </AppProvider>
  );
}
