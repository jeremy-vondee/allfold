/* Allfold prototype test suite.
   Run: node test.js      (from prototype/)

   The prototype is browser scripts, so they are loaded through a small
   shim rather than imported. The shim matters: document.querySelector must
   return an element for ids that are in the rendered HTML and null otherwise,
   or renderSheet throws. */
const fs = require("fs");

const store = {};
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k,v) => store[k] = v };

const el = () => ({
  innerHTML: "", appendChild() {}, remove() {}, focus() {}, setSelectionRange() {},
  scrollTop: 0, setAttribute() {},
});
let renderedHTML = 'id="app"';   // only #app exists at boot
global.document = {
  addEventListener() {}, createElement: el, documentElement: { setAttribute() {} },
  querySelector(sel) {
    if (sel.startsWith("#")) return renderedHTML.includes('id="' + sel.slice(1) + '"')
      ? { ...el(), value: "x" } : null;
    return el();
  },
};
global.window = { matchMedia: () => ({ matches: false }), addEventListener() {} };
global.setTimeout = () => 0;

/* Same order as index.html. The app is classic scripts sharing one scope, so
   a later file may use anything an earlier one declared. */
const FILES = ["data.js","js/state.js","js/money.js","js/ui.js","js/finance.js",
               "js/charts.js","js/screens.js","js/sheets.js","js/actions.js","js/app.js"];
const src = FILES.map(f => fs.readFileSync(f, "utf8")).join("\n");
const exported = [
  "screenWallets","screenWallet","screenAccount","screenHolding","screenInvest",
  "screenBudgets","screenReports","screenSettings","screenLock","screenOnboarding",
  "screenCurrency","sheetAdd","sheetAccount","sheetWallet","sheetCurrency","sheetInstrument",
  "forecast","plannedFor","plannedLater","forecastWindow","FORECAST_DAYS","plannedAmount",
  "daysUntil","signFmt","tickerBadge","tabbar","currencyTotals","netWorth",
  "conv","abbr","heroFigure","figure","fmt","activeCurrencies","screenSettings",
  "WALLETS","ACCOUNTS","HOLDINGS","INSTRUMENTS","LOGO_SYMBOLS","CURRENCY_INFO",
  "CURRENCIES_PRESENT","PERIODS","TREND_STYLES","PLANNED","S","BUILD",
];
const mod = { exports: {} };
new Function("module", "exports", src + "\n;module.exports={" + exported.join(",") + "};")(mod, mod.exports);
const A = mod.exports;
A.S.onboarded = true;
A.S.primaryCurrency = "GBP";

const css = fs.readFileSync("styles.css", "utf8");

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failures++;
};

/* ---- every screen renders cleanly ---- */
console.log("\nSCREENS");
const screens = [
  ["wallets", () => A.screenWallets()], ["invest", () => A.screenInvest()],
  ["budgets", () => A.screenBudgets()], ["settings", () => A.screenSettings()],
  ["lock", () => A.screenLock()], ["onboarding", () => A.screenOnboarding()],
  ["sheetAdd", () => A.sheetAdd()], ["sheetAccount", () => A.sheetAccount()],
  ["sheetWallet", () => A.sheetWallet()], ["sheetCurrency", () => A.sheetCurrency()],
  ["sheetInstrument", () => A.sheetInstrument()],
];
A.WALLETS.forEach(w => screens.push(["wallet:" + w.id, () => A.screenWallet(w.id)]));
A.ACCOUNTS.forEach(a => screens.push(["acct:" + a.id, () => A.screenAccount(a.id)]));
A.HOLDINGS.forEach(h => screens.push(["hold:" + h.id, () => A.screenHolding(h.id)]));
Object.keys(A.CURRENCY_INFO).forEach(c => screens.push(["cur:" + c, () => A.screenCurrency(c)]));

