/* Allfold — Phase 0 clickable prototype
   Screens: Wallets → Wallet detail → Account detail | Investments → Instrument detail
            Budgets | Reports | Settings | Lock | Add-transaction sheet */

/* ---------------- state ---------------- */
const BUILD = "build 28";   // bump alongside the ?v= query in index.html

const S = {
  tab: "wallets",              // wallets | invest | budgets | reports | settings
  theme: localStorage.getItem("af-theme") || "light",
  currency: localStorage.getItem("af-cur") || "GBP",
  primaryCurrency: localStorage.getItem("af-primary"),   // null = first run
  onboarded: localStorage.getItem("af-onboarded") === "1",
  hidden: false,               // flip-to-hide / privacy
  locked: false,
  lockMethod: "biometric",     // biometric | pin
  pin: "",
  route: null,                 // {name, id}
  sheet: null,                 // 'add' | 'account' | 'instrument' | null
  q: "",
  chip: "All",
  toast: null,
  reportPeriod: "This month",
  reportCompare: "Previous period",
  reportScope: "all",
  reportCurrency: null,        // null = every currency; otherwise one ledger only          // "all" | "w:<walletId>" | "a:<accountId>"
  trendStyle: "Bars",
  activeCurrencies: ["GBP","USD","EUR","NGN","JPY"],   // currencies the user has added
  // add-transaction form
  walletCurrency: null,        // currency selected inside a wallet detail
  txType: "Expense",
  txCurrency: "GBP",
  txWallet: null,
  txAccount: null,
  settings: {
    autoLock: "1 min",
    flipHide: true,
    biometric: true,
    wipe: false,
    motionAllowed: false,
    shortNumbers: true        // write large amounts as 24.5m rather than in full
  }
};

const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
/* Convert an amount between currencies. The identity case short-circuits: the
   multiply/divide round trip is not exact (1 / 0.74 * 0.74 != 1), so converting a
   value to the currency it is already in would shift the last digits. */
const conv = (v, cur) => cur === S.currency ? v : v * (FX[cur] ?? 1) / (FX[S.currency] ?? 1);

/* Like fmt, but always shows the sign — a forecast needs "+£300" or "-£300",
   not an unmarked number. */
const signFmt = (v, cur="GBP") => (v > 0 ? "+" : "") + figure(v, cur, ROW_ROOM);
/* Ticker badge: the real logo when we have one, otherwise a monogram.
   Index ETFs and most crypto have no logo at the provider, so the monogram is
   the common case, not an error state. */
const logoSrc = sym => `logos/${encodeURIComponent(sym)}.png`;
const hasLogo  = sym => LOGO_SYMBOLS.has(sym);

const tickerBadge = (sym, size=40) => {
  if (hasLogo(sym)) {
    return `<img class="tkr" src="${logoSrc(sym)}" alt="" width="${size}" height="${size}"
      style="width:${size}px;height:${size}px" loading="lazy"
      onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'tkr mono',textContent:'${esc(sym).slice(0,4)}'}))">`;
  }
  return `<span class="tkr mono">${esc(sym).slice(0,4)}</span>`;
};

/* The three (or two) figures under a hero total. A hero sits on --brand-grad, so
   the sign colour is set here as a class rather than inline, letting the theme
   decide it. */
const heroRow = (cells, cols = cells.length) => `
      <div class="row2" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">
        ${cells.map(([label, value, cls]) => `<div>
          <div class="label" style="color:rgba(255,255,255,.75)">${label}</div>
          <b class="blurme num ${cls || ""}">${value}</b></div>`).join("")}
      </div>`;

/* Above this, a figure counts as "large" and the shorthand setting applies.
   Below it, everyday amounts stay exact — £1,850 is not "1.9k". */
const BIG = 10000;

/* How wide a figure can get before it overflows its container. Measured in
   characters, which is close enough with tabular figures. */
const HERO_ROOM = 12;
const ROW_ROOM = 15;

/* How an amount is written: exact, or shorthand such as 24.5m.
   `room` is the width that container can show before the figure overflows.
   A figure wider than that is abbreviated whatever the setting says — a
   clipped number is worse than a short one. The setting only governs
   figures that are merely large but would still fit. */
const figure = (v, cur="GBP", room=Infinity) => {
  const full = fmt(v, cur), short = abbr(v, cur);
  if (short.length >= full.length) return full;      // no room to be gained
  if (full.length > room) return short;              // would overflow: always shorten
  return (S.settings.shortNumbers && Math.abs(v) >= BIG) ? short : full;
};

/* A hero figure, with the exact value kept alongside it so the shorthand never
   hides the real number. */
const heroFigure = (v, cur) => {
  const shown = figure(v, cur, HERO_ROOM), full = fmt(v, cur);
  return shown === full ? full : `${shown}<span class="abbr"> (${full})</span>`;
};

/* Compact form for a figure with no room to breathe: 24.5m, 2.60m, 45.1k.
   Used by the hero cards, where a full NGN balance runs to 13 digits. */
const abbr = (v, cur="GBP") => {
  const s = (SYMBOL[cur] ?? (cur + " ")).trim();
  const a = Math.abs(v), sign = v < 0 ? "-" : "";
  const [n, suf] = a >= 1e9 ? [(a/1e9).toFixed(1), "b"]
                 : a >= 1e6 ? [(a/1e6).toFixed(1), "m"]
                 : a >= 1e3 ? [(a/1e3).toFixed(1), "k"]
                 : [a.toFixed(0), ""];
  return SYMBOL_AFTER[cur] ? `${sign}${n}${suf} ${s}` : `${sign}${s}${n}${suf}`;
};

/* Sizing class so long amounts (₦1,850,000) shrink instead of overflowing the row */
const amtCls = (v, cur="GBP") => {
  const len = fmt(v, cur).length;
  return len > 16 ? "amt xlong" : len > 12 ? "amt long" : "amt";
};

function toast(msg) {
  S.toast = msg;
  render();
  setTimeout(() => { S.toast = null; render(); }, 1600);
}

/* ---------------- derived data ---------------- */
const acct = id => ACCOUNTS.find(a => a.id === id);
const cat = id => CATEGORIES.find(c => c.id === id) || { name:"Uncategorised", emoji:"❔", color:"#98a2b3" };
const walletTotal = w =>
  ACCOUNTS.filter(a => a.walletId === w.id).reduce((s, a) => s + conv(a.balance, a.currency), 0);

const holdingsOf = acctId => HOLDINGS.filter(h => h.accountId === acctId);
const hv = h => h.qty * h.price;
const hc = h => h.qty * h.avg;

const ALL_HOLDINGS = () => HOLDINGS;
const portfolioValue = () => ALL_HOLDINGS().reduce((s, h) => s + conv(hv(h), h.currency), 0);
const portfolioCost = () => ALL_HOLDINGS().reduce((s, h) => s + conv(hc(h), h.currency), 0);

const netWorth = () =>
  ACCOUNTS.filter(a => !a.walletId.startsWith("w_invest")).reduce((s, a) => s + conv(a.balance, a.currency), 0)
  + portfolioValue();

const spendByCat = () => {
  const m = {};
  TRANSACTIONS.filter(t => t.amount < 0).forEach(t => {
    m[t.cat] = (m[t.cat] || 0) + Math.abs(t.amount);
  });
  return m;
};

/* Spending this month, kept per currency. Never summed across currencies. */
function monthSpendByCurrency() {
  return totalsByCurrency(periodRange("This month"))
    .filter(c => c.expense > 0)
    .sort((a,b) => b.expense - a.expense);
}

/* ---------------- periods & comparison ---------------- */

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const TODAY = new Date(2026, 10, 6);            // fixed "today" so the demo is stable

const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const parseYmd = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };

/* Returns {start, end, label, prev:{start,end,label}} for a named period.
   `prev` is the SAME period one step earlier — same span, so comparisons are like-for-like. */
function periodRange(name) {
  const y = TODAY.getFullYear(), m = TODAY.getMonth();
  const mk = (s, e, label) => ({ start:ymd(s), end:ymd(e), label });
  const monthOf = (yy, mm) => {
    const s = new Date(yy, mm, 1), e = new Date(yy, mm + 1, 0);
    return mk(s, e, `${MONTHS[mm]} ${yy}`);
  };
  switch (name) {
    case "This month":
      return { ...monthOf(y, m), prev: monthOf(y, m - 1) };
    case "Last month":
      return { ...monthOf(y, m - 1), prev: monthOf(y, m - 2) };
    case "Last 3 months":
      return { ...mk(new Date(y, m - 2, 1), new Date(y, m + 1, 0), "Last 3 months"),
                    prev: mk(new Date(y, m - 5, 1), new Date(y, m - 2, 0), "Prev 3 months") };
    case "Last 6 months":
      return { ...mk(new Date(y, m - 5, 1), new Date(y, m + 1, 0), "Last 6 months"),
                    prev: mk(new Date(y, m - 11, 1), new Date(y, m - 5, 0), "Prev 6 months") };
    case "Last 12 months":
      return { ...mk(new Date(y, m - 11, 1), new Date(y, m + 1, 0), "Last 12 months"),
                    prev: mk(new Date(y - 1, m - 11, 1), new Date(y - 1, m + 1, 0), "Prev 12 months") };
    case "This year":
      return { ...mk(new Date(y, 0, 1), new Date(y, 11, 31), `${y}`),
                    prev: mk(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), `${y - 1}`) };
    case "Last year":
      return { ...mk(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), `${y - 1}`),
                    prev: mk(new Date(y - 2, 0, 1), new Date(y - 2, 11, 31), `${y - 2}`) };
    case "All time":
      return { ...mk(new Date(2000, 0, 1), new Date(y, 11, 31), "All time"),
                    prev: mk(new Date(2000, 0, 1), new Date(2000, 0, 0), "—") };
    default:
      return { ...monthOf(y, m), prev: monthOf(y, m - 1) };
  }
}

