/* Allfold — theme resolution.

   The prototype supports light, dark and system. "System" follows the device
   setting, which on React Native means useColorScheme rather than a media query.
   Resolving it here means no component ever asks which theme is active — they
   read the palette and it is already the right one. */

import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { dark, light, type Palette, type ThemeName } from './theme';

interface ThemeCtx {
  palette: Palette;
  /** What the user chose: light, dark or system. */
  name: ThemeName;
  setTheme: (t: ThemeName) => void;
  /** What is actually shown, after resolving "system". */
  resolved: 'light' | 'dark';
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [name, setTheme] = useState<ThemeName>('light');

  const resolved: 'light' | 'dark' =
    name === 'system' ? (system === 'dark' ? 'dark' : 'light') : name;

  const value = useMemo(
    () => ({ palette: resolved === 'dark' ? dark : light, name, setTheme, resolved }),
    [name, resolved],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
