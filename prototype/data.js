/* Allfold — Phase 0 prototype demo data (no network, no storage) */

const FX = { GBP: 1, USD: 0.74, EUR: 0.85, NGN: 0.00052, JPY: 0.0049, CHF: 0.92, CAD: 0.54, AUD: 0.49 };

const CURRENCIES = ["GBP","USD","EUR","NGN","JPY","CHF","CAD","AUD"];

/* Currency metadata for the "add a currency" picker.
   `after` means the symbol is written after the amount (as in ₦ and ¥). */
const CURRENCY_INFO = {
  GBP:{ symbol:"£",   name:"British Pound",     flag:"🇬🇧" },
  USD:{ symbol:"$",   name:"US Dollar",         flag:"🇺🇸" },
  EUR:{ symbol:"€",   name:"Euro",              flag:"🇪🇺" },
  NGN:{ symbol:"₦",   name:"Nigerian Naira",    flag:"🇳🇬", after:true },
  JPY:{ symbol:"¥",   name:"Japanese Yen",      flag:"🇯🇵", after:true },
  CHF:{ symbol:"CHF", name:"Swiss Franc",       flag:"🇨🇭" },
  CAD:{ symbol:"C$",  name:"Canadian Dollar",   flag:"🇨🇦" },
  AUD:{ symbol:"A$",  name:"Australian Dollar", flag:"🇦🇺" },
  INR:{ symbol:"₹",   name:"Indian Rupee",      flag:"🇮🇳" },
  CNY:{ symbol:"¥",   name:"Chinese Yuan",      flag:"🇨🇳" },
  ZAR:{ symbol:"R",   name:"South African Rand",flag:"🇿🇦" },
  KES:{ symbol:"KSh", name:"Kenyan Shilling",   flag:"🇰🇪" },
  GHS:{ symbol:"GH₵", name:"Ghanaian Cedi",     flag:"🇬🇭" },
  AED:{ symbol:"AED", name:"UAE Dirham",        flag:"🇦🇪" },
  SEK:{ symbol:"kr",  name:"Swedish Krona",     flag:"🇸🇪" },
  NOK:{ symbol:"kr",  name:"Norwegian Krone",   flag:"🇳🇴" },
  DKK:{ symbol:"kr",  name:"Danish Krone",      flag:"🇩🇰" },
  PLN:{ symbol:"zł",  name:"Polish Zloty",      flag:"🇵🇱" },
  TRY:{ symbol:"₺",   name:"Turkish Lira",      flag:"🇹🇷" },
  BRL:{ symbol:"R$",  name:"Brazilian Real",    flag:"🇧🇷" },
  MXN:{ symbol:"MX$", name:"Mexican Peso",      flag:"🇲🇽" },
  SGD:{ symbol:"S$",  name:"Singapore Dollar",  flag:"🇸🇬" },
  HKD:{ symbol:"HK$", name:"Hong Kong Dollar",  flag:"🇭🇰" },
  NZD:{ symbol:"NZ$", name:"New Zealand Dollar",flag:"🇳🇿" }
};

const SYMBOL = Object.fromEntries(Object.entries(CURRENCY_INFO).map(([k,v]) => [k, v.symbol + (v.after ? "" : " ")]));
/* Currencies where the symbol is written after the amount, as in en-NG and ja-JP */
const SYMBOL_AFTER = Object.fromEntries(Object.entries(CURRENCY_INFO).filter(([,v]) => v.after).map(([k]) => [k, true]));

/* ---- Wallets: each groups accounts, shows a converted total ---- */
const WALLETS = [
  { id:"w_everyday", name:"Everyday", emoji:"💳", tint:"#2f6bff", note:"Spending money" },
  { id:"w_savings",  name:"Savings",  emoji:"🏦", tint:"#12a150", note:"Goals & buffers" },
  { id:"w_travel",   name:"Travel",   emoji:"✈️", tint:"#7b5cff", note:"Trips & holiday pots" },
  { id:"w_invest",   name:"Investments", emoji:"📈", tint:"#00c805", note:"Portfolio", investment:true }
];

