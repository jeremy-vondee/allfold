import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const src = readFileSync(new URL('../src/screens/InsightsScreen.tsx', import.meta.url), 'utf8');

test('a tapped title clears the strip touch flags before it selects', () => {
  // The bar's `onTouchStart` sets both flags so a finger turning the row is not
  // fought by the pager's follow listener. A tap fires that same touchstart and
  // then never scrolls the strip, so the settle timer that clears them never
  // runs — and the follow listener bailed for good. On a phone that read as "the
  // title turns blue but the highlight does not move to it" (measured: the
  // strip's scrollLeft 429 before and after a tap, the tapped title blue and the
  // old one still under the chip). A press is not a drag, so it must clear them.
  const at = src.indexOf('onSelect(i)');
  assert.ok(at > 0, 'the strip press handler is missing');
  const before = src.slice(Math.max(0, at - 600), at);
  assert.match(before, /userDriving\.current = false/, 'the tap must clear userDriving');
  assert.match(before, /selfDriven\.current = false/, 'the tap must clear selfDriven');
});

test('the follow listener still yields while the strip is being dragged', () => {
  // The clearing above is only safe because the listener keeps its own guard:
  // without it, a finger on the bar and a pager scroll would fight each frame.
  const follow = src.slice(src.indexOf('follow.addListener'), src.indexOf('return () => follow.removeListener'));
  assert.match(follow, /if \(selfDriven\.current\) return;/, 'the follow listener must yield to the strip');
});
