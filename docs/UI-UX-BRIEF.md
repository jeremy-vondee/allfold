# Allfold — UI/UX Design Brief

> Derived from `app/src/ui/theme.ts` and `app/src/ui/components.tsx`, and from the
> Phase 0 clickable prototype they were originally ported from (since removed).
> The app is now the design of record — **except** for the three deliberate
> divergences from the prototype recorded in §7.

## 1. Intent

Allfold should feel like a **calm ledger**: dense with numbers, never shouting.
The money is the subject; the chrome gets out of its way. It is a *finance* app,
so legibility and trust outrank decoration — a figure you cannot read is a bug,
and a figure that looks like it might be wrong is worse.

Two consequences run through everything:

- **Themes follow the system.** Light, dark and system are offered; the app
  follows the system preference by default, and light or dark is one tap away in
  Settings with the choice sticking. The design is drawn so the dark palette
  reads as the "native" look — a near-black ground (`#0b0e14`) — while the light
  palette is a first-class equal, not an afterthought.
- **AA contrast, always, both themes.** Colour is a signal here (green = in, red
  = out), so it has to be legible. Several palette values were darkened in
  service of this; see §5.

## 2. Tokens (`ui/theme.ts`)

Every colour, radius, space and size is a named token. A component never
hard-codes a hex value, so a theme change is a data change.

**Colour families** (light / dark): `bg`, `surface` / `surface2` / `surface3`,
`text` / `text2` / `text3`, `border`, `separator`, `surfacePress`, `scrim`,
`accent` / `accentInk` / `accentSoft`, `pos` / `posSoft`, `neg` / `negSoft`,
`warn`, and `hero` (the flat brand panel).

**Metrics:**

| Token | Value | Use |
|-------|-------|-----|
| `radius` | 16 | Cards, sheets |
| `radiusSm` | 10 | Small controls |
| `pad` | 18 | Card padding, app bar, screen side margin — **one value, so every left edge lines up** |
| `tap` | 44 | Minimum touch target |
| `tabbar` | 74 | Tab bar height, including the home-indicator allowance |
| `headerHeight` | 56 | App bar |

> Spacing is **loosened from the prototype on purpose**: its 16px insets and 12px
> gaps read as cramped on a phone; the app uses `pad` = 18 and slightly larger
> card/row/hero gaps. Colours are the prototype's verbatim — only the air differs.

**Type ramp** — a closed set, floor at 12 (below that text stops being readable
on a phone; the old ramp reached 10, and screens then hand-rolled 9s):

`hero 34` · `beBig 40` · `title 22` · `heading 17` · `body 15` · `small 14` ·
`label 13` · `tiny 12`.

**Font:** Satoshi, self-hosted, with named weights (`regular 400`, `medium 500`,
`bold 700`, `black 900`) — no platform-faked bold.

**Figures use tabular numerals** (`fontVariant: ['tabular-nums']`): Satoshi's
default figures are proportional, so a stack of amounts comes out ragged; tabular
figures give every digit the same advance. Applied to figures, **not to prose**,
because tabular digits are wider and would loosen running text.

## 3. Visual language

- **Cards are the unit of layout.** A screen is a stack of cards; a card is a list
  of rows. A hairline `separator` (a step quieter than `border`) keeps a list
  reading as *one* surface rather than a stack of boxes.
- **The hero panel** leads each main screen: one **flat** brand blue
  (`#2f6bff`), carrying the screen's primary total and a row of sub-figures. Flat
  by decision, not a gradient.
- **Surfaces rise in small steps** (`surface` → `surface2` → `surface3`), and a
  press uses `surfacePress` so a press on a nested card does not collide with the
  nested card's own ground.
- **On web the app is shown at phone width**, in a deliberately square 390×844
  frame — decoration on the preview, not part of the app.
- **Motion is restrained and always yields to reduced motion.** The prototype's
  one speed carries into the app (`theme.motion`): a screen fades and lifts when
  the place changes, a bottom sheet rises, and a figure that changes *shape* (a
  budget bar) eases to its new size. A transition never delays a readable figure
  or blocks a tap, and `useReducedMotion` (`ui/a11y.ts`) drops all of it — the
  change still lands in full, it just arrives without the movement
  (`ui/motion.tsx`).

