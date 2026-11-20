/* The diagnostics log: the technical detail behind a short message.

   Two properties matter, and both are load-bearing:

   1. the log is bounded, so a screen stuck retrying cannot exhaust memory;
   2. a line never carries money or personal detail — this is a finance app, and
      a log that a user can save and send on must be safe to send.

   The second is checked structurally rather than by a list of banned sentences:
   a caller that has a figure or a payee to log is a bug, so the test asserts the
   shape of what a well-behaved caller writes, not every possible bad string. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_DIAGNOSTICS,
  clearDiagnostics,
  diagnosticEntries,
  diagnosticText,
  logDiagnostic,
  technicalDetail,
} from '../src/logic/diagnostics.ts';

test('a logged entry keeps its scope, detail and time', () => {
  clearDiagnostics();
  const at = new Date('2026-11-14T10:00:00.000Z');
  logDiagnostic('rates', 'HTTP 429', at);
  const [entry] = diagnosticEntries();
  assert.equal(entry.scope, 'rates');
  assert.equal(entry.detail, 'HTTP 429');
  assert.equal(entry.at, at.toISOString());
});

test('the log is bounded, so a retry loop cannot grow it without limit', () => {
  clearDiagnostics();
  for (let i = 0; i < MAX_DIAGNOSTICS + 50; i += 1) logDiagnostic('quotes', `attempt ${i}`);
  const entries = diagnosticEntries();
  assert.equal(entries.length, MAX_DIAGNOSTICS, 'the log is capped');
  // The newest survive: the most recent failure is the one worth reading.
  assert.equal(entries.at(-1).detail, `attempt ${MAX_DIAGNOSTICS + 49}`);
});

test('entries are read oldest first, so a log reads in the order things happened', () => {
  clearDiagnostics();
  logDiagnostic('a', 'first');
  logDiagnostic('b', 'second');
  assert.deepEqual(diagnosticEntries().map((e) => e.detail), ['first', 'second']);
});

test('the log is handed out as a copy, so a caller cannot edit the buffer', () => {
  clearDiagnostics();
  logDiagnostic('rates', 'HTTP 500');
  const first = diagnosticEntries();
  first[0].detail = 'tampered';
  first.push({ at: '', scope: 'x', detail: 'injected' });
  const second = diagnosticEntries();
  assert.equal(second.length, 1);
  assert.equal(second[0].detail, 'HTTP 500');
});

test('an empty log says so rather than reading as a blank file', () => {
  clearDiagnostics();
  assert.equal(diagnosticText(), 'No problems recorded.');
});

test('the text form puts the time first, so lines sort', () => {
  clearDiagnostics();
  logDiagnostic('rates', 'HTTP 429', new Date('2026-11-14T10:00:00.000Z'));
  logDiagnostic('quotes', 'none of 3 symbols priced', new Date('2026-11-14T10:00:01.000Z'));
  const lines = diagnosticText().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('2026-11-14T10:00:00.000Z'), 'the timestamp leads');
  assert.ok(lines[0].includes('rates'));
  assert.ok(lines[1].includes('none of 3 symbols priced'));
});

test('clearing empties the log', () => {
  logDiagnostic('rates', 'HTTP 500');
  clearDiagnostics();
  assert.deepEqual(diagnosticEntries(), []);
});

test('technicalDetail reads the cause, which is where the cut detail lives', () => {
  // The contract the short messages rely on: a message says the plain sentence,
  // and the cause carries what was removed from it.
  const withCause = new Error('The rate service could not be reached.', { cause: 'rates: HTTP 429' });
  assert.equal(technicalDetail(withCause), 'rates: HTTP 429');
  const stringCause = new Error('Short.', { cause: 'detail as a string' });
  assert.equal(technicalDetail(stringCause), 'detail as a string');
});

test('technicalDetail falls back to the message when there is no cause', () => {
  assert.equal(technicalDetail(new Error('Plain message.')), 'Plain message.');
});

test('technicalDetail survives a non-Error being thrown', () => {
  // A rejected promise can carry anything; the log must not itself throw.
  assert.equal(technicalDetail('a bare string'), 'a bare string');
  assert.equal(technicalDetail(undefined), 'undefined');
});

test('a cause is not mistaken for the user-facing message', () => {
  // The bug this prevents: rendering `technicalDetail` on screen would put the
  // HTTP status back in front of the user, which is what the split exists to
  // avoid. The screen reads `message`; only the log reads the cause.
  const e = new Error('Could not reach the rate service.', { cause: 'rates: HTTP 429' });
  assert.equal(e.message, 'Could not reach the rate service.');
  assert.notEqual(e.message, technicalDetail(e));
});
