/* ==================================================================
   Allfold — application state
   ==================================================================

   The single mutable store. Every screen reads from here; nothing else
   keeps state. Persisted fields are read back from localStorage at boot.
*/

/* ---------------- state ---------------- */
const BUILD = "build 28";   // bump alongside the ?v= query in index.html

const S = {
  tab: "wallets",              // wallets | invest | budgets | reports | settings
  theme: localStorage.getItem("af-theme") || "light",
  currency: localStorage.getItem("af-cur") || "GBP",
  primaryCurrency: localStorage.getItem("af-primary"),   // null = first run
  onboarded: localStorage.getItem("af-onboarded") === "1",
  hidden: false,               // flip-to-hide / privacy
  locked: false,
  lockMethod: "biometric",     // biometric | pin
  pin: "",
  route: null,                 // {name, id}
  sheet: null,                 // 'add' | 'account' | 'instrument' | null
  q: "",
  chip: "All",
  toast: null,
  reportPeriod: "This month",
  reportCompare: "Previous period",
  reportScope: "all",
  reportCurrency: null,        // null = every currency; otherwise one ledger only          // "all" | "w:<walletId>" | "a:<accountId>"
  trendStyle: "Bars",
  activeCurrencies: ["GBP","USD","EUR","NGN","JPY"],   // currencies the user has added
  // add-transaction form
  walletCurrency: null,        // currency selected inside a wallet detail
  txType: "Expense",
  txCurrency: "GBP",
  txWallet: null,
  txAccount: null,
  settings: {
    autoLock: "1 min",
    flipHide: true,
    biometric: true,
    wipe: false,
    motionAllowed: false,
    shortNumbers: true        // write large amounts as 24.5m rather than in full
  }
};