/* ---- Accounts live under a wallet ---- */
const ACCOUNTS = [
  { id:"a_monzo",   walletId:"w_everyday", name:"Monzo Current",  emoji:"🟠", type:"Bank",        currency:"GBP", balance:2841.62 },
  { id:"a_starling",walletId:"w_everyday", name:"Starling",       emoji:"🟣", type:"Bank",        currency:"GBP", balance:1120.05 },
  { id:"a_revolut", walletId:"w_everyday", name:"Revolut",        emoji:"🔵", type:"Bank",        currency:"EUR", balance:640.00 },
  { id:"a_cash",    walletId:"w_everyday", name:"Cash",           emoji:"💵", type:"Cash",        currency:"GBP", balance:85.00 },
  { id:"a_amex",    walletId:"w_everyday", name:"Amex Gold",      emoji:"💠", type:"Credit card", currency:"GBP", balance:-418.30 },
  { id:"a_chase",   walletId:"w_everyday", name:"Chase USD",      emoji:"🏛️", type:"Bank",        currency:"USD", balance:950.00 },

  { id:"a_isa",     walletId:"w_savings",  name:"Cash ISA",       emoji:"🏦", type:"Savings",     currency:"GBP", balance:12400.00 },
  { id:"a_prem",    walletId:"w_savings",  name:"Premium Bonds",  emoji:"🎟️", type:"Savings",     currency:"GBP", balance:5000.00 },
  { id:"a_ngn",     walletId:"w_savings",  name:"GTBank Naira",   emoji:"🇳🇬", type:"Bank",        currency:"NGN", balance:1850000 },

  { id:"a_wise",    walletId:"w_travel",   name:"Wise Multi",     emoji:"🌍", type:"Bank",        currency:"EUR", balance:410.00 },
  { id:"a_jpy",     walletId:"w_travel",   name:"Japan Pot",      emoji:"🇯🇵", type:"Cash",        currency:"JPY", balance:52000 },

  { id:"a_t212",    walletId:"w_invest",   name:"Trading 212",    emoji:"📈", type:"Investment",  currency:"GBP", balance:8432.18 },
  { id:"a_coinbase",walletId:"w_invest",   name:"Coinbase",       emoji:"₿",  type:"Crypto",      currency:"GBP", balance:1975.40 }
];

/* ---- Investment holdings (manual) ---- */
const HOLDINGS = [
  { id:"h1", accountId:"a_t212", kind:"Stock", symbol:"AAPL", name:"Apple Inc.",              qty:12,  avg:158.20, price:171.40, currency:"USD" },
  { id:"h2", accountId:"a_t212", kind:"Stock", symbol:"MSFT", name:"Microsoft Corp.",         qty:6,   avg:302.10, price:378.90, currency:"USD" },
  { id:"h3", accountId:"a_t212", kind:"ETF",   symbol:"VUSA", name:"Vanguard S&P 500 (Dist)", qty:40,  avg:62.15,  price:78.30,  currency:"GBP" },
  { id:"h4", accountId:"a_t212", kind:"ETF",   symbol:"VWRL", name:"Vanguard FTSE All-World", qty:25,  avg:88.40,  price:96.10,  currency:"GBP" },
  { id:"h5", accountId:"a_t212", kind:"Fund",  symbol:"HSBC-G",name:"HSBC Global Strategy",    qty:120, avg:1.85,   price:2.04,   currency:"GBP" },
  { id:"h6", accountId:"a_t212", kind:"Money market", symbol:"CSH2", name:"Money Market ETF", qty:50, avg:10.02, price:10.09, currency:"GBP" },
  { id:"h7", accountId:"a_coinbase", kind:"Crypto", symbol:"BTC", name:"Bitcoin",             qty:0.0125, avg:38200, price:51400, currency:"GBP" },
  { id:"h8", accountId:"a_coinbase", kind:"Crypto", symbol:"ETH", name:"Ethereum",            qty:0.35, avg:2100, price:2480, currency:"GBP" },
  { id:"h9", accountId:"a_t212", kind:"Stock", symbol:"TSLA", name:"Tesla Inc.",              qty:5,  avg:312.50, price:241.80, currency:"USD" },
  { id:"h10",accountId:"a_t212", kind:"Stock", symbol:"BP",   name:"BP plc",                  qty:200, avg:5.42,   price:4.18,   currency:"GBP" }
];

