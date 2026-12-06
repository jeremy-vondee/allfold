# Allfold — Yahoo quotes proxy

A Cloudflare Worker that fetches Yahoo Finance's quote JSON and adds the CORS
header a browser needs. Allfold calls it first and falls back to Twelve Data for
anything it cannot price.

It serves two things:

- **Prices** — `?symbols=AAPL,VOD.L` (the app's live quotes).
- **History** — `/history?symbols=VUSA.L&interval=1d&range=1y` (the performance
  charts). Same shape as the price answer, plus `service:
  'allfold-yahoo-history'`. **That marker is load-bearing**: a worker deployed
  before this path existed answers `/history` with prices, so the app checks the
  marker and falls back to asking Yahoo directly. A worker that has not been
  redeployed since the history path was added is therefore slow, never wrong —
  but a phone asking Yahoo directly gets 429s, which is what leaves every chart
  on the curve rebuilt from trades (a straight line for a position bought once).

It needs no API key and no account on Yahoo's side. The Cloudflare free tier
(100,000 requests a day) covers a personal portfolio many times over: one request
per price refresh, cached for ten seconds.

**The cache is the freshness ceiling.** The app polls once a second, and the
worker's cache key ignores query parameters, so a longer cache is what a
one-second poll spends its time reading. Ten seconds is the shortest the fan-out
allows: this worker fetches Yahoo once *per symbol*, so a miss on a sixteen-
holding portfolio is sixteen upstream requests — six misses a minute is already
ninety-six. A one-second cache would be nearly a thousand a minute and Yahoo
would answer with 429s.

## Deploy

You need a free Cloudflare account. From this folder:

```sh
npx wrangler login      # opens the browser once
npx wrangler deploy     # prints the worker's URL
```

It prints something like:

    https://allfold-yahoo-quotes.<your-subdomain>.workers.dev

Allfold already points at the project owner's deployment of this worker, so a
fresh deploy needs nothing pasted anywhere. To use your own, change
`DEFAULT_MARKET_PROXY` in `app/src/logic/quotes.ts` — the app appends `?symbols=`
and `/logo` itself, so the constant is the bare origin, never `/health`.

## The five-minute route, with no terminal

The dashboard does the same deploy without installing anything.

1. Create a free account at **dash.cloudflare.com** — an email and a password, no
   card, and the Workers free tier is 100,000 requests a day.
2. **Workers & Pages → Create → Worker → Start with Hello World.** The starter
   name does not matter; call it `allfold-yahoo-quotes`.
3. **Edit code**, select everything in the editor, delete it, paste the whole of
   `src/worker.js` from this folder, then **Deploy**.
4. The page shows the address:
   `https://allfold-yahoo-quotes.<your-subdomain>.workers.dev`. Open
   `<address>/health` in a browser — `{"ok":true,"service":…}` means it is live.

Nothing to paste: Allfold talks to the project owner's worker already. To point a
build at your own, change `DEFAULT_MARKET_PROXY` in `app/src/logic/quotes.ts` and
leave **Settings › Prices from** on **Both**.

What the dashboard cannot do is keep the worker in step with this repo: if
`src/worker.js` changes here, paste it again.

## Deploying without a browser login

`wrangler login` opens a browser and waits for the callback on
`localhost:8976`, so it only works where the browser and the terminal are the
same machine. Anywhere else — a container, a remote shell — use an API token:

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token → Edit
   Cloudflare Workers** template → copy it.
2. `CLOUDFLARE_API_TOKEN=… npx wrangler deploy` from this folder.

That token can deploy to your account, so treat it as a password: keep it in a
secret store, not in a file in the repo.

## Sign-in: two routes and two secrets

The Google OAuth client is a **web** client, and Google refuses a token exchange
from one without its secret — measured, not assumed: a bogus code posted to
Google's token endpoint with this client id answers
`invalid_request: client_secret is missing`. A secret cannot ship in an app
bundle, so the exchange happens here:

| Route | Job |
|---|---|
| `GET /oauth?code=…&state=…` | Google's answer lands here and is handed to `allfold://oauth` |
| `POST /token` | exchanges the code for tokens, holding the secret |

Both need values the repo does not carry:

```sh
npx wrangler secret put GOOGLE_CLIENT_ID        # the same id as app.json → extra.googleClientId
npx wrangler secret put GOOGLE_CLIENT_SECRET    # Google Cloud Console → Credentials → the client
npx wrangler deploy
```

Until they exist, `POST /token` answers `501` with "Sign-in is not configured on
this server." — a sentence the app shows, rather than a session that looks signed
in and fails on the first upload.

`POST /token` is public and decides nothing it can be talked out of: the client
id and secret are the worker's own, the code is bound to a PKCE verifier that
never leaves the phone, and only `access_token`, `refresh_token` and `id_token`
are handed back.

## Check it

```sh
curl "https://allfold-yahoo-quotes.<your-subdomain>.workers.dev/?symbols=AAPL,VOD.L,SAP.DE"
```

The answer is `{ results: { "AAPL": …, "VOD.L": … }, errors: {}, fetchedAt: … }`
— Yahoo's own bodies, untouched. The app parses them.

## Local development

```sh
npx wrangler dev        # serves on http://localhost:8787
curl "http://localhost:8787/?symbols=AAPL"
```

## Notes

- `ALLOW_ORIGIN` in `wrangler.toml` restricts callers. Unset means `*`, which is
  what the app needs when it is served from another host.
- The worker never parses a price. The one parser lives in the app
  (`app/src/logic/yahooQuotes.ts`) so there is only one place to be right.
- Yahoo rate-limits bursts. The worker retries once on 429, and the app polls
  every five minutes.
