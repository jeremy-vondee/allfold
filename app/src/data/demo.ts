/* Allfold — demo data.

   The same seed as the web prototype, so figures on screen match and the two
   can be compared side by side. This stands in for the SQLite database the real
   app will read from; the shape is the same, so swapping the source later is a
   change of loader, not of the screens.

   Transaction history is generated from a seeded PRNG rather than hardcoded, so
   the dataset is large enough to be realistic while staying identical on every
   run. */

import type {
  Account, Budget, Category, Goal, GoalContribution, Holding, Instrument, Invoice, Planned, Term, Trade, Transaction, Transfer, Wallet,
} from '../types.ts';
import { catalogueCategories, categoryId } from './categories.ts';
import { seedRates } from '../logic/rates.ts';
import type { Rates } from '../logic/rates.ts';
import { DEMO_TODAY, ymd } from '../logic/finance.ts';
import { isIncomeType, interestForPeriod, planForHolding, postingsDue } from '../logic/interest.ts';
import { withdrawSplit } from '../logic/mature.ts';
import { fromMinor, toMinor } from '../logic/money.ts';

/* ---- Wallets: each holds one currency and shows one exact total ---- */
export const WALLETS: Wallet[] = [
  { id: 'w_everyday', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: 'Spending money', currency: 'GBP' },
  { id: 'w_euro', name: 'Euro', emoji: '🇪🇺', tint: '#00b8d9', note: 'Euro spending', currency: 'EUR' },
  { id: 'w_dollars', name: 'Dollars', emoji: '🏛️', tint: '#12a150', note: 'US dollars', currency: 'USD' },
  { id: 'w_savings', name: 'Savings', emoji: '🏦', tint: '#12a150', note: 'Goals & buffers', currency: 'GBP' },
  { id: 'w_naira', name: 'Naira', emoji: '🇳🇬', tint: '#00c805', note: 'Naira accounts', currency: 'NGN' },
  { id: 'w_travel', name: 'Trips', emoji: '✈️', tint: '#7b5cff', note: 'Travel money', currency: 'EUR' },
  { id: 'w_japan', name: 'Japan', emoji: '🇯🇵', tint: '#ff6b9d', note: 'Japan pot', currency: 'JPY' },
  { id: 'w_invest', name: 'Investments', emoji: '📈', tint: '#00c805', note: 'Portfolio', investment: true, currency: 'GBP' },
];

/* ---- Accounts live under exactly one wallet, in the wallet's currency.

   The investment account's balance is credited below by the interest the demo has
   already posted, so `ACCOUNTS` is exported after the trades are known rather than
   here — the posting is money that really did land, and the balance must include
   it or the demo's own figures would not add up. ---- */
const ACCOUNTS_BASE: Account[] = [
  { id: 'a_monzo', walletId: 'w_everyday', name: 'Monzo Current', emoji: '🟠', type: 'Bank', currency: 'GBP', balance: 2841.62 },
  { id: 'a_starling', walletId: 'w_everyday', name: 'Starling', emoji: '🟣', type: 'Bank', currency: 'GBP', balance: 1120.05 },
  { id: 'a_cash', walletId: 'w_everyday', name: 'Cash', emoji: '💵', type: 'Cash', currency: 'GBP', balance: 85.0 },
  { id: 'a_amex', walletId: 'w_everyday', name: 'Amex Gold', emoji: '💠', type: 'Credit card', currency: 'GBP', balance: -418.3 },

  { id: 'a_revolut', walletId: 'w_euro', name: 'Revolut', emoji: '🔵', type: 'Bank', currency: 'EUR', balance: 640.0 },
  { id: 'a_chase', walletId: 'w_dollars', name: 'Chase USD', emoji: '🏛️', type: 'Bank', currency: 'USD', balance: 950.0 },

  { id: 'a_isa', walletId: 'w_savings', name: 'Cash ISA', emoji: '🏦', type: 'Savings', currency: 'GBP', balance: 12400.0 },
  { id: 'a_prem', walletId: 'w_savings', name: 'Premium Bonds', emoji: '🎟️', type: 'Savings', currency: 'GBP', balance: 5000.0 },

  { id: 'a_ngn', walletId: 'w_naira', name: 'GTBank Naira', emoji: '🇳🇬', type: 'Bank', currency: 'NGN', balance: 1_850_000 },

  { id: 'a_wise', walletId: 'w_travel', name: 'Wise Multi', emoji: '🌍', type: 'Bank', currency: 'EUR', balance: 410.0 },
  { id: 'a_jpy', walletId: 'w_japan', name: 'Japan Pot', emoji: '🇯🇵', type: 'Cash', currency: 'JPY', balance: 52000 },

  { id: 'a_stocks', walletId: 'w_invest', name: 'Stocks & Shares', emoji: '📈', type: 'Investment', currency: 'GBP', balance: 411.4 },
  { id: 'a_coinbase', walletId: 'w_invest', name: 'Coinbase', emoji: '₿', type: 'Crypto', currency: 'GBP', balance: 38.2 },
  // A second currency inside the same investment wallet. An investment wallet is
  // the one wallet allowed to hold several: the USD leg holds a US stock bought
  // in dollars, funded in dollars, so its balance and its position are both USD
  // and nothing is converted until the wallet is totalled.
  { id: 'a_us', walletId: 'w_invest', name: 'US Brokerage', emoji: '🏛️', type: 'Investment', currency: 'USD', balance: 260.0 },
];

/* ---- Investment holdings. `price` stands in for a live quote.

   Four things are deliberate here.

   The **stocks carry target weights**, so the demo's investment wallet is a
   funded pie with real drift to look at rather than a flat even split. They sum
   to 100, which is what a pie requires.

   The **other types are in other currencies**. An ETF in EUR and a fund in USD
   sit in the same wallet as the stocks: the wallet's reporting currency is GBP,
   but the *instruments* inside it need not be, which is exactly the case a
   conversion in the pie arithmetic has to get right. BTC and ETH are crypto in
   GBP. None of these five are slices of the pie — a pie is a stock mix — so the
   demo shows both halves of the model at once: the equities the pie weighs, and
   the other investments that live beside it.

   The wallet also holds **a second currency**. `a_us` is a USD brokerage account
   beside the GBP `a_stocks`, and the NVDA position lives in it. That is the
   carve-out this wallet exists for — a plain wallet holds one currency, an
   investment wallet may hold several — and NVDA is still a slice of the same
   pie, converted into sterling for the weights. So the demo exercises the whole
   model: one investment wallet, one pie, two currencies inside it.

   Two **income holdings have a position that changed** — one topped up, one
   partly sold — so the deposit- and withdrawal-aware interest and the cost basis
   that follows the trades both have something real to show. See their trades
   below. ---- */
/** The bill the demo broke early. Its terms live here rather than inline in
    `HOLDINGS` because the ledger rows below are computed from them, and a second
    copy of the dates would be a second thing to keep right. */
const BROKEN_BILL_TERMS = {
  principal: 3000, faceValue: 3100, start: '2026-06-01', maturity: '2026-11-30',
  redeemed: '2026-11-05',
};
/** The whole interest was credited on the day the money went in — the upfront
    (discounted) deposit a Ghanaian bank sells. It is what the clawback is for: at
    an early exit the bank takes back the part of it the term had not earned. */
