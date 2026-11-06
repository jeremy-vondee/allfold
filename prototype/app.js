/* Allfold — Phase 0 clickable prototype
   Screens: Wallets → Wallet detail → Account detail | Investments → Instrument detail
            Budgets | Reports | Settings | Lock | Add-transaction sheet */

/* ---------------- state ---------------- */
const S = {
  tab: "wallets",              // wallets | invest | budgets | reports | settings
  theme: localStorage.getItem("af-theme") || "light",
  currency: localStorage.getItem("af-cur") || "GBP",
  hidden: false,               // flip-to-hide / privacy
  locked: false,
  lockMethod: "biometric",     // biometric | pin
  pin: "",
  route: null,                 // {name, id}
  sheet: null,                 // 'add' | 'instrument' | 'currency' | null
  q: "",
  chip: "All",
  toast: null,
  settings: {
    autoLock: "1 min",
    flipHide: true,
    biometric: true,
    wipe: false,
    motionAllowed: false
  }
};

const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const conv = (v, cur) => v * (FX[cur] ?? 1) / (FX[S.currency] ?? 1);
const money = (v, cur="GBP") => fmt(v, cur);
const moneyIn = (v, cur="GBP") => fmt(conv(v, cur), S.currency);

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

/* ---------------- icons ---------------- */
const I = {
  wallets: "👛", invest: "📈", budgets: "🎯", reports: "📊", settings: "⚙️",
  back: "‹", plus: "+", eye: "👁", eyeOff: "🙈", search: "🔍", chev: "›"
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
    <button class="tab" onclick="openSheet('add')"><span class="fab">+</span></button>
    ${t("budgets","Budgets")}
    ${t("reports","Reports")}
  </div>`;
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

/* ---------------- screens ---------------- */
function screenWallets() {
  const total = netWorth();
  const spend = spendByCat();
  const monthSpend = Object.values(spend).reduce((a,b) => a+b, 0);

  const walletCards = WALLETS.map(w => {
    const count = ACCOUNTS.filter(a => a.walletId === w.id).length;
    const t = w.investment ? portfolioValue() : walletTotal(w);
    return `<div class="card tappable" onclick="openWallet('${w.id}')">
      <div class="row" style="border:0;padding:0">
        <div class="avatar" style="background:${w.tint}22">${w.emoji}</div>
        <div class="meta">
          <div class="t">${esc(w.name)}</div>
          <div class="s">${count} ${count===1?"account":"accounts"}${w.investment ? " · live" : ""}</div>
        </div>
        <div class="amt">
          <div class="blurme num">${moneyIn(t)}</div>
          <div class="s">${S.currency}</div>
        </div>
        <div class="chev">${I.chev}</div>
      </div>
    </div>`;
  }).join("");

  return `
  ${statusbar()}
  ${appbar("Allfold", "Total across every wallet")}
  <div class="screen">
    <div class="card hero">
      <div class="label">TOTAL NET WORTH</div>
      <div class="big blurme num">${moneyIn(total)}</div>
      <div class="row2">
        <div><div class="label" style="color:rgba(255,255,255,.75)">Spent this month</div>
             <b class="blurme num">${moneyIn(monthSpend)}</b></div>
        <div><div class="label" style="color:rgba(255,255,255,.75)">Invested</div>
             <b class="blurme num">${moneyIn(portfolioValue())}</b></div>
      </div>
    </div>

    <div class="chips">
      ${CURRENCIES.map(c => `<button class="chip ${S.currency===c?"on":""}" onclick="setCurrency('${c}')">${SYMBOL[c]||""} ${c}</button>`).join("")}
    </div>

    <div class="shead"><h2>YOUR WALLETS</h2><span class="link" onclick="openSheet('add')">+ New</span></div>
    ${walletCards}

    <div class="shead"><h2>RECENT ACTIVITY</h2><span class="link" onclick="setTab('reports')">All</span></div>
    <div class="card">
      ${TRANSACTIONS.slice(0,6).map(t => {
        const a = acct(t.accountId), c = cat(t.cat);
        return `<div class="row">
          <div class="avatar">${c.emoji}</div>
          <div class="meta"><div class="t">${esc(t.payee)}</div>
            <div class="s">${esc(c.name)} · ${esc(a.name)} · ${t.date.slice(5)}</div></div>
          <div class="amt ${t.amount<0?"":"pos"}"><span class="blurme">${money(t.amount, a.currency)}</span></div>
        </div>`;
      }).join("")}
    </div>
  </div>
  ${tabbar()}`;
}

function screenWallet(id) {
  const w = WALLETS.find(x => x.id === id);
  const list = ACCOUNTS.filter(a => a.walletId === id);
  const t = w.investment ? portfolioValue() : walletTotal(w);

  const parts = w.investment
    ? allocationByKind()
    : list.map((a, i) => ({ name:a.name, value:Math.abs(conv(a.balance, a.currency)), color:["#2f6bff","#12a150","#7b5cff","#f5a524","#e5484d","#00b8d9"][i%6] }));

  return `
  ${statusbar()}
  ${appbar(w.name, `${list.length} accounts · converted to ${S.currency}`, { back:true })}
  <div class="screen">
    <div class="card hero">
      <div class="label">${esc(w.name.toUpperCase())} TOTAL</div>
      <div class="big blurme num">${moneyIn(t)}</div>
      <div class="row2"><div class="label" style="color:rgba(255,255,255,.75)">${esc(w.note)}</div></div>
    </div>

    <div class="card">
      <div class="donut-wrap">
        ${donut(parts, moneyIn(t), "total")}
        ${legend(parts)}
      </div>
    </div>

    <div class="shead"><h2>ACCOUNTS</h2><span class="link" onclick="openSheet('add')">+ Add</span></div>
    <div class="card">
      ${list.map(a => `<div class="row tappable" onclick="openAccount('${a.id}')">
        <div class="avatar">${a.emoji}</div>
        <div class="meta"><div class="t">${esc(a.name)}</div>
          <div class="s">${esc(a.type)} · ${a.currency}</div></div>
        <div class="amt">
          <div class="blurme">${money(a.balance, a.currency)}</div>
          ${a.currency !== S.currency ? `<div class="s blurme">≈ ${moneyIn(a.balance, a.currency)}</div>` : ""}
        </div>
        <div class="chev">${I.chev}</div>
      </div>`).join("")}
    </div>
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
          <div class="s">${h.qty} @ ${money(h.avg, h.currency)} · ${esc(h.kind)}</div></div>
        <div class="amt">
          <div class="blurme">${money(hv(h), h.currency)}</div>
          <div class="s ${hv(h)>=hc(h)?"pos":"neg"} blurme">${hv(h)>=hc(h)?"+":""}${money(hv(h)-hc(h), h.currency)} (${((hv(h)/hc(h)-1)*100).toFixed(1)}%)</div>
        </div>
      </div>`).join("")}
    </div>` : "";

  return `
  ${statusbar()}
  ${appbar(a.name, `${a.type} · ${a.currency}`, { back:true })}
  <div class="screen">
    <div class="card">
      <div class="label">BALANCE</div>
      <div class="big blurme num" style="font-size:30px;font-weight:750;letter-spacing:-.8px">${money(a.balance, a.currency)}</div>
      ${a.currency !== S.currency ? `<div class="tiny muted blurme">≈ ${moneyIn(a.balance, a.currency)} in ${S.currency}</div>` : ""}
      ${hs.length ? `<div class="tiny pos" style="margin-top:8px">Portfolio ${money(hs.reduce((s,h)=>s+hv(h),0), a.currency)} · ${((hs.reduce((s,h)=>s+hv(h),0)/hs.reduce((s,h)=>s+hc(h),0)-1)*100).toFixed(1)}% all time</div>` : ""}
    </div>

    ${holdingsBlock}

    <div class="shead"><h2>TRANSACTIONS</h2></div>
    <div class="card">
      ${tx.length ? tx.map(t => {
        const c = cat(t.cat);
        return `<div class="row">
          <div class="avatar">${c.emoji}</div>
          <div class="meta"><div class="t">${esc(t.payee)}</div><div class="s">${esc(c.name)} · ${t.date}</div></div>
          <div class="amt ${t.amount<0?"":"pos"}"><span class="blurme">${money(t.amount, a.currency)}</span></div>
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

  const best = [...ALL_HOLDINGS()].sort((a,b) => (hv(b)/hc(b)) - (hv(a)/hc(a))).slice(0,3);

  return `
  ${statusbar()}
  ${appbar("Investments", "Manual holdings · prices refresh automatically")}
  <div class="screen">
    <div class="card hero">
      <div class="label">PORTFOLIO VALUE</div>
      <div class="big blurme num">${moneyIn(val)}</div>
      <div class="row2">
        <div><div class="label" style="color:rgba(255,255,255,.75)">Total P/L</div>
             <b class="blurme">${pl>=0?"+":""}${moneyIn(pl)}</b></div>
        <div><div class="label" style="color:rgba(255,255,255,.75)">Return</div>
             <b class="blurme">${((val/cost-1)*100).toFixed(1)}%</b></div>
        <div><div class="label" style="color:rgba(255,255,255,.75)">Cost</div>
             <b class="blurme">${moneyIn(cost)}</b></div>
      </div>
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>PERFORMANCE</h2><span class="link">1M</span></div>
      ${sparkline(curve, pl >= 0)}
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>ALLOCATION</h2></div>
      <div class="donut-wrap">${donut(parts, moneyIn(val), "total")}${legend(parts)}</div>
    </div>

    <div class="shead"><h2>BY HOLDING</h2><span class="link" onclick="openSheet('instrument')">🔍 Add stock</span></div>
    <div class="card">
      ${ALL_HOLDINGS().map(h => {
        const a = acct(h.accountId);
        const g = hv(h) - hc(h);
        return `<div class="row tappable" onclick="openHolding('${h.id}')">
          <div class="avatar">${h.kind==="Crypto"?"₿":h.kind==="ETF"?"📊":"🏢"}</div>
          <div class="meta"><div class="t">${esc(h.symbol)}</div>
            <div class="s">${esc(h.name)} · ${esc(a.name)}</div></div>
          <div class="amt">
            <div class="blurme">${money(hv(h), h.currency)}</div>
            <div class="s ${g>=0?"pos":"neg"} blurme">${g>=0?"+":""}${money(g, h.currency)} · ${((hv(h)/hc(h)-1)*100).toFixed(1)}%</div>
          </div>
        </div>`;
      }).join("")}
    </div>

    <div class="shead"><h2>TOP MOVERS</h2></div>
    <div class="card">
      ${best.map(h => `<div class="row">
        <div class="avatar">${h.kind==="Crypto"?"₿":h.kind==="ETF"?"📊":"🏢"}</div>
        <div class="meta"><div class="t">${esc(h.symbol)}</div><div class="s">${esc(h.name)}</div></div>
        <div class="amt pos">+${((hv(h)/hc(h)-1)*100).toFixed(1)}%</div>
      </div>`).join("")}
    </div>
  </div>
  ${tabbar()}`;
}

