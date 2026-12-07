# Materials, layering and depth (Liquid Glass, honestly scoped)

`liquid-glass-design` documents iOS 26's `glassEffect`: a material that blurs what
is behind it, picks up colour from its surroundings, morphs between shapes and
responds to touch. React Native has no equivalent, and the app does not fake one.
What *does* port is the reasoning underneath it, which is older than iOS 26.

## What ports

- **Material belongs to chrome, not content.** Glass is for toolbars, sheets,
  floating controls and buttons — the things that hover over content. Content
  itself is opaque. The app's version of this is that the app bar, tab bar and
  sheets are their own surfaces, and the content behind them is never blurred.
- **One accent, used sparingly.** A tinted glass is for the *prominent* action;
  everything else is neutral. Two accents read as a theme, not a hierarchy.
- **Depth is a hierarchy, not a decoration.** A raised surface means "this floats
  above"; a flat surface means "this is the page". In this app depth comes from
  the surface tiers (`surface` → `surface2` → `surface3`) and from the sheet's
  rise, not from shadows or blurs.
- **Translucency must never cost contrast.** Apple's own guidance says text on
  glass must stay readable; the measurable form of that is 4.5:1 against the
  *worst* thing that can sit behind it. If you cannot name that thing, the answer
  is MANUAL, not "it looks fine".
- **Morph, do not cut.** When a control changes shape or place, it moves there —
  that is the whole idea of the morphing container. The app's `Progress` fill and
  the pager's slide are the same principle at a smaller scale.
- **Fewer materials, closer together.** Glass effects blend only when they share
  a container; many isolated ones look like noise. Translated: a row of chips
  should read as one control, which is why the compact chips have no outline and
  the *row* carries the selected state.

## What must not be done

- **Do not fake glass with `backdrop-filter`.** It was tried: `expo-blur`'s
  `BlurView` blurs a *rectangle* of whatever is behind it, producing a hard-edged
  grey box — it read as a rendering bug, not a material. It was removed.
- **Do not blur a wrapping `View` to hide figures.** The privacy blur goes on the
  `Text` itself (`filter: blur(9px)`); a `View` inside `<Text>` is invalid on
  native, and a blurred rectangle has visible edges.
- **Do not add a gradient to a brand surface.** The hero is one flat colour in
  both themes. A gradient there is the AI-slop tell, and it makes contrast
  unmeasurable.
- **Do not use translucency for the app bar over the privacy blur.** The overlay
  swallows taps, and the eye that turns hiding off lives in the bar — so the bar
  is rendered *outside* the blur.

## If the user asks for "more Apple"

In order of payoff, and each is measurable:

1. **Sentence-case section heads.** `BY WALLET` → `By wallet`. iOS uses title case
   for navigation and sentence case for labels; tracked uppercase is a web idiom.
2. **Move the primary action out of a floating button** and into the bar for that
   screen. iOS has no FAB; a floating action button is Material.
3. **Make lists feel like lists**: a row that opens something shows it (chevron or
   a press state), and destructive actions live behind a swipe or a sheet, not as
   a red button in the row.
4. **Large title that collapses on scroll**, if a screen has a natural title.
5. **Sheet detents** — a short sheet for a confirm, a tall one for a form.

Anything past that (real glass, morphing containers) needs a native build and a
design decision; it is not a CSS change.