const PERIODS = ["This month","Last month","Last 3 months","Last 6 months","Last 12 months","This year","Last year","All time"];
const COMPARE_MODES = ["Previous period","Previous year"];

/* Transactions inside a range. Amounts stay in their own currency — never converted.
   Optionally scoped to a wallet or a single account. */
function txInRange(range, currency, scope) {
  return TRANSACTIONS.filter(t => {
    if (!(t.date >= range.start && t.date <= range.end)) return false;
    if (currency && TX_CURRENCY(t) !== currency) return false;
    if (scope && scope !== "all") {
      const a = acct(t.accountId);
      if (scope.startsWith("w:") && a.walletId !== scope.slice(2)) return false;
      if (scope.startsWith("a:") && a.id !== scope.slice(2)) return false;
    }
    return true;
  });
}

/* Totals grouped BY CURRENCY. Nothing is summed across currencies. */
function totalsByCurrency(range, scope) {
  const m = {};
  txInRange(range, null, scope).forEach(t => {
    const cur = TX_CURRENCY(t);
    m[cur] = m[cur] || { currency:cur, income:0, expense:0, net:0, count:0 };
    if (t.amount >= 0) m[cur].income += t.amount;
    else m[cur].expense += Math.abs(t.amount);
    m[cur].net += t.amount;
    m[cur].count++;
  });
  return Object.values(m).sort((a,b) => b.count - a.count);
}

const CURRENCIES_PRESENT = () => [...new Set(TRANSACTIONS.map(TX_CURRENCY))]
  .sort((a,b) => a === "GBP" ? -1 : b === "GBP" ? 1 : a.localeCompare(b));