## 4. Components (`ui/components.tsx`)

| Component | Role |
|-----------|------|
| `Card` | The container: one surface, one inset |
| `Hero` / `HeroAmount` / `HeroLabel` / `HeroRow` | The flat brand panel and its figures |
| `Row` | One line in a card: avatar, title, subtitle, trailing value |
| `Avatar` | An icon or initial on a tinted circle |
| `Chip` | A selectable label |
| `Pill` | A small status tag |
| `SectionHead` | A section title above a group |
| `Empty` | The empty state |
| `Divider` | A hairline |
| `Progress` | A bar that turns amber near a limit, red past it |
| `Figure` | A money figure, with the privacy blur applied |
| `MaybeHidden` | Wraps content the eye in the bar blurs |

Plus `forms.tsx` (inputs, pickers, switches) and `charts.tsx` (`Donut`, `Legend`,
`Sparkline`, `TrendChart`), all drawn with `react-native-svg`.

## 5. Colour, and why these values

Colour carries meaning, so it had to be legible. The palette's non-obvious
values, and the reason for each:

- **`accent` light = `#1f4fd8`, dark = `#5b8cff`.** The brand blue `#2f6bff`
  measured 4.49:1 on white and 3.94:1 on `accentSoft` — under AA where accent is
  text or an icon on a tinted surface, so it is deepened for text use.
- **`text2` / `text3`** were lifted in both themes to clear 4.5:1 on every surface
  the app draws (the old greys were 2.4–4.4:1) and to restore the order text →
  text2 → text3.
- **`pos` / `neg`** are the same hues darkened to clear 4.5:1 everywhere —
  colour is the primary in/out signal, so it must read.
- **`warn`** was the least readable text in the app (amber at 1.9:1); a darker
  amber keeps the "caution" reading and clears AA.

### The hero's own foreground

The hero is the logo's normal blue `#2f6bff`, a **mid-tone**, and this constrains
its foreground, so the hero uses its own constants rather than the theme's
green/red:

- `HERO_INK = #ffffff` — white measures **4.50:1** on this blue (AA at normal
  size); dark ink is only 4.29:1, so white wins.
- `HERO_POS = #7ff2b3` / `HERO_NEG = #ffc9cd` — the prototype's lifted pair. On a
  fill this saturated **no** green or red reaches 4.5:1, so the figures lean on
  being larger than body text and on carrying a sign (+ / −) as well as a colour.

If AA on the hero figures is ever required, a slightly deeper shade of the same
hue (e.g. `#2554c8`) gives white 6.6:1 and both figures over 4.5:1.

## 6. The brand mark

The logo lives in `design/logo/` (`make_logo.py` generates the SVGs). Its blues:
`LIT #6a97ff` (the lit face), `MID #2f6bff` (the brand accent — the app's brand
blue), `SHADOW #1e4fd6`, `DEEP #163a9e`. App icons are `app/assets/icon.png`
(full-bleed and square on purpose — the OS applies its own rounded mask) and
`app/assets/adaptive-icon.png` (Android's transparent foreground).

## 7. The three deliberate divergences from the prototype

The Phase 0 prototype had bugs, and copying them faithfully would have copied the
bug. The app deliberately differs in exactly three places (`AGENTS.md`):

1. **Symbol placement** — no hard-coded `SYMBOL_AFTER` list; placement comes from
   ICU for all 166 currencies.
2. **The add button** — the prototype's centred, notched button with tab gutters
   is **not** copied. The app floats the button at the bar's right end, clear of
   the bar, with no notch and no gutters.
3. **Spacing** — loosened from the prototype (§2). Colours are still verbatim.

## 8. Accessibility

- **AA contrast** in both themes (the reason for the darkened values in §5).
- **Touch targets** at least `metric.tap` (44px).
- **Reduced motion** honoured.
- **Privacy:** the eye in the top bar blurs every figure at once (and the native
  build will hide on face-down). Blurring figures is a trust feature, not a
  gimmick.