function screenHolding(id) {
  const h = HOLDINGS.find(x => x.id === id);
  const g = hv(h) - hc(h);
  const curve = [1,1.01,1.005,1.03,1.02,1.05,1.04,1.07,1.06,1.09,1.085,1.11,1.10,1.12].map(x => x * h.avg);

  return `
  ${statusbar()}
  ${appbar(h.symbol, h.name, { back:true })}
  <div class="screen">
    <div class="card">
      <div class="label">${esc(h.kind.toUpperCase())} · ${h.currency}</div>
      <div class="big blurme num" style="font-size:30px;font-weight:750">${money(hv(h), h.currency)}</div>
      <div class="${g>=0?"pos":"neg"} tiny" style="font-weight:600;margin-top:4px">
        ${g>=0?"▲":"▼"} ${money(Math.abs(g), h.currency)} (${((hv(h)/hc(h)-1)*100).toFixed(2)}%) all time
      </div>
      ${sparkline(curve, g >= 0)}
    </div>

    <div class="card">
      <div class="setrow"><div><div class="t">Current price</div><div class="s">Auto-refreshes every 5 min</div></div>
        <div class="blurme" style="font-weight:650">${money(h.price, h.currency)}</div></div>
      <div class="setrow"><div><div class="t">Average price paid</div></div>
        <div class="blurme" style="font-weight:650">${money(h.avg, h.currency)}</div></div>
      <div class="setrow"><div><div class="t">Quantity</div></div>
        <div style="font-weight:650">${h.qty}</div></div>
      <div class="setrow"><div><div class="t">Total cost</div></div>
        <div class="blurme" style="font-weight:650">${money(hc(h), h.currency)}</div></div>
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
          <div class="s">${money(b.spent)} of ${money(b.limit)}</div></div>
        <div class="amt ${b.spent>b.limit?"neg":""}">${money(b.limit-b.spent)}<div class="s">${b.spent>b.limit?"over":"left"}</div></div>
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
      <div class="big blurme num">${money(total.s)}</div>
      <div class="row2">
        <div><div class="label" style="color:rgba(255,255,255,.75)">Of</div><b class="blurme">${money(total.l)}</b></div>
        <div><div class="label" style="color:rgba(255,255,255,.75)">Remaining</div><b class="blurme">${money(total.l-total.s)}</b></div>
      </div>
    </div>
    ${rows}
    <button class="btn" onclick="toast('Budget builder arrives in Phase 2')">+ New budget</button>
  </div>
  ${tabbar()}`;
}

