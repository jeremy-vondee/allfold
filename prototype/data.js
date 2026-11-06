/* Allfold — Phase 0 prototype demo data (no network, no storage) */

const FX = { GBP: 1, USD: 0.74, EUR: 0.85, NGN: 0.00052, JPY: 0.0049, CHF: 0.92, CAD: 0.54, AUD: 0.49 };

const CURRENCIES = ["GBP","USD","EUR","NGN","JPY","CHF","CAD","AUD"];

const SYMBOL = { GBP:"£", USD:"$", EUR:"€", NGN:"₦", JPY:"¥", CHF:"CHF ", CAD:"C$", AUD:"A$" };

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
  { id:"h8", accountId:"a_coinbase", kind:"Crypto", symbol:"ETH", name:"Ethereum",            qty:0.35, avg:2100, price:2480, currency:"GBP" }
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

const TRANSACTIONS = [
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
  { id:"t12", accountId:"a_chase",  cat:"c_food",  payee:"Shake Shack NYC",  amount:-22.10, date:"2026-10-28" }
];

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
  { id:"p1", payee:"Rent — Deansgate", amount:-1250.00, cat:"c_bills", next:"2026-11-10", freq:"Monthly" },
  { id:"p2", payee:"Netflix",          amount:-12.99,   cat:"c_subs",  next:"2026-12-04", freq:"Monthly", unused:true },
  { id:"p3", payee:"Spotify",          amount:-10.99,   cat:"c_subs",  next:"2026-11-30", freq:"Monthly" },
  { id:"p4", payee:"Gym — PureGym",    amount:-24.99,   cat:"c_health",next:"2026-11-15", freq:"Monthly" },
  { id:"p5", payee:"Salary",           amount:3120.00,  cat:"c_inc",   next:"2026-12-05", freq:"Monthly" }
];

/* ---- helpers ---- */
const toGBP = (v, cur) => v * (FX[cur] ?? 1);
const fmt = (v, cur="GBP") => {
  const s = SYMBOL[cur] ?? (cur + " ");
  const n = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (v < 0 ? "-" : "") + s + n;
};
const fmtShort = (v, cur="GBP") => {
  const s = SYMBOL[cur] ?? (cur + " ");
  const a = Math.abs(v);
  const n = a >= 1000 ? (a/1000).toFixed(a >= 10000 ? 0 : 1) + "k" : a.toFixed(0);
  return (v < 0 ? "-" : "") + s + n;
};
