/* Allfold — the reminder queue is replaced, never added to.

   Both rules here are about *duplicates*, and both were reported as one nudge
   arriving three times. `syncScheduled` runs on every dataset change, and a
   launch produces a burst of them — the ledger, the quotes, the dividends — so:

     1. it must run one call at a time, with the plan's signature read *inside*
        the queue. Read outside, three concurrent calls all saw a stale signature,
        all handed the OS the same reminder, and only the last one's ids were
        written down — the other two were orphaned and fired as well.
     2. it must clear the whole queue rather than the ids it remembers, because
        an id lost between scheduling and the write (or written by a build
        before the queue existed) is an id that fires alongside the new plan.

   The file is `.native.ts`, so the suite cannot import it — `expo-notifications`
   is loaded lazily and would answer null in Node. A source scan is therefore the
   guard, which is the same shape `tests/nativeStartup.test.mjs` uses for the
   facts only a device can show.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../src/ui/notify.native.ts', import.meta.url), 'utf8');

/** The `syncScheduled` body, from its declaration to the closing brace. */
const syncBody = (() => {
  const start = text.indexOf('export function syncScheduled(');
  assert.ok(start > 0, 'syncScheduled is not a plain function any more');
  const end = text.indexOf('\n}\n', start);
  return text.slice(start, end);
})();

test('one sync at a time, and the signature is read inside the queue', () => {
  // A pre-queue signature check is the bug: every concurrent caller reads the
  // same stale value and proceeds.
  assert.ok(!syncBody.includes('SCHEDULED_SIG_KEY'), 'the signature is read before the queue');
  assert.match(syncBody, /queue\.then\(/, 'the call is not queued');

  // And the check exists at all, inside the queued half.
  const once = text.indexOf('async function syncOnce(');
  assert.ok(once > 0, 'syncOnce is gone');
  const onceBody = text.slice(once, text.indexOf('\n}\n', once));
  assert.match(onceBody, /SCHEDULED_SIG_KEY/, 'the queued half does not check the signature');
  assert.ok(
    onceBody.indexOf('SCHEDULED_SIG_KEY') < onceBody.indexOf('prepare()'),
    'the signature is checked after the module is loaded, so a second call waits for the first',
  );
});

test('the queue replaces the OS queue whole, rather than the ids it remembers', () => {
  assert.match(text, /cancelAllScheduledNotificationsAsync\(\)/, 'the whole queue is not cleared');
  assert.ok(
    !/cancelScheduledNotificationAsync\(/.test(text),
    'a remembered-id cancel is back — an id it lost track of fires alongside the plan',
  );
});

test('the queue never rejects, so one bad plan cannot stop the next', () => {
  assert.match(syncBody, /\.catch\(\(\) => 0\)/, 'a rejected run would poison the queue');
});

test('the test reminder goes through the queue, so it can show a leak', () => {
  // Settings › Notifications raises one by hand. If it took a shortcut —
  // scheduling without clearing, or on a path of its own — it would prove
  // nothing about the queue a real reminder uses.
  const start = text.indexOf('export async function testReminder(');
  assert.ok(start > 0, 'testReminder is gone');
  const body = text.slice(start, text.indexOf('\n}\n', start));
  const clear = body.indexOf('cancelAllScheduledNotificationsAsync');
  const schedule = body.indexOf('scheduleNotificationAsync');
  // Both must be present: `-1 < n` is true, so a missing cancel passed this
  // check until the indices were asserted. Proved by deleting the call.
  assert.ok(clear >= 0, 'the test reminder never clears the queue');
  assert.ok(schedule >= 0, 'the test reminder schedules nothing');
  assert.ok(clear < schedule, 'the test reminder schedules before it clears');
  assert.match(body, /Date\.now\(\) \+ 5000/, 'the test reminder is not five seconds out');

  // Both platform copies answer the same name, or the store cannot route it.
  const web = readFileSync(new URL('../src/ui/notify.ts', import.meta.url), 'utf8');
  assert.match(web, /export async function testReminder\(\)/, 'the web copy has no testReminder');
});
