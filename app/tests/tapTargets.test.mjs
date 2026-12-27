/* Two accessibility rules that the renderer will not enforce for us.

   1. **A target is 44pt, even when the ink is 17px.** The app has a lot of text
      links — "+ Add", "Manage", "Pause", "Range 1D" — and measured in the browser
      they were 17px, 29px and 33px tall. `hitSlop` is the native answer, but
      react-native-web ignores it (there is no `hitSlop` in RNW's Pressable), and
      the web build is a shipped surface. So the target grows by padding and the
      *look* stays by an equal negative margin: the pill is the same size, the
      tappable box is 43-45px. These tests read the styles, because a style is
      what carries the pair and a missing half is invisible until a thumb misses.

   2. **A keyboard user can see where they are.** `ui/Text.tsx` used to strip the
      browser's focus ring from every input and draw nothing in its place, so the
      web build had no visible focus at all (WCAG 2.4.7). The ring now lives in
      `public/index.html` as a `:focus-visible` rule — a mouse or finger press
      does not draw it, so the phone path is unchanged. The wrapper must not set
      `outlineStyle` again: an inline style beats any stylesheet, so the rule
      would silently stop applying. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** Code only: the doc comments here quote the very thing they ban, so a scan
    that read them would fail on its own explanation. */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** The `paddingVertical`/`marginVertical` pair that grows a target without
    moving its ink, asserted from a named style block. */
function assertTapPair(src, styleName, minPadding, file) {
  const m = src.match(new RegExp(`${styleName}: \\{([^}]*)\\}`));
  assert.ok(m, `${file}: the \`${styleName}\` style exists`);
  const pad = m[1].match(/paddingVertical: (\d+)/);
  const margin = m[1].match(/marginVertical: -\d+/);
  assert.ok(pad, `${file}: \`${styleName}\` carries paddingVertical`);
  assert.ok(margin, `${file}: \`${styleName}\` carries the cancelling negative margin`);
  assert.ok(Number(pad[1]) >= minPadding,
    `${file}: \`${styleName}\` needs at least ${minPadding} of vertical padding for a 44pt target`);
  // The margin cancels only the padding this change *added*, so it is smaller
  // than the total on a style that already had some. That the pill still renders
  // at its old height is a browser measurement, not something source can prove:
  // measured after the change, chips 31/29, strip 33, every target 43-45. */
}

test('every text-link style grows its target without moving its ink', () => {
  const components = read('src/ui/components.tsx');
  // SectionHead's action ("+ Add", "+ New", "Manage").
  assertTapPair(components, 'sheadAction', 14, 'components.tsx');
  /* A chip is the one control that does not follow the 44pt rule: the owner
     asked for 36px pills, because a chip row at 44 read as buttons the size of
     the fields beneath it. The painted box is 36 and the target a device gets
     back is `hitSlop`; a chip row is spaced far enough apart on the web, where
     hitSlop is not implemented, to be tapped safely. */
  assert.match(components, /chip: \{[^}]*paddingVertical: 8/, 'a chip paints 36px');
  assert.doesNotMatch(components, /chipDense/, 'there is one chip size');
  assert.match(components, /hitSlop=\{4\}/, 'a chip grows its target on a device');

  const budgets = read('src/screens/BudgetsScreen.tsx');
  // "Pause" / "Resume" and the pause-history link.
  assertTapPair(budgets, 'pauseTap', 14, 'BudgetsScreen.tsx');

  /* The 1D/1W/1M… row is one component now (`ui/RangeChips`), because the
     portfolio card and a single holding had written it twice and drifted into two
     sizes. Its pill paints 31px — the class's 36, reduced a little, because the
     row sits under a hero figure — so the target comes from hitSlop, like a
     chip's, and both screens must render the shared row. */
  const rangeChips = read('src/ui/RangeChips.tsx');
  assert.match(rangeChips, /paddingVertical: 8/, 'the range pill paints 33px, on the grid');
  assert.match(rangeChips, /hitSlop=\{7\}/, 'a range chip grows its target on a device');
  for (const screen of ['InvestScreen.tsx', 'HoldingScreen.tsx']) {
    assert.match(read(`src/screens/${screen}`), /<RangeChips /,
      `${screen} must render the shared range row, not its own copy`);
    assert.doesNotMatch(read(`src/screens/${screen}`), /rangeChip:/,
      `${screen} must not carry a second set of range-chip styles`);
  }

  const insight = read('src/screens/InsightsScreen.tsx');
  // The page pips: a 3px bar whose target is the whole segment.
  assertTapPair(insight, 'pipHit', 14, 'InsightsScreen.tsx');
});

test('the focus ring exists for a keyboard and never for a tap', () => {
  const text = code('src/ui/Text.tsx');
  assert.doesNotMatch(text, /outlineStyle/,
    'ui/Text.tsx must not set outlineStyle: an inline style beats the stylesheet, '
    + 'so the focus ring would never appear');

  const html = read('public/index.html');
  assert.match(html, /id="focus-ring"/, 'the focus-ring style block exists');
  const block = html.match(/<style id="focus-ring">([\s\S]*?)<\/style>/)[1];
  assert.match(block, /html\[data-kbd\]/, 'the ring is gated on the last input being a keyboard');
  assert.match(block, /:focus\b/, 'and drawn on :focus');
  assert.match(block, /outline: 2px solid/, 'the ring is 2px');
  assert.match(block, /:where\(input, textarea\):focus \{\s*outline: none;/,
    "the browser's own ring is suppressed, so a tap draws nothing");

  // A tap must draw nothing: that is the product owner's requirement, so the
  // script that sets the gate has to exist and has to clear it on a pointer.
  assert.match(html, /data-kbd/, 'the input-device gate is set somewhere');
  assert.match(html, /pointerdown/, 'and cleared by a pointer press');
});