const BROKEN_UPFRONT = BROKEN_BILL_TERMS.faceValue - BROKEN_BILL_TERMS.principal;
// 3% of the deposit — $90 against the $86.26 the term earned — so the demo shows
// the case where the charge is bigger than the interest and the money that comes
// back is less than went in. A percentage of the interest could never do that.
const BROKEN_SPLIT = withdrawSplit(BROKEN_BILL_TERMS, BROKEN_BILL_TERMS.redeemed, 3, BROKEN_UPFRONT);
/** The term as the withdrawal leaves it: closed, carrying the charge it paid and
    the interest it had already been paid, so its own card reads what happened
    rather than looking like a clean redemption. */
const BROKEN_BILL: Term = {
  ...BROKEN_BILL_TERMS,
  penalty: BROKEN_SPLIT.penalty,
  clawback: BROKEN_SPLIT.clawback,
  paid: BROKEN_UPFRONT,
};

/** The second shape of a charge: a **share of the interest**. A US certificate of
    deposit is charged in days of interest, capped at the interest earned — so
    closed three months in, the 180-day charge is larger than everything it has
    made and takes all of it. The deposit comes back whole: capital is never
    touched, which is the opposite of the Ghanaian example beside it. */
const CD_TERMS = {
  principal: 5000, faceValue: 5177.53, start: '2026-01-10', maturity: '2026-10-07',
  redeemed: '2026-04-10', rate: 4.8,
};
const CD_SPLIT = withdrawSplit(CD_TERMS, CD_TERMS.redeemed, { base: 'interest', value: 100 }, 0);
const BROKEN_CD: Term = { ...CD_TERMS, penalty: CD_SPLIT.penalty };

/** The third shape: a charge quoted as **money**. A UK fixed-rate bond closed
    early is usually a flat fee on the statement, not a percentage of anything. */
const BOND_TERMS = {
  principal: 2500, faceValue: 2605, start: '2026-02-01', maturity: '2027-02-01',
  redeemed: '2026-08-01', rate: 4.2,
};
const BOND_SPLIT = withdrawSplit(BOND_TERMS, BOND_TERMS.redeemed, { base: 'amount', value: 35 }, 0);
const BROKEN_BOND: Term = { ...BOND_TERMS, penalty: BOND_SPLIT.penalty };

