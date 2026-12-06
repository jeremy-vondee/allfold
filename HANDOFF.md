# Handoff — Allfold, 29 November 2026

Everything a fresh session needs to continue. `AGENTS.md` holds the project's
standing rules and traps; this file holds **the current state, what is blocked,
and what to do next**. Read this first, then `AGENTS.md`.

---

## 1. Where things stand

| | |
|---|---|
| Repo | `jeremy-vondee/allfold`, branch `main` |
| Head | `ede2f7e` — *Sign-in: exchange the code on the worker* (#143) |
| Tests | **1519 pass, 0 fail** (`cd app && npm test`) |
| Types | clean, including `--noUnusedLocals --noUnusedParameters` |
| Phone build | OTA `be38f094-1653-4e51-abcb-4ce6e6f3e824`, channel `preview`, runtime `0.2.2` |
| Preview | app on **12000**, hand-off page on **12001** |

Shipped in this stretch, each merged and published:

- **#138** fingerprint key on the PIN pad; the biometrics toggle now confirms both ways.
- **#139** five wrong PINs start a doubling wait (`logic/attempts.ts`); the Auto-lock subtext is gone.
- **#140** with no PIN and no biometrics, auto-lock turns itself **Off** and stays off.
- **#141** the Auto-lock row is the picker alone — no note restating the choice.
- **#142** the FX proxy (`worker/`) — written and tested, **not deployed**.
- **#143** the Google code exchange moves to the worker — written and tested, **not deployed**.

---

## 2. The one thing blocking everything: a Cloudflare token

`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are **not visible in the
workspace**. Verified three ways (shell env, `pid 1`'s environment, by name) and
with a dozen spellings. `EXPO_TOKEN` *is* visible, so secret injection works —
these were added **after this conversation's runtime started**, and a running
runtime does not pick up new secrets.

**Route A — start a new conversation.** Say "deploy the Allfold workers". The new
runtime reads both secrets and the deploy takes one command each.

**Route B — deploy from the Cloudflare dashboard, no token.** The finished
workers are bundled into single self-contained files on the hand-off page
(`http://localhost:12001/`, links `worker.js` and `fx-worker.js`):

1. Workers & Pages → `allfold-yahoo-quotes` → **Edit code**.
2. Select all, delete, paste the whole of `worker.js`, **Deploy**.
3. Settings → **Variables and Secrets** → add `GOOGLE_CLIENT_ID` (plain text, the
   id already in `app/app.json` → `extra.googleClientId`) and
   `GOOGLE_CLIENT_SECRET` (**secret**, from Google Cloud Console → Credentials)
   → **Deploy**.

Regenerate the bundles any time with:

```sh
cd app/workers/yahoo-quotes && npx wrangler deploy --dry-run --outdir=/tmp/wb
cp /tmp/wb/worker.js /home/openhands/build-page/worker.js
cd worker && npx wrangler deploy --dry-run --outdir=/tmp/wb2
cp /tmp/wb2/index.js /home/openhands/build-page/fx-worker.js
```

Creating a token, if that is the route taken: dash.cloudflare.com → profile icon →
**My Profile** → **API Tokens** → **Create Token** → *Edit Cloudflare Workers*
template → Account Resources: your account → copy it (shown once). It goes in
OpenHands **Settings → Secrets** as `CLOUDFLARE_API_TOKEN`; the account id is on
the Workers & Pages page, right-hand sidebar.

---

## 3. Google sign-in

**The app half is complete and merged.** `logic/googleAuth.ts` (authorize URL,
PKCE, redirect parse, token calls — pure, injected `fetch`), `ui/auth.ts` (the
browser, the redirect, the keystore), `AccountBackupScreen` (the door, via
Settings › Account) and `AppState.signIn`. 1519 tests cover it.

**Two facts decide whether it works, both measured, not assumed:**

1. **The OAuth client is a *web* client**, so Google refuses a token exchange
   without its secret. Proof: posting a bogus code to
   `https://oauth2.googleapis.com/token` with the client id in `app.json` answers
   `{"error":"invalid_request","error_description":"client_secret is missing."}`.
   A secret cannot ship in a bundle, so `app/workers/yahoo-quotes/src/token.mjs`
   does the exchange at **`POST /token`**, reading `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` from the Worker's own secrets. The app derives the
   address from the redirect URI (`workerTokenUrl`: `https://host/oauth` →
   `https://host/token`), so the two cannot drift.

2. **The deployed worker is stale.** `GET /oauth` on
   `allfold-yahoo-quotes.solomonodonkor79.workers.dev` returns the worker's usage
   JSON, not the bounce page. The route exists in the repo (`src/oauth.mjs`) and
   has never been deployed. So on the phone, Google's answer lands on JSON and
   the app never hears it.

**Therefore: sign-in is finished on the app side and unusable until the worker is
deployed with its two secrets.** Do not describe it as working until
`POST /token` answers 200 for a real code.

**Not yet verified, because it needs a real Google account:** the popup flow on
the **web** build. The phone path (system browser → worker → `allfold://oauth` →
app) is the one that matters and the one to test.

---

## 4. FX: intraday, one deploy away

`worker/` (repo root, `allfold-fx-proxy`) merges Yahoo's minute-by-minute figures
over the hourly reference feed and answers the same shape the app already parses.
It covers the 23 currencies Yahoo lacks by keeping the reference value, degrades
to hourly if Yahoo is rate-limited, and never returns a 200 with a half-read
table.

**It is not deployed, and the app still points at the hourly feed**
(`RATES_ENDPOINT` in `app/src/logic/rates.ts`). When it is deployed:

1. Point `RATES_ENDPOINT` at `<worker>/latest?base=USD`.
2. Change the wording from "reference rates, updated hourly" — **in one pass
   across FX and quotes together**, which is the standing rule in `AGENTS.md`.
   Never say "live" unless it is.

Deploy: `cd worker && npx wrangler deploy` (or paste `fx-worker.js` from the
hand-off page into a new worker).

---

## 5. How to verify

```sh
cd app && npm test                                   # 1519 pass
cd app && npm run typecheck                          # silent = clean
cd app && npx tsc --noEmit --noUnusedLocals --noUnusedParameters
cd app && npm run build:web                          # then preview on 12000
setsid npm run preview >/tmp/preview.log 2>&1 &      # sync + rebuild + serve
```

Worker routes, once deployed:

```sh
curl -s https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/health
curl -s -o /dev/null -w '%{http_code}\n' 'https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/oauth?code=x&state=y'
curl -s -X POST https://allfold-yahoo-quotes.solomonodonkor79.workers.dev/token \
  -H 'content-type: application/json' -d '{"code":"x","codeVerifier":"x","redirectUri":"y"}'
```

Expected after a correct deploy: `/oauth` answers **200 with an HTML page** (not
JSON), and `/token` answers **400 "No PKCE verifier."** rather than 501 "Sign-in
is not configured on this server."

Publishing an update to the phone:

```sh
cd app && EXPO_TOKEN="$EXPO_TOKEN" eas update --branch preview --environment preview \
  --message "…" --non-interactive
```

Then refresh the hand-off page's footer (`build … · commit … · update group …`).

---

## 6. Traps found this stretch

- **Secrets do not reach a running runtime.** Added mid-conversation, they are
  invisible to the shell that was already up. Start a new conversation, or deploy
  from the dashboard.
- **There are two worker directories.** `worker/` (repo root) is the FX proxy
  `allfold-fx-proxy`; `app/workers/yahoo-quotes/` is the prices + sign-in worker
  `allfold-yahoo-quotes`. Check `app/workers/` before writing a new worker — a
  turn was spent writing a duplicate of the FX proxy that already existed.
- **A web OAuth client is not a public client.** PKCE does not remove the secret
  requirement at Google's token endpoint. The secret belongs on the worker.
- **A deployed worker is not the repo.** The live one predates `/oauth`; the repo
  was right and the deployment was stale. Probe the live route before believing a
  feature works.
- **The hand-off page is on 12001, not 12000.** 12000 is the app preview.
- **`worker.js` from `wrangler --dry-run` is the whole worker** — no imports, no
  secrets, safe to paste into the dashboard.

---

## 7. Next steps, in order

1. **Get the token visible** (new conversation) *or* **paste the bundle** into the
   dashboard and add the two secrets.
2. **Probe `/oauth` and `/token`** as above; confirm 200-with-HTML and 400.
3. **Sign in on the phone** (Settings › Account → Sign in with Google) and confirm
   the email appears. If Google answers a refusal, the reason is in the message —
   the worker passes Google's own description through.
4. **Deploy the FX proxy**, point `RATES_ENDPOINT` at it, then do the wording pass
   across FX and quotes together.
5. Then: Drive backup upload/download is already built behind sign-in; the next
   unbuilt piece is **Dropbox** and **sync** (see the README roadmap).

---

## 8. Files worth knowing

| Path | Why |
|---|---|
| `AGENTS.md` | standing rules, locked decisions, traps — read before changing structure |
| `app/src/logic/googleAuth.ts` | authorize URL, PKCE, redirect parse, both exchanges |
| `app/src/ui/auth.ts` | browser, redirect, token store (keystore / localStorage) |
| `app/src/screens/AccountBackupScreen.tsx` | the sign-in and Drive backup UI |
| `app/workers/yahoo-quotes/src/{worker,oauth,token}.mjs` | prices, the OAuth hop, the code exchange |
| `worker/src/{index,merge}.js` | the FX proxy and its merge rules |
| `app/tests/googleToken.test.mjs` | both halves of the exchange, pinned |
| `/home/openhands/build-page/` | hand-off page (12001) — **outside the repo, so a workspace restart wipes it**; rebuild it, do not assume it survived |
| `design/shared-goal/` | wireframe of shared goals (proposal, not built) |
