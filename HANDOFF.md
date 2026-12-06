# Handoff — Allfold, 6 December 2026

Everything a fresh session needs to continue. `AGENTS.md` holds the project's
standing rules and traps; this file holds **the current state, what is blocked,
and what to do next**. Read this first, then `AGENTS.md`.

---

## 1. Where things stand

| | |
|---|---|
| Repo | `jeremy-vondee/allfold`, branch `main` |
| This stretch | branch `feat/intraday-fx` — deployed both workers, wired FX, wording pass |
| Tests | **1521 pass, 0 fail** (`cd app && npm test`); worker suite **21 pass** (`cd worker && node --test test/*.test.mjs`) |
| Types | clean, including `--noUnusedLocals --noUnusedParameters` |
| Workers | `allfold-yahoo-quotes` and `allfold-fx-proxy`, both **deployed** |
| Phone | OTA update group `5ce4beec-b435-423b-bbd9-082f09b04043`, channel `preview`, runtime `0.2.2`, commit `e1bd15d` |
| Preview | app on **12000** |

Both Cloudflare Workers are live, so two long-standing blockers are gone:

| Worker | URL | State |
|---|---|---|
| prices + history + sign-in | `https://allfold-yahoo-quotes.solomonodonkor79.workers.dev` | `/health`, `?symbols=`, `/history`, `/logo`, `/oauth` all answer 200. `/token` answers **501** — its two Google secrets are missing (see §3). |
| FX | `https://allfold-fx-proxy.solomonodonkor79.workers.dev/latest?base=USD` | live, ~100 ms, 172 currencies; the app's `RATES_ENDPOINT` is this URL. |

---

## 2. Deploying: the token is under a mislabelled secret

`CLOUDFLARE_API_TOKEN` is **not** a secret key in this workspace.
**`CLOUDFLARE_ACCOUNT_ID` holds the API token** (its value starts `cfut_` and
verifies at `/user/tokens/verify`). The real account id is not in the
environment; read it back once:

```sh
curl -s https://api.cloudflare.com/client/v4/accounts \
  -H "Authorization: Bearer $CLOUDFLARE_ACCOUNT_ID"
# a36bf50ea71881566472169f74b52fdc  Solomonodonkor79@gmail.com's Account
```

Then deploy with both names set explicitly:

```sh
cd app/workers/yahoo-quotes      # prices + sign-in
CLOUDFLARE_API_TOKEN="$CLOUDFLARE_ACCOUNT_ID" \
CLOUDFLARE_ACCOUNT_ID=a36bf50ea71881566472169f74b52fdc npx wrangler@4 deploy

cd ../../../worker               # FX proxy
CLOUDFLARE_API_TOKEN="$CLOUDFLARE_ACCOUNT_ID" \
CLOUDFLARE_ACCOUNT_ID=a36bf50ea71881566472169f74b52fdc npx wrangler@4 deploy
```

Secrets are set the same way, e.g.
`CLOUDFLARE_API_TOKEN="$CLOUDFLARE_ACCOUNT_ID" CLOUDFLARE_ACCOUNT_ID=… npx wrangler@4 secret put GOOGLE_CLIENT_SECRET`
(run from `app/workers/yahoo-quotes/`).

---

## 3. The one thing blocking sign-in: the Google client secret

The worker now serves the OAuth hop, so the phone's half is no longer the
problem. What it cannot do is exchange a code, because the OAuth client is a
**web** client and Google refuses a token exchange without the secret:

```sh
curl -s -X POST https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/token \
  -H 'content-type: application/json' \
  -d '{"code":"x","codeVerifier":"x","redirectUri":"y"}'
# {"error":"Sign-in is not configured on this server."}   501
```

- `GET /oauth?code=x&state=y` → **200 text/html** (the bounce page to
  `allfold://oauth`). Verified.
- `POST /token` → **501** until the two secrets exist. Verified.

`GOOGLE_CLIENT_ID` is in `app/app.json` (`extra.googleClientId`:
`57491796952-f4k5hqgd33rori2r8i63ebbitkidq50h.apps.googleusercontent.com`).
**`GOOGLE_CLIENT_SECRET` is not in this workspace and cannot be derived** — it
is in Google Cloud Console → Credentials → that client, and only Jeremy can read
it.

Once set, `POST /token` with the same bogus body should answer
**400 "No PKCE verifier."** — that is how to tell it is configured without a
real code. Then sign in on a phone: Settings › Account → Sign in with Google.

---

## 4. FX: intraday, deployed and wired

