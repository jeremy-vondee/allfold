import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  ATTEMPT_LIMIT,
  BASE_WAIT_MS,
  MAX_WAIT_MS,
  NO_ATTEMPTS,
  readAttempts,
  recordFailure,
  waitAfter,
  waitLabel,
  waitLeft,
} from '../src/logic/attempts.ts';

const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('five wrong PINs are free, and the fifth starts the wait', () => {
  for (let i = 0; i < ATTEMPT_LIMIT; i += 1) assert.equal(waitAfter(i), 0, `${i} tries`);
  assert.equal(waitAfter(ATTEMPT_LIMIT), BASE_WAIT_MS);
});

test('every wrong PIN after that doubles the wait, up to the ceiling', () => {
  assert.equal(waitAfter(6), BASE_WAIT_MS * 2);
  assert.equal(waitAfter(7), BASE_WAIT_MS * 4);
  assert.equal(waitAfter(8), BASE_WAIT_MS * 8);
  // The doubling stops, so the pad comes back eventually even after a long run.
  assert.equal(waitAfter(40), MAX_WAIT_MS);
  assert.equal(waitAfter(1_000), MAX_WAIT_MS);
});

test('a failure inside the free tries records no wait', () => {
  let a = NO_ATTEMPTS;
  for (let i = 1; i < ATTEMPT_LIMIT; i += 1) a = recordFailure(a, 1_000);
  assert.equal(a.failures, ATTEMPT_LIMIT - 1);
  assert.equal(a.until, 0);
});

test('the failing attempt sets the clock, and the wait runs out on its own', () => {
  let a = NO_ATTEMPTS;
  for (let i = 0; i < ATTEMPT_LIMIT; i += 1) a = recordFailure(a, 10_000);
  assert.equal(a.failures, ATTEMPT_LIMIT);
  assert.equal(a.until, 10_000 + BASE_WAIT_MS);
  assert.equal(waitLeft(a, 10_000), BASE_WAIT_MS);
  assert.equal(waitLeft(a, 10_000 + BASE_WAIT_MS - 1), 1);
  assert.equal(waitLeft(a, 10_000 + BASE_WAIT_MS), 0);
  // Never negative, whatever the clock says — a wait that reads "-30s" would be
  // drawn as a negative countdown.
  assert.equal(waitLeft(a, 1e15), 0);
});

test('a stored count survives, and a broken one is ignored', () => {
  const a = { failures: 7, until: 1_700_000_000_000 };
  assert.deepEqual(readAttempts(JSON.stringify(a)), a);
  assert.deepEqual(readAttempts(null), NO_ATTEMPTS);
  assert.deepEqual(readAttempts('not json'), NO_ATTEMPTS);
  assert.deepEqual(readAttempts('{"failures":"many"}'), NO_ATTEMPTS);
});

test('the wait is said in the unit a person reads', () => {
  assert.deepEqual(waitLabel(30_000), { n: 30, unit: 's' });
  assert.deepEqual(waitLabel(500), { n: 1, unit: 's' });
  assert.deepEqual(waitLabel(60_000), { n: 1, unit: 'm' });
  assert.deepEqual(waitLabel(90_000), { n: 2, unit: 'm' });
});

test('the count is stored, not kept in memory', () => {
  // A limit a restart clears is not a limit: closing the app is the first thing
  // an attacker tries.
  const security = source('src/state/Security.tsx');
  assert.match(security, /const ATTEMPTS_KEY = 'allfold\.attempts\.v1'/);
  assert.match(security, /inner\.set\(ATTEMPTS_KEY, JSON\.stringify\(next\)\)/);
  assert.match(security, /readAttempts\(inner\.get\(ATTEMPTS_KEY\)\)/);
  // A wrong PIN records the failure; a right one clears the count, and so does
  // passing the phone's own check.
  assert.match(security, /noteFailedPin\(\);/);
  assert.match(security, /clearAttempts\(\);/);
});

test('the lock screen shuts the pad while the wait runs', () => {
  const lock = source('src/screens/LockScreen.tsx');
  assert.match(lock, /const left = waitLeft\(attempts, now\);/);
  assert.match(lock, /disabled=\{busy \|\| left > 0\}/);
  assert.match(lock, /t\('lock\.waitSec', \{ n \}\)/);
  assert.match(lock, /t\('lock\.waitMin', \{ n \}\)/);
});
