/* Allfold — design tokens.

   Ported from the prototype's styles.css rather than invented, so the app and
   the prototype look like the same product. The prototype is the reference for
   the design; where this file and the prototype disagree, the prototype wins.

   Three themes, as the prototype has: light, dark and system. Light is the
   default, because that is what the prototype opens on. Every colour is a named
   token, so a component never hard-codes a hex value and a theme change is a
   data change. */

export type ThemeName = 'light' | 'dark' | 'system';

export interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  text: string;
  text2: string;
  text3: string;
  border: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  pos: string;
  posSoft: string;
  neg: string;
  negSoft: string;
  warn: string;
  /** The hero panel's gradient. A two-stop list, not a CSS string. */
  brandGrad: [string, string];
}

export const light: Palette = {
  bg: '#f4f6fa',
  surface: '#ffffff',
  surface2: '#f7f9fc',
  surface3: '#eef2f8',
  text: '#101828',
  text2: '#667085',
  text3: '#98a2b3',
  border: '#e4e8ef',
  accent: '#2f6bff',
  accentInk: '#ffffff',
  accentSoft: '#eaf0ff',
  pos: '#12a150',
  posSoft: '#e6f7ed',
  neg: '#e5484d',
  negSoft: '#fdecec',
  warn: '#f5a524',
  brandGrad: ['#2f6bff', '#7b5cff'],
};

export const dark: Palette = {
  bg: '#0b0e14',
  surface: '#141924',
  surface2: '#1a2130',
  surface3: '#232c3d',
  text: '#f2f4f8',
  text2: '#98a2b3',
  text3: '#667085',
  border: '#232c3d',
  accent: '#5b8cff',
  accentInk: '#0b0e14',
  accentSoft: '#1b2740',
  pos: '#2ecc71',
  posSoft: '#10281c',
  neg: '#ff6b6b',
  negSoft: '#2b1618',
  warn: '#ffb020',
  brandGrad: ['#5b8cff', '#9b7bff'],
};

/** On the hero panel the light theme's green and red are unreadable against the
    gradient, so the prototype lifts them. Same hues, chosen for a coloured panel. */
export const HERO_POS = '#7ff2b3';
export const HERO_NEG = '#ffb3b8';

/** Spacing, radii and type, taken from the prototype's values. */
export const metric = {
  radius: 16,
  radiusSm: 10,
  pad: 16,
  tap: 44,
  /** Tab bar height, including the home-indicator allowance. */
  tabbar: 74,
  headerHeight: 56,
} as const;

/** Satoshi, self-hosted. The prototype maps 600/650/750/800 onto the real files
    rather than letting the platform fake a bold, so the weights are named. */
export const font = {
  regular: 'Satoshi_400Regular',
  medium: 'Satoshi_500Medium',
  bold: 'Satoshi_700Bold',
  black: 'Satoshi_900Black',
} as const;

export const type = {
  hero: 34,
  beBig: 40,
  title: 22,
  heading: 17,
  body: 15,
  label: 12,
  small: 13,
  tiny: 10,
} as const;
