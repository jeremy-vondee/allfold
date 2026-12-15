/* Allfold — PostHog client for the Worker.

   A Worker isolate is reused across requests, but a client kept across requests
   delivers only the first request's events (its `waitUntil` belongs to that
   request). So the client is built per request from the request's `env` and
   `ctx`, using the edge entrypoint, and every send is handed to
   `ctx.waitUntil` so it finishes after the response has gone out.

   Call sites reach it the one way:

     import { getPostHog } from './posthog.js';
     const posthog = getPostHog(env, ctx);          // null when not configured
     posthog?.capture({ distinctId, event: 'something_happened' });

   The edge build has no AsyncLocalStorage, so `withContext()` does not
   propagate — always pass `distinctId` explicitly.

   Configuration comes from the Worker's env (`.dev.vars` / `.env` locally,
   `wrangler secret put` or `[vars]` when deployed):
     POSTHOG_PROJECT_TOKEN   the public project token (phc_…)
     POSTHOG_HOST            the PostHog ingestion host */

import { PostHog } from 'posthog-node/edge';

let warned = false;

/** A missing key must never break the Worker: warn once per isolate (outside
    production) and let the caller carry on without analytics. */
function warnMissing(env, name) {
  if (warned || (env && env.ENVIRONMENT === 'production')) return;
  warned = true;
  console.warn(
    `${name} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${name} is configured`,
  );
}

/** The PostHog client for this request, or null when PostHog is not configured. */
export function getPostHog(env, ctx) {
  const token = env && env.POSTHOG_PROJECT_TOKEN;
  const host = env && env.POSTHOG_HOST;
  if (!token) {
    warnMissing(env, 'POSTHOG_PROJECT_TOKEN');
    return null;
  }
  if (!host) {
    warnMissing(env, 'POSTHOG_HOST');
    return null;
  }
  return new PostHog(token, {
    host,
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    enableExceptionAutocapture: true,
    // Only lines written through src/logs.js are exported to PostHog Logs.
    logs: { serviceName: 'allfold-fx-proxy', environment: env.ENVIRONMENT },
    waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : undefined,
  });
}
