/* Allfold — design tokens.

   Ported from the original prototype's styles.css rather than invented, so the
   app kept the look it was designed with. That prototype has since been removed;
   this file is now the reference for the design.

   Three themes, as the prototype has: light, dark and system. Dark is the
   default — the app's own design is drawn on a near-black ground — and the
   others are one tap away in Settings. Every colour is a named token, so a
   component never hard-codes a hex value and a theme change is a data change. */

export type ThemeName = 'light' | 'dark' | 'system';

/** The colour a money figure takes: money in is the gain colour, money out the
    loss one — on every screen, for every kind of movement.

    A term's principal coming back to its own account used to take the plain ink,
    on the reasoning that a movement between the user's own pots is neither a
    gain nor a loss. The ledger's own rows said otherwise: the currency screen
    painted the same entry green, so one figure had two colours depending on
    which list you read it in, and a figure that ignores the colour system reads
    as though it were not money. `internal` still keeps it out of the income and
    spending totals — that is arithmetic, not ink. */
export function moneyInk(amount: number, p: Palette): string {
  return amount < 0 ? p.neg : p.pos;
}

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
  /** The amber tint behind a warning chip — the chip is a state, not a button, so
      it takes a wash of its own colour rather than the neutral `surface3`. */
  warnSoft: string;
  /** A hairline separator, a step quieter than `border`. Charts only: a row's
      divider is `border`, because this one is quiet enough to disappear on a
      card and the owner reported exactly that.
      single list so the list reads as one surface rather than a stack of boxes. */
  separator: string;
  /** The pressed state of a surface: one step up from surface2, used instead of
      surface3 so a press on a nested card does not collide with a nested card's
      own ground. */
  surfacePress: string;
  /** A translucent wash for chrome that sits over scrolling content. */
  scrim: string;
  /** The hero panel's flat fill: the brand blue, taken from the logo. A single
      colour, not a gradient — the logo's own accent blue (make_logo.py's MID,
      "#2f6bff"), which is the mark's normal blue rather than its lit face. */
  hero: string;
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
  warnSoft: '#fdf3e1',
  separator: '#edf0f6',
  surfacePress: '#e9eef8',
  scrim: 'rgba(255,255,255,0.82)',
  // The logo's own accent blue, make_logo.py's MID (#2f6bff) — the mark's
  // normal blue, not its lit face, and the blue the prototype's hero gradient
  // starts from. It is a mid-tone, so the hero's foreground is white (4.50:1,
  // AA at normal size) and its green/red are the lifted ones below.
  hero: '#2f6bff',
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
  border: '#2c374b',
  accent: '#5b8cff',
  accentInk: '#0b0e14',
  accentSoft: '#1b2740',
  pos: '#2ecc71',
  posSoft: '#10281c',
  neg: '#ff6b6b',
  negSoft: '#2b1618',
  warn: '#ffb020',
  warnSoft: '#2e2412',
  separator: '#262f40',
  surfacePress: '#242e42',
  scrim: 'rgba(20,25,36,0.82)',
  // The same logo blue as light mode. The hero is one flat colour in both
  // themes; white on it reads the same way on either ground, so there is
  // nothing to lift for the near-black background.
  hero: '#2f6bff',
};

/** The hero panel's foreground.

    The hero is the logo's own accent blue (#2f6bff) — its normal blue, the one
    the prototype paints white text on, and the blue AGENTS.md names as the brand
    colour. White is the foreground the prototype uses, and the better of the two
    on this mid-tone: white measures 4.50:1 (AA at normal size, to the rounding),
    dark ink only 4.29:1.

    The green and red cannot be the theme's, and on a fill this saturated no
    green or red reaches 4.5:1 at all — the hue is simply too light to carry a
    coloured figure at body size. The prototype's answer is to lift both, keeping
    the "up"/"down" hues legible against the blue rather than AA-exact; these are
    those, with the red pulled slightly further so it reads as strongly as the
    green. A hero figure is always drawn larger than body text and carries a sign
    as well as its colour, which is what keeps it readable here. */
export const HERO_INK = '#ffffff';
export const HERO_POS = '#7ff2b3';
export const HERO_NEG = '#ffc9cd';

/** Spacing, radii and spacing scale: an 8pt grid, with 4 as the half step.

    Every gap, inset and margin in the app is one of these, so a card's padding,
    a row's height of air and a screen's side margin all land on the same lines.
    `pad` is the one inset shared by a screen's edge, a card's inside and the app
    bar, so every left edge in the app lines up.

    Two values are outside the grid on purpose and must stay: `tap` 44 is the
    recognised minimum touch target, and an optical 1–3px nudge under a line of
    text or a hairline is alignment, not spacing. */
/* The spacing scale: every step is a multiple of 8.

   An 8pt grid, with nothing between the steps. A 4pt half-step reads as
   "tighter" on the page and then drifts — by the time a screen uses 4 here, 6
   there and 12 everywhere else, no two gaps agree. Ink that needs to sit closer
   than 8 (a hairline, a label's own leading) is an optical offset inside one
   component, never a layout gap, and is written as such where it is used. */
export const space = {
  none: 0,
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
} as const;

export const metric = {
  radius: 16,
  radiusSm: 10,
  /** The inset used for a card's padding, the app bar and a screen's side
      margin. One value, so a screen's content and its title share a left edge. */
  pad: space.sm,
  tap: 44,
  /** The tab row's own height. The device's bottom safe-area inset is added
      beneath it at render (`TabBar`), so this figure is the tabs' room and not
      the bar's total height. */
  tabbar: 72,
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
  /** A pushed screen's lead figure: a step below the tab hero, so the two tabs
      keep the loudest number in the app. */
  big: 30,
  beBig: 40,
  title: 22,
  heading: 17,
  body: 15,
  small: 14,
  label: 13,
  tiny: 12,
  /** A card's own figure — a stat value, a holding's value, a goal's name. It
      sits between `title` and `big`, where the cards drew 26 by hand before the
      ramp had a name for it. */
  figure: 26,
} as const;

/* Motion.

   The prototype sets one speed (`.18s`) on every transition and gives the sheet
   a slightly longer rise (`.22s`, `cubic-bezier(.2,.9,.3,1)`); this carries the
   same numbers so the app feels like the prototype rather than merely resembling
   it. Durations are short on purpose — motion here is a hint that something
   changed, not a performance, and a figure must never wait on an animation to
   become readable. */
export const motion = {
  /** The everyday transition: a tab change, a screen change, a state flip. */
  speed: 180,
  /** The sheet's own rise, a touch slower so it reads as heavier than a fade. */
  sheet: 220,
  /** How long a figure takes to count from its old value to its new one. */
  figure: 320,
} as const;

/** Money wants columns to line up. Satoshi's default figures are proportional —
    a "1" is narrower than a "4" — so a stack of amounts comes out ragged and
    hard to compare at a glance. Tabular figures give every digit the same
    advance, which is the whole point of a ledger. Applied to figures, not to
    prose, because tabular digits are wider and would loosen running text. */
export const tabular = { fontVariant: ['tabular-nums'] } as const;
