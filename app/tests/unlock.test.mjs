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
  assert.match(lock, /void unlock\(\);\s*\}, \[biometrics, onPad, unlock\]\)/);
});

test('the prompt card carries the mark, the name, the line and the scan', () => {
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /accessibilityLabel="Allfold"/);
  assert.match(lock, />Allfold</);
  assert.match(lock, /lock\.bioUse/);
  assert.match(lock, /lock\.bioScan/);
  assert.match(lock, /lock\.bioScanFace/);
  // "Use PIN" is offered under the prompt only when a PIN exists.
  assert.match(lock, /hasPin \? \(/);
  assert.match(lock, /lock\.usePin/);
});

test('the scan line names the biometric the phone has', () => {
  // "Scan your face" on a phone with no fingerprint reader, and neither when the
  // build cannot say.
  const bio = source('src/ui/biometrics.ts');
  assert.match(bio, /supportedAuthenticationTypesAsync/);
  assert.match(bio, /if \(types\.includes\(2\)\) return 'face'/);
  assert.match(bio, /if \(types\.includes\(1\)\) return 'fingerprint'/);
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /kind === 'face' \? t\('lock\.bioScanFace'\)/);
});
