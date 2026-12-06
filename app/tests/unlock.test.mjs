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

test('turning biometrics off with no PIN makes the PIN first', () => {
  // Otherwise the switch would leave nothing to open the app with.
  const settings = source('src/screens/SettingsScreen.tsx');
  assert.match(settings, /if \(!on && !app\.pinSet\) \{[\s\S]{0,120}name: 'pin'/);
});

test('the lock screen asks the phone itself, like every app that locks', () => {
  // A card waiting to be tapped reads as a dead screen.
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /void unlock\(\);\s*\}, \[biometrics, unlock\]\)/);
});

test('the lock screen draws no prompt of its own', () => {
  // The system dialog — BiometricPrompt on Android, the LocalAuthentication
  // prompt on iOS — is the prompt. A second card in Allfold's words saying "use
  // biometrics / scan your face" was two prompts for one question, and the second
  // one could not scan anything.
  const lock = source('src/screens/LockScreen.tsx');
  assert.doesNotMatch(lock, /lock\.bioScan|lock\.bioUse|lock\.usePin/);
  // What is left behind the dialog is something a person can act on: the pad
  // when a PIN exists, one button when it does not.
  assert.match(lock, /hasPin \? \(/);
  assert.match(lock, /lock\.useBiometrics/);
});

test('the pad corner key re-asks the phone, and only while biometrics are on', () => {
  // A key that leads nowhere is worse than none, so it is absent with biometrics
  // off — the pad is then the only door, which is what the switch means.
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /onAlt=\{biometrics \? \(\) => void unlock\(\) : undefined\}/);
});
