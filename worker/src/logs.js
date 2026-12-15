/* Allfold — PostHog Logs for the Worker.

   A dedicated logger for the handful of lines this Worker exports to PostHog
   Logs. It is deliberately NOT wired to console.* or any existing output: only
   a line written through `getLogger(...)` leaves the Worker. To export more,
   call the same logger from that code path.

   It uses posthog-node's native logs API (`posthog.logger`), which sends OTLP
   records itself — the Node OpenTelemetry SDK does not run on Workers. The
   client comes from getPostHog (per request, `waitUntil`-backed), so delivery
   happens after the response has gone out and never delays serving.

     import { getLogger } from './logs.js';
     getLogger(env, ctx).info('something happened', { count: 3 });

   Never put request bodies, ciphertext, tokens or user data in a line. */

import { getPostHog } from './posthog.js';

const NOOP = { trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };

/** One client per request, so several lines in a request share one send. */
const perRequest = new WeakMap();

/** The dedicated PostHog logger for this request; a no-op when PostHog is not
    configured. Logging must never throw into the app's own work. */
export function getLogger(env, ctx) {
  try {
    const key = ctx && typeof ctx === 'object' ? ctx : null;
    let client = key ? perRequest.get(key) : undefined;
    if (!client) {
      client = getPostHog(env, ctx);
      if (!client) return NOOP;
      if (key) perRequest.set(key, client);
    }
    const log = (level) => (body, attributes) => {
      try {
        client.logger[level](body, attributes);
      } catch {
        // Exporting a log line must never change what the app does.
      }
    };
    return {
      trace: log('trace'), debug: log('debug'), info: log('info'),
      warn: log('warn'), error: log('error'), fatal: log('fatal'),
    };
  } catch {
    return NOOP;
  }
}
