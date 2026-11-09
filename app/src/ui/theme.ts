/* Allfold — design tokens.

   Ported from the prototype's styles.css rather than invented, so the app and
   the prototype look like the same product. The prototype is the reference for
   the design; where this file and the prototype disagree, the prototype wins.

   Three themes, as the prototype has: light, dark and system. Dark is the
   default — the app's own design is drawn on a near-black ground — and the
   others are one tap away in Settings. Every colour is a named token, so a
   component never hard-codes a hex value and a theme change is a data change. */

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
  /** A hairline separator, a step quieter than `border`. Used between rows of a
      single list so the list reads as one surface rather than a stack of boxes. */
  separator: string;
  /** The pressed state of a surface: one step up from surface2, used instead of
      surface3 so a press on a nested card does not collide with a nested card's
      own ground. */
  surfacePress: string;
  /** A translucent wash for chrome that sits over scrolling content. */
  scrim: string;
  /** The hero panel's gradient. A two-stop list, not a CSS string. */
  brandGrad: [string, string];
}

export const light: Palette = {
  bg: '#f4f6fa',
  surface: '#ffffff',
  surface2: '#f7f9fc',
  surface3: '#eef2f8',
  text: '#101828',
  // Was #667085, which measured 4.36:1 on the tinted surfaces (accentSoft,
  // negSoft) and 4.43:1 on surface3 — under AA for captions and empty-state
  // text. It was also *lighter* than text3, so "secondary" read as fainter than
  // "tertiary". #475467 is the next step down the same grey scale: it clears
  // 4.5:1 on every surface this app draws (worst case 6.73:1) and restores the
  // order — text, then text2, then text3.
  text2: '#475467',
  // Was #98a2b3, which measured 2.4:1 on the tinted surfaces — a clear WCAG AA
  // failure for a token used for captions, notes and empty-state text. #5c6b80
  // clears 4.5:1 on every surface this app draws.
  text3: '#5c6b80',
  border: '#e4e8ef',
  // Was #2f6bff, which measured 4.49:1 on white and 3.94:1 on accentSoft —
  // under AA for the many places accent is drawn as text or as an icon on a
  // tinted surface. #1f4fd8 keeps the brand blue and clears 4.5:1 on every
  // surface this app draws (worst case 5.81:1).
  accent: '#1f4fd8',
  accentInk: '#ffffff',
  accentSoft: '#eaf0ff',
  // Was #12a150 / #e5484d, both under 4:1 on the tinted surfaces. Colour is the
  // primary signal for money in vs out, so it has to be legible: these are the
  // same hues darkened to clear 4.5:1 everywhere they are used.
  pos: '#0b7a3c',
  posSoft: '#e6f7ed',
  neg: '#c62a2f',
  negSoft: '#fdecec',
  // Was #f5a524 at 1.9:1 — the stale-rate warning was the least readable text in
  // the app. A darker amber keeps the "caution" reading and clears AA.
  warn: '#8a5a00',
  separator: '#edf0f6',
  surfacePress: '#e9eef8',
  scrim: 'rgba(255,255,255,0.82)',
  // The brand's blue, taken from the logo itself (its icon sweeps #3a76ff to
  // #16309c). The raw logo stops are too light for a panel carrying white text
  // and a green/red figure — white measured 4.0:1 on #3a76ff and the loss figure
  // 2.8:1, both under AA. So the same blue hue is kept and the stops deepened
  // until white, the label at 80%, and the hero's own green and red all hold
  // ≥ 4.5:1 across the sweep. The deep stop is the logo's own #16309c.
  brandGrad: ['#124fde', '#16309c'],
};

export const dark: Palette = {
  bg: '#0b0e14',
  surface: '#141924',
  surface2: '#1a2130',
  surface3: '#232c3d',
  text: '#f2f4f8',
  text2: '#98a2b3',
  // Was #667085, which measured 3.2:1 here — the same AA failure as light mode.
  // Lifted so the dark theme's captions and notes read as clearly as the light
  // theme's. The pos/neg/warn tokens already pass on dark and are unchanged.
  text3: '#8f99aa',
  border: '#232c3d',
  accent: '#5b8cff',
  accentInk: '#0b0e14',
  accentSoft: '#1b2740',
  pos: '#2ecc71',
  posSoft: '#10281c',
  neg: '#ff6b6b',
  negSoft: '#2b1618',
  warn: '#ffb020',
  separator: '#1e2534',
  surfacePress: '#242e42',
  scrim: 'rgba(20,25,36,0.82)',
  // The logo blue, deepened a step from light mode for the near-black ground.
  // Same constraint: white, the 80% label, and the hero's green and red all hold
  // ≥ 4.5:1 across the sweep.
  brandGrad: ['#0e48dc', '#16309c'],
};

/** On the hero panel the light theme's green and red are unreadable against the
    gradient, so the prototype lifts them. Same hues, chosen for a coloured panel.

    Both clear 4.5:1 against the *lightest* stop of `brandGrad` (the hardest of
    the two for a light figure). The originals (#7ff2b3 was fine, but #ffb3b8 sat
    at 4.0:1) failed AA for the negative figure, so the red is lifted further —
    still unmistakably "down", now readable. */
export const HERO_POS = '#7ff2b3';
export const HERO_NEG = '#ffc9cd';

/** Spacing, radii and type, taken from the prototype's values.

    The prototype is tight: 16px insets and 12px between blocks read as cramped
    once the app is on a phone. These are lifted a notch from the prototype on
    purpose — the product owner asked for more breathing room — and kept as
    tokens so the air is one edit, not thirty. The values below are the single
    source: a card's inset, the app bar's, the sheet's and a screen's side
    margin are all `pad`, so every left edge in the app lines up. */
export const metric = {
  radius: 16,
  radiusSm: 10,
  /** The inset used for a card's padding, the app bar and a screen's side
      margin. One value, so a screen's content and its title share a left edge. */
  pad: 18,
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

/* The type ramp.

   The floor is 12. Below that, text stops being comfortably readable on a
   phone — especially the second line of a row, which is exactly where the app
   was smallest. The old ramp reached 10 for `tiny`, and several screens then
   hand-rolled 9 and 9.5 for badges and pill text, so the smallest text was also
   the least consistent. Everything meaningful now sits at 12 or above, and the
   sizes are a closed set rather than a scattering of one-offs.

   `tiny` stays as the name for the floor so a screen that reaches for "the
   smallest text there is" gets a legible value instead of inventing one. */
export const type = {
  hero: 34,
  beBig: 40,
  title: 22,
  heading: 17,
  body: 15,
  small: 14,
  label: 13,
  tiny: 12,
} as const;

/** Money wants columns to line up. Satoshi's default figures are proportional —
    a "1" is narrower than a "4" — so a stack of amounts comes out ragged and
    hard to compare at a glance. Tabular figures give every digit the same
    advance, which is the whole point of a ledger. Applied to figures, not to
    prose, because tabular digits are wider and would loosen running text. */
export const tabular = { fontVariant: ['tabular-nums'] } as const;
