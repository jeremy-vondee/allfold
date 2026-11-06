# AGENTS.md — Allfold

Project memory for future sessions. Keep this current.

## What this is

Allfold — a multi-currency wallet + investment tracker PWA. Private repo under
`jeremy-vondee/allfold`. Built with the user (Jeremy) iteratively; he is not a mobile developer,
so explain decisions in plain language and never assume he knows tooling.

## Locked decisions (do not re-litigate without asking)

- **Name:** Allfold
- **Platform:** PWA first, then App Store + Play Store from the same codebase. Both iOS and Android.
- **Stack:** React Native + Expo + TypeScript. Local SQLite. Offline-first.
- **Budget:** £0. Only free tiers.
- **Transactions:** manual entry only for now. No bank sync.
- **Currencies:** user-selectable, with a display currency that converts all wallets.
- **Trading 212:** **no account linking** — Jeremy decided it's not worth the safety risk.
  Investments are entered manually. T212 is a *visual inspiration* only (its dark theme is a preset).
- **Investments:** read-only tracking. No order placement. Asset types: stocks, ETFs, mutual
  funds, money markets, crypto, bonds.
- **Auth:** Google OAuth (OAuth 2.0 + OpenID Connect / "Sign in with Google").
- **Security:** deferred to the native phase. Build storage behind a small `crypto` seam now
  (no-op today) so encryption is a swap, not a rewrite later.
- **Sync:** required — data must appear on any device after login. Zero-knowledge E2EE.
  Auto-sync (push on change, pull on open). No manual sync button.
- **Auto-lock:** user-selectable (Immediately / 30s / 1 min / 5 min / 15 min / Never).
  Default 1 min + lock on background.
- **Wipe after failed attempts:** build the setting, default OFF.
- **Unlock:** biometric/passkey first, PIN fallback.
- **Flip to hide:** yes, T212-style. Motion sensors foreground-only.
- **Themes:** light / dark / system / T212 preset. System preference respected from the start.
- **Import:** CSV (with mapping wizard) → QIF → OFX → XLSX → JSON.
- **Feature parity target:** all Wallet by BudgetBakers features (see README roadmap).

## Verified research (do not redo)

- **Trading 212 official API exists** (beta): `/equity/positions`, `/equity/pies`,
  `/equity/account/summary`, `/equity/history/*`, `/equity/metadata/instruments`.
  Invest + Stocks ISA only (not CFD). Primary currency only — no multi-currency.
  Unused now (no linking) but relevant if that changes.
- **Yahoo Finance blocks browser requests** — no CORS headers. Cannot be used from a PWA.
- **Free data sources that DO work from a browser (verified `access-control-allow-origin: *`):**
  Twelve Data (800/day, 8/min, free key), Finnhub (60/min, free key), CoinGecko (crypto, no key),
  Frankfurter (ECB FX, no key), exchangerate-api (FX, no key).
- **Alpha Vantage free tier is only 25 requests/day** — too low to use.
- **True live streaming is not free.** Poll every 1–5 min; looks live for personal use.
- **Google Drive `drive.appdata` scope is NON-SENSITIVE** — no Google verification needed.
  Dropbox has an equivalent "App Folder" scope. iCloud/CloudKit JS is painful in a PWA — defer to native.
- **Cloudflare Workers free:** 100,000 requests/day, no per-second limit.
- **Turso free:** 100 databases, 5 GB, 500M reads/month.
- **DeviceMotionEvent.requestPermission()** requires HTTPS and an iOS user gesture.
- **PWA limits:** no Secure Enclave/Keystore, IndexedDB not encrypted at rest by default.
  Native is needed for hardware-backed keys.
- **QIF is an open spec**; support it alongside CSV.

## GitHub / tooling gotchas

- The `GITHUB_TOKEN` is a **fine-grained PAT with admin on existing repos but CANNOT create
  repositories** (`403 Resource not accessible by integration`). Jeremy must create new repos
  in the GitHub UI; then push with the existing token.
- Git identity in this workspace defaults to `openhands <openhands@all-hands.dev>`.
  Add `Co-authored-by: openhands <openhands@all-hands.dev>` to commits.

## Repo conventions

- `prototype/` — Phase 0 static HTML/CSS/JS clickable prototype. No build step, no dependencies.
- Keep commits small and focused. Never commit secrets (`.gitignore` covers the usual suspects).
- No third-party scripts anywhere — each one is an XSS foothold in a finance app.

## Testing the prototype

```bash
cd prototype && python3 -m http.server 12000   # then open http://localhost:12000
```

There is no test framework yet. To smoke-test that every screen renders without throwing:

```bash
cd prototype && node -e "
const fs=require('fs');
const store={};
global.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v};
const el={innerHTML:'',appendChild(){},remove(){},focus(){},setSelectionRange(){}};
global.document={addEventListener(){},querySelector:()=>el,createElement:()=>({...el})};
global.window={matchMedia:()=>({matches:false}),addEventListener(){}};
global.setTimeout=()=>0;
const code=fs.readFileSync('data.js','utf8')+'\n'+fs.readFileSync('app.js','utf8')+
  '\n;module.exports={screenWallets,screenWallet,screenAccount,screenHolding,screenInvest,screenBudgets,screenReports,screenSettings,screenLock,sheetAdd,sheetInstrument,WALLETS,ACCOUNTS,HOLDINGS};';
const m={exports:{}}; new Function('module','exports',code)(m,m.exports); const A=m.exports;
const t=[['wallets',()=>A.screenWallets()],['invest',()=>A.screenInvest()],['budgets',()=>A.screenBudgets()],['reports',()=>A.screenReports()],['settings',()=>A.screenSettings()],['lock',()=>A.screenLock()],['sheetAdd',()=>A.sheetAdd()],['sheetSearch',()=>A.sheetInstrument()]];
A.WALLETS.forEach(w=>t.push([w.id,()=>A.screenWallet(w.id)]));
A.ACCOUNTS.forEach(a=>t.push([a.id,()=>A.screenAccount(a.id)]));
A.HOLDINGS.forEach(h=>t.push([h.id,()=>A.screenHolding(h.id)]));
let f=0; for(const [n,fn] of t){ try{const h=fn(); if(!h||h.length<50) throw new Error('empty'); if(/undefined|NaN|\[object/.test(h)) throw new Error('bad value');}catch(e){f++;console.log('FAIL',n,e.message);} }
console.log(f?f+' FAILURES':'All '+t.length+' screens OK');
"
```

## Known prototype limitations (intentional)

- The browser automation tool does not dispatch `input` events, so typing in the stock search
  will not visibly filter when driven by that tool. The filter logic itself is correct and
  unit-tested; verify it by hand in a real browser.
- Sheets are appended to `.phone` (not `#app`) so they stay inside the phone frame — re-rendering
  `#app` does not destroy an open sheet.
