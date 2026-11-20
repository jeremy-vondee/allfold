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
  DIAGNOSTICS_KEY,
  MAX_DIAGNOSTICS,
  attachDiagnosticsStore,
  clearDiagnostics,
  diagnosticEntries,
  diagnosticText,
  logDiagnostic,
  technicalDetail,
} from '../src/logic/diagnostics.ts';
import { memoryStore } from '../src/logic/storage.ts';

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

/* Persistence. The failures worth reading are the ones that end in a reload or a
   crash, so the log has to outlive the tab. Everything below pins that, plus the
   one thing that must never follow from it: a bad stored log breaking startup. */

test('a logged failure is written through to storage as it happens', () => {
  const store = memoryStore();
  attachDiagnosticsStore(store);
  logDiagnostic('rates', 'HTTP 429');
  const saved = JSON.parse(store.get(DIAGNOSTICS_KEY));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].detail, 'HTTP 429');
});

test('a reload sees the failures from the previous session', () => {
  // A fresh attach is what a new launch does: the same store, an empty memory.
  const store = memoryStore();
  attachDiagnosticsStore(store);
  logDiagnostic('quotes', 'AAPL: HTTP 429');
  attachDiagnosticsStore(memoryStore()); // move off the store, then back
  attachDiagnosticsStore(store);
  assert.deepEqual(diagnosticEntries().map((e) => e.detail), ['AAPL: HTTP 429']);
});

test('attaching twice to the same store does not duplicate or lose lines', () => {
  // `AppProvider` renders more than once, and the attach happens during render.
  const store = memoryStore();
  attachDiagnosticsStore(store);
  logDiagnostic('rates', 'HTTP 500');
  attachDiagnosticsStore(store);
  attachDiagnosticsStore(store);
  assert.equal(diagnosticEntries().length, 1);
});

test('clearing is written through, so a cleared log stays cleared', () => {
  const store = memoryStore();
  attachDiagnosticsStore(store);
  logDiagnostic('rates', 'HTTP 500');
  clearDiagnostics();
  assert.deepEqual(JSON.parse(store.get(DIAGNOSTICS_KEY)), []);
  attachDiagnosticsStore(store);
  assert.deepEqual(diagnosticEntries(), []);
});

test('the stored log is capped too, so it cannot grow across sessions', () => {
  const store = memoryStore();
  const many = Array.from({ length: MAX_DIAGNOSTICS + 25 }, (_, i) => ({
    at: '2026-11-14T10:00:00.000Z', scope: 'rates', detail: `e${i}`,
  }));
  store.set(DIAGNOSTICS_KEY, JSON.stringify(many));
  attachDiagnosticsStore(store);
  assert.equal(diagnosticEntries().length, MAX_DIAGNOSTICS);
  assert.equal(diagnosticEntries().at(-1).detail, `e${MAX_DIAGNOSTICS + 24}`, 'the newest survive');
});

test('a corrupt stored log costs the log and nothing else', () => {
  // The whole point of a diagnostic is to survive the failure it describes, not
  // to become a second one. A hand-edited value must not stop the app opening.
  for (const bad of ['not json', '{"not":"an array"}', 'null', '42']) {
    const store = memoryStore({ [DIAGNOSTICS_KEY]: bad });
    assert.doesNotThrow(() => attachDiagnosticsStore(store), `threw on ${bad}`);
    assert.deepEqual(diagnosticEntries(), [], `kept something from ${bad}`);
  }
});

test('a stored entry missing its fields is dropped, and the good ones kept', () => {
  const store = memoryStore({
    [DIAGNOSTICS_KEY]: JSON.stringify([
      { at: '2026-11-14T10:00:00.000Z', scope: 'rates', detail: 'good' },
      { at: '2026-11-14T10:00:01.000Z', scope: 'rates' },
      { scope: 'rates', detail: 'no time' },
      'a string',
      null,
    ]),
  });
  attachDiagnosticsStore(store);
  assert.deepEqual(diagnosticEntries().map((e) => e.detail), ['good']);
});

test('a full store does not turn a diagnostic into a failure', () => {
  // Logging a failure must never throw, or the handler that reports a problem
  // becomes a second problem.
  const full = {
    get: () => null,
    set: () => { throw new Error('QuotaExceededError'); },
    remove: () => {},
  };
  attachDiagnosticsStore(full);
  assert.doesNotThrow(() => logDiagnostic('rates', 'HTTP 429'));
  assert.equal(diagnosticEntries().length, 1, 'it is still kept in memory');
});
