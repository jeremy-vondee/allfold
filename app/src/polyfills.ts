/* Allfold — the web half of the crypto polyfill.

   The browser and Node both have `crypto.getRandomValues`, so there is nothing
   to install here. The file exists so the entry point can import one name on
   every platform and let Metro pick: `polyfills.native.ts` is the device copy,
   and it is the one that does the work. */
export {};
