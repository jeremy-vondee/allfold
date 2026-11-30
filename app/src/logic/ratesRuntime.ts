/* Allfold — the platform-specific wiring for rates.

   Two things differ by platform and by nothing else:

   1. Where a fetched rate is kept. Web has Cache Storage, which the page and the
      service worker share; a native app has no Cache Storage and no worker, so it
      keeps the rate in SQLite (see `ratesRuntime.native.ts`).
   2. How a closed app is refreshed. Web uses a service worker's periodic sync
      (`public/sw.js`). A device does not: registering a native background task
      crashed the app on start-up, so a device refreshes on open and on returning
      to the foreground.

   Metro resolves this file on web and `.native.ts` on iOS/Android, so a screen or
   the store imports one name and never asks which platform it is on. This file is
   also what the node tests load, so it must stay free of native imports. */

import { persistentRatesCache, type RatesCache } from './rates.ts';

/** The rate cache for this platform. Web: the Cache Storage entry shared with
    the service worker. */
export function ratesCache(): RatesCache {
  return persistentRatesCache();
}
