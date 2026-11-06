/* ==================================================================
   Allfold — finance: derived figures, periods, ledgers
   ==================================================================

   Everything computed from the demo data: account and portfolio totals,
   period ranges, per-currency totals, and the currency ledgers.
*/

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

