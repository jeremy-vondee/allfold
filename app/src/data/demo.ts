/* Allfold — demo data.

   The same seed as the web prototype, so figures on screen match and the two
   can be compared side by side. This stands in for the SQLite database the real
   app will read from; the shape is the same, so swapping the source later is a
   change of loader, not of the screens.

   Transaction history is generated from a seeded PRNG rather than hardcoded, so
   the dataset is large enough to be realistic while staying identical on every
   run. */

import type {
  Account, Budget, Category, Holding, Instrument, Planned, Transaction, Transfer, Wallet,
} from '../types.ts';
import { seedRates } from '../logic/rates.ts';
import type { Rates } from '../logic/rates.ts';
import { DEMO_TODAY } from '../logic/finance.ts';

/* ---- Wallets: each groups accounts and shows one converted total ---- */
export const WALLETS: Wallet[] = [
  { id: 'w_everyday', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: 'Spending money' },
  { id: 'w_savings', name: 'Savings', emoji: '🏦', tint: '#12a150', note: 'Goals & buffers' },
  { id: 'w_travel', name: 'Travel', emoji: '✈️', tint: '#7b5cff', note: 'Trips & holiday pots' },
  { id: 'w_invest', name: 'Investments', emoji: '📈', tint: '#00c805', note: 'Portfolio', investment: true },
];

/* ---- Accounts live under exactly one wallet ---- */
export const ACCOUNTS: Account[] = [
  { id: 'a_monzo', walletId: 'w_everyday', name: 'Monzo Current', emoji: '🟠', type: 'Bank', currency: 'GBP', balance: 2841.62 },
  { id: 'a_starling', walletId: 'w_everyday', name: 'Starling', emoji: '🟣', type: 'Bank', currency: 'GBP', balance: 1120.05 },
  { id: 'a_revolut', walletId: 'w_everyday', name: 'Revolut', emoji: '🔵', type: 'Bank', currency: 'EUR', balance: 640.0 },
  { id: 'a_cash', walletId: 'w_everyday', name: 'Cash', emoji: '💵', type: 'Cash', currency: 'GBP', balance: 85.0 },
  { id: 'a_amex', walletId: 'w_everyday', name: 'Amex Gold', emoji: '💠', type: 'Credit card', currency: 'GBP', balance: -418.3 },
  { id: 'a_chase', walletId: 'w_everyday', name: 'Chase USD', emoji: '🏛️', type: 'Bank', currency: 'USD', balance: 950.0 },

  { id: 'a_isa', walletId: 'w_savings', name: 'Cash ISA', emoji: '🏦', type: 'Savings', currency: 'GBP', balance: 12400.0 },
  { id: 'a_prem', walletId: 'w_savings', name: 'Premium Bonds', emoji: '🎟️', type: 'Savings', currency: 'GBP', balance: 5000.0 },
  { id: 'a_ngn', walletId: 'w_savings', name: 'GTBank Naira', emoji: '🇳🇬', type: 'Bank', currency: 'NGN', balance: 1_850_000 },

  { id: 'a_wise', walletId: 'w_travel', name: 'Wise Multi', emoji: '🌍', type: 'Bank', currency: 'EUR', balance: 410.0 },
  { id: 'a_jpy', walletId: 'w_travel', name: 'Japan Pot', emoji: '🇯🇵', type: 'Cash', currency: 'JPY', balance: 52000 },

  { id: 'a_stocks', walletId: 'w_invest', name: 'Stocks & Shares', emoji: '📈', type: 'Investment', currency: 'GBP', balance: 8432.18 },
  { id: 'a_coinbase', walletId: 'w_invest', name: 'Coinbase', emoji: '₿', type: 'Crypto', currency: 'GBP', balance: 1975.4 },
];

