/* Allfold — what the unlock prompt accepts.

   The choice is small and the failure mode is quiet: a picker that stores a value
   nothing reads is a switch that does nothing, which is the one thing the app's
   own rules forbid. So the pure vocabulary is tested here, and the screen is
   checked for actually using it.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  allowsDevicePin,
  DEFAULT_UNLOCK,
  readUnlockMethod,
  UNLOCK_KEY,
  UNLOCK_METHODS,
  wantsAppPin,
} from '../src/logic/unlock.ts';
import { AUTO_LOCK_KEY } from '../src/logic/autoLock.ts';

const here = dirname(fileURLToPath(import.meta.url));
const source = (p) => readFileSync(join(here, '..', p), 'utf8');

test('the PIN is allowed unless the user says otherwise', () => {
  // A phone with only a PIN is a phone somebody has to be able to open.
  assert.equal(DEFAULT_UNLOCK, 'either');
  assert.equal(allowsDevicePin(null), true);
  assert.equal(allowsDevicePin(''), true);
});

test('biometrics-only is stored, read back, and drops the PIN', () => {
  assert.equal(readUnlockMethod('biometric'), 'biometric');
  assert.equal(allowsDevicePin('biometric'), false);
});

test('an unknown value falls back rather than locking the owner out', () => {
  // A value written by a future build, or a hand-edited store: the app must
  // still open. Anything unrecognised is the permissive default.
  for (const junk of ['face', 'BIOMETRIC', ' ', 'null', 'device']) {
    assert.equal(readUnlockMethod(junk), DEFAULT_UNLOCK, junk);
    assert.equal(allowsDevicePin(junk), true, junk);
  }
});

test('every method has a label the picker can show', () => {
  const i18n = source('src/logic/i18n.ts');
  const key = {
    either: 'security.unlockEither',
    biometric: 'security.unlockBiometric',
    pin: 'security.unlockPin',
  };
  for (const m of UNLOCK_METHODS) {
    assert.ok(i18n.includes(`'${key[m]}'`), `${key[m]} is missing`);
  }
});

test('the app PIN is a third method, and it does not mean the device PIN', () => {
  assert.deepEqual([...UNLOCK_METHODS], ['either', 'biometric', 'pin']);
  assert.equal(wantsAppPin('pin'), true);
  assert.equal(wantsAppPin('either'), false);
  // Choosing the app PIN must not quietly keep the phone's PIN available: the
  // pad is the check, and the phone is a deliberate way out of it.
  assert.equal(allowsDevicePin('pin'), false);
});

test('the two security keys are separate', () => {
  // Sharing a key would let the lock period be read as an unlock method.
  assert.notEqual(UNLOCK_KEY, AUTO_LOCK_KEY);
});

test('a PIN that was never made falls back to the phone', () => {
  // The setting alone must not lock the owner out: the gate asks for the app PIN
  // only when a verifier exists.
  assert.match(source('src/state/Security.tsx'), /wantsAppPin\(inner\.get\(UNLOCK_KEY\)\) && pinRecord/);
});

test('the choice reaches the prompt, and the prompt acts on it', () => {
  // The picker stores a value; the gate must read it, and the seam must turn it
  // into `disableDeviceFallback`. A stored value nobody reads is a dead switch.
  assert.match(source('src/state/Security.tsx'), /readUnlockMethod\(inner\.get\(UNLOCK_KEY\)\)/);
  assert.match(source('src/ui/biometrics.ts'), /disableDeviceFallback:\s*opts\.allowDevicePin === false/);
});

test('the prompt is asked even when no biometric is enrolled', () => {
  // Gating on `isEnrolledAsync` skipped the prompt on a phone with only a PIN,
  // so the lock opened on a tap while saying it was locked.
  const bio = source('src/ui/biometrics.ts');
  assert.match(bio, /getEnrolledLevelAsync/);
  assert.doesNotMatch(bio, /if \(!hardware \|\| !enrolled\) return null/);
});
