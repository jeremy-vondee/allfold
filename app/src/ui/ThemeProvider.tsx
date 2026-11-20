/* Allfold — theme resolution.

   The prototype supports light, dark and system. "System" follows the device
   setting, which on React Native means useColorScheme rather than a media query.
   Resolving it here means no component ever asks which theme is active — they
   read the palette and it is already the right one.

   The default is "system": the app follows the device's light/dark setting
   until the user chooses otherwise, and the choice is then remembered. Light
   and dark are one tap away in Settings. */

import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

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

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