/* Monthly income & expense per currency, for the trend chart */
function monthlyTrend(currency, months, scope) {
  const out = [];
  for (let back = months - 1; back >= 0; back--) {
    const d = new Date(TODAY.getFullYear(), TODAY.getMonth() - back, 1);
    const r = { start: ymd(d), end: ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
    const tx = txInRange(r, currency, scope);
    out.push({
      key: MONTHS[d.getMonth()],
      year: d.getFullYear(),
      income: tx.filter(t => t.amount >= 0).reduce((s,t) => s + t.amount, 0),
      expense: tx.filter(t => t.amount < 0).reduce((s,t) => s + Math.abs(t.amount), 0)
    });
  }
  return out;
}

const pctChange = (now, before) => {
  if (!before) return now ? 100 : 0;
  return ((now - before) / before) * 100;
};

/* ---------------- icons ---------------- */
const I = {
  wallets: "👛", invest: "📈", budgets: "🎯", reports: "📊", settings: "⚙️",
  back: "‹", plus: "+", eye: "👁", eyeOff: "🙈", search: "🔍", chev: "›",
  // Drawn rather than typed: a "+" glyph sits above the baseline, so centring it
  // depends on the font's metrics. This is centred in its own 24x24 box.
  plusBig: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
    <path d="M12 4.6v14.8M4.6 12h14.8" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`
};

/* ---------------- shared partials ---------------- */
function statusbar() {
  return `<div class="statusbar"><span>9:41</span><span>􀙇 􀙈 􀛨 100%</span></div>`;
}

function appbar(title, sub, opts = {}) {
  const back = opts.back ? `<button class="iconbtn" onclick="goBack()">${I.back}</button>` : "";
  return `<div class="appbar">
    ${back}
    <div style="flex:1;min-width:0">
      <h1>${esc(title)}</h1>
      ${sub ? `<div class="sub">${esc(sub)}</div>` : ""}
    </div>
    <button class="iconbtn" title="Hide figures" onclick="toggleHide()">${S.hidden ? I.eyeOff : I.eye}</button>
    ${opts.action || ""}
  </div>`;
}

function tabbar() {
  const t = (id, label) => `<button class="tab ${S.tab===id && !S.route ? "on":""}" onclick="setTab('${id}')">
      <span class="ic">${I[id]}</span><span>${label}</span></button>`;
  return `<div class="tabbar">
    ${t("wallets","Wallets")}
    ${t("invest","Invest")}
    <button class="tab tab-add" onclick="openSheet('add')" aria-label="Add transaction">
      <span class="fab">${I.plusBig}</span></button>
    ${t("budgets","Budgets")}
    ${t("reports","Reports")}
    ${t("settings","Settings")}
  </div>`;
}

/* ---------------- currency ledgers ----------------
   Each currency is a completely separate book: its own accounts, its own
   transactions, its own totals. Nothing is ever mixed between currencies. */

const CURRENCY_ACCOUNTS = cur => ACCOUNTS.filter(a => a.currency === cur);

function currencyTotals(cur) {
  const accs = CURRENCY_ACCOUNTS(cur);
  const balance = accs.reduce((s,a) => s + a.balance, 0);
  const month = totalsByCurrency(periodRange("This month"), null)
    .find(c => c.currency === cur) || { income:0, expense:0, net:0, count:0 };
  return { balance, accounts: accs.length, ...month };
}

/* Everything the user has actually added, in the order they were added */
function activeCurrencies() {
  return S.activeCurrencies.filter(c => CURRENCY_INFO[c]);
}

function addCurrency(c) {
  if (!S.activeCurrencies.includes(c)) {
    S.activeCurrencies.push(c);
    toast(`${c} added — it now has its own ledger`);
  }
  render();
}

function removeCurrency(c) {
  S.activeCurrencies = S.activeCurrencies.filter(x => x !== c);
  render();
}

/* ---------------- charts ---------------- */
function donut(parts, centerV, centerK) {
  // parts: [{name, value, color}]
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const R = 60, C = 2 * Math.PI * R;
  let off = 0;
  const arcs = parts.map(p => {
    const len = (p.value / total) * C;
    const a = `<circle cx="75" cy="75" r="${R}" fill="none" stroke="${p.color}" stroke-width="20"
      stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"
      transform="rotate(-90 75 75)" stroke-linecap="butt"></circle>`;
    off += len;
    return a;
  }).join("");
  return `<div class="donut">
    <svg viewBox="0 0 150 150" width="150" height="150">${arcs}</svg>
    <div class="center"><div><div class="v">${centerV}</div><div class="k">${centerK}</div></div></div>
  </div>`;
}

function legend(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return `<div class="legend">${parts.map(p => `<div class="li">
      <span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}</span>
      <span class="pc">${(p.value/total*100).toFixed(0)}%</span>
    </div>`).join("")}</div>`;
}

function sparkline(points, up = true) {
  const w = 320, h = 90, min = Math.min(...points), max = Math.max(...points), r = (max - min) || 1;
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i/(points.length-1))*w},${h - ((p-min)/r)*(h-14) - 7}`).join(" ");
  const c = up ? "var(--pos)" : "var(--neg)";
  const fill = d + ` L${w},${h} L0,${h} Z`;
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <path d="${fill}" fill="${c}" opacity=".12"></path>
    <path d="${d}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path>
  </svg>`;
}

/* ---- trend chart, several styles ---- */
const TREND_STYLES = ["Bars","Grouped bars","Lines","Area","Stacked"];

function trendChart(data, style, currency) {
  const max = Math.max(...data.map(d => Math.max(d.income, d.expense)), 1);
  const W = 320, H = 130, pad = 6;

  if (style === "Bars" || style === "Stacked") {
    return `<div class="bars">
      ${data.map(d => {
        const ih = (d.income / max) * 100, eh = (d.expense / max) * 100;
        return `<div class="bar">
          <div class="b" style="height:${ih}%;background:var(--pos);opacity:.9"></div>
          <div class="b" style="height:${eh}%;background:var(--neg);opacity:.9"></div>
          <div class="k">${d.key}</div></div>`;
      }).join("")}
    </div>
    <div class="legend" style="display:flex;gap:14px;margin-top:8px">
      <div class="li"><span class="dot" style="background:var(--pos)"></span><span class="nm">Income</span></div>
      <div class="li"><span class="dot" style="background:var(--neg)"></span><span class="nm">Expenses</span></div>
    </div>`;
  }

  if (style === "Grouped bars") {
    const gw = (W - pad*2) / data.length;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:140px">
      ${data.map((d, i) => {
        const x = pad + i * gw;
        const ih = (d.income / max) * (H - 22), eh = (d.expense / max) * (H - 22);
        return `<rect x="${x + gw*0.10}" y="${H - 16 - ih}" width="${gw*0.34}" height="${ih}" rx="2" fill="var(--pos)"></rect>
                <rect x="${x + gw*0.52}" y="${H - 16 - eh}" width="${gw*0.34}" height="${eh}" rx="2" fill="var(--neg)"></rect>
                <text x="${x + gw/2}" y="${H - 3}" font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`;
      }).join("")}
    </svg>`;
  }

  const line = (key, colour) => {
    const pts = data.map((d, i) => {
      const x = pad + (i / Math.max(data.length - 1, 1)) * (W - pad*2);
      const y = H - 18 - (d[key] / max) * (H - 28);
      return [x, y];
    });
    const dPath = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const area = dPath + ` L${pts[pts.length-1][0]},${H-18} L${pts[0][0]},${H-18} Z`;
    return { dPath, area, colour, pts };
  };

  const inc = line("income", "var(--pos)"), exp = line("expense", "var(--neg)");

  if (style === "Area") {
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:150px">
      <path d="${inc.area}" fill="var(--pos)" opacity=".18"></path>
      <path d="${inc.dPath}" fill="none" stroke="var(--pos)" stroke-width="2.5"></path>
      <path d="${exp.area}" fill="var(--neg)" opacity=".14"></path>
      <path d="${exp.dPath}" fill="none" stroke="var(--neg)" stroke-width="2.5"></path>
      ${data.map((d, i) => `<text x="${pad + (i/Math.max(data.length-1,1))*(W-pad*2)}" y="${H-3}"
        font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`).join("")}
    </svg>`;
  }

  // Lines (default fallback)
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" style="height:150px">
    <path d="${inc.dPath}" fill="none" stroke="var(--pos)" stroke-width="2.5" stroke-linejoin="round"></path>
    <path d="${exp.dPath}" fill="none" stroke="var(--neg)" stroke-width="2.5" stroke-linejoin="round"></path>
    ${inc.pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--pos)"></circle>`).join("")}
    ${exp.pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--neg)"></circle>`).join("")}
    ${data.map((d, i) => `<text x="${pad + (i/Math.max(data.length-1,1))*(W-pad*2)}" y="${H-3}"
      font-size="9" fill="var(--text-2)" text-anchor="middle">${d.key}</text>`).join("")}
  </svg>`;
}

/* ---- comparison rows: this period vs the same period earlier ---- */
function compareBlock(now, before, label, currency, fmtFn) {
  const rows = [
    { k:"Income",   a:now.income,  b:before.income,  good:"up" },
    { k:"Expenses", a:now.expense, b:before.expense, good:"down" },
    { k:"Net",      a:now.net,     b:before.net,     good:"up" }
  ];
  return rows.map(r => {
    const delta = pctChange(r.a, r.b);
    const improving = r.good === "up" ? delta >= 0 : delta <= 0;
    const cls = Math.abs(delta) < 0.05 ? "muted" : improving ? "pos" : "neg";
    const arrow = delta > 0.05 ? "▲" : delta < -0.05 ? "▼" : "=";
    return `<div class="row">
      <div class="meta"><div class="t">${r.k}</div>
        <div class="s">vs ${esc(label)} · was ${fmtFn(r.b)}</div></div>
      <div class="amt"><span class="blurme">${fmtFn(r.a)}</span>
        <div class="s ${cls}">${arrow} ${Math.abs(delta).toFixed(1)}%</div></div>
    </div>`;
  }).join("");
}

/* ---------------- screens ---------------- */
function screenWallets() {
  const ledgers = activeCurrencies().map(c => ({ cur:c, ...currencyTotals(c) }));
  const primary = S.primaryCurrency;
  const primaryLedger = ledgers.find(l => l.cur === primary);

  const ledgerCards = ledgers.map(l => {
    const info = CURRENCY_INFO[l.cur];
    const isPrimary = l.cur === primary;
    return `<div class="card tappable" onclick="openCurrency('${l.cur}')">
      <div class="row" style="border:0;padding:0">
        <div class="avatar">${info.flag}</div>
        <div class="meta">
          <div class="t">${l.cur}${isPrimary ? ' <span class="pill">Primary</span>' : ""}</div>
          <div class="s">${info.name} · ${l.accounts} ${l.accounts===1?"account":"accounts"}</div>
        </div>
        <div class="${amtCls(l.balance, l.cur)}">
          <div class="blurme">${figure(l.balance, l.cur, ROW_ROOM)}</div>
          <div class="s ${l.net>=0?"pos":"neg"} blurme">${l.net>=0?"+":"-"}${figure(Math.abs(l.net), l.cur, ROW_ROOM)} this month</div>
        </div>
        <div class="chev">${I.chev}</div>
      </div>
    </div>`;
  }).join("");

  const income  = primaryLedger ? primaryLedger.income  : 0;
  const expense = primaryLedger ? primaryLedger.expense : 0;
  const invested = portfolioValue();          // already in S.currency

  return `
  ${statusbar()}
  ${appbar("Allfold", "Each currency is its own ledger")}
  <div class="screen">
    <div class="card hero">
      <div class="label">${primary} · PRIMARY CURRENCY</div>
      <div class="big blurme num">${heroFigure(primaryLedger ? primaryLedger.balance : 0, primary)}</div>
      ${heroRow([
        ["In",       figure(income, primary, HERO_ROOM),        "pos"],
        ["Out",      "-" + figure(expense, primary, HERO_ROOM), "neg"],
        ["Invested", heroFigure(invested, primary),    null],
      ])}
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>COMBINED VIEW</h2>
        <span class="link">converted estimate</span></div>
      <div class="tiny muted" style="margin-bottom:8px">
        Each currency keeps its own books. This single figure is only a converted estimate, for a quick glance.
      </div>
      <div class="row"><div class="meta"><div class="t">Estimated total</div>
        <div class="s">at today's rates</div></div>
        <div class="amt blurme">${figure(netWorth(), S.currency, ROW_ROOM)}</div></div>
      ${ledgers.map(l => `<div class="row">
        <div class="avatar">${CURRENCY_INFO[l.cur].flag}</div>
        <div class="meta"><div class="t">${l.cur}</div>
          <div class="s">${l.accounts} ${l.accounts===1?"account":"accounts"}</div></div>
        <div class="${amtCls(l.balance, l.cur)}">
          <div class="blurme">${figure(l.balance, l.cur, ROW_ROOM)}</div>
          <div class="s blurme">≈ ${figure(conv(l.balance, l.cur), S.currency, ROW_ROOM)}</div>
        </div>
      </div>`).join("")}
    </div>

    <div class="shead"><h2>YOUR CURRENCIES</h2>
      <span class="link" onclick="openSheet('currency')">+ Add currency</span></div>
    ${ledgerCards || `<div class="card"><div class="tiny muted">No currencies yet. Add one to start.</div></div>`}

    <div class="shead"><h2>WALLETS IN ${primary}</h2>
      <span class="link" onclick="openSheet('wallet')">+ New</span></div>
    ${WALLETS.filter(w => !w.investment).map(w => {
      const list = ACCOUNTS.filter(a => a.walletId === w.id && a.currency === primary);
      if (!list.length) return "";
      const t = list.reduce((s,a) => s + a.balance, 0);
      return `<div class="card tappable" onclick="openWallet('${w.id}')">
        <div class="row" style="border:0;padding:0">
          <div class="avatar" style="background:${w.tint}22">${w.emoji}</div>
          <div class="meta"><div class="t">${esc(w.name)}</div>
            <div class="s">${list.length} ${list.length===1?"account":"accounts"} · ${primary}</div></div>
          <div class="amt"><div class="blurme num">${figure(t, primary, ROW_ROOM)}</div></div>
          <div class="chev">${I.chev}</div>
        </div>
      </div>`;
    }).join("")}
  </div>
  ${tabbar()}`;
}

/* One currency, on its own. Only this currency's accounts and transactions. */
function screenCurrency(cur) {
  const info = CURRENCY_INFO[cur] || { flag:"🏳️", name:cur };
  const t = currencyTotals(cur);
  const accs = CURRENCY_ACCOUNTS(cur);
  const tx = TRANSACTIONS.filter(x => TX_CURRENCY(x) === cur)
    .slice().sort((a,b) => b.date.localeCompare(a.date));

  const byWallet = {};
  accs.forEach(a => { (byWallet[a.walletId] = byWallet[a.walletId] || []).push(a); });

  const spend = {};
  tx.filter(x => x.amount < 0 && x.date >= periodRange("This month").start)
    .forEach(x => { spend[x.cat] = (spend[x.cat] || 0) + Math.abs(x.amount); });
  const parts = Object.entries(spend).sort((a,b)=>b[1]-a[1])
    .map(([id,v]) => ({ name:cat(id).name, value:v, color:cat(id).color }));
  const totalSpend = parts.reduce((s,p)=>s+p.value,0);

  const isPrimary = cur === S.primaryCurrency;

  return `
  ${statusbar()}
  ${appbar(`${info.flag} ${cur}`, info.name, { back:true })}
  <div class="screen">
    <div class="card hero">
      <div class="label">${cur} BALANCE${isPrimary ? " · PRIMARY" : ""}</div>
      <div class="big blurme num">${figure(t.balance, cur, HERO_ROOM)}</div>
      <div class="row2">
        <div><div class="label" style="color:rgba(255,255,255,.75)">In this month</div>
             <b class="blurme num">${figure(t.income, cur, HERO_ROOM)}</b></div>
        <div><div class="label" style="color:rgba(255,255,255,.75)">Out this month</div>
             <b class="blurme num">${figure(t.expense, cur, HERO_ROOM)}</b></div>
      </div>
    </div>

    <div class="card">
      <div class="setrow"><div><div class="t">Net this month</div>
        <div class="s">income minus expenses</div></div>
        <div class="${t.net>=0?"pos":"neg"} blurme" style="font-weight:700">${t.net>=0?"+":""}${figure(t.net, cur, ROW_ROOM)}</div></div>
      <div class="setrow"><div><div class="t">Transactions</div>
        <div class="s">all time in ${cur}</div></div>
        <div style="font-weight:650">${tx.length}</div></div>
      <div class="setrow"><div><div class="t">Accounts</div>
        <div class="s">holding ${cur}</div></div>
        <div style="font-weight:650">${accs.length}</div></div>
      ${!isPrimary ? `<button class="btn ghost" style="margin-top:8px" onclick="setPrimary('${cur}')">Make ${cur} my primary currency</button>` : ""}
    </div>

    ${parts.length ? `<div class="card">
      <div class="shead" style="margin-top:0"><h2>SPENT THIS MONTH</h2></div>
      <div class="donut-wrap">${donut(parts, figure(totalSpend, cur, HERO_ROOM), "spent")}${legend(parts)}</div>
    </div>` : ""}

    <div class="shead"><h2>WALLETS HOLDING ${cur}</h2>
      <span class="link" onclick="openSheet('account')">+ Add account</span></div>
    ${accs.length ? Object.entries(byWallet).map(([wid, list]) => {
      const w = WALLETS.find(x => x.id === wid) || { name:"Other", emoji:"📁", tint:"#888" };
      const sum = list.reduce((s,a) => s + a.balance, 0);
      return `<div class="card">
        <div class="row tappable" onclick="openWalletCurrency('${wid}','${cur}')">
          <div class="avatar" style="background:${w.tint}22">${w.emoji}</div>
          <div class="meta"><div class="t">${esc(w.name)}</div>
            <div class="s">${list.length} ${list.length===1?"account":"accounts"} in ${cur}</div></div>
          <div class="${amtCls(sum, cur)}"><span class="blurme">${figure(sum, cur, ROW_ROOM)}</span></div>
          <div class="chev">${I.chev}</div>
        </div>
        ${list.map(a => `<div class="row tappable" onclick="openAccount('${a.id}')">
          <div class="avatar">${a.emoji}</div>
          <div class="meta"><div class="t">${esc(a.name)}</div>
            <div class="s">${esc(a.type)}</div></div>
          <div class="${amtCls(a.balance, cur)}"><span class="blurme">${figure(a.balance, cur, ROW_ROOM)}</span></div>
          <div class="chev">${I.chev}</div>
        </div>`).join("")}
      </div>`;
    }).join("") : `<div class="card"><div class="tiny muted">No ${cur} accounts yet. Add one to start this ledger.</div></div>`}

    <div class="shead"><h2>${cur} TRANSACTIONS</h2>
      <span class="link">${tx.length}</span></div>
    <div class="card">
      ${tx.length ? tx.slice(0, 30).map(x => {
        const a = acct(x.accountId), c = cat(x.cat);
        return `<div class="row">
          <div class="avatar">${c.emoji}</div>
          <div class="meta"><div class="t">${esc(x.payee)}</div>
            <div class="s">${esc(c.name)} · ${esc(a.name)} · ${x.date}</div></div>
          <div class="${amtCls(x.amount, cur)} ${x.amount<0?"neg":"pos"}">
            <span class="blurme">${figure(x.amount, cur, ROW_ROOM)}</span></div>
        </div>`;
      }).join("") : `<div class="tiny muted">No transactions in ${cur}.</div>`}
    </div>

    ${!isPrimary ? `<button class="btn ghost" onclick="removeCurrency('${cur}')">Remove ${cur} ledger</button>` : ""}
  </div>
  ${tabbar()}`;
}

/* ---- currency picker sheet: add a new currency ledger ---- */
function sheetCurrency() {
  const q = S.q.trim().toLowerCase();
  const match = c => {
    const i = CURRENCY_INFO[c];
    return !q || c.toLowerCase().includes(q) || i.name.toLowerCase().includes(q);
  };
  const available = Object.keys(CURRENCY_INFO).filter(c => !S.activeCurrencies.includes(c) && match(c));

  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>Add a currency</h3>
      <div class="tiny muted" style="margin-bottom:12px">
        Each currency gets its own ledger — its own accounts and transactions, kept completely separate from the others.
      </div>

      <div class="search">
        ${I.search}
        <input id="curq" placeholder="Search currencies…" value="${esc(S.q)}"
               oninput="setQuery(this.value)">
      </div>

      <div class="shead"><h2>YOUR CURRENCIES</h2></div>
      ${S.activeCurrencies.length ? S.activeCurrencies.map(c => `<div class="row">
        <div class="avatar">${CURRENCY_INFO[c].flag}</div>
        <div class="meta"><div class="t">${c}${c===S.primaryCurrency?' <span class="pill">Primary</span>':""}</div>
          <div class="s">${CURRENCY_INFO[c].name}</div></div>
        ${c===S.primaryCurrency ? "" : `<span class="link" onclick="removeCurrency('${c}');renderSheet(false)">Remove</span>`}
      </div>`).join("") : `<div class="tiny muted">No currencies yet.</div>`}

      <div class="shead"><h2>${q ? "MATCHES" : "ADD ANOTHER"}</h2>
        <span class="link">${available.length} available</span></div>
      <div class="card" style="margin-bottom:12px">
        ${available.length ? available.map(c => `<div class="row tappable" onclick="addCurrency('${c}');renderSheet(false)">
          <div class="avatar">${CURRENCY_INFO[c].flag}</div>
          <div class="meta"><div class="t">${c}</div>
            <div class="s">${CURRENCY_INFO[c].name}</div></div>
          <div class="amt" style="color:var(--text-2)">${CURRENCY_INFO[c].symbol}</div>
        </div>`).join("") : `<div class="tiny muted">Nothing matches “${esc(S.q)}”.</div>`}
      </div>
    </div></div>`;
}

