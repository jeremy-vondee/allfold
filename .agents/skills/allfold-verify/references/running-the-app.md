# Running the Allfold app for verification

Read the commands from `app/package.json` each time — do not trust the copies
below if the repo disagrees. The repo wins.

## Build and serve

```bash
cd app
npm run build:web          # expo export --platform web → app/dist
npm run preview            # python3 -m http.server 12000 --directory dist
```

Serve on **port 12000**. The workspace proxy maps `work-1-…` to 12000 and
`work-2-…` to 12001; a server on any other port 502s through the proxy.

Sanity check:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:12000/
```

`000` means nothing is listening.

## The offline-font trap

The app gates rendering on font loading: it shows a spinner until the fonts
resolve, and only then renders. If the font files 404 — common offline — the app
can hang on the spinner forever, which looks like a total app failure rather
than a font problem.

**Resolve this before judging any other check.** Confirm whether a timeout
fallback exists (search `App.tsx` for a font timeout). If one exists, wait past
it and continue. If not, that is a real finding, and to continue you must patch
the served bundle or stub the font responses.

When fonts are unavailable, report **glyph rendering as UNVERIFIED** even if the
rest of the check passes.

## Storage keys

`localStorage` is the database. Seeding a state means writing these keys and
reloading. Find the authoritative list by grepping the source; if a key below is
absent from the source, this file is stale.

| Key | Meaning |
|---|---|
| `allfold.data.v1` | The dataset (wallets, accounts, holdings, categories, transactions, transfers, budgets, planned) |
| `allfold.primary` | Primary / display currency |
| `allfold.active` | Active currency ledgers, comma-separated |
| `allfold.onboarded` | Set once onboarding is done |
| `allfold.shortNumbers`, `allfold.flipHide`, `allfold.autoLock`, `allfold.demoDismissed`, `allfold.language` | Settings |

`allfold.quoteKey` and `allfold.livePrices` are **gone** (the feed is Yahoo through
the app's own proxy, always on, with no key and no picker). Seeding them does
nothing — a stored value is inert, not migrated.

An empty but valid dataset (used by check 2):

```json
{"version":1,"wallets":[],"accounts":[],"holdings":[],"categories":[],
 "transactions":[],"transfers":[],"budgets":[],"planned":[]}
```

## Selectors

- Rows and tabs are `role=button`.
- Icon buttons carry `aria-label` (e.g. the hide-figures control).
- The add button is the element with `aria-label="Add transaction"`.

## Driving it

Use `playwright-core` from `app/` (so Node resolves it), Chromium at
`/usr/lib/chromium/chromium`, `--no-sandbox`. `scripts/probe.mjs` does launch,
seed and screenshot; extend it.

Two traps that make a correct app look broken:

- **Duplicate chip labels.** "From" and "To account" rows can carry identical
  labels, so `.first()` picks the wrong one. Anchor by `boundingBox().y` against
  the row label's position.
- **Screens behind a modal.** A pushed editor renders over the screen beneath it,
  so text from both is in the DOM. Scope selectors when it matters.

Delete any `tmp-*.mjs` script when done; the repo should stay clean.