/* ---- Investment holdings. `price` stands in for a live quote. ---- */
export const HOLDINGS: Holding[] = [
  { id: 'h1', accountId: 'a_stocks', kind: 'Stock', symbol: 'AAPL', name: 'Apple Inc.', qty: 12, avg: 158.2, price: 171.4, currency: 'USD' },
  { id: 'h2', accountId: 'a_stocks', kind: 'Stock', symbol: 'MSFT', name: 'Microsoft Corp.', qty: 6, avg: 302.1, price: 378.9, currency: 'USD' },
  { id: 'h3', accountId: 'a_stocks', kind: 'ETF', symbol: 'VUSA', name: 'Vanguard S&P 500 (Dist)', qty: 40, avg: 62.15, price: 78.3, currency: 'GBP' },
  { id: 'h4', accountId: 'a_stocks', kind: 'ETF', symbol: 'VWRL', name: 'Vanguard FTSE All-World', qty: 25, avg: 88.4, price: 96.1, currency: 'GBP' },
  { id: 'h5', accountId: 'a_stocks', kind: 'Fund', symbol: 'HSBC-G', name: 'HSBC Global Strategy', qty: 120, avg: 1.85, price: 2.04, currency: 'GBP' },
  { id: 'h6', accountId: 'a_stocks', kind: 'Money market', symbol: 'CSH2', name: 'Money Market ETF', qty: 50, avg: 10.02, price: 10.09, currency: 'GBP' },
  { id: 'h7', accountId: 'a_coinbase', kind: 'Crypto', symbol: 'BTC', name: 'Bitcoin', qty: 0.0125, avg: 38200, price: 51400, currency: 'GBP' },
  { id: 'h8', accountId: 'a_coinbase', kind: 'Crypto', symbol: 'ETH', name: 'Ethereum', qty: 0.35, avg: 2100, price: 2480, currency: 'GBP' },
  { id: 'h9', accountId: 'a_stocks', kind: 'Stock', symbol: 'TSLA', name: 'Tesla Inc.', qty: 5, avg: 312.5, price: 241.8, currency: 'USD' },
  { id: 'h10', accountId: 'a_stocks', kind: 'Stock', symbol: 'BP', name: 'BP plc', qty: 200, avg: 5.42, price: 4.18, currency: 'GBP' },
];

/* ---- Searchable instrument catalogue.

   A stand-in for a real search API. When live quotes are wired up, this is the
   list that gets replaced by a provider query — the screen around it does not
   need to change. ---- */