function screenReports() {
  const spend = spendByCat();
  const parts = Object.entries(spend).sort((a,b)=>b[1]-a[1]).map(([id,v]) => ({ name:cat(id).name, value:v, color:cat(id).color }));
  const totalSpend = parts.reduce((s,p)=>s+p.value,0);
  const income = TRANSACTIONS.filter(t=>t.amount>0).reduce((s,t)=>s+t.amount,0);
  const months = [["Jun",1820],["Jul",2040],["Aug",1670],["Sep",2210],["Oct",1985],["Nov",totalSpend]];
  const max = Math.max(...months.map(m=>m[1]));

  return `
  ${statusbar()}
  ${appbar("Reports", "Insights across all wallets")}
  <div class="screen">
    <div class="chips">
      ${["This month","Last month","3 months","Year"].map((c,i)=>`<button class="chip ${i===0?"on":""}">${c}</button>`).join("")}
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>INCOME vs EXPENSES</h2></div>
      <div class="row"><div class="meta"><div class="t">Income</div></div><div class="amt pos blurme">${money(income)}</div></div>
      <div class="row"><div class="meta"><div class="t">Expenses</div></div><div class="amt neg blurme">${money(totalSpend)}</div></div>
      <div class="row"><div class="meta"><div class="t" style="font-weight:700">Net</div></div>
        <div class="amt ${income-totalSpend>=0?"pos":"neg"} blurme">${money(income-totalSpend)}</div></div>
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>SPENDING BY CATEGORY</h2></div>
      <div class="donut-wrap">${donut(parts, money(totalSpend), "spent")}${legend(parts)}</div>
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>MONTHLY TREND</h2></div>
      <div class="bars">
        ${months.map(([k,v]) => `<div class="bar">
          <div class="b" style="height:${(v/max)*100}%"></div><div class="k">${k}</div></div>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="shead" style="margin-top:0"><h2>CASH FLOW FORECAST</h2></div>
      <div class="row"><div class="meta"><div class="t">Upcoming in 30 days</div>
        <div class="s">Rent, subscriptions, gym</div></div>
        <div class="amt neg blurme">${money(-1288.98)}</div></div>
      <div class="row"><div class="meta"><div class="t">Projected balance</div></div>
        <div class="amt blurme">${moneyIn(netWorth()-1288.98)}</div></div>
      <div class="row"><div class="meta"><div class="t">Possible unused subscriptions</div>
        <div class="s">Netflix — no activity in 3 months</div></div>
        <div class="amt warn" style="color:var(--warn)">Review</div></div>
    </div>
  </div>
  ${tabbar()}`;
}

function screenSettings() {
  const sw = (on, fn) => `<div class="switch ${on?"on":""}" onclick="${fn}"><i></i></div>`;
  return `
  ${statusbar()}
  ${appbar("Settings", "Allfold")}
  <div class="screen">
    <div class="shead"><h2>APPEARANCE</h2></div>
    <div class="card">
      <div class="setrow"><div><div class="t">Theme</div><div class="s">Light, dark, system, or Trading 212</div></div></div>
      <div class="chips" style="padding-bottom:4px">
        ${[["light","☀️ Light"],["dark","🌙 Dark"],["system","⚙️ System"],["t212","📈 T212"]].map(([k,l])=>
          `<button class="chip ${S.theme===k?"on":""}" onclick="setTheme('${k}')">${l}</button>`).join("")}
      </div>
      <div class="setrow"><div><div class="t">Display currency</div><div class="s">Wallets convert to this</div></div>
        <select onchange="setCurrency(this.value)" style="background:var(--surface-2);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:8px">
          ${CURRENCIES.map(c=>`<option ${S.currency===c?"selected":""}>${c}</option>`).join("")}
        </select></div>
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
    <div class="tiny muted" style="text-align:center;padding:16px 0">Allfold · Phase 0 prototype</div>
  </div>
  ${tabbar()}`;
}

/* ---------------- sheets ---------------- */
function sheetAdd() {
  return `<div class="scrim" onclick="closeSheet()">
    <div class="sheet" onclick="event.stopPropagation()">
      <div class="grab"></div>
      <h3>Add transaction</h3>
      <div class="tiny muted" style="margin-bottom:14px">Phase 2 will make this real.</div>
      <div class="field"><label>Type</label>
        <select><option>Expense</option><option>Income</option><option>Transfer</option></select></div>
      <div class="field"><label>Amount</label><input placeholder="0.00" inputmode="decimal"></div>
      <div class="field"><label>Account</label>
        <select>${ACCOUNTS.map(a=>`<option>${esc(a.name)} (${a.currency})</option>`).join("")}</select></div>
      <div class="field"><label>Category</label>
        <select>${CATEGORIES.map(c=>`<option>${c.emoji} ${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Payee</label><input placeholder="e.g. Tesco"></div>
      <button class="btn" onclick="closeSheet();toast('Saved (demo)')">Save</button>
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
        <div class="avatar">${i.kind==="Crypto"?"₿":i.kind==="ETF"?"📊":"🏢"}</div>
        <div class="meta"><div class="t">${esc(i.symbol)}</div><div class="s">${esc(i.name)}</div></div>
        <div class="amt"><div class="s">${esc(i.kind)}</div><div class="s">${esc(i.exchange)}</div></div>
      </div>`).join("") : `<div class="tiny muted" style="padding:20px 0;text-align:center">No matches for “${esc(S.q)}”</div>`}
    </div></div>`;
}

/* ---------------- actions ---------------- */
function setTab(t) { S.tab = t; S.route = null; render(); }
function openWallet(id) { S.route = { name:"wallet", id }; render(); }
function openAccount(id) { S.route = { name:"account", id }; render(); }
function openHolding(id) { S.route = { name:"holding", id }; render(); }
function goBack() { S.route = null; render(); }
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
  const html = S.sheet === "add" ? sheetAdd() : sheetInstrument();
  if (!sheetEl) {
    sheetEl = document.createElement("div");
    sheetEl.id = "sheetHost";
    $(".phone").appendChild(sheetEl);
  }
  sheetEl.innerHTML = html;
  if (keepFocus) {
    const i = $("#iq");
    if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
}

function render() {
  applyTheme();
  const body = S.locked ? screenLock() : (() => {
    if (S.route) {
      if (S.route.name === "wallet") return screenWallet(S.route.id);
      if (S.route.name === "account") return screenAccount(S.route.id);
      if (S.route.name === "holding") return screenHolding(S.route.id);
    }
    return { wallets:screenWallets, invest:screenInvest, budgets:screenBudgets, reports:screenReports, settings:screenSettings }[S.tab]();
  })();

  $("#app").innerHTML = `<div class="phone ${S.hidden?"hidden-figures":""}">${body}${S.toast?`<div class="toast">${esc(S.toast)}</div>`:""}</div>`;
  sheetEl = null;
  renderSheet(false);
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
  initFlipToHide();
  render();
});
