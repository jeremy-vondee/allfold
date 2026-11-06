/* ==================================================================
   Allfold — actions
   ==================================================================

   Every way the user changes state: navigation, toggles, the cash-flow
   forecast helpers, and the lock screen.
*/

/* ---------------- actions ---------------- */
function setTab(t) { S.tab = t; S.route = null; render(); }
/* ---- Cash-flow forecast ----------------------------------------------
   Only the next 30 days count. The old version summed every planned
   payment regardless of date, so "next 30 days" was really "all time". */

const FORECAST_DAYS = 30;

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const forecastWindow = () => ({
  start: ymd(TODAY),
  end:   ymd(addDays(TODAY, FORECAST_DAYS)),
});

/* How many days until a planned payment is next due. */
const daysUntil = p => Math.round((parseYmd(p.next) - TODAY) / 86400000);

/* Planned payments falling inside the window, soonest first.
   When `cur` is null the amounts are converted so they can be totalled. */
function plannedFor(cur) {
  const { end } = forecastWindow();
  return PLANNED
    .filter(p => p.next <= end)
    .filter(p => !cur || p.currency === cur)
    .sort((a,b) => a.next.localeCompare(b.next));
}

const plannedAmount = (p, cur) => cur ? p.amount : conv(p.amount, p.currency);

/* Planned payments that fall after the window, so the card can say how many. */
function plannedLater(cur) {
  const { end } = forecastWindow();
  return PLANNED.filter(p => p.next > end).filter(p => !cur || p.currency === cur);
}

/* Forecast in a single currency. Nothing is ever added across currencies. */
function forecast(cur) {
  const list = plannedFor(cur);
  const upcoming = list.reduce((s,p) => s + plannedAmount(p, cur), 0);
  const base = cur ? currencyTotals(cur).balance : netWorth();
  return { list, upcoming, projected: base + upcoming, unused: list.filter(p => p.unused) };
}

function setReportCurrency(c) { S.reportCurrency = c; render(); }
function setPeriod(p) { S.reportPeriod = p; render(); }
function setScope(s) { S.reportScope = s; render(); }
function setCompare(c) { S.reportCompare = c; render(); }
function setTrend(t) { S.trendStyle = t; render(); }
function openWallet(id) { S.route = { name:"wallet", id }; render(); }
function openAccount(id) { S.route = { name:"account", id }; render(); }
function openHolding(id) { S.route = { name:"holding", id }; render(); }
function setWalletCurrency(c) { S.walletCurrency = c; render(); }
/* Jump from a currency ledger into a wallet, already filtered to that currency */
function openWalletCurrency(walletId, cur) { S.walletCurrency = cur; S.route = { name:"wallet", id:walletId }; render(); }
function openCurrency(cur) { S.route = { name:"currency", id:cur }; render(); }

function setPrimary(cur) {
  S.primaryCurrency = cur;
  S.currency = cur;
  S.onboarded = true;
  if (!S.activeCurrencies.includes(cur)) S.activeCurrencies.unshift(cur);
  localStorage.setItem("af-primary", cur);
  localStorage.setItem("af-cur", cur);
  localStorage.setItem("af-onboarded", "1");
  render();
}
function goBack() { S.route = null; render(); }
/* Add-transaction form. Changing the currency re-scopes the wallet and account
   lists, because an account only ever holds one currency. */
function setTx(field, value) {
  if (field === "type") S.txType = value;
  if (field === "currency") { S.txCurrency = value; S.txWallet = null; S.txAccount = null; }
  if (field === "wallet") { S.txWallet = value; S.txAccount = null; }
  if (field === "account") S.txAccount = value;
  renderSheet(false);
}

/* Search box handler. Onboarding lives on the main screen, sheets live in the
   sheet host, so pick the right render target. */
function setQuery(v) {
  S.q = v;
  if (S.onboarded && !S.sheet) render();
  else renderSheet(true);
}

function openSheet(k) { S.sheet = k; S.q = ""; S.chip = "All"; render(); }
function closeSheet() { S.sheet = null; render(); }
function pick(sym) { closeSheet(); toast(`Picked ${sym} — manual entry in Phase 4`); }
function toggleHide() { S.hidden = !S.hidden; render(); }
function toggle(k) { S.settings[k] = !S.settings[k]; render(); }
function setTheme(t) { S.theme = t; localStorage.setItem("af-theme", t); applyTheme(); render(); }
function setCurrency(c) { S.currency = c; localStorage.setItem("af-cur", c); render(); }
function lockNow() { S.locked = true; S.pin = ""; render(); }
function unlock() { S.locked = false; render(); }
function pinKey(d) {
  if (d === "del") S.pin = S.pin.slice(0, -1);
  else if (d === "bio") { unlock(); return; }
  else if (S.pin.length < 4) S.pin += d;
  if (S.pin.length === 4) setTimeout(() => { S.pin = ""; unlock(); }, 220);
  render();
}
function applyTheme() { document.documentElement.setAttribute("data-theme", S.theme); }

/* ---------------- lock screen ---------------- */
function screenLock() {
  return `<div class="lock">
    <div class="logo">👛</div>
    <h2>Allfold</h2>
    <div class="tiny muted">${S.lockMethod === "biometric" ? "Unlock to view your wallets" : "Enter your PIN"}</div>
    <div class="pin">${[0,1,2,3].map(i => `<i class="${i < S.pin.length ? "f":""}"></i>`).join("")}</div>
    <div class="keypad">
      ${["1","2","3","4","5","6","7","8","9"].map(n=>`<button onclick="pinKey('${n}')">${n}</button>`).join("")}
      <button onclick="pinKey('bio')" title="Biometric">☺</button>
      <button onclick="pinKey('0')">0</button>
      <button onclick="pinKey('del')">⌫</button>
    </div>
    <div class="tiny muted" style="margin-top:10px">Tap ☺ to simulate Face ID</div>
    <div class="tiny muted">Phase 1 adds Argon2id + AES-GCM encryption</div>
  </div>`;
}