/* ---- Searchable instrument catalogue (stand-in for a stock/ETF search API) ---- */
const INSTRUMENTS = [
  { symbol:"AAPL",  name:"Apple Inc.",                    kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"MSFT",  name:"Microsoft Corporation",         kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"NVDA",  name:"NVIDIA Corporation",            kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"AMZN",  name:"Amazon.com Inc.",               kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"GOOGL", name:"Alphabet Inc. Class A",         kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"META",  name:"Meta Platforms Inc.",           kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"TSLA",  name:"Tesla Inc.",                    kind:"Stock", currency:"USD", exchange:"NASDAQ" },
  { symbol:"VOD",   name:"Vodafone Group plc",            kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"SHEL",  name:"Shell plc",                     kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"AZN",   name:"AstraZeneca plc",               kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"HSBA",  name:"HSBC Holdings plc",             kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"LLOY",  name:"Lloyds Banking Group plc",      kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"BP",    name:"BP plc",                        kind:"Stock", currency:"GBP", exchange:"LSE" },
  { symbol:"ASML",  name:"ASML Holding N.V.",             kind:"Stock", currency:"EUR", exchange:"AMS" },
  { symbol:"SAP",   name:"SAP SE",                        kind:"Stock", currency:"EUR", exchange:"XETRA" },
  { symbol:"VUSA",  name:"Vanguard S&P 500 UCITS ETF",    kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"VWRL",  name:"Vanguard FTSE All-World",       kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"VUAG",  name:"Vanguard S&P 500 Acc",          kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"EQQQ",  name:"Invesco EQQQ Nasdaq-100",       kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"IUSA",  name:"iShares Core S&P 500",          kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"CSH2",  name:"Lyxor Smart Cash (Money Mkt)",  kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"ERNS",  name:"iShares £ Ultrashort Bond",     kind:"ETF",   currency:"GBP", exchange:"LSE" },
  { symbol:"BTC",   name:"Bitcoin",                       kind:"Crypto",currency:"GBP", exchange:"Crypto" },
  { symbol:"ETH",   name:"Ethereum",                      kind:"Crypto",currency:"GBP", exchange:"Crypto" },
  { symbol:"SOL",   name:"Solana",                        kind:"Crypto",currency:"GBP", exchange:"Crypto" }
];

/* Tickers we have a real logo file for, in prototype/logos/. Anything else
   falls back to a monogram badge. 10 of the 25 catalogue symbols have no logo
   at the provider we pulled from — the index ETFs and most of the crypto. */
const LOGO_SYMBOLS = new Set(['AAPL', 'AMZN', 'ASML', 'AZN', 'BP', 'BTC', 'GOOGL', 'META', 'MSFT', 'NVDA', 'SAP', 'SHEL', 'SOL', 'TSLA', 'VOD']);

/* ---- Transactions ---- */
const CATEGORIES = [
  { id:"c_food",   name:"Food & Dining", emoji:"🍽️", color:"#f5a524" },
  { id:"c_groc",   name:"Groceries",     emoji:"🛒", color:"#12a150" },
  { id:"c_trans",  name:"Transport",     emoji:"🚇", color:"#2f6bff" },
  { id:"c_bills",  name:"Bills & Utilities", emoji:"💡", color:"#7b5cff" },
  { id:"c_shop",   name:"Shopping",      emoji:"🛍️", color:"#ff6b9d" },
  { id:"c_health", name:"Health",        emoji:"💊", color:"#00b8d9" },
  { id:"c_subs",   name:"Subscriptions", emoji:"🔁", color:"#e5484d" },
  { id:"c_inc",    name:"Income",        emoji:"💰", color:"#12a150" }
];

