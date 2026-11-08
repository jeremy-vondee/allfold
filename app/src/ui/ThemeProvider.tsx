/* Allfold — theme resolution.

   The prototype supports light, dark and system. "System" follows the device
   setting, which on React Native means useColorScheme rather than a media query.
   Resolving it here means no component ever asks which theme is active — they
   read the palette and it is already the right one.

   The default is "dark". The app's own design is near-black — the logo, the
   supplied screens and the hero gradient were drawn on a dark ground — so a
   first launch on the light theme showed a different product from the one that
   was designed. The choice is still remembered, and light and system are still
   one tap away in Settings, so this is a default and not a lock. */

import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { dark, light, type Palette, type ThemeName } from './theme';
import { defaultStore, readChoice, type KeyValueStore } from '../logic/storage';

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

/** What a first launch opens on. Dark, because that is the design; a user who
    wants light or their device's setting changes it once and it sticks. */
const DEFAULT_THEME: ThemeName = 'dark';

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({
  children,
  store,
}: {
  children: React.ReactNode;
  store?: KeyValueStore;
}) {
  const system = useColorScheme();
  const kv = useMemo(() => store ?? defaultStore(), [store]);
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