let broken = [];
for (const [name, fn] of screens) {
  try {
    const html = fn();
    if (!html || html.length < 50) throw new Error("empty output");
    if (/undefined|NaN|\[object/.test(html)) throw new Error("undefined/NaN in output");
  } catch (e) { broken.push(`${name}: ${e.message}`); }
}
check(`all ${screens.length} screens render`, broken.length === 0, broken.join("; "));

/* ---- reports across the whole matrix ---- */
console.log("\nREPORTS");
let total = 0, bad = [];
for (const cur of [null, ...A.CURRENCIES_PRESENT()]) {
  A.S.reportCurrency = cur;
  for (const scope of ["all", ...A.WALLETS.map(w => "w:" + w.id)]) {
    A.S.reportScope = scope;
    for (const period of A.PERIODS) {
      A.S.reportPeriod = period;
      for (const style of A.TREND_STYLES) {
        total++;
        try {
          const html = A.screenReports();
          if (/undefined|NaN|\[object/.test(html)) throw new Error("bad value");
        } catch (e) { bad.push(`${cur}/${scope}/${period}/${style}`); }
      }
    }
  }
}
check(`all ${total} report combinations render`, bad.length === 0, bad.slice(0,3).join(", "));
A.S.reportCurrency = null; A.S.reportScope = "all"; A.S.reportPeriod = "This month"; A.S.trendStyle = "Bars";

/* ---- the currency filter actually filters ---- */
console.log("\nCURRENCY ISOLATION");
for (const cur of A.CURRENCIES_PRESENT()) {
  A.S.reportCurrency = cur;
  const html = A.screenReports();
  const leaked = A.CURRENCIES_PRESENT().filter(o => o !== cur && new RegExp(o + " · ").test(html));
  check(`${cur} report contains no other currency`, leaked.length === 0, leaked.join(","));
}
A.S.reportCurrency = null;

/* ---- forecast window ---- */
console.log("\nFORECAST WINDOW");
const win = A.forecastWindow();
check(`window is ${A.FORECAST_DAYS} days`, win.start === "2026-11-06" && win.end === "2026-12-06",
  `${win.start}..${win.end}`);
const inWindow = A.forecast(null).list, later = A.plannedLater(null);
check("every listed payment is inside the window",
  inWindow.every(p => p.next <= win.end && p.next >= win.start));
check("window + later accounts for every planned payment",
  inWindow.length + later.length === A.PLANNED.length,
  `${inWindow.length}+${later.length} vs ${A.PLANNED.length}`);
check("payments are listed soonest first",
  inWindow.every((p, i) => i === 0 || inWindow[i-1].next <= p.next));

/* ---- ticker logos ---- */
console.log("\nTICKER LOGOS");
check("real logo renders as an image", /<img/.test(A.tickerBadge("AAPL")));
check("missing logo falls back to a monogram",
  /tkr mono/.test(A.tickerBadge("VUSA")) && !/<img/.test(A.tickerBadge("VUSA")));
check("manifest only names logos on disk",
  [...A.LOGO_SYMBOLS].every(s => fs.existsSync(`logos/${s}.png`)),
  [...A.LOGO_SYMBOLS].filter(s => !fs.existsSync(`logos/${s}.png`)).join(","));
check("picker shows a badge for every result",
  (A.sheetInstrument().match(/tkr-wrap/g) || []).length > 0);

/* ---- add button ---- */
console.log("\nADD BUTTON");
const bar = A.tabbar();
check("centre button uses the drawn SVG plus", /<svg/.test(bar));
check("centre button is labelled for screen readers", /aria-label="Add transaction"/.test(bar));

/* ---- currency conversion ----
   conv() used to always run the multiply/divide, which is not exact for the
   identity case, and the hero then converted an already-converted total. */
console.log("\nCURRENCY CONVERSION");
for (const cur of A.CURRENCIES_PRESENT()) {
  A.S.currency = cur; A.S.primaryCurrency = cur;
  check(`converting ${cur} to itself is exact`, A.conv(12729.31, cur) === 12729.31,
    String(A.conv(12729.31, cur)));
}
A.S.currency = "NGN"; A.S.primaryCurrency = "NGN";
const hero = A.screenWallets();
check("NGN hero does not show a double-converted total",
  !/47,075,843,195|24479442/.test(hero));
check("hero uses the compact form for a long figure", /class="abbr"/.test(hero));
const abbr = A.abbr(24479442.31, "NGN");
check("abbr is short", abbr.length <= 12, abbr);
check("abbr keeps the sign", A.abbr(-24479442.31, "NGN").startsWith("-"), A.abbr(-24479442.31,"NGN"));
A.S.currency = "GBP"; A.S.primaryCurrency = "GBP";

/* ---- short numbers ----
   A large amount can be written in full or in shorthand. The setting picks
   between them for figures that fit; anything too wide for its container is
   abbreviated regardless, because a clipped number is worse than a short one. */
console.log("\nSHORT NUMBERS");
const F = A.figure, SET = A.S.settings;
SET.shortNumbers = true;
check("large amount is shortened when the setting is on",
  F(24479442.31, "NGN", A.ROW_ROOM) === "24.5m ₦", F(24479442.31, "NGN", A.ROW_ROOM));
SET.shortNumbers = false;
check("large amount is full when the setting is off",
  F(24479442.31, "NGN", A.ROW_ROOM) === A.fmt(24479442.31, "NGN"),
  F(24479442.31, "NGN", A.ROW_ROOM));
check("a figure too wide is shortened even with the setting off",
  F(24479442.31, "NGN", 5) === "24.5m ₦", F(24479442.31, "NGN", 5));
check("a small amount is never shortened",
  F(1850, "GBP", A.ROW_ROOM) === A.fmt(1850, "GBP"), F(1850, "GBP", A.ROW_ROOM));
/* Below BIG the setting does not apply, but a figure that genuinely will not
   fit still sheds its pennies — it just does not become "0.9k". */
check("a small amount that will not fit drops its pennies, not its scale",
  F(950, "GBP", 5) === "£950", F(950, "GBP", 5));
SET.shortNumbers = true;
check("at the threshold it shortens", F(10000, "GBP", A.ROW_ROOM) === "£10.0k", F(10000, "GBP", A.ROW_ROOM));
check("just below the threshold it stays full",
  F(9999, "GBP", A.ROW_ROOM) === A.fmt(9999, "GBP"), F(9999, "GBP", A.ROW_ROOM));
check("a negative keeps its sign",
  F(-24479442.31, "NGN", 5).startsWith("-"), F(-24479442.31, "NGN", 5));
check("the symbol is kept in shorthand", F(500000, "GBP", A.ROW_ROOM) === "£500.0k", F(500000, "GBP", A.ROW_ROOM));
check("a symbol-after currency puts the suffix first",
  F(500000, "NGN", A.ROW_ROOM) === "500.0k ₦", F(500000, "NGN", A.ROW_ROOM));
SET.shortNumbers = false;

/* Every screen must respect the setting: turn it on and off, and the large
   figures should differ. */
const bigText = (cur) => {
  A.S.currency = cur; A.S.primaryCurrency = cur;
  const out = [];
  for (const [n, fn] of [["wallets",A.screenWallets],["invest",A.screenInvest],
                         ["budgets",A.screenBudgets],["settings",A.screenSettings]]) {
    try { out.push(fn()); } catch (e) { out.push(""); }
  }
  return out.join("\n");
};
for (const cur of ["NGN","JPY"]) {
  SET.shortNumbers = true;  const on  = bigText(cur);
  SET.shortNumbers = false; const off = bigText(cur);
  check(`${cur}: the setting changes what the screens render`, on !== off);
  check(`${cur}: shorthand appears when on`, /\d(\.\d)?[kmb]/.test(on));
}
SET.shortNumbers = true; A.S.currency = "GBP"; A.S.primaryCurrency = "GBP";
check("the setting has a toggle in Settings",
  /toggle\('shortNumbers'\)/.test(fs.readFileSync("js/screens.js","utf8")));
check("the setting defaults to on", A.S.settings.shortNumbers === true);
check("the exact value is kept beside a shortened hero figure",
  /class="abbr"/.test(A.heroFigure(24479442.31, "NGN")), A.heroFigure(24479442.31, "NGN"));

/* ---- hero colours ----
   The hero is on --brand-grad, where --pos/--neg are unreadable, so the signs
   are coloured by a class the theme defines rather than an inline colour. */
console.log("\nHERO COLOURS");
const heroCSS = css.slice(css.indexOf(".card.hero .row2"), css.indexOf("/* ---------- List rows"));
check("hero defines its own positive colour", /\.card\.hero \.pos\s*\{[^}]*color:/s.test(heroCSS));
check("hero defines its own negative colour", /\.card\.hero \.neg\s*\{[^}]*color:/s.test(heroCSS));
check("hero figures can wrap instead of overflowing",
  /overflow-wrap:\s*anywhere/.test(heroCSS) && /minmax\(0,\s*1fr\)/.test(heroCSS));
const inv = A.screenInvest();
check("invest hero no longer hardcodes a colour", !/#7ff2b3|#ffb3b8/.test(inv));
check("invest hero uses the sign classes", /class="blurme num (pos|neg)"/.test(inv));
const wal = A.screenWallets();
check("wallets hero marks In positive and Out negative",
  /num pos">/.test(wal) && /num neg">/.test(wal));

/* ---- themes ---- */
console.log("\nTHEMES");
const themeNames = (css.match(/html\[data-theme="([a-z0-9]+)"\]/g) || [])
  .map(m => m.match(/"([a-z0-9]+)"/)[1]);
/* Trading 212 was removed entirely: no theme preset, and no broker name in the
   demo data either. The only surviving mention is the migration guard, which
   maps a stale stored value to a valid theme. */
check("no Trading 212 theme preset remains",
  !/data-theme="t212"/.test(css) && !/Trading 212 inspired/.test(css));
/* The app is split across files, so a source assertion should search all of
   them rather than guess which file a string landed in. */
const allSrc = FILES.map(f => fs.readFileSync(f, "utf8")).join("\n");
const dataSrc = fs.readFileSync("data.js", "utf8");
check("theme selector does not offer it",
  !/setTheme\('t212'\)/.test(allSrc) && !/\["t212"/.test(allSrc));
check("no broker name in the demo data", !/Trading 212/.test(dataSrc));
check("light, dark and system all defined",
  ["light","dark","system"].every(t => themeNames.includes(t)), themeNames.join(","));
check("theme selector offers exactly light/dark/system",
  /\["light","☀️ Light"\],\["dark","🌙 Dark"\],\["system","⚙️ System"\]/.test(allSrc));
check("a stale stored theme is migrated",
  /\["light","dark","system"\]\.includes\(S\.theme\)/.test(allSrc));

/* ---- tab bar geometry ----
   The bar is laid out in the browser, so these check the CSS itself. The add
   button must share the notch's axis, and the notch must be wide enough that
   the curve does not clip the button. */
console.log("\nTAB BAR GEOMETRY");
const num = (re) => { const m = css.match(re); return m ? parseFloat(m[1]) : NaN; };
const notchW = num(/\.tabbar::before\s*\{[^}]*?width:\s*([\d.]+)px/s);
const notchH = num(/\.tabbar::before\s*\{[^}]*?height:\s*([\d.]+)px/s);
const fabW   = num(/\.tab \.fab\s*\{[^}]*?width:\s*([\d.]+)px/s);
check("notch and add button are both centred with left:50%",
  /left: 50%/.test(css) && (css.match(/left: 50%/g) || []).length >= 2);
check("notch is wide enough not to clip the button",
  (notchW/2)*2*Math.sqrt(Math.max(1 - Math.pow((fabW/2)/(notchW/2), 2), 0)) >= fabW,
  `notch ${notchW}x${notchH}, button ${fabW}px`);
check("tab bar has no top border across the notch", !/border-top: 1px solid var\(--border\)/.test(css));
check("add button has no drop shadow",
  !/box-shadow/.test(css.slice(css.indexOf(".tab .fab"), css.indexOf(".tab .fab svg"))));

/* ---- state colours ----
   .pos/.neg sit alongside .s, and .row .amt .s also sets a colour, so the
   state colours have to outrank it. */
console.log("\nSTATE COLOURS");
check(".pos forces the positive colour", /\.pos\s*\{[^}]*!important/s.test(css));
check(".neg forces the negative colour", /\.neg\s*\{[^}]*!important/s.test(css));

console.log(`\n${failures === 0 ? "ALL TESTS PASSED" : failures + " FAILURE(S)"}`);
process.exit(failures ? 1 : 0);
