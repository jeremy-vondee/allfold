/* Error text a user can read must be plain English, not internal jargon.

   `LockScreen` and `SecurityScreen` render `e.message` straight into the screen,
   `ImportScreen` and `BackupScreen` do the same through `Notice`, and
   `InvestScreen` interpolates `quotesError` into a sentence. So whatever a
   `throw` says in the modules below is *user copy*, not a log line — and it was
   shipped as `sync: this platform has no CSPRNG`, which tells the user nothing
   they can act on and leaks a module tag that means nothing to them.

   Two rules, both structural rather than a list of banned sentences:

   1. no internal vocabulary — module prefixes, algorithm names, protocol words,
      HTTP status codes, archive formats, or a raw JS value (`null`, `NaN`);
   2. every message is a sentence — it starts with a capital and ends with a
      full stop — so it reads as a sentence wherever it is dropped in.

   Only the modules that produce user-facing text are scanned. `argon2.ts`,
   `blake2b.ts`, `nav.tsx`, `ThemeProvider.tsx`, `AppState.tsx` and `demo.ts`
   throw programmer errors (a bad parameter, a hook used outside its provider, a
   seed lookup that should always hit). Those are deliberately technical and are
   never rendered; `vault.ts` refuses a hostile KDF record *before* calling into
   `argon2.ts`, so those asserts cannot surface either. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('../src/', import.meta.url).pathname;

/** The modules whose thrown messages are displayed to a user. */
const USER_FACING = [
  'logic/vault.ts',
  'logic/secureStore.ts',
  'logic/backup.ts',
  'logic/xlsx.ts',
  'logic/rates.ts',
  'logic/quotes.ts',
  'logic/dividends.ts',
  'state/AppState.tsx',
];

/** Words that belong in a log, never on a screen. */
const JARGON = [
  ['a module tag', /\b(?:sync|secure|demo|argon2|blake2b):/],
  ['a crypto primitive', /\b(?:CSPRNG|WebCrypto|AES|GCM|argon2|blake2b|KDF|nonce|salt|ciphertext|keystream)\b/i],
  ['a protocol detail', /\bHTTP\b|\bZIP\b|\bstatus\s*\d{3}\b/i],
  ['a raw JS value', /\b(?:null|undefined|NaN|Infinity)\b/],
  ['a code identifier', /\b(?:baseSeq|kdfParams|wrappedKey|Uint8Array|DataView|BufferSource)\b/],
];

/** Every `new Error(...)` argument in a file, as written. Both quote styles are
    read, so a template literal is inspected for its fixed words (its `${...}`
    holes are skipped by taking the literal text around them). */
function errorMessages(file) {
  const text = readFileSync(join(SRC, file), 'utf8');
  // A hook used outside its provider is a programmer error, never rendered.
  const scanned = text.replace(/new Error\(['"]use\w+ must be used inside[^'"]*['"]\)/g, '');
  const out = [];
  for (const m of scanned.matchAll(/new Error\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) {
    const raw = m[2];
    // Drop `${...}` interpolations: a symbol or a currency name is fine, and it
    // is the surrounding wording this test is about.
    out.push(raw.replace(/\$\{[^}]*\}/g, '…').replace(/\\'/g, "'"));
  }
  return out;
}

test('no user-facing error message carries internal jargon', () => {
  const offenders = [];
  for (const file of USER_FACING) {
    for (const msg of errorMessages(file)) {
      for (const [what, pattern] of JARGON) {
        const hit = msg.match(pattern);
        if (hit) offenders.push(`${file}: ${what} (${hit[0]}) in "${msg}"`);
      }
    }
  }
  assert.deepEqual(offenders, [], `technical text would be shown to the user:\n  ${offenders.join('\n  ')}`);
});

test('every user-facing error message reads as a sentence', () => {
  const offenders = [];
  for (const file of USER_FACING) {
    for (const msg of errorMessages(file)) {
      if (!/^[A-Z“"]/.test(msg)) offenders.push(`${file}: does not start with a capital — "${msg}"`);
      if (!/[.!?]$/.test(msg)) offenders.push(`${file}: does not end with a full stop — "${msg}"`);
    }
  }
  assert.deepEqual(offenders, [], `messages that are not sentences:\n  ${offenders.join('\n  ')}`);
});

test('a user-facing error message stays short enough to read on a phone', () => {
  // Brevity is part of being readable: a message that wraps to four lines in a
  // sheet is not read at all. 72 characters is the width of the lock screen's
  // error line at the default type scale, so anything longer wraps.
  const MAX = 72;
  const offenders = [];
  for (const file of USER_FACING) {
    for (const msg of errorMessages(file)) {
      // `${...}` was already collapsed to `…`, so a length is comparable.
      if (msg.length > MAX) offenders.push(`${file}: ${msg.length} chars — "${msg}"`);
    }
  }
  assert.deepEqual(offenders, [], `messages too long to read on a phone (max ${MAX}):\n  ${offenders.join('\n  ')}`);
});

test('a failure whose detail was cut from the message keeps it as a cause', () => {
  // The other half of keeping messages short: the detail must go somewhere, or
  // shortening the message is just losing information. Any throw in the scanned
  // modules that names a technical fact — a status, a byte count, a symbol, a
  // KDF — must carry a `cause`, which is what the diagnostics log records.
  // A plain sentence with no technical fact in it needs no cause.
  const TECHNICAL = /HTTP|status|byte|bytes|symbol|kdf|KDF|method|cap\b|expected|declares|length/i;
  const offenders = [];
  for (const file of USER_FACING) {
    const text = readFileSync(join(SRC, file), 'utf8');
    for (const m of text.matchAll(/new Error\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1(\s*,\s*\{([\s\S]{0,400}?)\})?\s*\)/g)) {
      const msg = m[2].replace(/\$\{[^}]*\}/g, '…');
      const hasCause = Boolean(m[3]);
      if (TECHNICAL.test(msg) && !hasCause) {
        offenders.push(`${file}: names a technical fact but has no cause — "${msg}"`);
      }
    }
  }
  assert.deepEqual(offenders, [], `detail was cut from a message and not kept:\n  ${offenders.join('\n  ')}`);
});

test('a screen never re-adds a technical prefix to an error it shows', () => {
  // The other half of the bug: even a clean message is undone by a wrapper that
  // prints the error class, a module tag or the raw object.
  const screens = [
    'screens/LockScreen.tsx',
    'screens/SecurityScreen.tsx',
    'screens/ImportScreen.tsx',
    'screens/BackupScreen.tsx',
    'screens/InvestScreen.tsx',
    'screens/SettingsScreen.tsx',
  ];
  const offenders = [];
  for (const file of screens) {
    const text = readFileSync(join(SRC, file), 'utf8');
    for (const [what, pattern] of [
      ['the error class', /String\(\s*e(?:rr)?\s*\)|`\$\{\s*e(?:rr)?\s*\}`|\+\s*e(?:rr)?\b/],
      ['a JSON dump', /JSON\.stringify\(\s*e(?:rr)?\s*\)/],
    ]) {
      if (pattern.test(text)) offenders.push(`${file}: prints ${what}`);
    }
  }
  assert.deepEqual(offenders, [], `an error is shown with its internals:\n  ${offenders.join('\n  ')}`);
});
