/* Allfold — the app's own PIN: what is refused, what is stored, what opens.

   Cheap Argon2 parameters here so the suite stays fast; the app uses
   `DEFAULT_PARAMS` and `pin.test` never needs to care which, because the record
   carries its own cost and verification reads it from there.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  createPinRecord,
  PIN_KEY,
  PIN_MAX,
  PIN_MIN,
  pinProblem,
  readPinRecord,
  verifyPin,
} from '../src/logic/pin.ts';

const CHEAP = { memoryKiB: 8, iterations: 1, parallelism: 1, hashLength: 32 };
const here = dirname(fileURLToPath(import.meta.url));
const source = (p) => readFileSync(join(here, '..', p), 'utf8');

test('a PIN is four to six digits, and not one digit repeated', () => {
  assert.equal(PIN_MIN, 4);
  assert.equal(PIN_MAX, 6);
  assert.equal(pinProblem('1234'), null);
  assert.equal(pinProblem('123456'), null);
  assert.equal(pinProblem('123'), 'short');
  assert.equal(pinProblem('1234567'), 'long');
  assert.equal(pinProblem('12a4'), 'digits');
  // 0000 and 1111 are the first guesses anyone makes.
  assert.equal(pinProblem('0000'), 'repeated');
  assert.equal(pinProblem('999999'), 'repeated');
  // Two pairs are not one repeated digit, and are allowed.
  assert.equal(pinProblem('1122'), null);
});

test('the right PIN opens, and a neighbour does not', async () => {
  const record = await createPinRecord('4821', CHEAP);
  assert.equal(record.length, 4);
  assert.equal(await verifyPin(record, '4821'), true);
  assert.equal(await verifyPin(record, '4822'), false);
  assert.equal(await verifyPin(record, '48210'), false);
  assert.equal(await verifyPin(record, ''), false);
});

test('the record holds a verifier, never the digits', async () => {
  const record = await createPinRecord('4821', CHEAP);
  const stored = JSON.stringify(record);
  assert.ok(!stored.includes('4821'), 'the PIN itself is in the stored record');
  assert.ok(!stored.includes('"4821"'));
});

test('two installs with the same PIN store different verifiers', async () => {
  // A per-install salt: the same four digits must not produce the same digest,
  // or the stored file would tell an attacker two phones share a PIN.
  const a = await createPinRecord('4821', CHEAP);
  const b = await createPinRecord('4821', CHEAP);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.hash, b.hash);
  assert.equal(await verifyPin(b, '4821'), true);
});

test('a damaged record reads as no PIN rather than as a crash', async () => {
  const good = await createPinRecord('4821', CHEAP);
  assert.notEqual(readPinRecord(JSON.stringify(good)), null);
  for (const junk of [
    null,
    '',
    'not json',
    '{}',
    '{"salt":"x","hash":"y","length":4}',
    JSON.stringify({ ...good, length: 9 }),
    JSON.stringify({ ...good, params: { memoryKiB: 'lots' } }),
  ]) {
    assert.equal(readPinRecord(junk), null, String(junk));
  }
});

test('the store keeps the verifier under its own key', () => {
  // Its own key, in the store the gate can read before the ledger is open: the
  // dataset's key would be circular, and sharing a key would read a lock period
  // as a PIN.
  assert.equal(PIN_KEY, 'allfold.pin.v1');
  assert.match(source('src/state/AppState.tsx'), /pin: PIN_KEY/);
});

test('the pad submits on the last digit, and the lock screen can fall back', () => {
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /next\.length < pinLength/);
  // A forgotten PIN is not a lost ledger: turning biometrics on replaces the pad
  // with the phone's own dialog (the switch is the choice between the two).
  assert.match(lock, /if \(biometrics\) \{/);
  assert.match(lock, /lock\.useBiometrics/);
  // Every string the pad shows comes from the catalogue, not from logic.
  assert.match(source('src/screens/PinScreen.tsx'), /t\('pin\.tooShort'/);
  assert.doesNotMatch(source('src/logic/pin.ts'), /Use at least/);
});