export const HOLDINGS: Holding[] = [
  { id: 'h1', accountId: 'a_stocks', type: 'Stock', symbol: 'AAPL', name: 'Apple Inc.', qty: 8.9194131, avg: 224.23, price: 345.87, currency: 'USD', sector: 'Technology', exchange: 'NASDAQ', targetWeight: 20 },
  { id: 'h2', accountId: 'a_stocks', type: 'Stock', symbol: 'MSFT', name: 'Microsoft Corp.', qty: 3.47866419, avg: 431.20, price: 450.00, currency: 'USD', sector: 'Technology', exchange: 'NASDAQ', targetWeight: 20 },
  { id: 'h3', accountId: 'a_stocks', type: 'ETF', symbol: 'VUSA', name: 'Vanguard S&P 500 (Dist)', qty: 33.08701886, avg: 90.67, price: 106.93, currency: 'GBP', sector: 'Diversified', exchange: 'LSE' },
  { id: 'h4', accountId: 'a_stocks', type: 'ETF', symbol: 'VWRL', name: 'Vanguard FTSE All-World', qty: 22.43158367, avg: 111.45, price: 135.99, currency: 'GBP', sector: 'Diversified', exchange: 'LSE' },
  // Two income holdings with a *changing* position and a *changing* rate, so the
  // demo shows what a deposit, a withdrawal and a rate move each do to the
  // arithmetic — over two years, not one quarter. HSBC-G was opened and then
  // topped up (120 units at a £1.90 average from buys at 1.85 and 2.15); CSH2 was
  // opened larger and then partly withdrawn (50 units left of 60 bought at 10.02).
  // Their interest follows the money: it steps up on the day of the top-up and
  // down on the day of the sale, rather than earning on the closing balance for
  // the whole span. The `rateStart` is the opening buy's date, so nothing accrues
  // before the position existed.
  //
  // Each also carries a rate *history* (`rateChanges`), because a rate is a fact
  // that holds for a span, not one figure for all time: HSBC-G was quoted 3.10%
  // and moved to 3.40% this year; CSH2 was quoted 5.10% and moved down to 4.75%
  // when the base rate fell. Interest already posted for an earlier period is
  // computed at the rate in force *then*, so the change is forward-only — the
  // months before it do not move.
  //
  // `autoPost: 'monthly'` makes each post its interest to the account on the
  // anniversary of its opening. The postings are generated below, so opening the
  // demo shows a populated "Interest posted" section rather than an empty one.
  { id: 'h5', accountId: 'a_stocks', type: 'Fund', symbol: 'HSBC-G', name: 'HSBC Global Strategy', qty: 120, avg: 1.90, price: 1.90, currency: 'GBP', rate: 3.4, rateType: 'AER', rateStart: '2024-11-06', rateChanges: [{ from: '2024-11-06', rate: 3.1 }, { from: '2026-01-01', rate: 3.4 }], autoPost: 'monthly' },
  // CSH2 is a real LSE money-market ETF: 4.609 → 5.061 across the two years, and
  // that climb *is* its interest. It carries no rate: posting one on top would pay
  // the same yield twice, once in the price and once in cash.
  { id: 'h6', accountId: 'a_stocks', type: 'Money market', symbol: 'CSH2', name: 'Money Market ETF', qty: 50, avg: 4.61, price: 5.06, currency: 'GBP', sector: 'Money market', exchange: 'LSE' },
  { id: 'h7', accountId: 'a_coinbase', type: 'Crypto', symbol: 'BTC', name: 'Bitcoin', qty: 0.00819666, avg: 61000.44, price: 35741.16, currency: 'GBP', sector: 'Crypto', exchange: 'Coinbase' },
  { id: 'h8', accountId: 'a_coinbase', type: 'Crypto', symbol: 'ETH', name: 'Ethereum', qty: 0.22657412, avg: 1324.07, price: 1102.27, currency: 'GBP', sector: 'Crypto', exchange: 'Coinbase' },
  { id: 'h9', accountId: 'a_stocks', type: 'Stock', symbol: 'TSLA', name: 'Tesla Inc.', qty: 1.40498771, avg: 284.70, price: 410.65, currency: 'USD', sector: 'Consumer discretionary', exchange: 'NASDAQ', targetWeight: 15 },
  { id: 'h10', accountId: 'a_stocks', type: 'Stock', symbol: 'BP', name: 'BP plc', qty: 200, avg: 4.00, price: 5.67, currency: 'GBP', sector: 'Energy', exchange: 'LSE', targetWeight: 15 },
  { id: 'h11', accountId: 'a_stocks', type: 'Stock', symbol: 'HSBA', name: 'HSBC Holdings plc', qty: 126.71594509, avg: 9.47, price: 12.78, currency: 'GBP', sector: 'Financials', exchange: 'LSE', targetWeight: 10 },
    // Hand-entered, and deliberately unquoted: a workplace plan has no public
  // ticker, so this is the holding that shows the chart's fallback — its own
  // trade and today's price, with no feed series behind it.
  { id: 'h12', accountId: 'a_stocks', type: 'Fund', symbol: 'VFIAX-401K', name: 'Vanguard 500 Index Fund (workplace plan)', qty: 8.15049066, avg: 613.46, price: 674.75, currency: 'USD', sector: 'Diversified' },
  // A stock held in the wallet's *other* currency, in the second account. It is
  // a slice of the same pie as the sterling stocks, converted into the pie's
  // reporting currency for the weights — which is the case the multi-currency
  // carve-out exists for: one investment wallet, one pie, two currencies inside.
  { id: 'h13', accountId: 'a_us', type: 'Stock', symbol: 'NVDA', name: 'NVIDIA Corporation', qty: 3.32852546, avg: 180.26, price: 138.81, currency: 'USD', sector: 'Technology', targetWeight: 20 },
  // Two fixed-term investments, and in two currencies, so the demo shows the
  // whole of the fixed-term model: a sterling fixed deposit sold by its rate,
  // and a dollar treasury bill sold by its discount. Both sit in the investment
  // wallet beside the pie rather than in it — a pie is a stock mix. Neither has
  // a quantity in any meaningful sense; the position is a single unit whose
  // value accrues from the terms. The deposit carries a stated rate; the bill
  // carries only its money and dates, and its yield is worked out from those.
  // Named by their length in days, the same way a rollover names the term it
  // creates (`termDaysName`). "1-year" and "6-month" were the only two terms
  // named in months, so the list read as two naming schemes at once — and
  // "Maturing Fixed Deposit" below named a *state* rather than a product. The
  // two deposits are also different lengths now (273 and 365 days) so the list
  // does not show two identically-named rows.
  { id: 'h14', accountId: 'a_stocks', type: 'Fixed deposit', symbol: 'FD-273', name: '273 day Fixed deposit', qty: 1, avg: 10000, price: 10336.58, currency: 'GBP',
    term: { principal: 10000, faceValue: 10336.58, start: '2026-03-01', maturity: '2026-11-29', rate: 4.5 } },
  { id: 'h15', accountId: 'a_us', type: 'Treasury bill', symbol: 'T-BILL-182', name: '182 day Treasury bill', qty: 1, avg: 4900, price: 4900, currency: 'USD',
    term: { principal: 4900, faceValue: 5000, start: '2026-08-01', maturity: '2027-02-01' } },
  // A third term, and the only one that has **matured**, so a fresh install
  // shows the redemption card without the user having to wait a year to see it.
  // It ended a week before DEMO_TODAY and is still unclosed, which is the state
  // a real user is in when they open the app to the notification. Left
  // unredeemed on purpose: the demo must not pre-empt the decision the feature
  // exists to ask for.
  { id: 'h16', accountId: 'a_stocks', type: 'Fixed deposit', symbol: 'FD-365', name: '365 day Fixed deposit', qty: 1, avg: 5000, price: 5000, currency: 'GBP',
    term: { principal: 5000, faceValue: 5212.5, start: '2025-10-30', maturity: '2026-10-30', rate: 4.25 } },
  // Commodities, one in each of the wallet's currencies, so the type is in the
  // seed rather than only in a test fixture: a metal and a barrel, neither of
  // which is an equity (no sector), a dividend payer (none) or a pie slice (a
  // pie is a stock mix). Gold is held in the sterling account and the oil in the
  // dollar one, so the multi-currency conversion has a commodity to convert.
  // A fourth term, and the only one already **cashed out**. h16 above shows the
  // decision still to be made; this one shows what the answer looks like, so the
  // ledger on a fresh install carries the two rows a redemption writes — the
  // principal as a movement and the interest as income — without anyone having
  // to close a term to see them. Its money is in `a_stocks`'s cash already.
  //
  // Cashed out the day before DEMO_TODAY on purpose: the account's list is
  // newest-first, so a redemption dated months back would be a screen of
  // scrolling away — the example exists to be *seen*, and the only rows above it
  // are the interest the app has posted since.
  { id: 'h19', accountId: 'a_stocks', type: 'Fixed deposit', symbol: 'FD-91', name: '91 day Fixed deposit', qty: 1, avg: 2000, price: 2020.44, currency: 'GBP',
    term: { principal: 2000, faceValue: 2020.44, start: '2026-08-06', maturity: '2026-11-05', rate: 4.1, redeemed: '2026-11-05' } },
  // The demo's second finished term, and the one that shows the **penalty**: a
  // bill broken a few weeks early, so the ledger carries all three rows a
  // withdrawal writes — the principal, the interest it had earned and the charge
  // taken out of that interest. A clean maturity has no penalty at all, which is
  // why one example of each is worth seeding. It sits in the dollar account, so
  // the penalty is read in the currency it was charged in.
  { id: 'h20', accountId: 'a_us', type: 'Fixed deposit', symbol: 'FD-182', name: '182 day Fixed deposit', qty: 1, avg: 3000, price: 3100, currency: 'USD',
    term: BROKEN_BILL },
  // Two more finished terms, so a fresh install carries all three ways a bank
  // states a charge: a share of the money (h20), a share of the interest (this
  // one) and a flat fee (the bond below).
  { id: 'h21', accountId: 'a_us', type: 'Fixed deposit', symbol: 'CD-270', name: '270 day Fixed deposit', qty: 1, avg: 5000, price: 5177.53, currency: 'USD',
    term: BROKEN_CD },
  { id: 'h22', accountId: 'a_stocks', type: 'Fixed deposit', symbol: 'BND-365', name: '365 day Bond', qty: 1, avg: 2500, price: 2605, currency: 'GBP',
    term: BROKEN_BOND },
  { id: 'h17', accountId: 'a_stocks', type: 'Commodity', symbol: 'GOLD', name: 'Gold (per oz)', qty: 2, avg: 1490, price: 1620, currency: 'GBP', exchange: 'Commodity' },
  { id: 'h18', accountId: 'a_us', type: 'Commodity', symbol: 'WTI', name: 'Brent Crude Oil', qty: 10, avg: 68, price: 74, currency: 'USD', exchange: 'Commodity' },
];

/* ---- Searchable instrument catalogue.

   A stand-in for a real search API. When live quotes are wired up, this is the
   list that gets replaced by a provider query — the screen around it does not
   need to change. ---- */
