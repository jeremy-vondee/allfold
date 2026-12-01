/* Allfold — no device keystore on the web.

   A browser has no hardware-backed key store a page can reach: `localStorage`
   is readable by anything that can run script on the origin, so a key kept there
   would sit beside the ciphertext and protect nothing. Claiming otherwise would
   be worse than not encrypting — it would say "encrypted at rest" about data a
   single XSS reads in full.

   So the web build keeps the store as it is: plaintext, protected by the browser
   profile. A passphrase (`vault.ts`) is still available there and is the only
   thing that means anything on the web. `null` says "this platform has no
   keystore", and the app skips the whole device-sealing path. */

import type { DeviceKeyVault } from './deviceKey';

export const deviceKeyVault: DeviceKeyVault | null = null;