`RATES_ENDPOINT` (`app/src/logic/rates.ts`) is the FX worker, and `public/sw.js`
carries the same URL (`tests/sw.test.mjs` pins the two together). Measured
end to end in the browser build: the app requests the proxy, gets 200, and the
Wallets line reads **"Market exchange rates (17m ago)."** with zero console
errors.

Two rules went into the worker with this deploy, both from measured behaviour:

- **A stale tick never overrides a fresher value.** On a Sunday the reference
  feed had republished at 20:00 while Yahoo's newest tick was Friday 23:58, so
  the merge was replacing fresh values with two-day-old ones and stamping the
  table two days old. `mergeIntraday` now skips a tick older than the reference
  publish. Verified live: Sunday answers `source: 'reference'`, `intraday: 0`,
  `timestamp` = the 20:00 publish.
- **A closed market is not a fault.** `RATES_TTL_MS` (5 min) is the poll
  interval; `RATES_WARN_MS` (90 min) is the amber threshold. They were one value
  while the feed published hourly, and one value would paint the rate line amber
  every weekend.

Also added: `sameRates` in `rates.ts`, so a poll that returns the same table does
not re-render every screen (the rule `sameQuotes` already followed).

---

## 5. How to verify

```sh
cd app && npm test                                   # 1521 pass
cd app && npm run typecheck                          # silent = clean
cd app && npx tsc --noEmit --noUnusedLocals --noUnusedParameters
cd worker && node --test test/*.test.mjs             # 21 pass
cd app && npm run build:web                          # then serve dist/ on 12000
cd app && (setsid python3 serve.py 12000 >/tmp/serve.log 2>&1 &)
```

Live routes:

```sh
curl -s https://allfold-fx-proxy.solomonodonkor79.workers.dev/latest?base=USD
curl -s https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/health
curl -s -o /dev/null -w '%{http_code}\n' 'https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/oauth?code=x&state=y'
```

Publishing an update to the phone (JS only — do **not** bump `version`):

```sh
cd app && EXPO_TOKEN="$EXPO_TOKEN" eas update --branch preview --environment preview \
  --message "…" --non-interactive
```

Stop the preview watcher first if it is running (`pkill -f scripts/preview.mjs`);
`eas update` clears `app/dist/` and the watcher writes it.

---

## 6. Traps found this stretch

- **A secret can be filed under the wrong name.** `CLOUDFLARE_ACCOUNT_ID` held an
  API token. `env | grep -i cloudflare` and verify the value against
  `/user/tokens/verify` before concluding a credential is missing.
- **Yahoo keeps serving its last tick when FX is shut.** A merge that trusts the
  intraday value blindly replaces fresh reference values with Friday's print and
  makes the whole table look days old. Compare timestamps, not just presence.
- **The amber threshold and the poll interval are not the same number** once the
  feed is faster than its slowest source.
- **The FX worker's `/latest` is cached 60 s at the edge**, so a redeploy can take
  a minute to show. Probe after a pause, not immediately.

---

## 7. Next steps, in order

1. **Set the two Google secrets** (§3) and sign in on the phone.
2. **Drive backup** is built behind sign-in — confirm an upload lands in the
   user's `appDataFolder` once sign-in works.
3. Then the README roadmap's next unbuilt pieces: **Dropbox** and **sync**
   (`FIX-QUEUE.md` items 5 and 6).

---

## 8. Files worth knowing

| Path | Why |
|---|---|
| `AGENTS.md` | standing rules, locked decisions, traps — read before changing structure |
| `app/src/logic/rates.ts` | the endpoint, both rate numbers, `sameRates`, the normalisation |
| `worker/src/{index,merge,pages}.js` | the FX proxy, its cache, the merge rules and the public pages |
| `app/public/sw.js` | the service worker's copy of the rate endpoint |
| `app/src/logic/googleAuth.ts` | authorize URL, PKCE, redirect parse, both exchanges |
| `app/src/ui/auth.ts` | browser, redirect, token store (keystore / localStorage) |
| `app/workers/yahoo-quotes/src/{worker,oauth,token}.mjs` | prices, the OAuth hop, the code exchange |
| `app/tests/googleToken.test.mjs` | both halves of the exchange, pinned |
| `/home/openhands/build-page/` | hand-off page (12001) — **outside the repo, so a workspace restart wipes it**; rebuild it, do not assume it survived |
| `design/shared-goal/` | wireframe of shared goals (proposal, not built) |
| `docs/DEFERRED.md` | what is still open, with the reason |