/* ---- Account types — general, user picks one when adding an account ---- */
const ACCOUNT_TYPES = ["Bank","Cash","Credit card","Savings","Investment","Crypto","Loan","Asset","Other"];

/* ---- Transactions. `amount` is in the ACCOUNT's own currency and is never converted.
       A transaction keeps the currency it was made in. ---- */
const CURATED_TX = [
  { id:"t1",  accountId:"a_monzo",  cat:"c_groc",  payee:"Tesco",            amount:-42.18, date:"2026-11-06", note:"Weekly shop" },
  { id:"t2",  accountId:"a_monzo",  cat:"c_trans", payee:"TfL",              amount:-8.40,  date:"2026-11-06" },
  { id:"t3",  accountId:"a_starling",cat:"c_inc",  payee:"Salary — Acme Ltd", amount:3120.00,date:"2026-11-05" },
  { id:"t4",  accountId:"a_monzo",  cat:"c_food",  payee:"Pret A Manger",    amount:-9.85,  date:"2026-11-05" },
  { id:"t5",  accountId:"a_amex",   cat:"c_subs",  payee:"Netflix",          amount:-12.99, date:"2026-11-04" },
  { id:"t6",  accountId:"a_monzo",  cat:"c_bills", payee:"Octopus Energy",    amount:-68.30, date:"2026-11-03" },
  { id:"t7",  accountId:"a_revolut",cat:"c_shop",  payee:"Zara",             amount:-59.99, date:"2026-11-02" },
  { id:"t8",  accountId:"a_monzo",  cat:"c_food",  payee:"Dishoom",          amount:-54.20, date:"2026-11-01" },
  { id:"t9",  accountId:"a_cash",   cat:"c_health",payee:"Boots Pharmacy",   amount:-14.60, date:"2026-10-31" },
  { id:"t10", accountId:"a_amex",   cat:"c_subs",  payee:"Spotify",          amount:-10.99, date:"2026-10-30" },
  { id:"t11", accountId:"a_monzo",  cat:"c_groc",  payee:"Sainsbury's",      amount:-31.44, date:"2026-10-29" },
  { id:"t12", accountId:"a_chase",  cat:"c_food",  payee:"Shake Shack NYC",  amount:-22.10, date:"2026-10-28" },
  { id:"t13", accountId:"a_revolut",cat:"c_food",  payee:"Café de Flore",    amount:-18.40, date:"2026-10-24" },
  { id:"t14", accountId:"a_jpy",    cat:"c_food",  payee:"Ichiran Ramen",    amount:-1850,  date:"2026-10-19" },
  { id:"t15", accountId:"a_ngn",    cat:"c_groc",  payee:"Shoprite Lagos",   amount:-24500, date:"2026-10-14" },
  { id:"t16", accountId:"a_ngn",    cat:"c_inc",   payee:"Family transfer",  amount:150000, date:"2026-10-12" },
  { id:"t17", accountId:"a_wise",   cat:"c_trans", payee:"Ryanair",          amount:-74.99, date:"2026-10-09" },
  { id:"t18", accountId:"a_jpy",    cat:"c_shop",  payee:"Don Quijote",      amount:-6400,  date:"2026-10-08" },
  { id:"t19", accountId:"a_starling",cat:"c_inc",  payee:"Freelance — Studio",amount:640.00,date:"2026-10-07" },
  { id:"t20", accountId:"a_chase",  cat:"c_shop",  payee:"Apple Store NYC",  amount:-249.00,date:"2026-10-05" }
];

