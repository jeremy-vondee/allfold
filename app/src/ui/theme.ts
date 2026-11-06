/* Allfold — design tokens.

   One place for colour, spacing and type, so a theme is a data change rather
   than a hunt through components. The palette is the prototype's, which is
   dark by default: a finance app is often opened at night. */

export const theme = {
  color: {
    bg: '#0b1120',
    surface: '#141d31',
    surfaceHigh: '#1b2740',
    border: '#243149',
    text: '#f2f5fa',
    textMuted: '#94a3b8',
    textFaint: '#64748b',
    accent: '#2f6bff',
    positive: '#22c55e',
    negative: '#f04438',
    warning: '#f59e0b',
    crypto: '#f7931a',
  },
  space: (n: number) => n * 4,
  radius: { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 },
  font: {
    /** Sizes in points. The hero figure is the largest thing on a screen. */
    hero: 40,
    title: 26,
    heading: 18,
    body: 15,
    small: 13,
    tiny: 11,
  },
  /** The gap under a sticky header, so content clears it. */
  headerHeight: 56,
} as const;

/** Wallet tints, so a wallet keeps the same colour wherever it appears. */
export function tintFor(tint: string): string {
  return tint;
}
