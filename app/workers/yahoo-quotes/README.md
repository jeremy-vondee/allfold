# Allfold — Yahoo quotes proxy

A Cloudflare Worker that fetches Yahoo Finance's quote JSON and adds the CORS
header a browser needs. Allfold calls it first and falls back to Twelve Data for
anything it cannot price.

It needs no API key and no account on Yahoo's side. The Cloudflare free tier
(100,000 requests a day) covers a personal portfolio many times over: one request
per price refresh, cached for a minute.

## Deploy

You need a free Cloudflare account. From this folder:

```sh
npx wrangler login      # opens the browser once
npx wrangler deploy     # prints the worker's URL
```

It prints something like:

    https://allfold-yahoo-quotes.<your-subdomain>.workers.dev

Paste that URL into the app: **Settings › Live prices › Yahoo proxy**.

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