/* Deterministic pseudo-random so the prototype shows the same history every load */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* Generate ~30 months of history so comparisons across months and years are real */
function buildHistory() {
  const rnd = mulberry32(20261106);
  const out = [];
  const payees = {
    c_groc:  ["Tesco","Sainsbury's","Waitrose","Aldi","Lidl"],
    c_food:  ["Pret A Manger","Dishoom","Nando's","Wagamama","Franco Manca"],
    c_trans: ["TfL","Uber","Trainline","Shell","National Rail"],
    c_bills: ["Octopus Energy","Thames Water","BT Broadband","Council Tax"],
    c_shop:  ["Zara","Uniqlo","Amazon","John Lewis","Argos"],
    c_health:["Boots Pharmacy","PureGym","Dentist","Specsavers"],
    c_subs:  ["Netflix","Spotify","iCloud+","Disney+","Audible"]
  };
  // accounts that carry regular spending, with a monthly volume
  const spenders = [
    { id:"a_monzo",   n:14 }, { id:"a_amex",  n:5 },
    { id:"a_revolut", n:3 },  { id:"a_chase", n:2 },
    { id:"a_cash",    n:3 },  { id:"a_ngn",   n:2 },
    { id:"a_jpy",     n:1 },  { id:"a_wise",  n:1 }
  ];
  const cats = ["c_groc","c_food","c_trans","c_bills","c_shop","c_health","c_subs"];

  for (let back = 29; back >= 0; back--) {
    const d = new Date(2026, 10, 6);
    d.setMonth(d.getMonth() - back);
    const y = d.getFullYear(), m = d.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const pad = n => String(n).padStart(2, "0");
    const stamp = day => `${y}-${pad(m + 1)}-${pad(Math.min(day, daysInMonth))}`;

    // salary — always GBP, into Starling
    out.push({ id:`h_${y}_${m}_sal`, accountId:"a_starling", cat:"c_inc",
      payee:"Salary — Acme Ltd", amount:+(3020 + Math.round(rnd()*160)).toFixed(2), date:stamp(5) });

    // occasional second income, in its own currency
    if (rnd() < 0.35) out.push({ id:`h_${y}_${m}_fre`, accountId:"a_starling", cat:"c_inc",
      payee:"Freelance — Studio", amount:+(380 + Math.round(rnd()*520)).toFixed(2), date:stamp(18) });
    if (rnd() < 0.3) out.push({ id:`h_${y}_${m}_ngn`, accountId:"a_ngn", cat:"c_inc",
      payee:"Family transfer", amount:Math.round(80000 + rnd()*120000), date:stamp(12) });

    // recurring bills, GBP
    out.push({ id:`h_${y}_${m}_rent`, accountId:"a_monzo", cat:"c_bills",
      payee:"Rent — Deansgate", amount:-1250, date:stamp(1) });
    ["Netflix","Spotify","iCloud+"].forEach((p, i) => {
      out.push({ id:`h_${y}_${m}_sub${i}`, accountId:"a_amex", cat:"c_subs",
        payee:p, amount:-[12.99,10.99,2.99][i], date:stamp(4 + i * 6) });
    });

    // everyday spending
    spenders.forEach(sp => {
      const acc = ACCOUNTS.find(a => a.id === sp.id);
      for (let k = 0; k < sp.n; k++) {
        const c = cats[Math.floor(rnd() * cats.length)];
        const base = { c_groc:38, c_food:22, c_trans:14, c_bills:62, c_shop:55, c_health:19, c_subs:11 }[c];
        let amt = -(base * (0.45 + rnd() * 1.6));
        // scale to the account's currency so amounts look native
        if (acc.currency === "NGN") amt *= 900;
        if (acc.currency === "JPY") amt *= 190;
        if (acc.currency === "USD") amt *= 1.3;
        if (acc.currency === "EUR") amt *= 1.15;
        const list = payees[c];
        out.push({
          id:`h_${y}_${m}_${sp.id}_${k}`,
          accountId: sp.id, cat: c,
          payee: list[Math.floor(rnd() * list.length)],
          amount: acc.currency === "NGN" || acc.currency === "JPY" ? Math.round(amt) : +amt.toFixed(2),
          date: stamp(2 + Math.floor(rnd() * (daysInMonth - 3)))
        });
      }
    });
  }
  return out;
}

const TRANSACTIONS = [...CURATED_TX, ...buildHistory()];
const TX_CURRENCY = t => acct(t.accountId).currency;