export const INSTRUMENTS: Instrument[] = [
  { symbol: 'AAPL', name: 'Apple Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Technology' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Technology' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Technology' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Consumer discretionary' },
  { symbol: 'GOOGL', name: 'Alphabet Inc. Class A', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Communication services' },
  { symbol: 'META', name: 'Meta Platforms Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Communication services' },
  { symbol: 'TSLA', name: 'Tesla Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Consumer discretionary' },
  { symbol: 'VOD', name: 'Vodafone Group plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Communication services' },
  { symbol: 'SHEL', name: 'Shell plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Energy' },
  { symbol: 'AZN', name: 'AstraZeneca plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Health care' },
  { symbol: 'HSBA', name: 'HSBC Holdings plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Financials' },
  { symbol: 'LLOY', name: 'Lloyds Banking Group plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Financials' },
  { symbol: 'BP', name: 'BP plc', type: 'Stock', currency: 'GBP', exchange: 'LSE', sector: 'Energy' },
  { symbol: 'ASML', name: 'ASML Holding N.V.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Technology' },
  { symbol: 'SAP', name: 'SAP SE', type: 'Stock', currency: 'EUR', exchange: 'XETR', sector: 'Technology' },
  { symbol: 'VUSA', name: 'Vanguard S&P 500 UCITS ETF', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Diversified' },
  { symbol: 'VWRL', name: 'Vanguard FTSE All-World', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Diversified' },
  { symbol: 'VUAG', name: 'Vanguard S&P 500 Acc', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Diversified' },
  { symbol: 'EQQQ', name: 'Invesco EQQQ Nasdaq-100', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Technology' },
  { symbol: 'IUSA', name: 'iShares Core S&P 500', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Diversified' },
  { symbol: 'CSH2', name: 'Lyxor Smart Cash (Money Mkt)', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Money market' },
  { symbol: 'ERNS', name: 'iShares £ Ultrashort Bond', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Money market' },
  { symbol: 'BTC', name: 'Bitcoin', type: 'Crypto', currency: 'GBP', exchange: 'Crypto', sector: 'Crypto' },
  { symbol: 'ETH', name: 'Ethereum', type: 'Crypto', currency: 'GBP', exchange: 'Crypto', sector: 'Crypto' },
  { symbol: 'SOL', name: 'Solana', type: 'Crypto', currency: 'GBP', exchange: 'Crypto', sector: 'Crypto' },
  // No sector: a commodity has no industry, and its "sector" would only restate
  // its type — the same rule that keeps Crypto out of the sector view.
  { symbol: 'GOLD', name: 'Gold (spot, per oz)', type: 'Commodity', currency: 'USD', exchange: 'Commodity' },
  { symbol: 'WTI', name: 'WTI Crude Oil', type: 'Commodity', currency: 'USD', exchange: 'Commodity' },
  { symbol: 'SILVER', name: 'Silver (spot, per oz)', type: 'Commodity', currency: 'USD', exchange: 'Commodity' },
];

/* The full category catalogue, so the demo opens on the same labels a fresh
   start seeds. Ids are derived from the name, so a demo transaction and a seeded
   one point at the same category.

   One label opens already deleted: "Health" is kept as a tombstone, named by the
   history and the gym planned payment, so a fresh install shows what a deleted
   category looks like without the user having to delete one first. Nothing is
   re-pointed — the transactions still name it — so no figure changes; only the
   label reads "(deleted)", and the Categories screen gains a DELETED section. */
export const CATEGORIES: Category[] = catalogueCategories().map((c) =>
  c.id === 'c_health' ? { ...c, deleted: true } : c,
);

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
  { id: 't1', accountId: 'a_monzo', date: '2026-11-05', amount: -64.2, cat: 'c_groceries', payee: 'Tesco' },
  { id: 't2', accountId: 'a_monzo', date: '2026-11-04', amount: -12.5, cat: 'c_food_dining', payee: 'Pret A Manger' },
  { id: 't3', accountId: 'a_monzo', date: '2026-11-03', amount: -3.2, cat: 'c_transport', payee: 'TfL' },
  { id: 't4', accountId: 'a_starling', date: '2026-11-01', amount: -1250, cat: 'c_bills_utilities', payee: 'Rent — Deansgate' },
  { id: 't5', accountId: 'a_monzo', date: '2026-11-02', amount: 3120, cat: 'c_income', payee: 'Salary' },
  { id: 't6', accountId: 'a_revolut', date: '2026-11-03', amount: -48.9, cat: 'c_food_dining', payee: 'Dishoom' },
  { id: 't7', accountId: 'a_ngn', date: '2026-11-02', amount: -45000, cat: 'c_bills_utilities', payee: 'Lekki rent top-up' },
  { id: 't8', accountId: 'a_chase', date: '2026-11-04', amount: -89.99, cat: 'c_shopping', payee: 'Amazon' },
  // Investment income and charges, so the investment categories are not empty on
  // a fresh install. Buying a stock is not here — it moves cash into a position
  // and back, which is a trade, not spending — but a dividend, a realised gain
  // and the broker's charges are real money in and out of the account. The ids
  // are derived from the catalogue rather than written out: these are
  // subcategories, so their id carries the parent, and a hand-typed id here would
  // silently dangle the moment the nesting changed.
  { id: 't9', accountId: 'a_stocks', date: '2026-11-01', amount: 18.4, cat: investmentCat('Dividends'), payee: 'Apple Inc. dividend' },
  { id: 't10', accountId: 'a_stocks', date: '2026-10-28', amount: 96.3, cat: investmentCat('Capital Gains'), payee: 'Tesla Inc. — realised gain' },
  { id: 't11', accountId: 'a_stocks', date: '2026-11-02', amount: -4.99, cat: investmentCat('Investment Fees'), payee: 'Platform fee' },
  { id: 't12', accountId: 'a_stocks', date: '2026-10-30', amount: -1.5, cat: investmentCat('Brokerage Fees'), payee: 'Trade commission' },
];

/** The id of an investment subcategory, looked up from the catalogue so the demo
    cannot drift from it. Throws rather than returning a guess: a missing
    subcategory would leave a demo transaction filed under a category that does
    not exist, which looks like data loss on a fresh install. */
function investmentCat(name: string): string {
  const found = catalogueCategories().find((c) => c.name === name && c.parentId !== undefined);
  if (!found) throw new Error(`demo: no investment subcategory called "${name}"`);
  return found.id;
}

/** Generate roughly 30 months of history, so comparisons across months and
    years are real rather than empty. */
function buildHistory(): Transaction[] {
  const rnd = mulberry32(20261106);
  const out: Transaction[] = [];
  const payees: Record<string, string[]> = {
    c_groceries: ['Tesco', "Sainsbury's", 'Waitrose', 'Aldi', 'Lidl'],
    c_food_dining: ['Pret A Manger', 'Dishoom', "Nando's", 'Wagamama', 'Franco Manca'],
    c_transport: ['TfL', 'Uber', 'Trainline', 'Shell', 'National Rail'],
    c_bills_utilities: ['Octopus Energy', 'Thames Water', 'BT Broadband', 'Council Tax'],
    c_shopping: ['Zara', 'Uniqlo', 'Amazon', 'John Lewis', 'Argos'],
    c_health: ['Boots', 'PureGym', 'Nuffield Health'],
    c_subscriptions: ['Netflix', 'Spotify', 'iCloud+', 'Disney+'],
  };
  // Roughly what a month looks like, per category.
  const shape: [string, number, number][] = [
    ['c_groceries', 8, 55], ['c_food_dining', 10, 22], ['c_transport', 6, 18],
    ['c_bills_utilities', 3, 90], ['c_shopping', 4, 45], ['c_health', 2, 30], ['c_subscriptions', 3, 12],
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
      cat: 'c_income',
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

/** The hand-written history, before the posted interest is folded in. Kept apart
    so the interest (which depends on the trades, defined below) can be appended
    once they are known. */
const TX_BASE: Transaction[] = [...CURATED_TX, ...buildHistory()];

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

/* ---- Trade history.

   The opening buy behind each holding, so the demo has a real history rather
   than positions with no past. Each buy reconstructs its holding exactly: qty
   and price match the holding's, and `cash` is the sterling (or dollar) that
   left the account, converted at the seed rate and with the commission added.
   Two holdings go further than an opening buy — HSBC-G is topped up and CSH2 is
   partly sold — so the demo also carries a position that changed over time.

   The account balances below were then set from the sum of these trades plus a
   little uninvested cash, so the demo's own numbers add up: a cash account's
   balance is the money not yet invested, and its holdings are separate. ---- */
export const TRADES: Trade[] = [
  { id: 'tr1', holdingId: 'h1', date: '2024-11-12', side: 'Buy', qty: 8.9194131, price: 224.23, currency: 'USD', fee: 0, fxRate: 0.7798, fxFee: 2.50, cash: -1562.10, note: 'Bought by amount' },
  { id: 'tr2', holdingId: 'h2', date: '2024-12-03', side: 'Buy', qty: 3.47866419, price: 431.20, currency: 'USD', fee: 0, fxRate: 0.7798, fxFee: 2.00, cash: -1171.70, note: 'Bought by amount' },
  { id: 'tr3', holdingId: 'h3', date: '2025-01-14', side: 'Buy', qty: 33.08701886, price: 90.67, currency: 'GBP', fee: 0, fxRate: 1, cash: -3000, note: 'Bought by amount' },
  { id: 'tr4', holdingId: 'h4', date: '2025-02-25', side: 'Buy', qty: 22.43158367, price: 111.45, currency: 'GBP', fee: 0, fxRate: 1, cash: -2500, note: 'Bought by amount' },
  // h5 and h6 carry a *changing* position on purpose, so the demo exercises the
  // deposit- and withdrawal-aware interest and the cost basis that tracks the
  // trades. HSBC-G: opened at 1.85, topped up at 2.15. CSH2: opened larger, then
  // partly withdrawn — the sale takes the average cost of the units with it. Both
  // were opened at the same date two years back, so their posted interest covers
  // a full two years by the demo's today.
  { id: 'tr5a', holdingId: 'h5', date: '2024-11-06', side: 'Buy', qty: 100, price: 1.85, currency: 'GBP', fee: 0, fxRate: 1, cash: -185, note: 'Opening position' },
  { id: 'tr5b', holdingId: 'h5', date: '2025-09-08', side: 'Buy', qty: 20, price: 2.15, currency: 'GBP', fee: 0, fxRate: 1, cash: -43, note: 'Top-up' },
  { id: 'tr6a', holdingId: 'h6', date: '2024-11-06', side: 'Buy', qty: 60, price: 4.61, currency: 'GBP', fee: 0, fxRate: 1, cash: -276.6, note: 'Opening position' },
  { id: 'tr6b', holdingId: 'h6', date: '2025-09-15', side: 'Sell', qty: 10, price: 4.8, currency: 'GBP', fee: 0, fxRate: 1, cash: 48, realised: 1.9, note: 'Partial withdrawal' },
  { id: 'tr7', holdingId: 'h7', date: '2025-03-10', side: 'Buy', qty: 0.00819666, price: 61000.44, currency: 'GBP', fee: 1.5, fxRate: 1, cash: -501.5, note: 'Opening position' },
  { id: 'tr8', holdingId: 'h8', date: '2025-04-22', side: 'Buy', qty: 0.22657412, price: 1324.07, currency: 'GBP', fee: 0, fxRate: 1, cash: -300, note: 'Opening position' },
  { id: 'tr9', holdingId: 'h9', date: '2025-06-05', side: 'Buy', qty: 1.40498771, price: 284.70, currency: 'USD', fee: 0, fxRate: 0.7798, fxFee: 1.00, cash: -312.92, note: 'Bought by amount' },
  { id: 'tr10', holdingId: 'h10', date: '2025-07-18', side: 'Buy', qty: 200, price: 4.00, currency: 'GBP', fee: 1.5, fxRate: 1, cash: -801.5, note: 'Bought by amount' },
  { id: 'tr11', holdingId: 'h11', date: '2025-08-29', side: 'Buy', qty: 126.71594509, price: 9.47, currency: 'GBP', fee: 0, fxRate: 1, cash: -1200, note: 'Bought by amount' },
  { id: 'tr12', holdingId: 'h12', date: '2025-10-14', side: 'Buy', qty: 8.15049066, price: 613.46, currency: 'USD', fee: 0, fxRate: 0.7798, fxFee: 6.00, cash: -3905.00, note: 'Bought by amount' },
  // The USD leg's opening buy. Booked in the USD account, so it converts nothing:
  // the instrument is priced in dollars and the cash moves in dollars.
  { id: 'tr13', holdingId: 'h13', date: '2025-11-26', side: 'Buy', qty: 3.32852546, price: 180.26, currency: 'USD', fee: 0, fxRate: 0.7798, fxFee: 1.00, cash: -468.88, note: 'Bought by amount' },
  { id: 'tr14', holdingId: 'h17', date: '2025-12-08', side: 'Buy', qty: 2, price: 1490, currency: 'GBP', fee: 0, fxRate: 1, cash: -2980, note: 'Opening position' },
  { id: 'tr15', holdingId: 'h18', date: '2026-02-11', side: 'Buy', qty: 10, price: 68, currency: 'USD', fee: 0, fxRate: 1, cash: -680, note: 'Opening position' },
];

/* ---- The interest the demo has already posted.

   HSBC-G and CSH2 earn a yield and post it to the Stocks & Shares account on a
   schedule, so the demo has to carry the entries those postings created — the
   transactions *are* the record. They are generated here by the same arithmetic
   the app posts with (`planForHolding` + `postingsDue` + `interestForPeriod`),
   not written out by hand, so the seed and a live posting can never disagree: a
   figure typed here would drift from the calculation the moment either changed.

   `asOf` is the demo's own `today`, so the demo opens on the interest it has
   posted up to that day. Because every date is already posted, the app's own
   poster finds nothing to add on load and the seed stays untouched — which is
   what keeps the "Sample data" banner showing and stops opening the app being a
   write. Each entry carries an `auto` key, exactly as a posted one does, so the
   holding screen lists it under "Interest posted". */
function buildInterestPostings(): Transaction[] {
  const asOf = ymd(DEMO_TODAY);
  const fallbackStart = `${DEMO_TODAY.getFullYear()}-01-01`;
  const out: Transaction[] = [];
  for (const h of HOLDINGS) {
    if (!isIncomeType(h.type)) continue;
    const plan = planForHolding(h, fallbackStart, TRADES);
    if (!plan) continue;
    const currency = ACCOUNTS_BASE.find((a) => a.id === h.accountId)?.currency ?? h.currency;
    const schedule = postingsDue(plan, asOf);
    for (let i = 0; i < schedule.length; i++) {
      const periodStart = i === 0 ? plan.start : schedule[i - 1];
      const amount = fromMinor(toMinor(interestForPeriod(plan, periodStart, schedule[i]), currency), currency);
      if (amount <= 0) continue;
      out.push({
        id: `auto_${h.id}_${schedule[i]}`,
        accountId: h.accountId,
        date: schedule[i],
        amount,
        cat: categoryId('Interest'),
        payee: `Interest · ${h.name}`,
        auto: `${h.id}:${schedule[i]}`,
      });
    }
  }
  return out;
}

/** The interest the withdrawn deposit was paid on day one, keyed
    `${holdingId}:${date}` exactly as the poster writes it — so `postedInterestFor`
    sees it and the withdrawal knows what has already been paid. */
const UPFRONT_INTEREST: Transaction = {
  id: 'tx_fd182_upfront',
  accountId: 'a_us',
  date: BROKEN_BILL_TERMS.start,
  amount: BROKEN_UPFRONT,
  cat: categoryId('Interest'),
  payee: 'Interest · 182 day Fixed deposit',
  auto: 'h20:2026-06-01',
};

const INTEREST_POSTINGS: Transaction[] = [UPFRONT_INTEREST, ...buildInterestPostings()];

/** The rows `redeemTerm`/`withdrawTerm` write, built from the same splits the
    mutations use — so the seed and the mutation cannot show two different
    pictures of a close. The principal is an *internal* movement (the user's own
    money coming back), the interest is the only new money, and a charge is its
    own negative row. */
function closeRows(opts: {
  id: string; name: string; accountId: string; date: string;
  principal: number; interest: number; penalty?: number; clawback?: number;
  atMaturity: boolean;
}): Transaction[] {
  const { id, name, accountId, date, principal, interest } = opts;
  const penalty = opts.penalty ?? 0;
  const clawback = opts.clawback ?? 0;
  const key = opts.atMaturity ? `maturity:${id}` : `withdrawal:${id}`;
  const rows: Transaction[] = [
    {
      id: `tx_${id}_principal`, accountId, date, amount: principal,
      cat: categoryId('Investments'),
      payee: `${opts.atMaturity ? 'Cashed out' : 'Withdrawn'} — ${name}`,
      auto: `${key}:principal`, internal: true,
    },
  ];
  if (interest > 0) {
    rows.push({
      id: `tx_${id}_interest`, accountId, date, amount: interest,
      cat: categoryId('Interest'), payee: `Interest · ${name}`, auto: key,
    });
  }
  if (penalty > 0) {
    rows.push({
      id: `tx_${id}_penalty`, accountId, date, amount: -penalty,
      cat: investmentCat('Investment Fees'), payee: `Penalty · ${name}`, auto: `${key}:penalty`,
    });
  }
  if (clawback > 0) {
    rows.push({
      id: `tx_${id}_clawback`, accountId, date, amount: -clawback,
      cat: investmentCat('Investment Fees'), payee: `Interest taken back · ${name}`,
      auto: `${key}:clawback`,
    });
  }
  return rows;
}

/** The demo's four closed terms, each with the rows its close wrote: one matured
    cleanly (h19), and three early exits covering the three ways a bank states a
    charge — a share of the money (h20), a share of the interest (h21) and a flat
    fee (h22). A fresh install therefore shows what closing a term does without
    anyone having to close one. */
const TERM_CASHOUTS: Transaction[] = [
  ...closeRows({
    id: 'h19', name: '91 day Fixed deposit', accountId: 'a_stocks', date: '2026-11-05',
    principal: 2000, interest: 20.44, atMaturity: true,
  }),
  ...closeRows({
    id: 'h20', name: '182 day Fixed deposit', accountId: 'a_us', date: BROKEN_BILL.redeemed!,
    principal: BROKEN_SPLIT.principal, interest: BROKEN_SPLIT.held,
    penalty: BROKEN_SPLIT.penalty, clawback: BROKEN_SPLIT.clawback, atMaturity: false,
  }),
  ...closeRows({
    id: 'h21', name: '270 day Fixed deposit', accountId: 'a_us', date: CD_TERMS.redeemed,
    principal: CD_SPLIT.principal, interest: CD_SPLIT.held,
    penalty: CD_SPLIT.penalty, atMaturity: false,
  }),
  ...closeRows({
    id: 'h22', name: '365 day Bond', accountId: 'a_stocks', date: BOND_TERMS.redeemed,
    principal: BOND_SPLIT.principal, interest: BOND_SPLIT.held,
    penalty: BOND_SPLIT.penalty, atMaturity: false,
  }),
];

/** The payments behind the demo debts. They are ordinary expenses in the account
    the money left, carrying the debt's id — that is how a debt knows what has
    been paid, so the seed writes the same records a user's own payments do.

    d1 is paid on plan every month; d2 has nothing against it, which is the
    forgotten debt the reminders exist for; d3 is paid off, so it opens on its
    completed state. */
export const DEBT_PAYMENTS: Transaction[] = [
  ...['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'].map((date, i) => ({
    id: `dp1_${i}`, accountId: 'a_monzo', date, amount: -150, cat: '',
    payee: 'Credit card', debtId: 'd1',
  })),
  ...['2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01'].map((date, i) => ({
    id: `dp3_${i}`, accountId: 'a_starling', date, amount: -100, cat: '',
    payee: 'Overdraft', debtId: 'd3',
  })),
];

export const TRANSACTIONS: Transaction[] = [
  ...TX_BASE, ...INTEREST_POSTINGS, ...DEBT_PAYMENTS, ...TERM_CASHOUTS,
];

/** The accounts, with the posted interest credited to the investment account's
    balance. `postDueInterest` moves the balance when it posts, so the seed has to
    carry the same money or the demo's cash would be short by what it has paid. */
export const ACCOUNTS: Account[] = (() => {
  const credited = new Map<string, number>();
  for (const t of INTEREST_POSTINGS) {
    credited.set(t.accountId, (credited.get(t.accountId) ?? 0) + t.amount);
  }
  // A debt payment is an expense like any other, so the demo's cash has to be
  // short by what it paid: a balance that ignored the entries would not add up.
  const debited = new Map<string, number>();
  for (const t of DEBT_PAYMENTS) {
    debited.set(t.accountId, (debited.get(t.accountId) ?? 0) + t.amount);
  }
  return ACCOUNTS_BASE.map((a) => {
    const delta = (credited.get(a.id) ?? 0) + (debited.get(a.id) ?? 0);
    return delta ? { ...a, balance: Math.round((a.balance + delta) * 100) / 100 } : a;
  });
})();

export const BUDGETS: Budget[] = [
  { id: 'b1', cat: 'c_groceries', limit: 320, spent: 184.22 },
  { id: 'b2', cat: 'c_food_dining', limit: 200, spent: 196.85 },
  { id: 'b3', cat: 'c_transport', limit: 150, spent: 64.1 },
  { id: 'b4', cat: 'c_subscriptions', limit: 45, spent: 52.98 },
  // Shopping is paused, with one pause already behind it, so a fresh install
  // shows both halves of the feature: a paused row with its link, and a history
  // that has something in it. A budget that was never paused has no link, so a
  // seed without this would leave the history screen unreachable by accident.
  {
    id: 'b5', cat: 'c_shopping', limit: 180, spent: 59.99,
    pausedAt: '2026-11-02',
    pauses: [{ from: '2026-09-14', to: '2026-10-02' }, { from: '2026-11-02' }],
  },
];

export const PLANNED: Planned[] = [
  // The plan a fresh install opens: three months behind, and its amount was
  // raised part-way through — so the page shows overdue rows, a dated amount
  // change, and history that kept the figure it was due at.
  {
    id: 'p16', payee: 'Rent — Flat 12', amount: -1550.0, currency: 'GBP', cat: 'c_bills_utilities',
    next: '2026-09-01', freq: 'Monthly', kind: 'out', accountId: 'a_starling',
    amountChanges: [{ on: '0000-01-01', amount: -1450.0 }, { on: '2026-09-15', amount: -1550.0 }],
    settled: [
      { date: '2026-07-01', status: 'dismissed', amount: -1450.0 },
      { date: '2026-08-01', status: 'confirmed', amount: -1450.0 },
    ],
  },
  // A transfer plan, and a cross-currency one: pounds out, euros in.
  {
    id: 'p17', payee: 'Savings top-up', amount: 300.0, currency: 'GBP', cat: '',
    next: '2026-10-01', freq: 'Monthly', kind: 'transfer', accountId: 'a_starling', toAccountId: 'a_revolut',
    settled: [{ date: '2026-09-01', status: 'confirmed', amount: 300.0 }],
  },
  { id: 'p1', payee: 'Rent — Deansgate', amount: -1250.0, currency: 'GBP', cat: 'c_bills_utilities', next: '2026-11-10', freq: 'Monthly', kind: 'out', accountId: 'a_monzo' },
  { id: 'p2', payee: 'Netflix', amount: -12.99, currency: 'GBP', cat: 'c_subscriptions', next: '2026-12-04', freq: 'Monthly', kind: 'out', accountId: 'a_monzo', unused: true },
  { id: 'p3', payee: 'Spotify', amount: -10.99, currency: 'GBP', cat: 'c_subscriptions', next: '2026-11-30', freq: 'Monthly', kind: 'out', accountId: 'a_monzo' },
  { id: 'p4', payee: 'Gym — PureGym', amount: -24.99, currency: 'GBP', cat: 'c_health', next: '2026-11-15', freq: 'Monthly', kind: 'out', accountId: 'a_monzo' },
  { id: 'p5', payee: 'Salary', amount: 3120.0, currency: 'GBP', cat: 'c_income', next: '2026-12-05', freq: 'Monthly', kind: 'in', accountId: 'a_monzo' },
  { id: 'p6', payee: 'Rent — Lekki', amount: -450000.0, currency: 'NGN', cat: 'c_bills_utilities', next: '2026-11-08', freq: 'Monthly', kind: 'out', accountId: 'a_ngn' },
  { id: 'p7', payee: 'Airtime & data', amount: -15000.0, currency: 'NGN', cat: 'c_bills_utilities', next: '2026-11-12', freq: 'Monthly', kind: 'out', accountId: 'a_ngn' },
  { id: 'p8', payee: 'Salary — Lagos', amount: 600000.0, currency: 'NGN', cat: 'c_income', next: '2026-11-28', freq: 'Monthly', kind: 'in', accountId: 'a_ngn' },
  { id: 'p9', payee: 'Rent — Brooklyn', amount: -800.0, currency: 'USD', cat: 'c_bills_utilities', next: '2026-11-09', freq: 'Monthly', kind: 'out', accountId: 'a_chase' },
  { id: 'p10', payee: 'iCloud+', amount: -2.99, currency: 'USD', cat: 'c_subscriptions', next: '2026-12-01', freq: 'Monthly', kind: 'out', accountId: 'a_chase', unused: true },
  { id: 'p11', payee: 'Rent — Berlin', amount: -650.0, currency: 'EUR', cat: 'c_bills_utilities', next: '2026-11-11', freq: 'Monthly', kind: 'out', accountId: 'a_revolut' },
  { id: 'p12', payee: 'Rent — Osaka', amount: -85000.0, currency: 'JPY', cat: 'c_bills_utilities', next: '2026-11-07', freq: 'Monthly', kind: 'out', accountId: 'a_jpy' },
  // Beyond the 30-day window, so "next 30 days" means something.
  { id: 'p13', payee: 'Car insurance', amount: -186.4, currency: 'GBP', cat: 'c_bills_utilities', next: '2027-01-15', freq: 'Quarterly', kind: 'out', accountId: 'a_monzo' },
  { id: 'p14', payee: 'Domain renewal', amount: -11.99, currency: 'GBP', cat: 'c_subscriptions', next: '2026-12-20', freq: 'Yearly', kind: 'out', accountId: 'a_monzo' },
  { id: 'p15', payee: 'Amex statement', amount: -640.0, currency: 'USD', cat: 'c_bills_utilities', next: '2026-12-28', freq: 'Monthly', kind: 'out', accountId: 'a_chase' },
];

/** Money owed between the user and others, in the demo. A mix so the section
    shows its whole range on a fresh install: some outstanding and not yet due,
    one overdue, and two already settled — and in more than one currency, because
    a debt is denominated like everything else here and a pound invoice and a
    naira invoice are two amounts, never one total. The dates straddle DEMO_TODAY
    (2026-11-08) so "overdue" means something. One invoice carries the optional
    "more details" in full, so the demo shows a fuller invoice as well as the
    simple ones; the rest stay a name, an amount and a date.

    Two of them run the *other* way — money the user owes, not money owed to them
    — so the "you owe" side is populated on a fresh install too. One is still to
    pay, one is settled, and neither carries a `direction` key of `'in'`: an
    incoming invoice stores nothing, which is the shape every invoice had before
    direction existed. */
export const INVOICES: Invoice[] = [
  { id: 'inv1', payee: 'Acme Design Co', amount: 2400.0, currency: 'GBP', due: '2026-11-30', note: 'November retainer' },
  { id: 'inv2', payee: 'Studio Lambert', amount: 850.0, currency: 'GBP', due: '2026-10-28', note: 'Brand refresh' },
  { id: 'inv3', payee: 'Chidi Okafor', amount: 320000.0, currency: 'NGN', due: '2026-11-20', note: 'Website build' },
  { id: 'inv4', payee: 'Bright Harbour', amount: 1200.0, currency: 'USD', due: '2026-11-15', note: 'Consulting' },
  { id: 'inv5', payee: 'Marta Silva', amount: 600.0, currency: 'EUR', due: '2026-10-31', paid: '2026-10-30', note: 'Illustration work' },
  { id: 'inv6', payee: 'Northwind Ltd', amount: 1850.0, currency: 'GBP', due: '2026-10-15', paid: '2026-10-14', note: 'Q3 audit' },
  {
    id: 'inv7',
    payee: 'Meridian Press',
    amount: 3150.0,
    currency: 'GBP',
    due: '2026-12-08',
    note: 'Autumn catalogue — design and print',
    details: {
      business: 'Allfold Studio',
      soleTrader: 'Jeremy Vondee',
      businessAddress: '12 Fold Lane\nManchester M1 4AB',
      businessContact: 'hello@allfold.app · 0161 496 0000',
      companyNo: '11223344',
      vatNo: 'GB 123 4567 89',
      bank: 'Allfold Studio · 12345678 · 04-00-04',
      payMethod: 'Bank transfer (BACS)',
      contact: 'Priya Nair',
      email: 'accounts@meridianpress.co.uk',
      phone: '+44 20 7946 0958',
      address: 'Meridian Press Ltd\n48 Borough High Street\nLondon SE1 1XF',
      customerVat: 'GB 987 6543 21',
      po: 'PO-2026-4471',
      reference: 'MP/AUTUMN/24',
      number: 'INV-0042',
      issued: '2026-11-08',
      supply: '2026-11-06',
      terms: 'Payment due within 30 days of issue',
      lateTerms: 'Late payments accrue interest at 8% above the Bank of England base rate.',
      payment: 'INV-0042 / MP-AUTUMN-24',
    },
  },
  { id: 'inv8', payee: 'City Plumbing', amount: 480.0, currency: 'GBP', due: '2026-11-22', direction: 'out', note: 'Boiler service' },
  { id: 'inv9', payee: 'Halcyon Studio', amount: 950.0, currency: 'USD', due: '2026-10-20', direction: 'out', paid: '2026-10-19', note: 'Retouching' },
];

/** Savings goals, in the demo. A mix so the section shows its whole range on a
    fresh install: one on track with a monthly figure to hit, one that skipped a
    month (so the "you missed a month" reminder has something to fire on), one
    already reached, and one whose date has gone by unfunded. In more than one
    currency, because a savings pot is denominated like everything else here.

    The top-ups are the record; a goal's saved total is their sum, so there is no
    `saved` figure here to fall out of step with the contributions below. */
export const GOALS: Goal[] = [
  // g1 is the shared one: two people, each with their own monthly amount, and
  // the other person paused — so a fresh install shows the whole feature without
  // anyone having to set it up. The pause is on the *person*, never on the goal.
  //
  // No `invite` here on purpose: every install seeds this same demo, so a fixed
  // code would be the *same* code on both phones and the second person's join
  // would be refused as "already on this goal". The goal screen mints a fresh
  // code per install the first time it is opened.
  {
    id: 'g1', name: 'Japan 2027', emoji: '🗾', target: 6000, currency: 'GBP',
    due: '2027-06-01', created: '2026-06-01', note: 'Two of us, one trip',
    shared: {
      meMonthly: 180,
      people: [{ id: 'p-ada', name: 'Ada', monthly: 150, pausedAt: '2026-11-25' }],
    },
  },
  { id: 'g2', name: 'Kyoto in spring', emoji: '🌸', target: 300000, currency: 'JPY', due: '2027-03-01', created: '2026-08-01' },
  // g3 is the other shared one, and both sides are still saving — the state g1
  // cannot show. It is also already met, so the ring is full and split in two.
  {
    id: 'g3', name: 'New laptop', emoji: '💻', target: 1800, currency: 'GBP',
    due: '2026-12-15', created: '2026-09-01',
    shared: {
      meMonthly: 200,
      people: [{ id: 'p-priya', name: 'Priya', monthly: 100 }],
    },
  },
  { id: 'g4', name: 'Wedding', emoji: '💍', target: 8000, currency: 'USD', due: '2026-10-01', created: '2026-01-15', note: 'Venue deposit first' },

  // Three debts, so a fresh install shows every state the feature has: one
  // being paid down on plan, one nobody has touched (the state the reminders
  // exist for), and one already cleared. A debt is a goal with terms on it —
  // `target` is what is owed, `due` the day the user wants it clear.
  {
    id: 'd1', name: 'Credit card', emoji: '💳', target: 1200, currency: 'GBP',
    due: '2027-06-01', created: '2026-06-01',
    debt: { rate: 21.9, rateType: 'APR', everyDays: 30, payment: 150, frequency: 'Monthly' },
  },
  // d2 is the shared one: a debt is a goal with terms, so it is shared with the
  // goal's own invite, and the terms travel in the link. No `invite` code here
  // for the same reason g1 has none — one code on every install would be the
  // same code on both phones and the second join refused.
  {
    id: 'd2', name: 'Store card', emoji: '🧾', target: 3000, currency: 'GBP',
    due: '2027-05-01', created: '2026-05-01',
    debt: { rate: 22.9, rateType: 'APR', everyDays: 30, payment: 250, frequency: 'Monthly' },
    shared: { meMonthly: 125, people: [{ id: 'p-sam', name: 'Sam', monthly: 125 }] },
  },
  {
    id: 'd3', name: 'Overdraft', emoji: '🏦', target: 500, currency: 'GBP',
    due: '2026-12-01', created: '2026-01-01',
    debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 100, frequency: 'Monthly' },
  },
];

/** The top-ups behind the demo goals. The goal totals above are their sums: g1 is
    funded every month through the current one, g2 skipped October, g3 is met by
    two people together, and g4 has only the first of its instalments in. */
export const GOAL_CONTRIBUTIONS: GoalContribution[] = [
  { id: 'gc1', goalId: 'g1', amount: 400, date: '2026-06-05' },
  { id: 'gc2', goalId: 'g1', amount: 400, date: '2026-07-05' },
  { id: 'gc3', goalId: 'g1', amount: 400, date: '2026-08-05' },
  { id: 'gc4', goalId: 'g1', amount: 400, date: '2026-09-05' },
  { id: 'gc5', goalId: 'g1', amount: 400, date: '2026-10-05' },
  { id: 'gc6', goalId: 'g1', amount: 400, date: '2026-11-05' },
  // Ada's side of g1: she saved through October, then paused on the 25th.
  { id: 'gc1a', goalId: 'g1', amount: 375, date: '2026-07-05', by: 'p-ada' },
  { id: 'gc2a', goalId: 'g1', amount: 375, date: '2026-08-05', by: 'p-ada' },
  { id: 'gc3a', goalId: 'g1', amount: 375, date: '2026-09-05', by: 'p-ada' },
  { id: 'gc4a', goalId: 'g1', amount: 375, date: '2026-10-05', by: 'p-ada' },
  { id: 'gc7', goalId: 'g2', amount: 40000, date: '2026-08-20' },
  { id: 'gc8', goalId: 'g2', amount: 40000, date: '2026-09-20' },
  { id: 'gc9', goalId: 'g3', amount: 600, date: '2026-09-10' },
  { id: 'gc10', goalId: 'g3', amount: 600, date: '2026-11-02' },
  // Priya's half of g3: still saving, so the ring shows both people live.
  { id: 'gc9p', goalId: 'g3', amount: 300, date: '2026-09-10', by: 'p-priya' },
  { id: 'gc10p', goalId: 'g3', amount: 300, date: '2026-11-02', by: 'p-priya' },
  { id: 'gc11', goalId: 'g4', amount: 1200, date: '2026-02-01' },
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
    trades: TRADES,
    budgets: BUDGETS,
    planned: PLANNED,
    invoices: INVOICES,
    goals: GOALS,
    goalContributions: GOAL_CONTRIBUTIONS,
    displayCurrency,
    rates,
    today: DEMO_TODAY,
  };
}

/** A second demo dataset, built for the verification skill.

    The seeded data above hides three things the skill needs to see:

    - its investment wallet is *named* `w_invest`, so a rule that tests the id
      prefix passes by luck. Here the investment wallet has a generated id, so
      only the `investment` flag can find it;
    - it has exactly one wallet per currency, so the transfer step never has to
      choose between two wallets of the same currency;
    - nothing exercises sending to a currency the user keeps but has not given a
      wallet.

    It is the same ledger with those three gaps closed, so a run against it
    fails if any of the fixes regressed. */
export function stressDemo(displayCurrency = 'GBP', rates: Rates = seedRates()) {
  // A generated-looking id, the shape a wallet the user creates actually gets.
  const investId = 'w_9f3a2c';
  const wallets: Wallet[] = WALLETS.map((w) => (w.id === 'w_invest' ? { ...w, id: investId } : w));
  const accounts: Account[] = ACCOUNTS.map((a) =>
    (a.walletId === 'w_invest' ? { ...a, walletId: investId } : a));

  // A second euro wallet, so the transfer step must group by currency rather
  // than assume one wallet per currency.
  wallets.push({
    id: 'w_euro2', name: 'Euro savings', emoji: '🇪🇺', tint: '#00b8d9',
    note: 'Second euro wallet', currency: 'EUR',
  });
  accounts.push({
    id: 'a_n26', walletId: 'w_euro2', name: 'N26', emoji: '🔵',
    type: 'Bank', currency: 'EUR', balance: 220,
  });

  return {
    ...demoData(displayCurrency, rates),
    wallets,
    accounts,
  };
}
