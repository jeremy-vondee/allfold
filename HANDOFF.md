# Handoff — Allfold, 6 December 2026

Everything a fresh session needs to continue. `AGENTS.md` holds the project's
standing rules and traps; this file holds **the current state, what is blocked,
and what to do next**. Read this first, then `AGENTS.md`.

---

## Insight — six pages, and the mockup is the spec (6 Dec)

`app/mockups/insight-v2.html` is the design of record, plus the **Timeline**
direction (D) in `insight-styles.html` for the Spending page. The tab is that
design, and the horizontal ring pager, the scrolling title strip and
`logic/stripBand.ts` are **gone**. Do not rebuild them: six tappable pips, a
foot naming the page either side, and a native swipe.

| Element | State |
|---|---|
| Frame: name, `N / 6`, question, six pips, two pickers (no search box), foot | built |
| Summary: net, in/out, split bar, By-currency rows, All-N link, sentence | built |
| Assets: net worth trend, the figure under *Net worth*, vs past period, All-N | built |
| Spending: **the timeline** — total, then a rail of months (or weeks), each with its share and payment count | built |
| Cashflow: net, Cash flow/Expenses/Income, three **solid** lines + key, All-N | built |
| Outlook: Upcoming + Projected, due rows, All-due link, overdue sentence | built |
| Balance: one row per currency (count + cash), All-currencies link, sentence | built |
| Pushed detail (`insightDetail`) and lists (`insightList`) | built |

Rules that each cost a round of screenshots, all in `AGENTS.md`:

- **The window opens on Last 3 months**; a month is too short for a shape.
- **The eyebrow names the figure** — *Net worth*, *Balance* — never "Today",
  which sat on every card and said nothing the picker had not.
- **Cashflow is three solid colours** (`#EE46BC`, `#F79009`), never a dash.
- **Gridlines are `3 3` dashes, axis figures left-aligned**, both as the mockup.
- **A page's note must be period-neutral**, and a card must honour the currency
  filter; the currency set is accounts ∪ active, not `currenciesPresent()`.
- **Outlook lists only what is due from today on**; overdue goes in the sentence
  (the seed predates the real day, so rows read "104 days ago" otherwise).
- **A detail route carries the window** (`type|key|from|to|label`).
- **A swipe is a native `Gesture.Pan`** with `failOffsetY`, so vertical drags
  still scroll. Browser-only pointer handlers do nothing on a phone.
- **`Row` takes `subtitleNode`** — a sub-line carrying figures must be able to
  hide them, and a string subtitle cannot hold a `Figure`.

## Chart windows (6 Dec) — four bugs behind "the chart disappeared"

