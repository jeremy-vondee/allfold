# Allfold

A multi-currency wallet and investment tracker. Wallets group accounts and show a converted
total; tap one to see the accounts inside. Investments is its own wallet, with stock/ETF search,
allocation pie charts, and live price tracking.

Built as a PWA first (works on iPhone and Android, no app store needed), then packaged for the
App Store and Play Store from the same codebase.

## Status

**Phase 0 — design prototype.** Clickable, no real data, no persistence. Open
`prototype/index.html` in a browser (or via the dev server below).

## Run the prototype

```bash
cd prototype
python3 -m http.server 12000
# then open http://localhost:12000
```

## Roadmap

| Phase | Scope |
|-------|-------|
| 0 | Clickable design prototype — wallets, investments, budgets, reports, settings, lock |
| 1 | PWA skeleton, installable, local database, wallets + accounts + multi-currency |
| 2 | Transactions, categories, budgets, planned payments |
| 3 | Reports and charts |
| 4 | Investments: manual holdings, stock/ETF search, allocation pie |
| 5 | Live prices (Twelve Data + CoinGecko + Frankfurter) |
| 6 | Import from other apps (CSV, QIF, OFX, XLSX) |
| 7 | Themes, PIN lock, encrypted backup, polish |
| 8 | App Store / Play Store packaging, native keychain, iCloud |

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
