/* Allfold — no device keystore on the web.

   A browser has no hardware-backed key store a page can reach: `localStorage`
   is readable by anything that can run script on the origin, so a key kept there
   would sit beside the ciphertext and protect nothing. Claiming otherwise would
   be worse than not encrypting — it would say "encrypted at rest" about data a
   single XSS reads in full.

   So the web build keeps the store as it is: plaintext, protected by the browser
   profile. `null` says "this platform has no keystore", and the app skips the
   whole device-sealing path — which is also why the lock screen never appears
   here: there is no key to drop. */

import type { DeviceKeyVault } from './deviceKey';

export const deviceKeyVault: DeviceKeyVault | null = null;
