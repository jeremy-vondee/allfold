/* ==================================================================
   Allfold — sheets
   ==================================================================

   The bottom sheets: add transaction, add account, add wallet, add
   currency, and the instrument picker.
*/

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

