# Allfold

A multi-currency wallet and investment tracker. Wallets group accounts and show a converted
total; tap one to see the accounts inside. Investments is its own wallet, with stock/ETF search,
allocation pie charts, and live price tracking.

Built as a PWA first (works on iPhone and Android, no app store needed), then packaged for the
App Store and Play Store from the same codebase.

## Status

**Phase 3 — editing.** Wallets, accounts, categories, transactions and holdings
can be added, edited and deleted, each from the screen that shows it, and every
change persists. The mutation logic is pure and lives in `logic/mutate.ts`, so it
is tested without a renderer. Accounts, wallets, holdings, transactions, budgets
and planned payments persist across launches; money is stored as integer minor
units so totals never drift. A corrupt or hand-edited blob falls back to the seed
rather than failing to open.
`prototype/index.html` is the Phase 0 design reference (clickable, no real data).

## Run the prototype

```bash
cd prototype
python3 -m http.server 12000
# then open http://localhost:12000
```

## Roadmap

| Phase | Scope | State |
|-------|-------|-------|
| 0 | Clickable design prototype — wallets, investments, budgets, reports, settings, lock | done |
| 1 | App shell: Expo + TypeScript, navigation, theming, crypto seam | done (PWA install deferred) |
| 2 | Storage: money as integer minor units, validation, seed, persistence | done |
| 3 | Wallets, accounts, transactions, categories — real data entry | done |
| 4 | Multi-currency: rates, conversion, per-currency ledgers | |
| 5 | Budgets and planned payments | |
| 6 | Reports and charts | |
| 7 | Investments: holdings, instrument search, allocation pie | |
| 8 | Prices: delayed quotes behind one seam, needs our own CORS proxy | |
| 9 | Sync: auth, zero-knowledge E2EE, push/pull | |
| 10 | Import from other apps (CSV → QIF → OFX → XLSX → JSON) | |
| 11 | Security: Argon2id + AES-GCM, biometric unlock, PIN, encrypted backup | |
| 12 | App Store / Play Store packaging, native keychain | |

### Why this order

Phase 1 before storage because the app shell decides the module layout, and
retrofitting structure onto a running app is the expensive mistake. Phase 2
before any screen because the money representation (integer minor units, one
ledger per currency) is the decision everything else depends on — getting it
wrong means rewriting every total. Phases 3–7 are the BudgetBakers feature
set in dependency order. Phase 8 (prices) needs holdings to exist, and
phase 9 (sync) needs real data to sync.

## Planned stack

- React Native + Expo + TypeScript (PWA now, native later from one codebase)
- Local SQLite for offline-first storage
- Optional zero-knowledge encrypted sync (Turso + Cloudflare Workers)
- Free market data: Twelve Data (stocks/ETFs), CoinGecko (crypto), Frankfurter (FX)

## Security

Security is designed in, not bolted on. See `SECURITY.md` (added in Phase 1). Headlines:

- AES-GCM encryption at rest, Argon2id key derivation from the user's passphrase
- Biometric unlock with PIN fallback
- Flip-to-hide figures (motion sensors, foreground only)
- Zero-knowledge end-to-end encrypted sync — the server stores ciphertext only
- No third-party scripts, no analytics
- Bring-your-own-cloud storage supported (Google Drive, Dropbox)

## Licence

Private. All rights reserved.