/* ---- first-run: ask for the primary currency ---- */
function screenOnboarding() {
  const q = S.q.trim().toLowerCase();
  const codes = Object.keys(CURRENCY_INFO).filter(c => {
    const i = CURRENCY_INFO[c];
    return !q || c.toLowerCase().includes(q) || i.name.toLowerCase().includes(q);
  });
  const popular = ["GBP","USD","EUR","NGN","JPY","CHF","CAD","AUD","INR","ZAR","KES","GHS"];
  const ordered = q ? codes : [...popular, ...codes.filter(c => !popular.includes(c))];

  return `
  ${statusbar()}
  <div class="screen" style="padding-top:34px">
    <div style="text-align:center;margin-bottom:20px">
      <div style="font-size:44px">👛</div>
      <h1 style="font-size:26px;font-weight:750;letter-spacing:-.6px;margin:10px 0 6px">Welcome to Allfold</h1>
      <div class="tiny muted" style="max-width:280px;margin:0 auto">
        What is your primary currency? This is the one you think in, and the one Allfold opens on.
        You can add more later — each gets its own separate ledger.
      </div>
    </div>

    <div class="search">
      ${I.search}
      <input id="onbq" placeholder="Search currencies…" value="${esc(S.q)}"
             oninput="setQuery(this.value)" autocomplete="off">
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>${q ? "MATCHES" : "CHOOSE YOUR PRIMARY CURRENCY"}</h2>
        <span class="link">${ordered.length}</span></div>
      ${ordered.length ? `<div class="cur-grid">
        ${ordered.map(c => `<button class="cur-btn" onclick="setPrimary('${c}')">
          <span class="fl">${CURRENCY_INFO[c].flag}</span>
          <span class="cd">${c}</span>
          <span class="nm">${CURRENCY_INFO[c].name}</span>
        </button>`).join("")}
      </div>` : `<div class="tiny muted">No currency matches “${esc(S.q)}”.</div>`}
    </div>
    <div class="tiny muted" style="text-align:center">
      You can change this any time in Settings.
    </div>
  </div>`;
}

function screenWallet(id) {
  const w = WALLETS.find(x => x.id === id);
  const all = ACCOUNTS.filter(a => a.walletId === id);

  // A wallet can hold accounts in several currencies. Show one currency at a
  // time, so no balance is ever added to a different currency.
  const curs = [...new Set(all.map(a => a.currency))];
  const cur = curs.includes(S.walletCurrency) ? S.walletCurrency : (curs[0] || S.currency);
  const list = all.filter(a => a.currency === cur);
  const total = list.reduce((s,a) => s + a.balance, 0);

  const parts = w.investment
    ? allocationByKind()
    : list.map((a, i) => ({ name:a.name, value:Math.abs(a.balance), color:["#2f6bff","#12a150","#7b5cff","#f5a524","#e5484d","#00b8d9"][i%6] }));

  return `
  ${statusbar()}
  ${appbar(w.name, `${list.length} ${list.length===1?"account":"accounts"} in ${cur}`, { back:true })}
  <div class="screen">
    <div class="card hero">
      <div class="label">${esc(w.name.toUpperCase())} · ${cur}</div>
      <div class="big blurme num">${figure(total, cur, HERO_ROOM)}</div>
      <div class="row2"><div class="label" style="color:rgba(255,255,255,.75)">${esc(w.note)}</div></div>
    </div>

    ${curs.length > 1 ? `<div class="shead"><h2>CURRENCY IN THIS WALLET</h2>
      <span class="link">not mixed</span></div>
    <div class="chips">
      ${curs.map(c => {
        const sum = all.filter(a => a.currency === c).reduce((s,a) => s + a.balance, 0);
        return `<button class="chip ${cur===c?"on":""}" onclick="setWalletCurrency('${c}')">
          ${CURRENCY_INFO[c] ? CURRENCY_INFO[c].flag : ""} ${figure(sum, c, ROW_ROOM)}</button>`;
      }).join("")}
    </div>
    <div class="tiny muted" style="margin-bottom:6px">
      Each currency is shown on its own. Totals are never added across currencies.
    </div>` : ""}

    <div class="card">
      <div class="donut-wrap">
        ${donut(parts, figure(total, cur, HERO_ROOM), "total")}
        ${legend(parts)}
      </div>
    </div>

    <div class="shead"><h2>ACCOUNTS IN ${cur}</h2>
      <span class="link" onclick="openSheet('account')">+ Add</span></div>
    <div class="card">
      ${list.length ? list.map(a => `<div class="row tappable" onclick="openAccount('${a.id}')">
        <div class="avatar">${a.emoji}</div>
        <div class="meta"><div class="t">${esc(a.name)}</div>
          <div class="s">${esc(a.type)} · ${a.currency}</div></div>
        <div class="${amtCls(a.balance, cur)}">
          <div class="blurme">${figure(a.balance, cur, ROW_ROOM)}</div>
        </div>
        <div class="chev">${I.chev}</div>
      </div>`).join("") : `<div class="tiny muted">No ${cur} accounts in this wallet.</div>`}
    </div>

    ${all.length > list.length ? `<div class="shead"><h2>ALSO IN THIS WALLET</h2></div>
    <div class="card">
      ${curs.filter(c => c !== cur).map(c => {
        const sum = all.filter(a => a.currency === c).reduce((s,a) => s + a.balance, 0);
        const n = all.filter(a => a.currency === c).length;
        return `<div class="row tappable" onclick="setWalletCurrency('${c}')">
          <div class="avatar">${CURRENCY_INFO[c] ? CURRENCY_INFO[c].flag : c}</div>
          <div class="meta"><div class="t">${c}</div>
            <div class="s">${n} ${n===1?"account":"accounts"}</div></div>
          <div class="${amtCls(sum, c)}"><span class="blurme">${figure(sum, c, ROW_ROOM)}</span></div>
          <div class="chev">${I.chev}</div>
        </div>`;
      }).join("")}
    </div>` : ""}
  </div>
  ${tabbar()}`;
}

