/* Allfold — the 8pt grid.

   Every layout gap is a multiple of 8: padding, margin and gap, in the token
   scale and in the literals the screens write. The rule is a *test* rather than a
   note in a style guide because drift is invisible — one `paddingVertical: 12`
   looks fine alone and wrong next to a `16`.

   Values from 1 to 3 are allowed: they are hairline strokes and optical nudges
   inside one component, below the smallest grid step, and rounding them up to 8
   would move text off its baseline rather than onto the rhythm. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { metric, space } from '../src/ui/theme.ts';

const SPACING = /(?<![\w.])(padding|margin)(Top|Bottom|Left|Right|Horizontal|Vertical)?|gap|rowGap|columnGap/;

/** Every `.ts`/`.tsx` under `src`, so a new screen is covered without a list. */
function sources(dir = 'src') {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

test('every step of the spacing scale is a multiple of 8', () => {
  for (const [name, value] of Object.entries(space)) {
    assert.equal(value % 8, 0, `space.${name} is ${value}`);
  }
});

test('the screen inset and the tap target are on the grid or an accessibility floor', () => {
  assert.equal(metric.pad % 8, 0, 'metric.pad');
  // 44 is the WCAG/Apple minimum target and is deliberately not 8.
  assert.equal(metric.tap, 44);
});

test('no padding, margin or gap literal sits between the grid steps', () => {
  const bad = [];
  for (const file of sources()) {
    for (const [i, line] of readFileSync(file, 'utf8').split('\n').entries()) {
      const m = line.match(/(?<![\w.])((?:padding|margin)\w*|gap|rowGap|columnGap)\s*:\s*(\d+)\b/);
      if (!m) continue;
      const value = Number(m[2]);
      if (value <= 3) continue;
      if (value % 8 !== 0) bad.push(`${file}:${i + 1} ${m[1]}: ${value}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the spacing rule reads only layout props, not ink', () => {
  // A guard against a future sweep that quietly widens to widths and radii: the
  // regex is the contract, so pin it against a line it must not match.
  assert.equal(SPACING.test('borderRadius: 10'), false);
  assert.equal(SPACING.test('gap: 16'), true);
});
