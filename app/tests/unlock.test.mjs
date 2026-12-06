/* Allfold — what the app accepts as proof it is you.

   Two doors: the phone's own check (a fingerprint or a face, one switch) and the
   app's PIN. The failure modes are quiet — a switch nothing reads, a lock with no
   door on it — so the vocabulary is tested here and the screens are checked for
   actually using it.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  locksWith,
  readBiometrics,
  unlockWays,
  UNLOCK_KEY,
} from '../src/logic/unlock.ts';
import { AUTO_LOCK_KEY } from '../src/logic/autoLock.ts';
import { PIN_PARAMS } from '../src/logic/pin.ts';

const here = dirname(fileURLToPath(import.meta.url));
const source = (p) => readFileSync(join(here, '..', p), 'utf8');

test('biometrics are on unless the user turned them off', () => {
  // The permissive default is the one that cannot lock the owner out.
  assert.equal(readBiometrics(null), true);
  assert.equal(readBiometrics(''), true);
  assert.equal(readBiometrics('biometric'), true);
  // The older three-way value: only `pin` meant "the app's PIN instead".
  assert.equal(readBiometrics('either'), true);
  assert.equal(readBiometrics('pin'), false);
});

test('an unknown value is read as biometrics, not as a lock with no door', () => {
  for (const junk of ['face', 'BIOMETRIC', ' ', 'null', 'device']) {
    assert.equal(readBiometrics(junk), true, junk);
  }
});

test('the lock needs a way in, and either door is a way in', () => {
  assert.deepEqual(unlockWays({ biometrics: true, hasPin: true }), { bio: true, pin: true });
  assert.equal(locksWith({ bio: true, pin: false }), true);
  assert.equal(locksWith({ bio: false, pin: true }), true);
  assert.equal(locksWith({ bio: true, pin: true }), true);
  // Neither door: the app must not lock at all.
  assert.equal(locksWith({ bio: false, pin: false }), false);
});

test('the gate refuses to lock with nothing to open it', () => {
  // The guard lives in the mutation, not only in the switch: a hand-edited store
  // that turned biometrics off with no PIN would otherwise shut the ledger for
  // good.
  const security = source('src/state/Security.tsx');
  assert.match(security, /locksWith\(\s*unlockWays\(\{/);
  assert.match(security, /if \(!canLock\(\)\) return;/);
  // Read from the store, not from the render: a switch changed a moment ago must
  // still be honoured when the app locks.
  assert.match(security, /biometrics: readBiometrics\(inner\.get\(UNLOCK_KEY\)\)/);
});

test('the PIN is derived at the floor, on the calling thread', () => {
  // Four digits is thirteen bits: a heavier KDF buys minutes against a copy of
  // the record and costs the owner on every save and every unlock. The floor is
  // what makes the pad feel answered, and the keystore is what actually seals
  // the ledger — the PIN never unlocks it.
  assert.ok(PIN_PARAMS.memoryKiB <= 64, `memoryKiB ${PIN_PARAMS.memoryKiB}`);
  assert.equal(PIN_PARAMS.iterations, 1);
  const pin = source('src/logic/pin.ts');
  // A chunked derivation spends more time handing the thread back than hashing
  // at this size, and on Hermes each yield is a macrotask.
  assert.match(pin, /argon2\('argon2id'/);
  assert.doesNotMatch(pin, /import \{[^}]*argon2Async/);
});

test('the two security keys are separate', () => {
  // Sharing a key would let the lock period be read as an unlock choice.
  assert.notEqual(UNLOCK_KEY, AUTO_LOCK_KEY);
});

test('settings offers a PIN row and one biometrics switch, and no picker', () => {
  const settings = source('src/screens/SettingsScreen.tsx');
  assert.match(settings, /t\('security\.pin'\)/);
  assert.match(settings, /t\('security\.biometrics'\)/);
  assert.match(settings, /value=\{app\.settings\.unlock !== 'pin'\}/);
  // One switch, because a fingerprint and a face are one thing to the person
  // using them. The old three-way picker is gone.
  assert.doesNotMatch(settings, /UNLOCK_METHODS/);
  assert.doesNotMatch(settings, /security\.unlockEither/);
});

test('biometrics can be turned off with no PIN, and then the app does not lock', () => {
  // The owner's model: a lock is optional. Turning biometrics off with no PIN is
  // a choice, not an error — the app simply stops locking. It must not push the
  // user into setting a PIN they did not ask for, and it must say what happened.
  const settings = source('src/screens/SettingsScreen.tsx');
  assert.doesNotMatch(settings, /name: 'pin', id: 'off'/);
  assert.match(settings, /app\.setSetting\('unlock', on \? 'biometric' : 'pin'\)/);
  assert.match(settings, /if \(on\) app\.showToast\(t\('security\.lockOn'\)\)/);
  assert.match(settings, /else if \(!app\.pinSet\) app\.showToast\(t\('security\.noLock'\)\)/);
  // And `lock()` refuses when no door is open, so nothing is drawn over an app
  // that could not be opened again.
  const security = source('src/state/Security.tsx');
  assert.match(security, /if \(!canLock\(\)\) return;/);
  // The last door closing also turns auto-lock off: a period the app cannot
  // honour would be a promise it silently breaks.
  const state = source('src/state/AppState.tsx');
  assert.match(state, /doorsAfter\(patch,/);
  assert.match(state, /locksWith\(doors\) \? patch : \{ \.\.\.patch, autoLock: 'Off' as const \}/);
  // And it is stored, not just held in state.
  assert.match(state, /Object\.keys\(next\) as \(keyof Settings\)\[\]/);
});

test('changing a PIN keeps its length', () => {
  // A 4-digit PIN must not open on six empty slots: the dots, the pad's limit and
  // the sub line all read the length of the PIN that already exists.
  const pin = source('src/screens/PinScreen.tsx');
  assert.match(pin, /const keepLen = existing\?\.length \?\? null;/);
  assert.match(pin, /total=\{step === 'confirm' \? chosen\.length : \(keepLen \?\? PIN_MAX\)\}/);
  assert.match(pin, /max=\{step === 'confirm' \? chosen\.length : \(keepLen \?\? PIN_MAX\)\}/);
  assert.match(pin, /\? t\('security\.pinLen', \{ n: keepLen \}\)/);
});

test('the Settings PIN row names the PIN the user has', () => {
  // "Four to six digits" describes the range a new PIN may use; beside a 4-digit
  // PIN it reads as though the app wants six.
  const settings = source('src/screens/SettingsScreen.tsx');
  assert.match(settings, /t\('security\.pinLen', \{ n: readPinRecord\(app\.settings\.pin\)\?\.length \?\? 0 \}\)/);
});

test('with biometrics on and no PIN, the lock screen draws nothing at all', () => {
  // The system dialog is the whole lock screen when it is the only door. Anything
  // Allfold draws behind it would be a second prompt for a question the phone
  // already asked.
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /if \(biometrics && pinLength === 0\) \{\s*return \(\s*<Pressable/);
  // Raised on appearing and on returning — never while the app is in the
  // background, where the dialog flashed across the phone's home screen.
  assert.match(lock, /AppState\.currentState !== 'active'/);
  // Asked after the window has settled: on the same tick as `active`, Android
  // dropped the dialog and the screen sat blank until it was tapped.
  assert.match(lock, /setTimeout\(\(\) => void unlock\(\), 350\)/);
  assert.match(lock, /\}, \[biometrics, unlock\]\);/);
  // No card of its own: no second wording of the prompt.
  assert.doesNotMatch(lock, /lock\.bioScan|lock\.bioUse|lock\.usePin|lock\.bioOnly/);
});

test('with a PIN, the pad carries the fingerprint key while biometrics are on', () => {
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /onAlt=\{biometrics \? \(\) => void unlock\(\) : undefined\}/);
  const pad = source('src/ui/PinPad.tsx');
  // Drawn in the empty cell beside the 0 — the cell that is a gap otherwise.
  assert.match(pad, /key === '' && onAlt \?/);
  assert.match(pad, /<Icon name="fingerprint"/);
  // A glyph alone says nothing to a screen reader.
  assert.match(pad, /accessibilityLabel=\{altLabel \?\? 'Use biometrics'\}/);
});

test('the blank screen is still a way to ask again', () => {
  // Nothing is drawn, so a tap is the retry — and it has a name for a screen
  // reader, because a blank page with no label is a dead end for one.
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /onPress=\{\(\) => void unlock\(\)\}/);
  assert.match(lock, /accessibilityLabel=\{t\('lock\.useBiometrics'\)\}/);
});