function screenAccount(id) {
  const a = acct(id);
  const tx = TRANSACTIONS.filter(t => t.accountId === id);
  const hs = holdingsOf(id);

  const holdingsBlock = hs.length ? `
    <div class="shead"><h2>HOLDINGS</h2><span class="link" onclick="openSheet('instrument')">+ Add</span></div>
    <div class="card">
      ${hs.map(h => `<div class="row tappable" onclick="openHolding('${h.id}')">
        <div class="avatar">${h.kind==="Crypto"?"₿":h.kind==="ETF"?"📊":"🏢"}</div>
        <div class="meta"><div class="t">${esc(h.symbol)} · ${esc(h.name)}</div>
          <div class="s">${h.qty} @ ${figure(h.avg, h.currency, ROW_ROOM)} · ${esc(h.kind)}</div></div>
        <div class="amt">
          <div class="blurme">${figure(hv(h), h.currency, ROW_ROOM)}</div>
          <div class="s ${hv(h)>=hc(h)?"pos":"neg"} blurme">${hv(h)>=hc(h)?"+":""}${figure(hv(h)-hc(h), h.currency, ROW_ROOM)} (${((hv(h)/hc(h)-1)*100).toFixed(1)}%)</div>
        </div>
      </div>`).join("")}
    </div>` : "";

  return `
  ${statusbar()}
  ${appbar(a.name, `${a.type} · ${a.currency}`, { back:true })}
  <div class="screen">
    <div class="card">
      <div class="label">BALANCE</div>
      <div class="big blurme num" style="font-size:30px;font-weight:750;letter-spacing:-.8px">${figure(a.balance, a.currency, HERO_ROOM)}</div>
      ${a.currency !== S.currency ? `<div class="tiny muted blurme">≈ ${figure(conv(a.balance, a.currency), S.currency, ROW_ROOM)} in ${S.currency}</div>` : ""}
      ${hs.length ? `<div class="tiny pos" style="margin-top:8px">Portfolio ${figure(hs.reduce((s,h)=>s+hv(h),0), a.currency, ROW_ROOM)} · ${((hs.reduce((s,h)=>s+hv(h),0)/hs.reduce((s,h)=>s+hc(h),0)-1)*100).toFixed(1)}% all time</div>` : ""}
    </div>

    ${holdingsBlock}

    <div class="shead"><h2>TRANSACTIONS</h2></div>
    <div class="card">
      ${tx.length ? tx.map(t => {
        const c = cat(t.cat);
        return `<div class="row">
          <div class="avatar">${c.emoji}</div>
          <div class="meta"><div class="t">${esc(t.payee)}</div><div class="s">${esc(c.name)} · ${t.date}</div></div>
          <div class="${amtCls(t.amount, a.currency)} ${t.amount<0?"neg":"pos"}"><span class="blurme">${figure(t.amount, a.currency, ROW_ROOM)}</span></div>
        </div>`;
      }).join("") : `<div class="tiny muted">No transactions yet.</div>`}
    </div>
  </div>
  ${tabbar()}`;
}

function allocationByKind() {
  const colors = { Stock:"#2f6bff", ETF:"#00c805", Fund:"#7b5cff", "Money market":"#00b8d9", Crypto:"#f5a524", Bond:"#e5484d" };
  const m = {};
  ALL_HOLDINGS().forEach(h => { m[h.kind] = (m[h.kind] || 0) + conv(hv(h), h.currency); });
  return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([k,v]) => ({ name:k, value:v, color:colors[k] || "#98a2b3" }));
}

function screenInvest() {
  const parts = allocationByKind();
  const val = portfolioValue(), cost = portfolioCost();
  const pl = val - cost;
  const curve = [100,101.5,100.8,103,102.4,105.1,104.2,107,106.3,108.9,108.1,110.4,109.8,112.2];

  // best and worst performers, so red is visible too
  const ranked = [...ALL_HOLDINGS()].sort((a,b) => (hv(b)/hc(b)) - (hv(a)/hc(a)));
  const movers = ranked.length <= 4 ? ranked : [...ranked.slice(0,2), ...ranked.slice(-2)];

  return `
  ${statusbar()}
  ${appbar("Investments", "Manual holdings · prices refresh automatically")}
  <div class="screen">
    <div class="card hero">
      <div class="label">PORTFOLIO VALUE</div>
      <div class="big blurme num">${heroFigure(val, S.currency)}</div>
      ${heroRow([
        ["Total P/L", (pl>=0?"+":"") + heroFigure(pl, S.currency), pl>=0?"pos":"neg"],
        ["Return",    (val>=cost?"+":"") + ((val/cost-1)*100).toFixed(1) + "%", val>=cost?"pos":"neg"],
        ["Cost",      heroFigure(cost, S.currency), null],
      ])}
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>PERFORMANCE</h2><span class="link">1M</span></div>
      ${sparkline(curve, pl >= 0)}
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>ALLOCATION</h2></div>
      <div class="donut-wrap">${donut(parts, figure(val, S.currency, HERO_ROOM), "total")}${legend(parts)}</div>
    </div>

    <div class="shead"><h2>BY HOLDING</h2><span class="link" onclick="openSheet('instrument')">🔍 Add stock</span></div>
    <div class="card">
      ${ALL_HOLDINGS().map(h => {
        const a = acct(h.accountId);
        const g = hv(h) - hc(h);
        return `<div class="row tappable" onclick="openHolding('${h.id}')">
          <div class="avatar tkr-wrap">${tickerBadge(h.symbol)}</div>
          <div class="meta"><div class="t">${esc(h.symbol)}</div>
            <div class="s">${esc(h.name)} · ${esc(a.name)}</div></div>
          <div class="amt">
            <div class="blurme">${figure(hv(h), h.currency, ROW_ROOM)}</div>
            <div class="s ${g>=0?"pos":"neg"} blurme">${g>=0?"+":""}${figure(g, h.currency, ROW_ROOM)} · ${g>=0?"+":""}${((hv(h)/hc(h)-1)*100).toFixed(1)}%</div>
          </div>
        </div>`;
      }).join("")}
    </div>

    <div class="shead"><h2>TOP MOVERS</h2><span class="link">green up · red down</span></div>
    <div class="card">
      ${movers.map(h => {
        const r = (hv(h)/hc(h)-1)*100;
        return `<div class="row tappable" onclick="openHolding('${h.id}')">
          <div class="avatar tkr-wrap">${tickerBadge(h.symbol)}</div>
          <div class="meta"><div class="t">${esc(h.symbol)}</div><div class="s">${esc(h.name)}</div></div>
          <div class="amt ${r>=0?"pos":"neg"}">${r>=0?"+":""}${r.toFixed(1)}%</div>
        </div>`;
      }).join("")}
    </div>
  </div>
  ${tabbar()}`;
}

function screenHolding(id) {
  const h = HOLDINGS.find(x => x.id === id);
  const g = hv(h) - hc(h);
  const curve = [1,1.01,1.005,1.03,1.02,1.05,1.04,1.07,1.06,1.09,1.085,1.11,1.10,1.12].map(x => x * h.avg);
  const value = hv(h), cost = hc(h);

  // ---- break-even maths ----
  // If the holding is down, this is what the price must reach to get back to cost.
  const breakEvenPrice = h.avg;                       // price at which value == cost
  const needRise = h.price > 0 ? ((breakEvenPrice / h.price) - 1) * 100 : 0;
  const needValue = cost - value;                     // money still to recover
  const isDown = value < cost;

  // What a 1% move in price does to the position
  const per1pct = value * 0.01;

  const breakevenCard = isDown ? `
    <div class="card breakeven">
      <div class="shead" style="margin-top:0"><h2>BREAK-EVEN</h2>
        <span class="link">what the market must do</span></div>

      <div class="be-hero">
        <div class="be-label">The price must rise by</div>
        <div class="be-big neg blurme">+${needRise.toFixed(2)}%</div>
        <div class="be-sub">to get your ${figure(Math.abs(g), h.currency, ROW_ROOM)} back</div>
      </div>

      <div class="row"><div class="meta"><div class="t">Price needed</div>
        <div class="s">now ${figure(h.price, h.currency, ROW_ROOM)} · you paid ${figure(h.avg, h.currency, ROW_ROOM)}</div></div>
        <div class="amt"><span class="blurme">${figure(breakEvenPrice, h.currency, ROW_ROOM)}</span></div></div>

      <div class="row"><div class="meta"><div class="t">Money to recover</div>
        <div class="s">the loss you are sitting on</div></div>
        <div class="amt neg"><span class="blurme">${figure(needValue, h.currency, ROW_ROOM)}</span></div></div>

      <div class="row"><div class="meta"><div class="t">Each 1% the price moves</div>
        <div class="s">changes the position by</div></div>
        <div class="amt"><span class="blurme">${figure(per1pct, h.currency, ROW_ROOM)}</span></div></div>

      <div class="row"><div class="meta"><div class="t">Break-even value</div>
        <div class="s">your original cost</div></div>
        <div class="amt"><span class="blurme">${figure(cost, h.currency, ROW_ROOM)}</span></div></div>
    </div>` : `
    <div class="card breakeven">
      <div class="shead" style="margin-top:0"><h2>BREAK-EVEN</h2>
        <span class="link">already in profit</span></div>

      <div class="be-hero">
        <div class="be-label">Price can fall by</div>
        <div class="be-big pos blurme">${(((h.price/breakEvenPrice) - 1) * 100).toFixed(2)}%</div>
        <div class="be-sub">before you start losing money</div>
      </div>

      <div class="row"><div class="meta"><div class="t">Break-even price</div>
        <div class="s">your average price paid</div></div>
        <div class="amt"><span class="blurme">${figure(breakEvenPrice, h.currency, ROW_ROOM)}</span></div></div>

      <div class="row"><div class="meta"><div class="t">Cushion above break-even</div>
        <div class="s">profit you would give back first</div></div>
        <div class="amt pos"><span class="blurme">${figure(value - cost, h.currency, ROW_ROOM)}</span></div></div>
    </div>`;

  return `
  ${statusbar()}
  ${appbar(h.symbol, h.name, { back:true })}
  <div class="screen">
    <div class="card">
      <div class="label">${esc(h.kind.toUpperCase())} · ${h.currency}</div>
      <div class="big blurme num" style="font-size:30px;font-weight:750">${figure(value, h.currency, HERO_ROOM)}</div>
      <div class="pctline ${g>=0?"pos":"neg"}">
        ${g>=0?"▲":"▼"} <span class="blurme">${figure(Math.abs(g), h.currency, ROW_ROOM)}</span>
        (<span class="blurme">${((value/cost-1)*100).toFixed(2)}%</span>) all time
      </div>
      ${sparkline(curve, g >= 0)}
    </div>

    ${breakevenCard}

    <div class="card">
      <div class="setrow"><div><div class="t">Current price</div><div class="s">Auto-refreshes every 5 min</div></div>
        <div class="blurme" style="font-weight:650">${figure(h.price, h.currency, ROW_ROOM)}</div></div>
      <div class="setrow"><div><div class="t">Average price paid</div></div>
        <div class="blurme" style="font-weight:650">${figure(h.avg, h.currency, ROW_ROOM)}</div></div>
      <div class="setrow"><div><div class="t">Quantity</div></div>
        <div style="font-weight:650">${h.qty}</div></div>
      <div class="setrow"><div><div class="t">Total cost</div></div>
        <div class="blurme" style="font-weight:650">${figure(cost, h.currency, ROW_ROOM)}</div></div>
      <div class="setrow"><div><div class="t">Account</div></div>
        <div style="font-weight:650">${esc(acct(h.accountId).name)}</div></div>
    </div>

    <button class="btn ghost" onclick="toast('Demo only — edit lands in Phase 4')">Edit holding</button>
  </div>
  ${tabbar()}`;
}

