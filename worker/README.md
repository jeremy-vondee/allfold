# Allfold FX proxy (Cloudflare Worker)

The app's FX feed (`api.exchangerate.fun`) is a reference rate that publishes
**about once an hour**. Yahoo's FX figures are genuinely **intraday** — a tick
every minute or so — but Yahoo sends **no CORS header**, so a browser cannot read
them. This Worker closes that gap: it fetches Yahoo server-side and hands the
result on with CORS.

It answers in the **same shape `api.exchangerate.fun` does**, so the app's
existing `parseRatesResponse` (`app/src/logic/rates.ts`) reads it unchanged:

```json
{ "base": "USD", "timestamp": 1795008322, "rates": { "GBP": 0.7598, "JPY": 159.41 } }
```

## Why a merge, not just Yahoo

Yahoo has no pair for **23 of the app's 166 currencies** (ALL, ANG, BGN, BTN,
ETB, FJD, FOK, GGP, HRK, IMP, ISK, JEP, KGS, KID, LSL, SBD, SOS, SSP, TMT, TVD,
XDR, ZWG, ZWL). So the Worker fetches the hourly reference feed first — it covers
every currency — then lays the intraday Yahoo figures over it. A currency Yahoo
does not carry keeps the reference value rather than vanishing.

If Yahoo is down or rate-limiting, the request still succeeds on the reference
figures alone; it degrades to hourly, never to nothing.

## Routes

| Route | Returns |
|---|---|
| `GET /latest?base=USD` | the merged rate table (the only route the app needs) |
| `GET /health` | `{"ok":true}`, no upstream call |
| `OPTIONS *` | CORS preflight |

`base` is fixed to USD. Any other base is a `400`, not a silently different
table. A failure is a `502`, so the app keeps its cached rate and labels it stale
— it never sees a `200` carrying a half-read table.

## Deploy

```bash
cd worker
npx wrangler login      # once, in a browser
npx wrangler deploy     # prints the deployed URL
```

Then point the app at it — `RATES_ENDPOINT` in `app/src/logic/rates.ts` — and
switch the UI's wording from "reference rates, updated hourly" to the intraday
line. **That wording pass is deliberately a separate change**: `AGENTS.md` says
the never-say-live wording lands in one pass across FX and quotes together, not
piecemeal.

## Local development

```bash
cd worker
npx wrangler dev        # http://localhost:8787
curl 'http://localhost:8787/latest?base=USD'
```

The app can be pointed at `http://localhost:8787/latest?base=USD` while testing,
but the deployed Worker is what the web build needs — a browser at the app's
origin cannot reach `localhost:8787` on a phone.

## Tests

```bash
cd worker
npm test                # node --test, no network
```

`src/merge.js` holds every rule worth getting wrong (the merge, the last-real
value in a spark series, the 20-symbol batching) and is pure, so it is tested
directly. `src/index.js` is the thin fetch wrapper and is exercised against the
real feeds by hand.

## Free tier

100,000 requests/day, no per-second limit. The Worker caches the merged table at
the edge for 60 seconds, so every viewer in that minute costs **one** upstream
rebuild — a household of devices polling every five minutes spends a few hundred
requests a day, far inside the limit.

## Traps worth knowing

- **Yahoo `spark` caps at 20 symbols per request.** More is a `400`. The 165
  currencies are therefore sent as nine batches, four at a time (nine at once
  earns a `429`).
- **Yahoo `/v7/finance/quote` needs a crumb** and answers `401` without one.
  `v8/finance/spark` does not, and carries the 1-minute series.
- **A spark series can end in `null`** (a minute with no tick), so the last
  *real* value is taken with the timestamp at the same index — reading the final
  array slot blindly picks up a null.
- **LSE stocks quote in GBp, not GBP** (pence). That matters for the stock-quote
  path, not this FX path, but it is the same feed and the same trap.
- **The GBP leg is the pivot, and it is swept too.** The app builds every
  cross-rate as `rates.GBP / rates[X]`, so the GBP leg is the number the whole
  table is expressed through. Leaving it hourly while the rates either side were
  a minute old would pin every converted figure to a stale leg, so GBP is swept
  like any other currency. Yahoo's `USDGBP=X` is quoted the same way round as the
  feed's `GBP` leg (units of GBP per 1 USD), so it is a like-for-like swap. The
  app still pins GBP itself to exactly 1 — only the pivot leg moves.
