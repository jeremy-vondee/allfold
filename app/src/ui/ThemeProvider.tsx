/* Allfold — theme resolution.

   The prototype supports light, dark and system. "System" follows the device
   setting, which on React Native means useColorScheme rather than a media query.
   Resolving it here means no component ever asks which theme is active — they
   read the palette and it is already the right one.

   The default is "system": the app follows the device's light/dark setting
   until the user chooses otherwise, and the choice is then remembered. Light
   and dark are one tap away in Settings. */

import React, { createContext, useContext, useMemo, useState } from 'react';
import { StatusBar, useColorScheme } from 'react-native';

import { dark, light, type Palette, type ThemeName } from './theme';
import { readChoice, type KeyValueStore } from '../logic/storage';
import { useSecureStore } from '../state/Security';

interface ThemeCtx {
  palette: Palette;
  /** What the user chose: light, dark or system. */
  name: ThemeName;
  setTheme: (t: ThemeName) => void;
  /** What is actually shown, after resolving "system". */
  resolved: 'light' | 'dark';
}

const THEME_KEY = 'allfold.theme';
const THEME_NAMES = ['light', 'dark', 'system'] as const;

/** What a first launch opens on. "system" follows the device setting; a user who
    wants a fixed light or dark changes it once and it sticks. */
const DEFAULT_THEME: ThemeName = 'system';

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({
  children,
  store,
}: {
  children: React.ReactNode;
  store?: KeyValueStore;
}) {
  const system = useColorScheme();
  // The one secure store, shared with `SecurityProvider` rather than opened
  // again here: sealing is a property of the store, so a second instance would
  // hold no data key and a theme write would bypass the seam. `store` remains
  // injectable for tests, which do not mount `SecurityProvider`.
  const secure = useSecureStore();
  const kv = useMemo(() => store ?? secure.store, [store, secure]);
  const [name, setName] = useState<ThemeName>(() =>
    readChoice(kv, THEME_KEY, THEME_NAMES, DEFAULT_THEME),
  );

  const resolved: 'light' | 'dark' =
    name === 'system' ? (system === 'dark' ? 'dark' : 'light') : name;

  const setTheme = (t: ThemeName) => {
    setName(t);
    kv.set(THEME_KEY, t);
  };

  const value = useMemo(
    () => ({ palette: resolved === 'dark' ? dark : light, name, setTheme, resolved }),
    // setTheme closes over kv, which is stable, so this does not need to change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, resolved],
  );

  /* The phone draws its own status bar — the clock, the battery, and every app's
     notification icons — over ours, so its icons have to be told which colour to
     be. Left to the build's `userInterfaceStyle`, they were white: invisible on
     the light theme and, on the dark one, sitting on top of the app bar's title
     looking like part of the app. The app's theme decides, and it is set here
     because this is the one place that knows the resolved theme — the lock screen
     is inside this provider too, so it is right there before anything else
     renders. `backgroundColor` is deliberately not set: Android 15 runs edge to
     edge and ignores it, so the app's own background is what shows through. */
  return (
    <Ctx.Provider value={value}>
      <StatusBar barStyle={resolved === 'dark' ? 'light-content' : 'dark-content'} />
      {children}
    </Ctx.Provider>
  );
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
