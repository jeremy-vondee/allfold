/* ==================================================================
   Allfold — shared UI: icons, partials, badges
   ==================================================================

   The pieces every screen is built from: DOM/text helpers, the icon set,
   the status bar, app bar and tab bar, ticker badges, and the toast.
*/

const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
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

function toast(msg) {
  S.toast = msg;
  render();
  setTimeout(() => { S.toast = null; render(); }, 1600);
}