- **The month count came from the period's name.** `{'Last 3 months': 3, …}[period]
  ?? 6` meant This week, This month and This year all drew the same six bars.
  It now counts the calendar months the window touches (`monthsSpanned`,
  `logic/finance.ts`, tested).
- **A window that begins today produced one point**, and a line needs two — so
  "This week" on a Monday drew nothing at all. `netWorthSeries` now opens on the
  day before, the same rule a holding's window follows.
- **A year of month labels ran together** (`DecJanFebMar…`). `TrendLabels`
  thins them to what fits and keeps the last month.
- **All time started in 2000** and drew 26 years of nothing before the first
  entry. The Assets series is trimmed to the first recorded transaction and
  sampled to 60 points.

`This week` / `Last week` joined the period picker (Monday → today, never into
the future). Wallet rows sort by *converted* value, so 1,850,000 NGN no longer
outranks £47,878.

## 1. Where things stand

| | |
|---|---|
| Repo | `jeremy-vondee/allfold`, branch `main` |
| This stretch | `main` — the Insight tab rebuilt as six one-screen pages (commit `09d1ef5`) |
| Tests | **1667 pass, 0 fail** (`cd app && npm test`); worker suite **21 pass** (`cd worker && node --test test/*.test.mjs`) |
| Types | clean, including `--noUnusedLocals --noUnusedParameters` |
| Workers | `allfold-yahoo-quotes` and `allfold-fx-proxy`, both **deployed** |
| Phone | OTA update `1c4766b9-b514-4036-b990-ab4c17d2e2f0`, channel `preview`, runtime `0.2.2`, commit `09d1ef5` — the six-page Insight tab |
| Preview | app on **12000** |

Both Cloudflare Workers are live, so two long-standing blockers are gone:

| Worker | URL | State |
|---|---|---|
| prices + history + sign-in | `https://allfold-yahoo-quotes.solomonodonkor79.workers.dev` | `/health`, `?symbols=`, `/history`, `/logo`, `/oauth` all answer 200. `/token` is **configured** — both Google secrets are set (see §3). |
| FX + pages + sync | `https://allfold-fx-proxy.solomonodonkor79.workers.dev` | deployed. `/latest?base=USD` ~100 ms, 172 currencies (the app's `RATES_ENDPOINT`); `/`, `/privacy`, `/terms` answer HTML; `GET/PUT /vault` and `GET/POST /blobs` answer 401 unauthenticated, which is the sync server working. `ALLFOLD_KV` is created and bound (`wrangler.toml`). |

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

## 3. Sign-in: configured, waiting on one real login

The worker holds `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. They were set in
the **Cloudflare dashboard** (Workers & Pages → `allfold-yahoo-quotes` →
Settings → Variables and Secrets, type Secret) — that is the door to offer an
owner who has the value and no terminal. A secret must never pass through chat, a
command line or a file in the repo.

Three probes prove the server half without a login:

| Probe | Answer | Means |
|---|---|---|
| `GET /oauth?code=x&state=y` | 200 text/html | the bounce page to `allfold://oauth` is live |
| `POST /token` with no verifier | 400 `No PKCE verifier.` | the secrets are present (was 501) |
| `POST /token` with a fake code and a real verifier | 400 `invalid_grant: Bad Request` | Google accepted the id/secret pair; only the code was rejected. `invalid_client` would mean the pair is wrong |

The authorize URL was also fetched with the app's own parameters (client id,
worker redirect, PKCE, `drive.appdata`): Google answers **302 to its sign-in
page**, not `redirect_uri_mismatch`, so the redirect is registered.

**Still unproven:** one real sign-in on a device, and the Drive upload behind it.
Do not claim the backup works until an email appears in Settings › Account and a
file lands in `appDataFolder`.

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

1. **Sign in on the phone** (§3) and confirm the email appears in Settings ›
   Account, then press "Back up now" and confirm the file lands in the user's
   `appDataFolder`.
2. Then the README roadmap's next unbuilt pieces: **Dropbox** and **sync**
   (`FIX-QUEUE.md` items 5 and 6). Sync needs a spec (conflict rules, what the
   server sees) before code.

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

---

## 9. This stretch — the Insight v2 mockup: Spending (6 Dec 2026)

**Done and committed** (`86ed19c`, on `main`, tests 1700 pass / 0 fail, types and
the unused pass clean):

- **The Spending reading is a statement.** Card *By category* with *What took the
  most?* under the title, the ring, then legend rows carrying **amount + share +
  chevron**. A sentence under the card compares the top category with the same one
  in the previous period; a note block with the accent rule states the share.
- **Every row is a way in.** The legend and the *All N categories* card both push
  the new `spendDetail` route (`screens/SpendDetailScreen.tsx`) — every category in
  the window, each with its payments, a payment opening the transaction editor.
  The route id is `currency|start|end`, so the page reports the window it was
  opened from.
- **Every Insight page carries its question under its name** (`PAGE_NOTES`, one
  map, read from the pager's own index).
- **The demo's four closed terms now carry their money rows**, built by
  `closeRows` from the same `redeemSplit`/`withdrawSplit` the mutations use. This
  closed two failing tests that `main` already had (`finance.test.mjs` — "every
  ending a term can have", "a closed term reports what came back"): the splits
  were computed in `demo.ts` but no rows were ever written for h20/h21/h22.
  `Transaction.internal` marks the principal: balance yes, income/spend no.

**Not built, on purpose** (see `AGENTS.md` › Insight): the mockup's "3 / 6" pip
bar, its big page title and its foot of previous/next cards. The chip strip is the
navigation and the note under it names the page. The mockup's ring also draws
three slices against a centre that is the whole month, so it does not add up; the
app keeps its slices plus an *Other* slice.

**The other five readings, and the foot** (same stretch, committed after the
first):

- **`PageFoot`** — one component under every page, outside its scroller: the page
  before and the page after, so the six are a walk. Verified in the browser by
  tapping it six times: Summary → Assets → Spending → Cashflow → Outlook →
  Balance, no console errors. (The first cut passed a *slot* index where `goTo`
  wanted a *page* index and skipped Assets; see `AGENTS.md`.)
- **A card title and its question** on every page: *Net worth — Am I worth more
  than before?*, *Period to period comparison — How am I doing against the period
  before?*, *Next 30 days — What is coming out, and what will be left?*,
  *Currencies — What have I got, in each currency?*
- **Three rows, then the way to the rest.** Assets shows three wallets and a
  `LinkCard` to the Wallets tab; Outlook's due list shows three and reveals more
  in place (`CappedList initial={3}`). Cashflow and Balance are left whole on
  purpose — their rows *are* the record, and capping a list of openable rows with
  no way through is a dead end.
- **`InsightNote`** — the accent-ruled sentence under a card, computed from the
  figures above it: "You kept 100% of what came in, in GBP", "N% of your worth is
  invested", "GBP is 90% of the total, converted".

**Outlook and the category page** (same stretch):

- **Outlook states the split** — *Out* −£2,860.96, *In* +£3,420.00, *Net*
  +£559.04, then the projected balance. A side with no payments is not drawn.
  Each due row prints the occurrence the window is about ("1 Jan 2027",
  "in 18 days") and says how far behind the plan is ("4 overdue"), because
  `Planned.next` is the oldest occurrence owed, not the next due date.
- **The category page** (`spendDetail`) opens with its question, names the
  account and day on every payment, marks a payment with a dot rather than its
  category's glyph, and caps each group's rows separately (five open, twenty per
  *Show more*) — the category cap could not bound a group.

**Next, in order**

1. `git push` — the commits are local; nothing has been pushed this stretch.
2. The mockup's "no page scrolls" premise is **not** adopted: every page still
   scrolls, because Summary stacks one card per currency and Balance one per
   your money. If it is wanted, the work is the detail pages, not the cards.
3. **The Outlook oddity is fixed.** *Upcoming* was a net figure that read as money
   coming in; the card now states *Out* −£2,860.96, *In* +£3,420.00, *Net*
   +£559.04, then the projected balance. The row printed the plan's **stored**
   date (1 Sep 2026 → "104 days ago") instead of the occurrence the window is
   about (1 Jan 2027, "in 18 days"), and now says how far behind a plan is
   (`4 overdue`), because the demo's plans sit months back. Both are the same
   trap: `Planned.next` is the oldest occurrence owed, not the next due date.

## Round closed 6 Dec (late) — chart, bars, rail, scroll

Measured against `app/mockups/compare.html` (mockup frame beside the app, light
and dark) instead of eyeballing single screenshots.

**Landed** (`2dbea08`, pushed, EAS `d194376c`):
- Cashflow chart present in **every** window. Root cause was measured, not
  guessed: `flowBuckets` bucketed by calendar month for all windows, so `This
  week` = 1 bucket (today is a Monday) and `CompareChart` refuses < 2; `All time`
  = 32 labels. Unit now follows the span, span clamps to the first transaction,
  a 1-bucket window borrows the bucket before it, comparisons draw only when
  non-zero, axis thins to ≤7 labels. Returns `{points, unit}` so the sentence
  under it says "Every **day/week/month**".
- Spending = the owner's bar card (`Where it went`) **plus** the rail card
  (`The payments`) beneath it. Bars were never replaced.
- Rail line is `text3` @45% — `separator`/`border` are hairline tones and
  vanished on the dark surface (that was the "not visible on dark" report).
- `All categories` (InsightListScreen): bars + per-category rail, rail group
  drops its name where the bar above already named it, payment amounts convert
  to the display currency under "All currencies", app-bar title fixed
  (`LIST_TITLES` was missing `categories`, so it read "All").
- **The swipe had broken scrolling.** RNGH's web path sets `touch-action: none`
  on the detector: wheel moved the body 300px, a drag moved 0. Fixed with
  `touchAction="pan-y"` on `GestureDetector` (a style-level `touchAction` is
  overridden by RNGH's inline). Re-measured with `Input.dispatchTouchEvent` in a
  `hasTouch` context: vertical drag 393px, horizontal swipe 3/6 → 4/6.

**Still open**
- **One-screen fit.** Every Insight page is ~1.4× the mockup's height, so pages
  scroll where the mockup does not. Cause, measured at 420×900: the mockup frame
  has **no tab bar**, so its 760px of body is the app's ~476px once the 74px tab
  bar, the 70px foot and the 184px title block are drawn. Assets needs to lose
  ~287px of content; Spending carries two cards by the owner's own request and
  cannot fit. This is a spacing pass across all six pages (hero size, card
  gaps, row heights, foot) — not a one-line fix — and it should be decided
  before it is done.
- Device check that Cashflow draws on `This week` / `All time` on a real phone.
- `docs/reviews/` findings from the earlier round are still unworked.

**Temp artifacts** (untracked, safe to delete): `app/mockups/a-*.png`,
`m-*.png`, `compare.html`.

## Round 3 (6 Dec, evening)

**Landed**
- Figures now shorten everywhere they are displayed. `figure()` was already
  wired to the setting (verified: £70,530.72 → £70.5k with it on), but ~10
  display sites used `fmt()` instead — the Spending bars' amount column, the
  Summary split line and its `In · out` sentence, the by-currency row amount,
  the card meta totals, the rail totals and the Outlook sentences. `fmt` stays
  for accessible names.
- The rail is on **every** transaction list: All transactions, an account, a
  one currency. `groupByDay` (logic, tested) + `RailGroup`'s new `day` /
  `square={false}`. `groupByDay` sorts, which fixed the account page drawing
  1 Nov 2026 then 10 May 2024.
- Insight page turn: `usePageTurn` / `turnStyle` in `ui/motion.tsx`, applied to
  the title block and the body; 26px slide + fade, 180ms, direction-aware, and
  the body scrolls to top on a turn.

**Gates**: `npm test` 1668 pass, `tsc --noEmit --noUnusedLocals
--noUnusedParameters` clean, `build:web` exported. Console: no errors on the
three rail pages and the Insight turn.

## Session 2026-12-06 (second) — real demo, seed stamp, plain words

- **T3 done (94eb30c):** every demo price is the feed's quote, every trade its own
  day's close, cash at the real rate with a typed fee; seed FX refreshed (USD
  0.7798). Portfolio £38,026, BTC £292.73.
- **T4 done:** `QuoteTarget.currency` + `yahooSymbol(sym, venue, cur)` → `BTC-GBP`;
  the currency is part of the target's identity in `fetchMarketQuotes`'s dedupe
  and in `historyFetch` (dropping it asked for `BTC-USD` and showed dollars as
  pounds).
- **Found by pricing it live:** `holdingDayChange` returned one unit's move (a
  fractional coin read +£159 on a £293 position); nine logo 404s per launch for
  terms/funds/coins (`hasLogo` is Stock + ETF).
- **"Why didn't the ETF shares change" (70119b1):** the seed had changed and the
  phone had not — `DEMO_VERSION` was not bumped. Now 3, `seeded` is "the blob
  carries the stamp" (not "written a moment ago"), and the sample does not accrue
  (`postDueInterest` skips while `seeded`, because a save drops the stamp).
- **Wording:** "ledger" and "kind" are out of everything the owner reads —
  app strings, HANDOFF, replies, commit text. AGENTS.md has the replacements. The demo's FX fees are
  plain typed figures — a fee is the user's own number, never a rate applied.
- OTA `01a279f3-d6f2-73c4-a5af-644af160cf37`.
## Session 2026-12-06 (third) — the ETF priced, and a rule about scope

- **CSH2 was the last invented holding** (87416d7): a real LSE money-market ETF,
  now 5.06 bought at 4.61 (real closes 4.609 → 5.061), sold at 4.80. It lost its
  `rate`/`autoPost` — a money-market ETF's NAV *is* its interest, so the price
  climb plus a posted rate paid the same yield twice. HSBC-G keeps the monthly
  posting and its NAV is flat at 1.90 for the same reason.
- `DEMO_VERSION` 3 → 4. A seed edit needs the bump in the same commit or the
  phone keeps the old sample.
- **AGENTS.md now has a scope rule** (near the top, example-free): a prompt names
  one place, the change belongs to a class of places — name the class, find every
  member, say the list with a count in one reply, ask once for the go-ahead, then
  change them all in one pass and report which changed. Acting on the reported
  instance alone is what made the owner repeat himself.
- **Open:** the chips class is audited but not changed — seven shapes, four
  breaking the `Satoshi_400` label rule (`RangeChips` 28px 500/700, icon-picker
  tabs 29px 500, debt hero pill 26px 500, Pill/Tag badges 21px 900). Waiting on
  the owner to pick A (weight only), B (weight + 36px controls) or C (one chip
  everywhere).
- OTA `01a27a0c-e72c-7246-a8ca-fc68c42261d9`.

## Session 2026-12-06 (fourth) — the maths audited with random data, two real bugs

The chip class stays as it is (the owner parked it); this pass was the figures.
A randomised suite now drives the real mutation and finance layer and recomputes
every figure independently.

**Two bugs found, both data-losing, both fixed (863258d):**

1. **A price was stored in minor units.** `Holding.avg`/`price` and `Trade.price`
   went through `toMinor`, so a penny stock at 0.0012 reloaded as **zero** — a
   position worth £34 came back worth nothing and its cost basis with it. Prices
   are now stored as typed (like `qty`); `avgMinor`/`priceMinor` are still read
   *and* written beside them, so an old blob loads and an OTA rollback keeps the
   positions.
2. **Money was not rounded where it was entered.** A yen has no hundredths: an
   account opened at 4895.78 came back as 4896, and a +0.5 entry followed by its
   deletion left a yen behind (`Math.round` rounds a half towards positive, so
   −0.5 rounds to −0). Opening balances, transaction amounts, edits, both legs of
   a transfer and the arriving-only edit are rounded once, before storing, so the
   record and the balance agree and a reversal is exact.

`app/tests/fuzz.test.mjs` — 30 checks over seeds: balance walk (add/edit/delete/
transfer), holdings vs their trades (re-averaging on buys, untouched on sells),
portfolio value/cost, wallet+currency+net-worth reconciliation, pie weights and
rebalance moves, terms/redemption/rollover, interest posting order, order sizing,
CSV round trip, chart geometry, budget boundaries and notice keys, transfer
destinations, import direction, invoice CSV, snapshots, goals, debts, the vault
and the invoice PDF. `FUZZ_SCALE=n` multiplies every seed count; 40× (~20k cases)
ran clean. Suite: **1738 pass, 0 fail**.

OTA `01a27a1f-ee1a-746e-a190-613e7fc36ae8` (runtime 0.2.2).

## Session 2026-12-06 (fifth) — the glyph on the rail, chips at one weight

- **A transaction carries its category's glyph on the rail** (`ui/SpendBars.tsx`,
  `RailPayment.icon`). The dot becomes a 20px disc ringed in the row's own out/in
  colour; the line is untouched — the column widens 12 → 24 and the line stays
  centred, so the timeline still runs head to last row. Passed by the account
  screen, a currency's screen and both Insight transaction lists. The spending
  rail's rows keep the plain dot: its group head is already that category.
- **Chips: option B, at 31px.** `RangeChips` and the icon-picker tabs are now one
  weight (`Satoshi_400Regular`) in both states, the chosen one said by its fill
  and ink; they paint 31px, a little under the class's 36. The 26px debt pill and
  the 21px badges were left alone, as asked. `tests/tapTargets.test.mjs` pins the
  new figure.
- **Wording:** the two biometric prompts in `app.json` said "your ledger"; they
  say "your money" now. The rule in AGENTS covers the second word too, and names
  everything the owner reads — app strings, AGENTS, this file, commit text,
  replies — and both words are out of that prose.
- OTA `01a27a31-3a4f-78cc-a2e1-0f5409ed9341`.

## Session 2026-12-06 (sixth) — PostHog SDK, on by default, and a new APK

- **The hand-rolled transport is gone; the SDK is in.** `posthog-react-native`
  5.2.4 on a phone, `posthog-js` in the browser, behind the usual seam
  (`src/ui/analytics.ts` / `.native.ts`). `src/logic/analytics.ts` is the policy:
  a **closed allow-list** of events and properties, plus `sanitise()`, so a screen
  cannot send a figure even by mistake. Counts are bucketed (`0`, `1`, `2–9`,
  `10–99`, `100+`), identifiers are the only strings allowed through.
- **Analytics is on by default and the switch is an opt-out.** Settings › Privacy
  carries `Anonymous usage` — "Sends which screens and features you use. Never
  your amounts, names or notes." Off calls the SDK's own `opt_out_capturing()`
  (web) / `optOut()` (device), which also stops error autocapture.
- **Errors are captured too.** `ErrorBoundary` reports through `captureException`,
  and the SDK's `errorTracking.autocapture` picks up uncaught errors and
  unhandled rejections. Recording, autocapture and pageviews are **off**.
- **Privacy and Terms are rewritten** (`screens/PrivacyScreen.tsx`): what is sent,
  what is never sent, who processes it (PostHog, EU host), how to turn it off,
  how long it is kept, and that it is not sold or used for ads.
- **Verified in the browser with a dummy key:** consent on → one capture carrying
  `app_opened` and `screen_viewed` with no money in it; consent off → **zero
  requests** (the flags call is disabled too). 1746 tests, both `tsc` passes.
- **This needs an APK — do not OTA it.** `posthog-react-native` is native code,
  so an update published onto the 0.2.2 APK would crash on launch. `version` is
  now **0.3.0** (app.json and package.json in step) and no OTA has been sent.
- **The project key is in** (`extra.posthogKey`, EU host). Verified against the
  live project: `POST eu.i.posthog.com/e/` answers **200**. A public client key,
  so it is committed — an EAS build reads the repo.
- **The SDK's four optional peers are not installed, on purpose.** `posthog-react-native`
  suggests `expo-file-system`, `expo-application`, `expo-device` and
  `expo-localization`; each is a native module and so more APK. Storage already
  resolves through `@react-native-async-storage/async-storage`, and `$app_version`
  / `$app_build` come from `customAppProperties` — which is exactly what
  `Application Installed` needs, so installs are still reported.
- **Still Jeremy's:** build the APK (`eas build --profile preview`).
- **Parked (owner's call): APK size.** The preview profile builds a universal
  APK with R8 and resource shrinking off; nothing in the dependency list is dead
  weight, so the wins are build settings only — `expo-build-properties` with
  `buildArchs: ["arm64-v8a"]` (preview only, never production), ProGuard,
  resource shrinking, PNG crunch, and a crunched 408 KB `assets/icon.png`.
  AAB for the store splits per device by itself. Not applied.
- **APK 0.3.0 (build 14) is built** — `77288d74-024b-41d3-9cc6-b14300fcdaf1`,
  **86.6 MB** (universal: four ABIs, R8 off — the parked size work would cut it to
  roughly a third). Install:
  `https://expo.dev/artifacts/eas/qZdRSQKN8snfsluDXZqvS5VOj1KPvUMGhkb9szrKazI.apk`.
  It carries the PostHog SDK and the key, so `Application Installed` appears on
  its first launch. Every OTA from now on must target runtime **0.3.0**.
- **EU project confirmed by the owner**: `$exception` and `app_opened` visible on
  `eu.posthog.com`. The US org holds nothing but two test errors and can be
  deleted (Settings → Organization → Delete organization). The EU host is what the
  privacy page promises, so no wording change is owed.
- **Verified on the phone, by the owner**: `Application Installed` (once, and
  `person_mode: propertyless` — no profile is built), `app_opened` and
  `screen_viewed` from `posthog-react-native`; **switch off → silence, switch on
  → events again**, so `optOut()`/`optIn()` both work. Analytics is closed.
