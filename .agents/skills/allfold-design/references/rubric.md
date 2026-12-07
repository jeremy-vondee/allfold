# The ten dimensions, in detail

The rubric is `ios-design-review`'s, ported. The iOS version scores screenshots
from a device daemon; this one scores source plus a measured web build, because
that is what this workspace can prove. Where the two disagree, the measurement
wins.

**Score bands.** 8-10 solid, 5-7 needs work, ≤4 broken. A score under 7 must come
with (a) the evidence, and (b) the trade-off — what it costs to fix. The user
decides; a rubric is not a mandate.

**One leverage fix per dimension.** A review that lists twenty small things and
no priorities is not a review. For each dimension name the single change that
would move the score most.

---

## 1. Typography hierarchy

**Good:** one closed ramp, every size from it, no literal font sizes anywhere,
nothing below 12px, line height set for body and rows, and a clear jump between
levels (display → title → heading → body → label).

**How to check.** Read `type` in `src/ui/theme.ts` — that is the ramp, and it is
the only source. Then `grep -n "fontSize: [0-9]" src/` for literals: a hand-rolled
size is the finding, because it will not move when the ramp moves. `11` is a
failure even though it "fits": the ramp documents 12 as the floor.

**Typical failures.** A screen that reaches for `fontSize: 11` to make a label
fit; a heading that uses the same size as body and relies on weight alone; body
text with no `lineHeight` (RN's default is ~1.2, tighter than print).

**Do not** judge "bold" by `font-weight`. The app's faces are separate families
(`Satoshi_500Medium`, `Satoshi_700Bold`) and both report `font-weight: 400`;
check `fontFamily`.

## 2. Spacing rhythm

**Good:** `metric.pad` (18) is the one horizontal inset for cards, bars, sheets
and screen margins, so every left edge lines up; vertical gaps come from tokens;
safe-area insets are respected at the top and bottom.

**How to check.** `grep -n "paddingHorizontal: 1[0-9]" src/` — a literal 16 is the
classic regression (the prototype's cramped value). Check the first child of a
top-level screen: a screen that starts with a bare `Card` needs its own top
padding, because `SectionHead` and `Hero` bring a margin and a `Card` does not.

**On the grid.** 18 is not on the 4pt or 8pt grid. That is deliberate — the
product owner asked for more air than the prototype's 16 — so *consistency* is
the standard here, not grid purity. Do not "correct" 18 to 16 or 20.

## 3. Colour hierarchy

**Good:** one accent for the primary action; `text → text2 → text3` in that
order (secondary never lighter than tertiary); destructive visibly distinct;
both themes correct; every text/background pair meets its threshold.

**Thresholds.** Body text 4.5:1; large text (≥18.66px bold or ≥24px) 3:1; UI
boundaries and icons 3:1. A figure that carries meaning (a gain, a budget state)
is body text, not decoration.

**How to check.** Resolve the token, resolve the surface it is *actually* drawn
on, compute. Do not trust a comment that claims a ratio — the hero's own comment
claimed AA at 4.50, which is the boundary and rounds to a fail. Run the walker in
`allfold-verify` for the whole app at once.

**Typical failures.** A tinted figure on a saturated fill (green/red on brand
blue cannot reach 4.5 — nothing is lighter than white); a `text2` lighter than
`text3`, which makes "secondary" read as disabled; a status carried only by
colour.

## 4. Touch targets

**Good:** every interactive element ≥44×44pt, including text links, chips, icon
buttons and switch rows. The *ink* may be 17px; the *target* may not.

**How to check.** `scripts/measure-targets.mjs` sweeps the live build and prints
every control under 44. Reading source alone under-reports: a `Pressable` around
a 17px `Text` is a 17px target no matter how it looks.

**The one way to fix it.** `paddingVertical` raised and cancelled by the same
negative `marginVertical`. Not `hitSlop` — react-native-web has no
implementation of it, so on the web build it is a no-op.

**A target can be the right size and still be covered.** The sweep measures
boxes, not occlusion, so it reported PASS on a build where the floating **+**
sat on top of the last row's toggle, chevron and progress bar on every scrollable
screen: the content padding cleared the *button's underside* but not its 64px
height. Whenever something floats, check what it floats over — the bottom-right
of the last visible row is where it lands. Content needs `tab bar + button + air`
of bottom padding, not a round number.

## 5. States

**Good:** every async surface has a loading state that does not flash an empty
layout; every list has an empty state that names what will appear and offers one
way to fill it; every failure has a message that says what to do next; success is
visible without a modal.

**How to check.** For each screen, find the branch where the data is empty, the
branch where it failed, and the branch where it is still loading. If one is
missing, that is the finding. An empty state reading "No transactions yet." with
no action fails.

**Typical failures.** A dead end that should be a prerequisite: "Add a holding"
that refuses because there is no account yet, with no way to create one. The fix
shape is `investPrerequisite()` — offer the missing step, not the error.

## 6. Accessibility

Full detail in `references/accessibility.md`. The short version: label, role and
state on every control; a visible focus indicator for a keyboard; reduced motion
honoured; 44pt targets; never colour alone; no role that Android will reject.

## 7. Animation discipline

**Good:** durations from `theme.motion` (180ms UI, 220ms sheet), at most two
things moving at once, every animation dropped under `useReducedMotion`, and
nothing that delays a readable figure or swallows a tap.

**How to check.** `grep -n "Animated\.\|withTiming\|duration" src/` and read each
call site for a `useReducedMotion` guard. A transition that runs *during* a data
change must not be the thing that makes the number appear — the figure lands, then
moves.

**The known trap.** `Animated.createAnimatedComponent(Text)` compiles and
animates nothing, because `ui/Text.tsx` does not forward a ref. The one animation
that needs a text node uses `Animated.Text` with the font set explicitly.

## 8. iOS idiom

**Good:** sheets rise from the bottom and drag to dismiss; navigation is a real
back-stack; a screen pushed from a sheet returns to the sheet, not the tab;
controls look like controls (a segmented choice, a switch, a list row).

**How to check.** Compare the interaction against `references/patterns.md`. The
question is not "is this Material?" but "would this feel wrong on an iPhone?".

**Known deliberate deviations** — report them, do not "fix" them: a floating
action button (iOS prefers a bar action), tracked uppercase section heads (iOS
prefers sentence case), no swipe-to-delete. Each is a design-language decision
recorded in `AGENTS.md`.

## 9. Information density

**Good:** one idea per screen; long lists capped (`CappedList`, never a bare
`.map`); no horizontal scrolling of content; the primary action reachable without
scrolling past everything else.

**How to check.** `tests/listCaps.test.mjs` names the lists that must be capped.
Read a screen's *total* row count, not each list: several capped lists still add
up. A screen that builds thousands of nodes freezes, and taps during the freeze
are swallowed — which the user reports as "the buttons are slow".

## 10. AI slop

**Good:** flat brand surfaces, real-looking data, type that earns its hierarchy,
no gradient used as decoration, no lorem, no invented metrics, no emoji as
decoration (as *icons* they are a deliberate, locked choice).

**The tells to look for.** A hero with a purple gradient; a card with a glow;
"New ✨" badges; three-column feature grids on a phone screen; placeholder copy
("Track your spending effortlessly"); numbers that do not add up because they were
invented; a second accent colour that exists only to add variety.

**The test.** Would a designer at a company you respect ship this? If the answer
needs a caveat, the caveat is the finding.