function screenBudgets() {
  const rows = BUDGETS.map(b => {
    const c = cat(b.cat), pct = Math.min(100, (b.spent/b.limit)*100);
    const cls = b.spent > b.limit ? "over" : pct > 85 ? "warn" : "";
    return `<div class="card">
      <div class="row" style="border:0;padding:0">
        <div class="avatar">${c.emoji}</div>
        <div class="meta"><div class="t">${esc(c.name)}</div>
          <div class="s">${figure(b.spent, S.currency, ROW_ROOM)} of ${figure(b.limit, S.currency, ROW_ROOM)}</div></div>
        <div class="amt ${b.spent>b.limit?"neg":""}">${figure(b.limit-b.spent, S.currency, ROW_ROOM)}<div class="s">${b.spent>b.limit?"over":"left"}</div></div>
      </div>
      <div class="progress ${cls}"><i style="width:${pct}%"></i></div>
    </div>`;
  }).join("");

  const total = BUDGETS.reduce((s,b)=>({ l:s.l+b.limit, s:s.s+b.spent }), {l:0,s:0});

  return `
  ${statusbar()}
  ${appbar("Budgets", "November 2026")}
  <div class="screen">
    <div class="card hero">
      <div class="label">BUDGETED THIS MONTH</div>
      <div class="big blurme num">${figure(total.s, S.currency, HERO_ROOM)}</div>
      ${heroRow([
        ["Of",        figure(total.l, S.currency, HERO_ROOM), null],
        ["Remaining", figure(total.l - total.s, S.currency, HERO_ROOM), total.l - total.s >= 0 ? "pos" : "neg"],
      ], 2)}
    </div>
    ${rows}
    <button class="btn" onclick="toast('Budget builder arrives in Phase 2')">+ New budget</button>
  </div>
  ${tabbar()}`;
}

function screenReports() {
  const range = periodRange(S.reportPeriod);
  const prev = S.reportCompare === "Previous year" ? shiftYear(range) : range.prev;
  const scope = S.reportScope;
  // Which currency this report covers. null = all currencies, each shown separately.
  const rcur = S.reportCurrency && CURRENCIES_PRESENT().includes(S.reportCurrency)
    ? S.reportCurrency : null;
  const filterCur = list => rcur ? list.filter(c => c.currency === rcur) : list;

  const perCur = filterCur(totalsByCurrency(range, scope));
  const perCurPrev = filterCur(totalsByCurrency(prev, scope));
  const monthCount = { "Last 3 months":3, "Last 6 months":6, "Last 12 months":12 }[S.reportPeriod] || 6;

  const scopeName = scope === "all" ? "All wallets"
    : scope.startsWith("w:") ? (WALLETS.find(w=>w.id===scope.slice(2)) || {}).name || "Wallet"
    : (acct(scope.slice(2)) || {}).name || "Account";
  const scopedAccounts = scope === "all" ? ACCOUNTS
    : scope.startsWith("w:") ? ACCOUNTS.filter(a => a.walletId === scope.slice(2))
    : ACCOUNTS.filter(a => a.id === scope.slice(2));

  // every currency present, in its own units — never summed together
  const blocks = perCur.map(c => {
    const before = perCurPrev.find(x => x.currency === c.currency) || { income:0, expense:0, net:0 };
    const fmtC = v => figure(v, c.currency, ROW_ROOM);
    const spend = {};
    txInRange(range, c.currency, scope).filter(t => t.amount < 0).forEach(t => {
      spend[t.cat] = (spend[t.cat] || 0) + Math.abs(t.amount);
    });
    const parts = Object.entries(spend).sort((a,b)=>b[1]-a[1])
      .map(([id,v]) => ({ name:cat(id).name, value:v, color:cat(id).color }));
    const totalSpend = parts.reduce((s,p)=>s+p.value,0);

    return `
    <div class="card">
      <div class="shead" style="margin-top:0">
        <h2>${c.currency} · ${esc(range.label)}</h2>
        <span class="link">${c.count} transactions</span>
      </div>
      ${compareBlock(
        { income:c.income, expense:c.expense, net:c.net },
        before, prev.label, c.currency, fmtC
      )}
    </div>

    ${parts.length ? `<div class="card">
      <div class="shead" style="margin-top:0"><h2>${c.currency} SPENDING BY CATEGORY</h2></div>
      <div class="donut-wrap">${donut(parts, fmtC(totalSpend), "spent")}${legend(parts)}</div>
    </div>` : ""}`;
  }).join("");

  const trendCur = rcur || (perCur[0] ? perCur[0].currency : (CURRENCIES_PRESENT()[0] || "GBP"));
  const trend = monthlyTrend(trendCur, monthCount, scope);

  // the actual transactions behind the numbers, newest first
  const txList = txInRange(range, rcur, scope)
    .slice()
    .sort((a,b) => b.date.localeCompare(a.date))
    .slice(0, 40);

  const fc = forecast(rcur);
  const later = plannedLater(rcur);

  return `
  ${statusbar()}
  ${appbar("Reports", rcur ? rcur : scopeName)}
  <div class="screen">
    <div class="card">
      <div class="shead" style="margin-top:0"><h2>CURRENCY</h2>
        <span class="link">${rcur ? "one ledger" : "all, not mixed"}</span></div>
      <div class="chips" style="padding-bottom:2px">
        <button class="chip ${!rcur?"on":""}" onclick="setReportCurrency(null)">All currencies</button>
        ${CURRENCIES_PRESENT().map(c => `<button class="chip ${rcur===c?"on":""}"
          onclick="setReportCurrency('${c}')">${CURRENCY_INFO[c] ? CURRENCY_INFO[c].flag : ""} ${c}</button>`).join("")}
      </div>
      <div class="tiny muted" style="margin-top:6px">
        ${rcur ? `Showing ${rcur} only.` : "Every currency is reported on its own — nothing is added across currencies."}
      </div>
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>CASH FLOW FORECAST</h2>
        <span class="link">next 30 days${rcur ? " · " + rcur : ""}</span></div>
      ${fc.list.length ? `
        <div class="row"><div class="meta"><div class="t">Upcoming in 30 days</div>
          <div class="s">${fc.list.length} planned ${fc.list.length===1?"payment":"payments"} ·
            ${esc(fc.list[0].next)} to ${esc(fc.list[fc.list.length-1].next)}</div></div>
          <div class="amt ${fc.upcoming < 0 ? "neg" : "pos"} blurme">${signFmt(fc.upcoming, rcur || "GBP")}</div></div>
        <div class="row"><div class="meta"><div class="t">Projected balance</div>
          <div class="s">after planned payments</div></div>
          <div class="amt ${fc.projected < 0 ? "neg" : "pos"} blurme">${signFmt(fc.projected, rcur || "GBP")}</div></div>
        ${fc.unused.length ? `<div class="row"><div class="meta"><div class="t">Possible unused subscriptions</div>
          <div class="s">${fc.unused.map(p => esc(p.payee)).join(", ")} — no activity in 3 months</div></div>
          <div class="amt" style="color:var(--warn)">Review</div></div>` : ""}

        ${later.length ? `<div class="tiny muted" style="margin-top:10px">
          ${later.length} more planned ${later.length===1?"payment":"payments"} after that
          (${esc(later[0].next)} onwards), not counted here.</div>` : ""}

        <div class="shead" style="margin:16px 0 2px"><h2>WHAT IS DUE</h2>
          <span class="link">next ${FORECAST_DAYS} days</span></div>
        ${fc.list.map(p => {
          const d = daysUntil(p), c = cat(p.cat);
          return `<div class="row">
            <div class="avatar">${c.emoji}</div>
            <div class="meta"><div class="t">${esc(p.payee)}</div>
              <div class="s">${esc(c.name)} · ${p.freq} · ${esc(p.next)}</div></div>
            <div class="amt ${plannedAmount(p, rcur) < 0 ? "neg" : "pos"}">
              <div class="blurme">${signFmt(plannedAmount(p, rcur), rcur || p.currency)}</div>
              <div class="s">${d === 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days"}</div>
            </div>
          </div>`;
        }).join("")}
      ` : `<div class="tiny muted">No planned payments in ${rcur || "any currency"} in the next ${FORECAST_DAYS} days.</div>`}
    </div>

    <div class="shead"><h2>WHICH WALLET?</h2>
      <span class="link">${scopedAccounts.length} accounts</span></div>
    <div class="chips">
      <button class="chip ${scope==="all"?"on":""}" onclick="setScope('all')">All wallets</button>
      ${WALLETS.map(w=>`<button class="chip ${scope==="w:"+w.id?"on":""}" onclick="setScope('w:${w.id}')">${w.emoji} ${esc(w.name)}</button>`).join("")}
    </div>

    <div class="shead"><h2>PERIOD</h2><span class="link">${esc(range.label)}</span></div>
    <div class="chips">
      ${PERIODS.map(p=>`<button class="chip ${S.reportPeriod===p?"on":""}" onclick="setPeriod('${p}')">${p}</button>`).join("")}
    </div>

    <div class="shead"><h2>COMPARE WITH</h2></div>
    <div class="chips">
      ${COMPARE_MODES.map(p=>`<button class="chip ${S.reportCompare===p?"on":""}" onclick="setCompare('${p}')">${p}</button>`).join("")}
    </div>

    ${perCur.length ? blocks : `<div class="card"><div class="tiny muted">No transactions in this period for ${esc(scopeName)}.</div></div>`}

    <div class="card">
      <div class="shead" style="margin-top:0">
        <h2>TREND · ${trendCur}</h2><span class="link">last ${monthCount} months</span>
      </div>
      <div class="chips" style="padding-bottom:6px">
        ${TREND_STYLES.map(s=>`<button class="chip ${S.trendStyle===s?"on":""}" onclick="setTrend('${s}')">${s}</button>`).join("")}
      </div>
      ${trendChart(trend, S.trendStyle, trendCur)}
      <div class="tiny muted" style="margin-top:8px">${trendCur} only — currencies are not mixed.</div>
    </div>

    <div class="shead"><h2>TRANSACTIONS</h2>
      <span class="link">${txList.length} shown</span></div>
    <div class="card">
      ${txList.length ? txList.map(t => {
        const a = acct(t.accountId), c = cat(t.cat);
        return `<div class="row">
          <div class="avatar">${c.emoji}</div>
          <div class="meta"><div class="t">${esc(t.payee)}</div>
            <div class="s">${esc(c.name)} · ${esc(a.name)} · ${t.date}</div></div>
          <div class="${amtCls(t.amount, a.currency)} ${t.amount<0?"neg":"pos"}">
            <span class="blurme">${figure(t.amount, a.currency, ROW_ROOM)}</span>
            <div class="s">${a.currency}</div>
          </div>
        </div>`;
      }).join("") : `<div class="tiny muted">Nothing in this period.</div>`}
    </div>

  </div>
  ${tabbar()}`;
}

