# Accessibility (WCAG 2.2 AA, mapped to React Native)

POUR — Perceivable, Operable, Understandable, Robust. Everything below is one of
those four, expressed in props this app actually has.

## The mapping that matters

| Need | Web | iOS | Android | **This app (RN)** |
|---|---|---|---|---|
| Name | `aria-label` / `<label>` | `.accessibilityLabel` | `contentDescription` | `accessibilityLabel` |
| Hint | `aria-describedby` | `.accessibilityHint` | `stateDescription` | `accessibilityHint` |
| Role | `role="button"` | `.isButton` trait | `Role.Button` | `accessibilityRole="button"` |
| State | `aria-selected` | `.isSelected` | `selected` | `accessibilityState={{ selected }}` |
| Live update | `aria-live` | `AccessibilityNotification` | `liveRegion` | `accessibilityLiveRegion` (Android), `announceForAccessibility` |
| Web landmark | `role="navigation"` | — | — | **`role=`, never `accessibilityRole`** |

**The role trap.** `accessibilityRole` is typed `| string`, so `tsc` accepts a
web-only role. React Native Web ignores it; Android throws
`IllegalArgumentException: Invalid accessibility role value` and takes the screen
down — while the browser looks perfect. Web landmark roles go on `role=`, which
maps through Android's separate web-`Role` enum. `tests/a11y.test.mjs` scans every
literal against RN's native enum.

## Contrast

- **Body text 4.5:1**, large text (≥18.66px bold / ≥24px) 3:1, UI boundaries 3:1.
- **Measure, never trust a comment.** Resolve the token and the surface.
- **A saturated fill is a trap.** On the brand blue `#2f6bff`, white measures
  **4.50** — AA exactly, which rounds to a fail — and no green or red can reach
  4.5, because nothing is lighter than white. Deepening the fill is the only
  lever: `#1f4fd8` gives white 6.63 / green 4.81 / red 4.57.
- **Translucency is MANUAL.** Text over a blur or a gradient depends on what is
  behind it; mark it MANUAL with how to check.

Measured on 2026-11-29 (390×844, both themes) — a snapshot to re-measure, not a
promise:

| Pair | Ratio | Verdict |
|---|---|---|
| white on `#2f6bff` (hero) | 4.50 | fails by rounding |
| hero green `#7ff2b3` on hero | 3.27 | fails |
| hero red `#ffc9cd` on hero | 3.10 | fails |
| `text2` on every surface | 6.73 worst | passes |

## Target size

- **44×44pt** for anything interactive; WCAG 2.2 SC 2.5.8's 24×24 CSS px is a
  floor, not the goal, on a phone.
- **`hitSlop` does not exist in react-native-web.** Measured: a point 12px above
  a 17px link did not hit it. Grow `paddingVertical`, cancel with the same
  negative `marginVertical`.
- Text links are the usual offender: `+ Add`, `Manage`, `Pause`, `Add` all
  measured 17px tall before the fix.

## Focus

- **A keyboard user must see where they are** (SC 2.4.7). The app draws no ring
  for a tap, by request, and a ring for a keyboard, by gate:
  `html[data-kbd]` set by Tab/arrows, cleared by `pointerdown`.
- **Do not set `outlineStyle` inline.** An inline style beats any stylesheet, so
  the rule silently stops applying.
- **`:focus-visible` is not enough here** — a clicked text input matches it, which
  is exactly the box the product owner asked to remove.
- **Known gap:** RNW renders `div[role=button]` with no `tabIndex`, so `Tab` lands
  on `<body>`; the ring is correct but little is reachable with it. Report it; do
  not claim keyboard operability.

## Screen-reader semantics

- **Every control has a label**, and the label is the action ("Pause the Groceries
  budget"), not the glyph.
- **Icon-only controls always have a label**; a bare glyph is unreadable.
- **State goes in `accessibilityState`**, not in the label text.
- **Headings are `accessibilityRole="header"`** with `aria-level` for depth, so
  the screen has landmarks.
- **A chip that draws a figure passes both** `label` (the spoken name) and
  `labelNode` (the `Figure`) — they must not drift.
- **Announce what changed** when a save succeeds and the result is off-screen.
  Keep it short; do not move focus.

## Motion

- `useReducedMotion` (`ui/a11y.ts`) gates **every** animation. The change still
  lands in full; it arrives without the movement.
- The RNW `Switch` animates in its own stylesheet, so a JS flag cannot reach it —
  `public/index.html` has a `prefers-reduced-motion` media query for exactly that
  track.

## Modals and sheets

- A sheet must **contain** focus while open and release it on close (SC 2.1.2).
  The app's sheets ride the nav stack, so Back returns to where the user was —
  verify that, because a modal that dumps the user on a tab behind it fails.
- **`Escape` closes.** Check it; RNW does not do it for free.

## Never

- **Colour alone** for status (a red border with no message).
- **A placeholder as the only label** — it disappears when typing.
- **A `<div>`/`View` with an `onPress` and no role** — it is invisible to a screen
  reader.
- **A role outside RN's native enum.**
- **Text smaller than 12**, however well it fits.

## Checklist (walk it per screen)

- [ ] Every control: label, role, state.
- [ ] Every icon-only control: descriptive label.
- [ ] Headings carry `header` + level.
- [ ] Targets ≥44pt, measured.
- [ ] Contrast measured on the real surface, both themes.
- [ ] Status never colour-only.
- [ ] Focus visible for a keyboard; ring not removed inline.
- [ ] Reduced motion honoured by every animation.
- [ ] Sheets contain focus, close on Escape, return to their origin.
- [ ] Body text ≥12 with a sane line height.
- [ ] No role outside RN's native enum.