/* ---- Budgets ---- */
const BUDGETS = [
  { id:"b1", cat:"c_groc",  limit:320, spent:184.22 },
  { id:"b2", cat:"c_food",  limit:200, spent:196.85 },
  { id:"b3", cat:"c_trans", limit:150, spent:64.10 },
  { id:"b4", cat:"c_subs",  limit:45,  spent:52.98 },
  { id:"b5", cat:"c_shop",  limit:180, spent:59.99 }
];

/* ---- Planned / recurring payments ---- */
const PLANNED = [
  { id:"p1",  payee:"Rent — Deansgate",  amount:-1250.00,   currency:"GBP", cat:"c_bills", next:"2026-11-10", freq:"Monthly" },
  { id:"p2",  payee:"Netflix",           amount:-12.99,     currency:"GBP", cat:"c_subs",  next:"2026-12-04", freq:"Monthly", unused:true },
  { id:"p3",  payee:"Spotify",           amount:-10.99,     currency:"GBP", cat:"c_subs",  next:"2026-11-30", freq:"Monthly" },
  { id:"p4",  payee:"Gym — PureGym",     amount:-24.99,     currency:"GBP", cat:"c_health",next:"2026-11-15", freq:"Monthly" },
  { id:"p5",  payee:"Salary",            amount:3120.00,    currency:"GBP", cat:"c_inc",   next:"2026-12-05", freq:"Monthly" },
  { id:"p6",  payee:"Rent — Lekki",      amount:-450000.00, currency:"NGN", cat:"c_bills", next:"2026-11-08", freq:"Monthly" },
  { id:"p7",  payee:"Airtime & data",    amount:-15000.00,  currency:"NGN", cat:"c_bills", next:"2026-11-12", freq:"Monthly" },
  { id:"p8",  payee:"Salary — Lagos",    amount:600000.00,  currency:"NGN", cat:"c_inc",   next:"2026-11-28", freq:"Monthly" },
  { id:"p9",  payee:"Rent — Brooklyn",   amount:-800.00,    currency:"USD", cat:"c_bills", next:"2026-11-09", freq:"Monthly" },
  { id:"p10", payee:"iCloud+",           amount:-2.99,      currency:"USD", cat:"c_subs",  next:"2026-12-01", freq:"Monthly", unused:true },
  { id:"p11", payee:"Rent — Berlin",     amount:-650.00,    currency:"EUR", cat:"c_bills", next:"2026-11-11", freq:"Monthly" },
  { id:"p12", payee:"Rent — Osaka",      amount:-85000.00,  currency:"JPY", cat:"c_bills", next:"2026-11-07", freq:"Monthly" },
  // beyond the 30-day forecast window, so "next 30 days" means something
  { id:"p13", payee:"Car insurance",     amount:-186.40,    currency:"GBP", cat:"c_bills", next:"2027-01-15", freq:"Quarterly" },
  { id:"p14", payee:"Domain renewal",    amount:-11.99,     currency:"GBP", cat:"c_subs",  next:"2026-12-20", freq:"Yearly" },
  { id:"p15", payee:"Amex statement",    amount:-640.00,    currency:"USD", cat:"c_bills", next:"2026-12-28", freq:"Monthly" }
];

/* ---- helpers ---- */
const toGBP = (v, cur) => v * (FX[cur] ?? 1);
const fmt = (v, cur="GBP") => {
  const s = (SYMBOL[cur] ?? (cur + " ")).trim();
  const n = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = v < 0 ? "-" : "";
  return SYMBOL_AFTER[cur] ? `${sign}${n} ${s}` : `${sign}${s}${n}`;
};
const fmtShort = (v, cur="GBP") => {
  const s = (SYMBOL[cur] ?? (cur + " ")).trim();
  const a = Math.abs(v);
  const n = a >= 1000 ? (a/1000).toFixed(a >= 10000 ? 0 : 1) + "k" : a.toFixed(0);
  const sign = v < 0 ? "-" : "";
  return SYMBOL_AFTER[cur] ? `${sign}${n} ${s}` : `${sign}${s}${n}`;
};