/* shift a range back exactly one year (for "Previous year" comparison) */
function shiftYear(r) {
  const shift = s => {
    const d = parseYmd(s); d.setFullYear(d.getFullYear() - 1); return ymd(d);
  };
  return { start:shift(r.start), end:shift(r.end), label:r.label + " (last year)" };
}

function screenSettings() {
  const sw = (on, fn) => `<div class="switch ${on?"on":""}" onclick="${fn}"><i></i></div>`;
  return `
  ${statusbar()}
  ${appbar("Settings", "Allfold")}
  <div class="screen">
    <div class="shead"><h2>APPEARANCE</h2></div>
    <div class="card">
      <div class="themesec">
        <div class="t">Theme</div>
        <div class="s">Light, dark, or follow your device</div>
        <div class="chips">
          ${[["light","☀️ Light"],["dark","🌙 Dark"],["system","⚙️ System"]].map(([k,l])=>
            `<button class="chip ${S.theme===k?"on":""}" onclick="setTheme('${k}')">${l}</button>`).join("")}
        </div>
      </div>
      <div class="setrow"><div><div class="t">Short numbers</div>
        <div class="s">Write large amounts as 24.5m rather than 24,479,442.31</div></div>
        ${sw(S.settings.shortNumbers, "toggle('shortNumbers')")}</div>
      <div class="setrow"><div><div class="t">Primary currency</div><div class="s">The currency you think in</div></div>
        <select onchange="setPrimary(this.value)" style="background:var(--surface-2);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px">
          ${activeCurrencies().map(c=>`<option value="${c}" ${S.primaryCurrency===c?"selected":""}>${CURRENCY_INFO[c].flag} ${c}</option>`).join("")}
        </select></div>
    </div>

    <div class="shead"><h2>CURRENCIES</h2>
      <span class="link" onclick="openSheet('currency')">+ Add currency</span></div>
    <div class="card">
      <div class="tiny muted" style="margin-bottom:8px">
        Each currency is a separate ledger. They are never mixed together.
      </div>
      ${activeCurrencies().map(c => {
        const t = currencyTotals(c);
        const info = CURRENCY_INFO[c];
        return `<div class="row tappable" onclick="openCurrency('${c}')">
          <div class="avatar">${info.flag}</div>
          <div class="meta"><div class="t">${c}${c===S.primaryCurrency?' <span class="pill">Primary</span>':""}</div>
            <div class="s">${info.name} · ${t.accounts} ${t.accounts===1?"account":"accounts"}</div></div>
          <div class="${amtCls(t.balance, c)}"><span class="blurme">${figure(t.balance, c, ROW_ROOM)}</span></div>
          <div class="chev">${I.chev}</div>
        </div>`;
      }).join("")}
      <button class="btn ghost" style="margin-top:10px" onclick="openSheet('currency')">+ Add a currency</button>
    </div>

    <div class="shead"><h2>PRIVACY</h2></div>
    <div class="card">
      <div class="setrow"><div><div class="t">Flip to hide figures</div>
        <div class="s">Face the phone down to blur all amounts</div></div>
        ${sw(S.settings.flipHide, "toggle('flipHide')")}</div>
      <div class="setrow"><div><div class="t">Hide figures now</div><div class="s">Or tap the eye in the top bar</div></div>
        ${sw(S.hidden, "toggleHide()")}</div>
    </div>

    <div class="shead"><h2>SECURITY</h2></div>
    <div class="card">
      <div class="setrow"><div><div class="t">Unlock with biometrics</div><div class="s">Face ID / fingerprint, PIN fallback</div></div>
        ${sw(S.settings.biometric, "toggle('biometric')")}</div>
      <div class="setrow"><div><div class="t">Auto-lock</div><div class="s">You choose the timing</div></div>
        <select onchange="S.settings.autoLock=this.value;render()" style="background:var(--surface-2);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px">
          ${["Immediately","30 sec","1 min","5 min","15 min","Never"].map(v=>`<option ${S.settings.autoLock===v?"selected":""}>${v}</option>`).join("")}
        </select></div>
      <div class="setrow"><div><div class="t">Wipe after 10 failed attempts</div>
        <div class="s">Off by default — your choice</div></div>
        ${sw(S.settings.wipe, "toggle('wipe')")}</div>
      <div class="setrow"><div><div class="t">Lock now</div></div>
        <button class="btn ghost" style="width:auto;padding:0 16px;min-height:38px" onclick="lockNow()">Lock</button></div>
    </div>

    <div class="shead"><h2>DATA</h2></div>
    <div class="card">
      <div class="setrow"><div><div class="t">Import from another app</div>
        <div class="s">CSV, QIF, OFX, XLSX</div></div><div class="chev">${I.chev}</div></div>
      <div class="setrow"><div><div class="t">Export & backup</div>
        <div class="s">Encrypted file</div></div><div class="chev">${I.chev}</div></div>
      <div class="setrow"><div><div class="t">Sync</div>
        <div class="s">Automatic · end-to-end encrypted</div></div><div class="chev">${I.chev}</div></div>
    </div>

    <div class="shead"><h2>ACCOUNT</h2></div>
    <div class="card">
      <div class="setrow"><div><div class="t">Signed in with Google</div>
        <div class="s">jeremy@example.com</div></div><div class="chev">${I.chev}</div></div>
      <div class="setrow"><div><div class="t">Devices</div><div class="s">2 active · revoke anytime</div></div><div class="chev">${I.chev}</div></div>
    </div>
    <div class="tiny muted" style="text-align:center;padding:16px 0">
      Allfold · Phase 0 prototype · ${BUILD}
    </div>
  </div>
  ${tabbar()}`;
}

/* ---------------- sheets ---------------- */
function sheetWallet() {
  const emojis = ["💳","🏦","✈️","📈","🏠","🚗","🎓","🎁","🪙","💰","🏥","🛠️"];
  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>New wallet</h3>
      <div class="tiny muted" style="margin-bottom:14px">A wallet groups accounts. Its total converts to your display currency.</div>

      <div class="field"><label>Wallet name</label><input placeholder="e.g. Travel"></div>

      <div class="field"><label>Icon</label>
        <div class="emoji-pick">${emojis.map(e=>`<button class="chip">${e}</button>`).join("")}</div></div>

      <div class="field"><label>Wallet type</label>
        <select><option>Spending</option><option>Savings</option><option>Investment</option><option>Other</option></select></div>

      <div class="field"><label>Include in net worth</label>
        <select><option>Yes</option><option>No</option></select></div>

      <button class="btn" onclick="closeSheet();toast('Wallet created (demo)')">Create wallet</button>
    </div></div>`;
}

function sheetAccount() {
  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>Add account</h3>
      <div class="tiny muted" style="margin-bottom:14px">Pick the wallet it belongs to, then what kind of account it is.</div>

      <div class="field"><label>Which wallet?</label>
        <select>${WALLETS.filter(w=>!w.investment).map(w=>`<option>${w.emoji} ${esc(w.name)}</option>`).join("")}
        </select></div>

      <div class="field"><label>Account type</label>
        <select>${ACCOUNT_TYPES.map(t=>`<option>${t}</option>`).join("")}</select></div>

      <div class="field"><label>Account name</label><input placeholder="e.g. Monzo Current"></div>

      <div class="field"><label>Currency of this account</label>
        <select>${CURRENCIES.map(c=>`<option ${c==="GBP"?"selected":""}>${SYMBOL[c]||""} ${c}</option>`).join("")}</select></div>
      <div class="tiny muted" style="margin-top:-8px;margin-bottom:12px">Transactions in this account are recorded in this currency and are never converted.</div>

      <div class="field"><label>Starting balance</label><input placeholder="0.00" inputmode="decimal"></div>

      <div class="field"><label>Include in net worth</label>
        <select><option>Yes</option><option>No</option></select></div>

      <button class="btn" onclick="closeSheet();toast('Account added (demo)')">Add account</button>
    </div></div>`;
}

