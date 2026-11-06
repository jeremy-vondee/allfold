/* ==================================================================
   Allfold — screens
   ==================================================================

   One function per screen, each returning an HTML string. Screens read
   state and call the finance helpers; they never mutate.
*/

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