export const INSTRUMENTS: Instrument[] = [
  { symbol: 'AAPL', name: 'Apple Inc.', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'GOOGL', name: 'Alphabet Inc. Class A', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'META', name: 'Meta Platforms Inc.', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'TSLA', name: 'Tesla Inc.', kind: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'VOD', name: 'Vodafone Group plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'SHEL', name: 'Shell plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'AZN', name: 'AstraZeneca plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'HSBA', name: 'HSBC Holdings plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'LLOY', name: 'Lloyds Banking Group plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'BP', name: 'BP plc', kind: 'Stock', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'ASML', name: 'ASML Holding N.V.', kind: 'Stock', currency: 'EUR', exchange: 'AMS' },
  { symbol: 'SAP', name: 'SAP SE', kind: 'Stock', currency: 'EUR', exchange: 'XETRA' },
  { symbol: 'VUSA', name: 'Vanguard S&P 500 UCITS ETF', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'VWRL', name: 'Vanguard FTSE All-World', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'VUAG', name: 'Vanguard S&P 500 Acc', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'EQQQ', name: 'Invesco EQQQ Nasdaq-100', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'IUSA', name: 'iShares Core S&P 500', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'CSH2', name: 'Lyxor Smart Cash (Money Mkt)', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'ERNS', name: 'iShares £ Ultrashort Bond', kind: 'ETF', currency: 'GBP', exchange: 'LSE' },
  { symbol: 'BTC', name: 'Bitcoin', kind: 'Crypto', currency: 'GBP', exchange: 'Crypto' },
  { symbol: 'ETH', name: 'Ethereum', kind: 'Crypto', currency: 'GBP', exchange: 'Crypto' },
  { symbol: 'SOL', name: 'Solana', kind: 'Crypto', currency: 'GBP', exchange: 'Crypto' },
];

/* Tickers with a real logo in the prototype's asset set. Anything else falls
   back to a monogram badge, which is the common case, not an error. */
export const LOGO_SYMBOLS = new Set([
  'AAPL', 'AMZN', 'ASML', 'AZN', 'BP', 'BTC', 'GOOGL', 'META',
  'MSFT', 'NVDA', 'SAP', 'SHEL', 'SOL', 'TSLA', 'VOD',
]);

export const CATEGORIES: Category[] = [
  { id: 'c_food', name: 'Food & Dining', emoji: '🍽️', color: '#f5a524' },
  { id: 'c_groc', name: 'Groceries', emoji: '🛒', color: '#12a150' },
  { id: 'c_trans', name: 'Transport', emoji: '🚇', color: '#2f6bff' },
  { id: 'c_bills', name: 'Bills & Utilities', emoji: '💡', color: '#7b5cff' },
  { id: 'c_shop', name: 'Shopping', emoji: '🛍️', color: '#ff6b9d' },
  { id: 'c_health', name: 'Health', emoji: '💊', color: '#00b8d9' },
  { id: 'c_subs', name: 'Subscriptions', emoji: '🔁', color: '#e5484d' },
  { id: 'c_inc', name: 'Income', emoji: '💰', color: '#12a150' },
];

export const ACCOUNT_TYPES: Account['type'][] = [
  'Bank', 'Cash', 'Credit card', 'Savings', 'Investment', 'Crypto', 'Loan', 'Asset', 'Other',
];

/* ---- Transaction history ---- */

/** A small seeded PRNG, so the generated history is identical on every run. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hand-written transactions for the current month, so the figures the demo
    opens on are recognisable rather than random. */
const CURATED_TX: Transaction[] = [
  { id: 't1', accountId: 'a_monzo', date: '2026-11-05', amount: -64.2, cat: 'c_groc', payee: 'Tesco' },
  { id: 't2', accountId: 'a_monzo', date: '2026-11-04', amount: -12.5, cat: 'c_food', payee: 'Pret A Manger' },
  { id: 't3', accountId: 'a_monzo', date: '2026-11-03', amount: -3.2, cat: 'c_trans', payee: 'TfL' },
  { id: 't4', accountId: 'a_starling', date: '2026-11-01', amount: -1250, cat: 'c_bills', payee: 'Rent — Deansgate' },
  { id: 't5', accountId: 'a_monzo', date: '2026-11-02', amount: 3120, cat: 'c_inc', payee: 'Salary' },
  { id: 't6', accountId: 'a_revolut', date: '2026-11-03', amount: -48.9, cat: 'c_food', payee: 'Dishoom' },
  { id: 't7', accountId: 'a_ngn', date: '2026-11-02', amount: -45000, cat: 'c_bills', payee: 'Lekki rent top-up' },
  { id: 't8', accountId: 'a_chase', date: '2026-11-04', amount: -89.99, cat: 'c_shop', payee: 'Amazon' },
];

/** Generate roughly 30 months of history, so comparisons across months and
    years are real rather than empty. */
function buildHistory(): Transaction[] {
  const rnd = mulberry32(20261106);
  const out: Transaction[] = [];
  const payees: Record<string, string[]> = {
    c_groc: ['Tesco', "Sainsbury's", 'Waitrose', 'Aldi', 'Lidl'],
    c_food: ['Pret A Manger', 'Dishoom', "Nando's", 'Wagamama', 'Franco Manca'],
    c_trans: ['TfL', 'Uber', 'Trainline', 'Shell', 'National Rail'],
    c_bills: ['Octopus Energy', 'Thames Water', 'BT Broadband', 'Council Tax'],
    c_shop: ['Zara', 'Uniqlo', 'Amazon', 'John Lewis', 'Argos'],
    c_health: ['Boots', 'PureGym', 'Nuffield Health'],
    c_subs: ['Netflix', 'Spotify', 'iCloud+', 'Disney+'],
  };
  // Roughly what a month looks like, per category.
  const shape: [string, number, number][] = [
    ['c_groc', 8, 55], ['c_food', 10, 22], ['c_trans', 6, 18],
    ['c_bills', 3, 90], ['c_shop', 4, 45], ['c_health', 2, 30], ['c_subs', 3, 12],
  ];
  const accounts = ['a_monzo', 'a_starling', 'a_cash'];
  const today = new Date(2026, 10, 6);

  for (let monthsBack = 30; monthsBack >= 0; monthsBack--) {
    const base = new Date(today.getFullYear(), today.getMonth() - monthsBack, 1);
    const y = base.getFullYear();
    const m = base.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();

    // Salary, on roughly the 1st.
    out.push({
      id: `g_sal_${y}_${m}`,
      accountId: 'a_monzo',
      date: `${y}-${String(m + 1).padStart(2, '0')}-01`,
      amount: 3120,
      cat: 'c_inc',
      payee: 'Salary',
    });

    for (const [cat, count, typical] of shape) {
      const n = Math.max(1, Math.round(count * (0.7 + rnd() * 0.6)));
      for (let i = 0; i < n; i++) {
        const day = 1 + Math.floor(rnd() * daysInMonth);
        const amount = -(typical * (0.4 + rnd() * 1.3));
        const payeeList = payees[cat];
        out.push({
          id: `g_${cat}_${y}_${m}_${i}`,
          accountId: accounts[Math.floor(rnd() * accounts.length)],
          date: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          amount: Math.round(amount * 100) / 100,
          cat,
          payee: payeeList[Math.floor(rnd() * payeeList.length)],
        });
      }
    }
  }
  return out;
}

export const TRANSACTIONS: Transaction[] = [...CURATED_TX, ...buildHistory()];

/* ---- Transfers: the same history, seen as moves between accounts.

   Two of these cross a currency on purpose, so the app opens on the case that
   is easiest to get wrong: pounds leave one account and euros or yen arrive in
   another, each leg stored in its own currency. The account balances above
   already account for these, so they are history rather than something the
   demo data applies on top. ---- */
export const TRANSFERS: Transfer[] = [
  { id: 'x1', date: '2026-10-01', fromAccountId: 'a_monzo', toAccountId: 'a_isa', fromAmount: 1000, toAmount: 1000, rate: 1, note: 'Monthly saving' },
  { id: 'x2', date: '2026-10-15', fromAccountId: 'a_monzo', toAccountId: 'a_revolut', fromAmount: 500, toAmount: 575, rate: 1.15, note: 'Top up for Berlin' },
  { id: 'x3', date: '2026-10-20', fromAccountId: 'a_monzo', toAccountId: 'a_jpy', fromAmount: 300, toAmount: 58000, rate: 193.3333, note: 'Japan pot' },
];

export const BUDGETS: Budget[] = [
  { id: 'b1', cat: 'c_groc', limit: 320, spent: 184.22 },
  { id: 'b2', cat: 'c_food', limit: 200, spent: 196.85 },
  { id: 'b3', cat: 'c_trans', limit: 150, spent: 64.1 },
  { id: 'b4', cat: 'c_subs', limit: 45, spent: 52.98 },
  { id: 'b5', cat: 'c_shop', limit: 180, spent: 59.99 },
];

export const PLANNED: Planned[] = [
  { id: 'p1', payee: 'Rent — Deansgate', amount: -1250.0, currency: 'GBP', cat: 'c_bills', next: '2026-11-10', freq: 'Monthly' },
  { id: 'p2', payee: 'Netflix', amount: -12.99, currency: 'GBP', cat: 'c_subs', next: '2026-12-04', freq: 'Monthly', unused: true },
  { id: 'p3', payee: 'Spotify', amount: -10.99, currency: 'GBP', cat: 'c_subs', next: '2026-11-30', freq: 'Monthly' },
  { id: 'p4', payee: 'Gym — PureGym', amount: -24.99, currency: 'GBP', cat: 'c_health', next: '2026-11-15', freq: 'Monthly' },
  { id: 'p5', payee: 'Salary', amount: 3120.0, currency: 'GBP', cat: 'c_inc', next: '2026-12-05', freq: 'Monthly' },
  { id: 'p6', payee: 'Rent — Lekki', amount: -450000.0, currency: 'NGN', cat: 'c_bills', next: '2026-11-08', freq: 'Monthly' },
  { id: 'p7', payee: 'Airtime & data', amount: -15000.0, currency: 'NGN', cat: 'c_bills', next: '2026-11-12', freq: 'Monthly' },
  { id: 'p8', payee: 'Salary — Lagos', amount: 600000.0, currency: 'NGN', cat: 'c_inc', next: '2026-11-28', freq: 'Monthly' },
  { id: 'p9', payee: 'Rent — Brooklyn', amount: -800.0, currency: 'USD', cat: 'c_bills', next: '2026-11-09', freq: 'Monthly' },
  { id: 'p10', payee: 'iCloud+', amount: -2.99, currency: 'USD', cat: 'c_subs', next: '2026-12-01', freq: 'Monthly', unused: true },
  { id: 'p11', payee: 'Rent — Berlin', amount: -650.0, currency: 'EUR', cat: 'c_bills', next: '2026-11-11', freq: 'Monthly' },
  { id: 'p12', payee: 'Rent — Osaka', amount: -85000.0, currency: 'JPY', cat: 'c_bills', next: '2026-11-07', freq: 'Monthly' },
  // Beyond the 30-day window, so "next 30 days" means something.
  { id: 'p13', payee: 'Car insurance', amount: -186.4, currency: 'GBP', cat: 'c_bills', next: '2027-01-15', freq: 'Quarterly' },
  { id: 'p14', payee: 'Domain renewal', amount: -11.99, currency: 'GBP', cat: 'c_subs', next: '2026-12-20', freq: 'Yearly' },
  { id: 'p15', payee: 'Amex statement', amount: -640.0, currency: 'USD', cat: 'c_bills', next: '2026-12-28', freq: 'Monthly' },
];

/** The demo dataset in the shape the finance logic expects.

    `rates` defaults to the seed table so a test or a first render has something
    usable immediately; the app replaces it with live rates once they arrive. */
export function demoData(displayCurrency = 'GBP', rates: Rates = seedRates()) {
  return {
    wallets: WALLETS,
    accounts: ACCOUNTS,
    holdings: HOLDINGS,
    categories: CATEGORIES,
    transactions: TRANSACTIONS,
    transfers: TRANSFERS,
    budgets: BUDGETS,
    planned: PLANNED,
    displayCurrency,
    rates,
    today: DEMO_TODAY,
  };
}