/* Wallets that hold at least one account in this currency */
const txWallets = cur => WALLETS.filter(w => !w.investment &&
  ACCOUNTS.some(a => a.walletId === w.id && a.currency === cur));

/* Accounts inside one wallet, in one currency */
const txAccounts = (walletId, cur) =>
  ACCOUNTS.filter(a => a.walletId === walletId && a.currency === cur);

function sheetAdd() {
  const cur = S.txCurrency;
  const wallets = txWallets(cur);
  const walletId = wallets.some(w => w.id === S.txWallet) ? S.txWallet : (wallets[0] || {}).id;
  const accs = txAccounts(walletId, cur);
  const accId = accs.some(a => a.id === S.txAccount) ? S.txAccount : (accs[0] || {}).id;
  const wallet = WALLETS.find(w => w.id === walletId);
  const info = CURRENCY_INFO[cur] || { flag:"🏳️", name:cur };

  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>Add transaction</h3>
      <div class="tiny muted" style="margin-bottom:12px">
        Pick the currency first, then the wallet. The amount is recorded in that currency and never converted.
      </div>

      <div class="field"><label>Type</label>
        <div class="chips" style="padding-bottom:0">
          ${["Expense","Income","Transfer"].map(t => `<button class="chip ${S.txType===t?"on":""}"
            onclick="setTx('type','${t}')">${t}</button>`).join("")}
        </div></div>

      <div class="field"><label>Amount</label>
        <input placeholder="0.00" inputmode="decimal" autocomplete="off"></div>

      <div class="field"><label>Currency</label>
        <div class="chips" style="padding-bottom:0">
          ${activeCurrencies().map(c => `<button class="chip ${cur===c?"on":""}"
            onclick="setTx('currency','${c}')">${CURRENCY_INFO[c].flag} ${c}</button>`).join("")}
        </div>
        <div class="tiny muted" style="margin-top:6px">${info.name} — its own separate ledger.</div></div>

      <div class="field"><label>Which wallet?</label>
        ${wallets.length ? `<div class="chips" style="padding-bottom:0">
          ${wallets.map(w => `<button class="chip ${walletId===w.id?"on":""}"
            onclick="setTx('wallet','${w.id}')">${w.emoji} ${esc(w.name)}</button>`).join("")}
        </div>` : `<div class="tiny muted">No wallet holds a ${cur} account yet. Add one in Settings → Currencies.</div>`}</div>

      <div class="field"><label>Account</label>
        <select onchange="setTx('account',this.value)" ${accs.length?"":"disabled"}>
          ${accs.length ? accs.map(a => `<option value="${a.id}" ${accId===a.id?"selected":""}>${esc(a.name)} · ${a.type}</option>`).join("")
            : `<option>No ${cur} account available</option>`}
        </select></div>

      <div class="field"><label>Category</label>
        <select>${CATEGORIES.map(c => `<option>${c.emoji} ${esc(c.name)}</option>`).join("")}</select></div>

      <div class="field"><label>Payee</label><input placeholder="e.g. Tesco" autocomplete="off"></div>

      <div class="field"><label>Date</label><input type="date" value="2026-11-06"></div>

      <div class="card" style="margin:4px 0 12px;background:var(--surface-2)">
        <div class="row" style="border:0;padding:0">
          <div class="avatar">${info.flag}</div>
          <div class="meta"><div class="t">${wallet ? esc(wallet.name) : "No wallet"}</div>
            <div class="s">${accs.length ? esc(accs.find(a=>a.id===accId).name) : "—"} · ${cur}</div></div>
          <div class="amt" style="color:var(--text-2)">${info.symbol}</div>
        </div>
      </div>

      <button class="btn" ${accs.length?"":"disabled"}
        onclick="closeSheet();toast('Saved to ${cur} ledger (demo)')">Save transaction</button>
    </div></div>`;
}

function sheetInstrument() {
  const q = S.q.trim().toLowerCase();
  const rows = INSTRUMENTS.filter(i =>
    (!q || i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)) &&
    (S.chip === "All" || i.kind === S.chip)
  ).slice(0, 20);

  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>Add investment</h3>
      <div class="tiny muted" style="margin-bottom:12px">Search stocks, ETFs, funds, money markets and crypto.</div>
      <div class="search">${I.search}
        <input id="iq" placeholder="Search name or ticker…" value="${esc(S.q)}"
               oninput="S.q=this.value;renderSheet(true)" autocomplete="off">
      </div>
      <div class="chips">
        ${["All","Stock","ETF","Crypto"].map(k=>`<button class="chip ${S.chip===k?"on":""}" onclick="S.chip='${k}';renderSheet(false)">${k}</button>`).join("")}
      </div>
      ${rows.length ? rows.map(i => `<div class="row tappable" onclick="pick('${i.symbol}')">
        <div class="avatar tkr-wrap">${tickerBadge(i.symbol)}</div>
        <div class="meta"><div class="t">${esc(i.symbol)}</div><div class="s">${esc(i.name)}</div></div>
        <div class="amt"><div class="s">${esc(i.kind)}</div><div class="s">${esc(i.exchange)}</div></div>
      </div>`).join("") : `<div class="tiny muted" style="padding:20px 0;text-align:center">No matches for “${esc(S.q)}”</div>`}
    </div></div>`;
}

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

/* ---------------- render ---------------- */
let sheetEl = null;

function renderSheet(keepFocus) {
  if (!S.sheet) { if (sheetEl) { sheetEl.remove(); sheetEl = null; } return; }
  const html = S.sheet === "add" ? sheetAdd()
             : S.sheet === "account" ? sheetAccount()
             : S.sheet === "wallet" ? sheetWallet()
             : S.sheet === "currency" ? sheetCurrency()
             : sheetInstrument();
  if (!sheetEl) {
    sheetEl = document.createElement("div");
    sheetEl.id = "sheetHost";
    $(".phone").appendChild(sheetEl);
  }
  sheetEl.innerHTML = html;
  if (keepFocus) {
    const i = ["#iq","#curq","#onbq","#txq"].map(sel => $(sel)).find(x => x && x.value != null);
    if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
}

let lastKey = null, lastScroll = 0;

function render() {
  applyTheme();

  // Re-rendering replaces the scroll container, which would jump to the top.
  // Keep the position when the user is still on the same screen.
  const key = S.locked ? "lock" : !S.onboarded ? "onboarding"
    : S.route ? `${S.route.name}:${S.route.id}` : S.tab;
  const scroller = $(".screen");
  const keep = key === lastKey ? (scroller ? scroller.scrollTop : lastScroll) : 0;

  const body = S.locked ? screenLock()
    : !S.onboarded ? screenOnboarding()
    : (() => {
    if (S.route) {
      if (S.route.name === "wallet") return screenWallet(S.route.id);
      if (S.route.name === "account") return screenAccount(S.route.id);
      if (S.route.name === "holding") return screenHolding(S.route.id);
      if (S.route.name === "currency") return screenCurrency(S.route.id);
    }
    return { wallets:screenWallets, invest:screenInvest, budgets:screenBudgets, reports:screenReports, settings:screenSettings }[S.tab]();
  })();

  $("#app").innerHTML = `<div class="phone ${S.hidden?"hidden-figures":""}">${body}${S.toast?`<div class="toast">${esc(S.toast)}</div>`:""}</div>`;
  sheetEl = null;
  renderSheet(false);

  const next = $(".screen");
  if (next) next.scrollTop = keep;
  lastKey = key; lastScroll = keep;
}

/* ---------------- flip to hide (real DeviceMotion where permitted) ---------------- */
function initFlipToHide() {
  const onMotion = e => {
    const a = e.accelerationIncludingGravity;
    if (!a) return;
    // face-down: z strongly negative, x/y near flat
    const faceDown = a.z < -8 && Math.abs(a.x) < 3 && Math.abs(a.y) < 3;
    if (faceDown !== S.hidden) { S.hidden = faceDown; render(); }
  };
  const attach = () => window.addEventListener("devicemotion", onMotion);

  if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") {
    // iOS: needs a user gesture. Expose via the settings toggle.
    window.__afRequestMotion = () => DeviceMotionEvent.requestPermission()
      .then(r => { if (r === "granted") { S.settings.motionAllowed = true; attach(); toast("Flip to hide enabled"); } else toast("Motion permission denied"); })
      .catch(() => toast("Motion unavailable"));
  } else if (window.DeviceMotionEvent) {
    attach();
  }
}

/* ---------------- boot ---------------- */
document.addEventListener("DOMContentLoaded", () => {
  if (!localStorage.getItem("af-theme")) {
    S.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "system" : "light";
  }
  // "t212" was a preset that has been removed; a stored value would leave the
  // theme selector with nothing selected.
  if (!["light","dark","system"].includes(S.theme)) S.theme = "light";
  initFlipToHide();
  render();
});
