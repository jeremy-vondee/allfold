/* What a device needs that the browser never asked for.

   The app opens in the browser and would not open on the phone. Two causes were
   found by reading the platform split rather than by guessing:

   1. **The fonts were WOFF2.** `expo-font`'s Android loader hands the file to
      `Typeface.createFromAsset`, which parses TrueType and OpenType and nothing
      else (its own extension check is `\.(ttf|otf)$`). Every face failed to load
      on a device, so the whole app drew in the system face — silently, because
      the fallback exists so a bad font never bricks the app.
   2. **Module-evaluation throws are unrecoverable.** A release build has no red
      box: anything that throws while a module is being evaluated takes the
      process down and the user sees "Allfold keeps stopping", which names no
      cause. The task registration and the SQLite open now cannot do that, and a
      failed import renders the message instead.

   These are source-shape and asset checks, because the behaviour they guard can
   only be seen on a device. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const bytes = (p) => readFileSync(new URL(p, import.meta.url));

test('a device is given TTF, because that is all expo-font can parse there', () => {
  const native = read('../src/ui/fonts.native.ts');
  const web = read('../src/ui/fonts.ts');

  assert.doesNotMatch(native, /\.woff2'/, 'no WOFF2 reaches the native font loader');
  for (const w of [400, 500, 700, 900]) {
    assert.match(native, new RegExp(`satoshi-${w}\\.ttf`), `weight ${w} has a TTF`);
    assert.match(web, new RegExp(`satoshi-${w}\\.woff2`), `weight ${w} keeps its WOFF2 on the web`);

    // A real font file, not a renamed one: an sfnt starts 00 01 00 00.
    const head = bytes(`../assets/fonts/satoshi-${w}.ttf`).subarray(0, 4);
    assert.deepEqual([...head], [0x00, 0x01, 0x00, 0x00], `satoshi-${w}.ttf is a TrueType file`);
  }
});

test('the two font maps name the same four faces', () => {
  const keys = (src) => [...src.matchAll(/(Satoshi_\w+):/g)].map((m) => m[1]).sort();
  assert.deepEqual(keys(read('../src/ui/fonts.native.ts')), keys(read('../src/ui/fonts.ts')));
});

test('App asks for one font map, not four files', () => {
  const app = read('../App.tsx');
  assert.match(app, /useFonts\(FONTS\)/);
  assert.doesNotMatch(app, /assets\/fonts\/satoshi/, 'the files are chosen by Metro, not by the screen');
});

test('an import that throws shows the reason instead of taking the process down', () => {
  const entry = read('../index.js');
  assert.match(entry, /try \{\s*App = require\('\.\/App'\)\.default;/, 'the import is guarded');
  assert.match(entry, /Allfold could not start/, 'and the failure is drawn');
  assert.match(entry, /error\.stack \|\| error\.message/, 'with the message, not a blank screen');
});

test('nothing that runs while a module is evaluated can stop the app opening', () => {
  const rates = read('../src/logic/ratesRuntime.native.ts');
  assert.match(rates, /try \{\s*if \(!TaskManager\.isTaskDefined/, 'the task definition is guarded');

  const storage = read('../src/logic/storageRuntime.native.ts');
  assert.match(storage, /catch \(error\) \{\s*broken = true;/, 'a database that will not open falls back');
  assert.match(storage, /return memoryStore\(\)/, 'and the session still runs');
});
