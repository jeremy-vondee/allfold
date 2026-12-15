/* Allfold — finance tests.

   These pin the rules that must not drift, and they check the ported logic
   against figures the original web prototype displayed. If a total here stops
   matching, the port is wrong — not the figure.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { demoData, stressDemo } from '../src/data/demo.ts';
import { termCashBack } from '../src/logic/mature.ts';
import { conv } from '../src/logic/money.ts';
import { plannedNextDue } from '../src/logic/planned.ts';
import {
  CUSTOM_MAX,
  DEMO_TODAY,
  netWorthSeries,
  dueLabel,
  UNCLASSIFIED_SECTOR,
  accountById,
  PERF_RANGES,
  perfWindowLabel,
  perfWindowStart,
  windowGainOf,
  seriesWindow,
  accountValue,
  accountValues,
  holdingDayChange,
  activeCurrencies,
  allocationByType,
  allocationBySector,
  categoryById,
  chosenCurrencies,
  countedHoldings,
  compareRange,
  currenciesPresent,
  currencyTotals,
  customRange,
  daysInMonth,
  daysUntil,
  monthsSpanned,
  forecastWindow,
  holdingCost,
  holdingPrice,
  holdingValue,
  holdingValueInDisplay,
  holdingsByType,
  holdingsOf,
  groupByDay,
  investPrerequisite,
  invoiceDirection,
  invoicesDue,
  invoicesOwed,
  invoicesPayable,
  invoicesSettled,
  invoicesSettledIn,
  netWorth,
  pctChange,
  performanceSeries,
  periodRange,
  sameNumbers,
  pieSlicesForWallet,
  plannedFor,
  plannedLater,
  portfolioCost,
  portfolioDayChange,
  portfolioDayChangePct,
  portfolioValue,
  previousSpan,
  spendByCat,
  splitClosedHoldings,
  stockHoldingsForWallet,
  totalsByCurrency,
  transferDestination,
  txInRange,
  walletAllocationByType,
  walletHasPie,
  walletTotal,
  walletValue,
  walletValueByCurrency,
  walletValues,
  ymd,
} from '../src/logic/finance.ts';

const data = demoData('GBP');
// The demo's `today` comes from demoData already. Term holdings accrue to that
// date, so every valuation in this file uses the same day the demo was built on.

test('a term holding accrues, so its value is not its stored price', () => {
  // A fixed deposit's stored price is the principal; its value moves with time.
  // This pins that the value path and the price path agree, so a total built
  // from `holdingValue(h, holdingPrice(data, h).price)` (the stored price) still matches one built
  // from `holdingPrice(data, h)` (the accrual). If they diverged, a wallet hero
  // and a wallet pie would print different money.
  const deposit = data.holdings.find((h) => h.term);
  assert.ok(deposit, 'the demo needs a fixed-term holding for this to mean anything');
  const accrued = holdingValue(deposit, holdingPrice(data, deposit).price);
  assert.ok(accrued > deposit.term.principal, 'a term part-way through is worth more than its principal');
  assert.ok(accrued <= deposit.term.faceValue + 1e-9, 'and never more than its face value');
});

/* ---------------- the currency rule ---------------- */

test('a wallet total is an exact sum in the wallet\'s own currency', () => {
  // Everyday holds only GBP accounts, so its total is a plain sum — no
  // conversion, because there is nothing of another currency inside it.
  const everyday = data.wallets.find((w) => w.id === 'w_everyday');
  const total = walletTotal(data, everyday);

  const raw = data.accounts
    .filter((a) => a.walletId === 'w_everyday')
    .reduce((s, a) => s + a.balance, 0);
  assert.equal(total, raw, 'a single-currency wallet sums exactly');
  assert.ok(total > 0);
});

test('a wallet in another currency sums in that currency', () => {
  // The Naira wallet's total is a naira figure, not converted to the display
  // currency — the wallet is the book, and the book is in NGN.
  const naira = data.wallets.find((w) => w.id === 'w_naira');
  const total = walletTotal(data, naira);
  const raw = data.accounts
    .filter((a) => a.walletId === 'w_naira')
    .reduce((s, a) => s + a.balance, 0);
  assert.equal(total, raw);
  assert.ok(total > 1_000_000, 'a naira balance is large in its own units');
});

test('a currency ledger sums only its own currency', () => {
  const gbp = currencyTotals(data, 'GBP', DEMO_TODAY);
  const gbpAccounts = data.accounts.filter((a) => a.currency === 'GBP');
  assert.equal(gbp.accounts, gbpAccounts.length);
  assert.ok(gbp.accounts > 1);
});

test('a single-currency ledger balance needs no conversion', () => {
  const ngn = currencyTotals(data, 'NGN', DEMO_TODAY);
  const raw = data.accounts
    .filter((a) => a.currency === 'NGN')
    .reduce((s, a) => s + a.balance, 0);
  assert.equal(ngn.balance, raw);
});

test('a currency ledger value adds the holdings held in that currency', () => {
  // GBP is the currency that holds the investment accounts, so its ledger value
  // must exceed its cash-only balance by the holdings inside them — that is what
  // makes the combined view's rows reconcile with the Estimated total.
  const gbp = currencyTotals(data, 'GBP', DEMO_TODAY);
  assert.ok(gbp.invested > 0, 'GBP accounts hold investments');
  assert.equal(gbp.value, gbp.balance + gbp.invested);
  assert.ok(gbp.value > gbp.balance);
});

test("the per-currency values sum to net worth", () => {
  // The combined view lists one row per currency and one Estimated total. If the
  // rows show cash only they do not add up to the total, which counts holdings —
  // the exact drift this pins. Each ledger is converted into the display currency
  // once, so the sum matches netWorth().
  const display = data.displayCurrency;
  const rows = [...new Set(data.accounts.map((a) => a.currency))];
  const sum = rows.reduce(
    (s, c) => s + conv(currencyTotals(data, c, DEMO_TODAY).value, c, display, data.rates.gbpPerUnit),
    0,
  );
  assert.ok(Math.abs(sum - netWorth(data)) < 0.01, `rows ${sum} vs net worth ${netWorth(data)}`);
});

test('totalsByCurrency never merges two currencies into one row', () => {
  const rows = totalsByCurrency(data, periodRange('This month'));
  const codes = rows.map((r) => r.currency);
  assert.equal(new Set(codes).size, codes.length, 'each currency appears once');
});

/* ---------------- portfolio ---------------- */

test("a holding's day move is the position's, not one unit's", () => {
  /* A 200-share holding that moved 20p a share moved £40. The per-unit figure
     was returned for years because the seeded prices had no previous close, so
     the line never drew; a live quote exposes it — a fractional coin reported
     £159 on a £293 position. */
  const d = demoData('GBP');
  const h = d.holdings.find((x) => x.symbol === 'BP');
  const quote = { price: h.price + 0.2, previousClose: h.price, currency: h.currency, at: 0, live: true };
  const withQuote = { ...d, quotes: { bySymbol: { [h.symbol]: quote }, fetchedAt: 0, source: 'yahoo' } };
  const moved = holdingDayChange(withQuote, h);
  assert.ok(Math.abs(moved - h.qty * 0.2) < 1e-9, `expected ${h.qty * 0.2}, got ${moved}`);
  // No previous close means no figure, never a confident zero.
  const noClose = { ...d, quotes: { bySymbol: { [h.symbol]: { ...quote, previousClose: undefined } }, fetchedAt: 0, source: 'yahoo' } };
  assert.equal(holdingDayChange(noClose, h), undefined);
});

test('holding value and cost are quantity times price and average', () => {
  // Against the holding's own figures, not a number copied from the seed: the
  // demo's quantities are fractional (a broker fills an amount with 12.01011378
  // shares), so a literal share count here would pin the seed rather than the rule.
  const apple = data.holdings.find((h) => h.symbol === 'AAPL');
  assert.ok(apple.qty > 0 && apple.qty % 1 !== 0, 'the demo holds a fraction of a share');
  assert.equal(holdingValue(apple), apple.qty * apple.price);
  assert.equal(holdingCost(apple), apple.qty * apple.avg);
});

test('portfolio value converts each holding from its own currency', () => {
  // Apple is priced in USD, so its value must be converted, not added raw.
  const appleRaw = holdingValue(data.holdings.find((h) => h.symbol === 'AAPL'));
  const appleConverted = conv(appleRaw, 'USD', 'GBP', data.rates.gbpPerUnit);
  assert.notEqual(appleRaw, appleConverted);
  assert.ok(portfolioValue(data) > 0);
});

test('the portfolio is worth more than it cost in this dataset', () => {
  assert.ok(portfolioValue(data) > portfolioCost(data));
});

test('holdingsOf returns only that account positions', () => {
  const coinbase = holdingsOf(data, 'a_coinbase');
  assert.equal(coinbase.length, 2);
  assert.ok(coinbase.every((h) => h.accountId === 'a_coinbase'));
});

test('net worth counts every account once, cash and holdings alike', () => {
  // An investment account's balance is its uninvested cash, and its holdings are
  // counted separately. The two add up; neither stands in for the other. The old
  // version excluded investment balances from the cash side, which dropped that
  // uninvested cash out of net worth entirely.
  const cash = data.accounts.reduce(
    (s, a) => s + conv(a.balance, a.currency, 'GBP', data.rates.gbpPerUnit),
    0,
  );
  assert.ok(
    Math.abs(netWorth(data) - (cash + portfolioValue(data))) < 0.01,
    'net worth is the accounts plus the portfolio',
  );
  // And the investment account's cash really is in there, not silently dropped.
  const stocks = data.accounts.find((a) => a.id === 'a_stocks');
  assert.ok(stocks.balance > 0, 'the fixture needs uninvested cash to be meaningful');
  assert.ok(netWorth(data) > portfolioValue(data), 'net worth must exceed the portfolio alone');
});

test('net worth does not double-count a position as both cash and holdings', () => {
  // The failure this guards against: an investment account whose balance was the
  // *value* of its holdings, so net worth counted the same money twice. Here the
  // holdings are emptied, and net worth must drop by exactly the portfolio — the
  // account's own cash is untouched.
  const emptied = { ...data, holdings: [] };
  assert.ok(
    Math.abs(netWorth(emptied) - (netWorth(data) - portfolioValue(data))) < 0.01,
    'emptying the holdings removes exactly the portfolio, no more',
  );
});

test('a user-created investment wallet is not counted as cash too', () => {
  // The regression: an investment wallet whose id does not start `w_invest`.
  // Its balance was summed as cash *and* its holdings as portfolio, inflating
  // net worth by the account balance.
  const moved = {
    ...data,
    wallets: data.wallets.map((w) => (w.investment ? { ...w, id: 'w_ab12cd' } : w)),
    accounts: data.accounts.map((a) => (a.walletId === 'w_invest' ? { ...a, walletId: 'w_ab12cd' } : a)),
  };
  assert.equal(netWorth(moved), netWorth(data), 'net worth must not change when an id changes');
});

/* ---------------- an investment wallet's pie ---------------- */

test('an investment wallet\'s slices sum to the same money its hero shows', () => {
  // The regression: the pie drew every holding in the app converted to the
  // display currency, while the hero showed only the wallet's cash. The two
  // described different money in different currencies.
  //
  // The wallet now holds a second currency (a USD account beside the GBP one),
  // so the cash side is converted per account — a balance is a fact of its own
  // currency and cannot be added to another at par. That is the same conversion
  // `walletAllocationByType` and `walletTotal` do, so the arcs still close.
  const parts = walletAllocationByType(data, 'w_invest');
  const sliceSum = parts.reduce((s, pt) => s + pt.value, 0);
  const wallet = data.wallets.find((w) => w.id === 'w_invest');
  const cash = data.accounts
    .filter((a) => a.walletId === 'w_invest')
    .reduce((s, a) => s + conv(a.balance, a.currency, wallet.currency, data.rates.gbpPerUnit), 0);
  // The counted set: a closed term (the demo's cashed-out 91 day deposit) is
  // still listed as a holding but is no longer part of the wallet's worth.
  const holdingsValue = countedHoldings(data)
    .filter((h) => data.accounts.some((a) => a.id === h.accountId && a.walletId === 'w_invest'))
    .reduce((s, h) => s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, wallet.currency, data.rates.gbpPerUnit), 0);
  assert.ok(Math.abs(sliceSum - (cash + holdingsValue)) < 0.01, 'the arcs must close against the hero');
  assert.ok(parts.some((pt) => pt.name === 'Cash'), 'uninvested cash is a slice of its own');
});

test('an investment wallet may hold accounts in more than one currency', () => {
  // The carve-out: a plain wallet holds exactly one currency, an investment
  // wallet may hold several. The demo has to exercise it, or the case is only
  // ever theoretical.
  const wallet = data.wallets.find((w) => w.id === 'w_invest');
  const held = new Set(
    data.accounts.filter((a) => a.walletId === 'w_invest').map((a) => a.currency),
  );
  assert.ok(held.size > 1, 'the demo investment wallet holds more than one currency');
  assert.ok(held.has(wallet.currency), 'it still reports in its own currency');
  // And the wallet's total is a single figure in that reporting currency, with
  // the other currency converted into it rather than added at par.
  const atPar = data.accounts
    .filter((a) => a.walletId === 'w_invest')
    .reduce((s, a) => s + a.balance, 0);
  assert.notEqual(walletTotal(data, wallet), atPar, 'the foreign balance is converted, not summed at par');
});

test('an investment wallet shows only its own holdings, not the whole portfolio', () => {
  const parts = walletAllocationByType(data, 'w_invest');
  const sum = parts.reduce((s, pt) => s + pt.value, 0);
  assert.notEqual(sum, portfolioValue(data), 'the wallet pie is not the app-wide portfolio');
});

/* ---------------- a pie is a stock mix ---------------- */

test('a pie\'s slices are the wallet\'s stocks and nothing else', () => {
  // The rule the feature rests on: the target mix is a mix of *equities*.
  // An ETF or a crypto position in the same wallet is an investment, but it is
  // not a slice — a target weight on it would say something the user did not
  // mean. The wallet's own donut still counts every type; that chart answers a
  // different question ("what is this wallet made of").
  const slices = pieSlicesForWallet(data, 'w_invest');
  const stocks = stockHoldingsForWallet(data, 'w_invest');
  assert.ok(stocks.length > 0, 'the fixture needs stocks for this to mean anything');
  assert.deepEqual(
    slices.map((sl) => sl.holdingId).sort(),
    stocks.map((h) => h.id).sort(),
    'the slices are exactly the stocks, in some order',
  );
  assert.ok(stocks.every((h) => h.type === 'Stock'));
});

test('a pie ignores a wallet\'s ETFs, funds, money market and crypto', () => {
  const sliceIds = new Set(pieSlicesForWallet(data, 'w_invest').map((sl) => sl.holdingId));
  const nonStock = data.holdings.filter(
    (h) => h.type !== 'Stock' && data.accounts.some((a) => a.id === h.accountId && a.walletId === 'w_invest'),
  );
  assert.ok(nonStock.length > 0, 'the demo needs non-stock investments in the pie wallet');
  for (const h of nonStock) {
    assert.ok(!sliceIds.has(h.id), `${h.symbol} (${h.type}) must not be a slice`);
  }
});

test('the pie\'s slice values sum to the stocks\' value, not the wallet\'s', () => {
  // The pie is the equities. Its total is the equities' value, and the wallet's
  // own total is larger than that by the other types it holds — the two figures
  // describe different money and must not be conflated.
  const slices = pieSlicesForWallet(data, 'w_invest');
  const sliceSum = slices.reduce((s, sl) => s + sl.value, 0);
  const wallet = data.wallets.find((w) => w.id === 'w_invest');
  const stocks = stockHoldingsForWallet(data, 'w_invest').reduce(
    (s, h) => s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, wallet.currency, data.rates.gbpPerUnit),
    0,
  );
  assert.ok(Math.abs(sliceSum - stocks) < 0.01, 'the pie is worth exactly its stocks');
  assert.ok(walletValue(data, wallet) > sliceSum + 0.01, 'the wallet is worth more than its stocks alone');
});

/* ---------------- what a wallet is worth ---------------- */

test('walletValue counts an investment wallet\'s cash and its holdings', () => {
  // A wallet's stored total is only the *uninvested* cash. Listing an investment
  // wallet in the Wallets tab with that figure alone would hide every position in
  // it, so the row shows cash plus holdings — converted from each holding's own
  // currency into the wallet's.
  const wallet = data.wallets.find((w) => w.id === 'w_invest');
  const cash = walletTotal(data, wallet);
  const holdings = countedHoldings(data)
    .filter((h) => data.accounts.some((a) => a.id === h.accountId && a.walletId === wallet.id))
    .reduce((s, h) => s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, wallet.currency, data.rates.gbpPerUnit), 0);
  assert.ok(Math.abs(walletValue(data, wallet) - (cash + holdings)) < 0.01);
  assert.ok(walletValue(data, wallet) > cash, 'the positions are in the figure, not just the cash');
});

test('walletValue on a cash wallet is just its balance', () => {
  const everyday = data.wallets.find((w) => w.id === 'w_everyday');
  assert.ok(Math.abs(walletValue(data, everyday) - walletTotal(data, everyday)) < 0.01);
});

test('walletValues agrees with walletValue for every wallet', () => {
  // The Wallets tab reads the batch form so it does not rebuild the account and
  // holding groupings once per row. Two code paths for one figure is how a row
  // and a screen come to disagree, so the batch is pinned to the single form.
  for (const seed of [demoData('GBP'), stressDemo()]) {
    const batch = walletValues(seed);
    assert.equal(batch.size, seed.wallets.length, 'every wallet has a figure');
    for (const w of seed.wallets) {
      assert.ok(
        Math.abs(batch.get(w.id) - walletValue(seed, w)) < 0.01,
        `${w.id}: batch ${batch.get(w.id)} vs single ${walletValue(seed, w)}`,
      );
    }
  }
});

test('a wallet figure is the sum of the account rows shown beneath it', () => {
  // The wallet hero and its account rows must reconcile — the same invariant the
  // currency ledger and the Wallets estimate are held to. `walletValues` sums
  // `accountValueFrom` per account, so a wallet whose accounts are in several
  // currencies (the investment wallet in `stressDemo`) still adds up once each
  // is converted into the wallet's own currency.
  for (const seed of [demoData('GBP'), stressDemo()]) {
    const batch = walletValues(seed);
    for (const w of seed.wallets) {
      const rows = seed.accounts
        .filter((a) => a.walletId === w.id && !a.excluded)
        .reduce((s, a) => s + conv(accountValue(seed, a), a.currency, w.currency, seed.rates.gbpPerUnit), 0);
      assert.ok(
        Math.abs(batch.get(w.id) - rows) < 0.01,
        `${w.id}: wallet ${batch.get(w.id)} vs its account rows ${rows}`,
      );
    }
  }
});

test('accountValue is cash plus holdings, not the cash balance alone', () => {
  // The regression the user hit: the wallet's account row showed `balance` —
  // the uninvested cash — so the demo's Stocks & Shares account read £411.40
  // while its own screen read the full total. The row now reads `accountValue`,
  // the same definition the account screen uses.
  const acct = data.accounts.find((a) => a.id === 'a_stocks');
  const holdings = holdingsOf(data, acct.id);
  assert.ok(holdings.length > 0, 'the account has positions, so the two figures differ');
  const value = accountValue(data, acct);
  assert.ok(value > acct.balance * 10, 'the holdings dominate; the balance alone is not the account');
  // `holdingsOf` lists every position including a closed term; the worth counts
  // only the live ones, so the hand-sum below reads the same set.
  const live = new Set(countedHoldings(data).map((h) => h.id));
  const expected = acct.balance + holdings.filter((h) => live.has(h.id)).reduce(
    (s, h) => s + conv(holdingValue(h, holdingPrice(data, h).price), h.currency, acct.currency, data.rates.gbpPerUnit),
    0,
  );
  assert.ok(Math.abs(value - expected) < 0.01);
});

test('accountValue converts a foreign-currency holding into the account currency', () => {
  // A GBP account holds USD stocks. Adding a dollar value to a sterling balance
  // at par is a number of no currency, so each holding is converted first.
  const acct = data.accounts.find((a) => a.id === 'a_stocks');
  const foreign = holdingsOf(data, acct.id).filter((h) => h.currency !== acct.currency);
  assert.ok(foreign.length > 0, 'the demo exercises a cross-currency holding');
  const atPar = acct.balance + holdingsOf(data, acct.id).reduce(
    (s, h) => s + holdingValue(h, holdingPrice(data, h).price),
    0,
  );
  assert.notEqual(accountValue(data, acct), atPar, 'the foreign holdings are converted, not summed at par');
});

test('an account with no holdings is worth exactly its balance', () => {
  const everyday = data.accounts.find((a) => a.walletId === 'w_everyday');
  assert.ok(holdingsOf(data, everyday.id).length === 0);
  assert.ok(Math.abs(accountValue(data, everyday) - everyday.balance) < 0.01);
});

test('accountValues agrees with accountValue for every account', () => {
  // The batch form exists so a screen listing accounts groups the holdings once
  // instead of per row. It must return exactly what the single form does, or the
  // row and the account's own screen would disagree — the very bug the two
  // helpers exist to prevent.
  const all = accountValues(data);
  for (const a of data.accounts) {
    assert.ok(
      Math.abs((all.get(a.id) ?? 0) - accountValue(data, a)) < 1e-9,
      `${a.id}: batch ${all.get(a.id)} vs single ${accountValue(data, a)}`,
    );
  }
});

test('a plain wallet holding an investment account is worth cash plus holdings', () => {
  // A plain wallet may still hold an `Investment`-type account, and the account
  // carries positions. The wallet hero and its donut must count those positions,
  // or the wallet reads as cash only while the account inside it reads as a
  // funded portfolio. This builds that case rather than trusting the demo, which
  // keeps its positions in the investment-flagged wallet.
  const base = demoData('GBP');
  const wallet = base.wallets.find((w) => w.id === 'w_everyday');
  const withAcct = {
    ...base,
    accounts: [
      ...base.accounts,
      { id: 'a_isa', walletId: wallet.id, name: 'ISA', emoji: '📈', type: 'Investment', currency: 'GBP', balance: 100 },
    ],
    holdings: [
      ...base.holdings,
      { id: 'h_test', accountId: 'a_isa', symbol: 'VUSA', name: 'VUSA', type: 'Stock', currency: 'GBP', qty: 10, avg: 80, price: 90 },
    ],
  };
  const value = walletValue(withAcct, wallet);
  assert.ok(value > 100, 'the position is counted, not just the £100 cash');
  // The donut slices the wallet's own accounts, at what each is worth — so the
  // plain wallet's arcs close against the same figure the hero leads with.
  const rowSum = withAcct.accounts
    .filter((a) => a.walletId === wallet.id)
    .reduce((s, a) => s + accountValue(withAcct, a), 0);
  assert.ok(Math.abs(rowSum - value) < 0.01, `rows ${rowSum} vs wallet ${value}`);
});

/* ---------------- per-currency breakdown ---------------- */

test('a single-currency wallet breaks down to one line, in its own currency', () => {
  const everyday = data.wallets.find((w) => w.id === 'w_everyday');
  const lines = walletValueByCurrency(data, everyday.id);
  assert.equal(lines.length, 1, 'a GBP-only wallet has one line');
  assert.equal(lines[0].currency, 'GBP');
  // The line equals the wallet's total: with nothing to convert, the breakdown
  // and the sum are the same number.
  assert.ok(Math.abs(lines[0].total - walletValue(data, everyday)) < 0.01);
});

test('a multi-currency investment wallet breaks down per currency, not summed', () => {
  // The point of the change: an investment wallet holding GBP and USD must show
  // both, each in its own currency, rather than one converted figure.
  const invest = data.wallets.find((w) => w.id === 'w_invest');
  const lines = walletValueByCurrency(data, invest.id);
  const currencies = lines.map((l) => l.currency).sort();
  assert.deepEqual(currencies, ['GBP', 'USD'], 'both currencies are represented');

  const usd = lines.find((l) => l.currency === 'USD');
  // The USD line is a dollar figure: it holds the USD account's cash and the
  // value of NVDA, both in dollars. It is not restated into sterling.
  assert.ok(usd.total > 260, 'the USD line includes the position, not just the cash');
  assert.ok(usd.total < 10_000, 'the USD line is a dollar figure, not a sterling one');
});

test('the per-currency lines add up to the wallet total once converted', () => {
  // The lines are the honest view; the converted total is the convenience. They
  // must describe the same money, or one of them is wrong.
  const invest = data.wallets.find((w) => w.id === 'w_invest');
  const lines = walletValueByCurrency(data, invest.id);
  const summed = lines.reduce(
    (sum, l) => sum + conv(l.total, l.currency, invest.currency, data.rates.gbpPerUnit),
    0,
  );
  assert.ok(Math.abs(summed - walletValue(data, invest)) < 0.01,
    `lines convert to ${summed}, wallet total is ${walletValue(data, invest)}`);
});

test('an empty wallet has no lines rather than a zero in a guessed currency', () => {
  const empty = { ...data, accounts: [], holdings: [] };
  assert.deepEqual(walletValueByCurrency(empty, 'w_invest'), []);
});

test('the lines are ordered largest first', () => {
  const invest = data.wallets.find((w) => w.id === 'w_invest');
  const lines = walletValueByCurrency(data, invest.id);
  for (let i = 1; i < lines.length; i++) {
    assert.ok(Math.abs(lines[i - 1].total) >= Math.abs(lines[i].total), 'lines are not sorted');
  }
});

test('an investment holding in another currency is converted into the wallet\'s', () => {
  // The demo's wallet is GBP and some of its instruments are priced in USD and
  // EUR. A raw sum would add dollars to pounds; the figure must convert first.
  const wallet = data.wallets.find((w) => w.id === 'w_invest');
  const foreign = data.holdings.find(
    (h) => h.currency !== wallet.currency && data.accounts.some((a) => a.id === h.accountId && a.walletId === wallet.id),
  );
  assert.ok(foreign, 'the demo needs a foreign-currency holding in the investment wallet');
  const raw = holdingValue(foreign, foreign.price);
  const converted = conv(raw, foreign.currency, wallet.currency, data.rates.gbpPerUnit);
  assert.notEqual(raw, converted, 'the two are only equal if no conversion happened');
});

test('the demo holds investments in more than one currency', () => {
  const invest = data.wallets.find((w) => w.investment);
  const held = data.holdings.filter((h) => data.accounts.some((a) => a.id === h.accountId && a.walletId === invest.id));
  const currencies = new Set(held.map((h) => h.currency));
  assert.ok(currencies.size >= 2, `the investment wallet holds only ${[...currencies].join(', ')}`);
  assert.ok(
    held.some((h) => h.type !== 'Stock'),
    'and it holds something other than stocks, in the wallet beside the pie',
  );
});

/* ---------------- a pie is optional ---------------- */

test('a wallet with target weights is a pie', () => {
  // The demo's investment wallet is set up as a pie: its stocks carry weights.
  assert.equal(walletHasPie(data, 'w_invest'), true);
});

test('an investment wallet with no target weights is not a pie', () => {
  // A wallet the user built by adding holdings directly has stocks but no
  // targets, so the pie feature simply does not apply to it. The weights are the
  // definition: strip them and the wallet stops being a pie.
  const noTargets = {
    ...data,
    holdings: data.holdings.map((h) => {
      const { targetWeight, ...rest } = h;
      return rest;
    }),
  };
  assert.equal(walletHasPie(noTargets, 'w_invest'), false);
  // And it still has stocks — the absence of a pie is not the absence of slices.
  assert.ok(stockHoldingsForWallet(noTargets, 'w_invest').length > 0);
});

test('a non-investment wallet is never a pie', () => {
  // Even if a stray target weight were written onto a plain wallet's holding,
  // only an investment wallet can be a pie.
  const plain = data.wallets.find((w) => !w.investment);
  const withTarget = {
    ...data,
    holdings: data.holdings.map((h) => ({ ...h, targetWeight: 25 })),
  };
  assert.equal(walletHasPie(withTarget, plain.id), false);
});

/* ---------------- live quotes in the derived figures ---------------- */

/** A quote bag for one symbol, with a previous close, at a fixed time. */
function quotesFor(symbol, price, previousClose, currency = 'GBP') {
  return {
    bySymbol: { [symbol]: { symbol, name: symbol, price, previousClose, currency, at: 1_700_000_000_000, source: 'test' } },
    fetchedAt: 1_700_000_000_000,
    source: 'test',
  };
}

test('a live quote drives the portfolio value instead of the stored price', () => {
  const vusa = data.holdings.find((h) => h.symbol === 'VUSA');
  const before = portfolioValue(data);
  const withQuote = { ...data, quotes: quotesFor('VUSA', vusa.price * 2, vusa.price, 'GBP') };
  // Doubling one holding's price must raise the portfolio, not leave it alone.
  assert.ok(portfolioValue(withQuote) > before);
  const delta = portfolioValue(withQuote) - before;
  assert.ok(Math.abs(delta - conv(holdingValue(vusa), 'GBP', 'GBP', data.rates.gbpPerUnit)) < 1e-6);
});

test('with no quotes every figure matches the pre-feed behaviour', () => {
  // The seam must be invisible when the feed is off: the same numbers as before
  // it existed.
  const off = { ...data, quotes: null };
  assert.equal(portfolioValue(off), portfolioValue(data));
  assert.equal(portfolioCost(off), portfolioCost(data));
});

test('the day change sums only holdings that have a previous close', () => {
  // One holding has a day figure, the other does not. The one without must
  // neither add to nor subtract from the total.
  const vusa = data.holdings.find((h) => h.symbol === 'VUSA');
  const q = quotesFor('VUSA', vusa.price + 1, vusa.price, 'GBP');
  const withOne = { ...data, quotes: q };
  const change = portfolioDayChange(withOne);
  assert.ok(change !== undefined);
  assert.ok(Math.abs(change - conv(vusa.qty * 1, 'GBP', 'GBP', data.rates.gbpPerUnit)) < 1e-6);
});

test('with no previous close anywhere the day change is undefined, not zero', () => {
  const quotes = {
    bySymbol: {
      AAPL: { symbol: 'AAPL', name: 'Apple', price: 200, currency: 'USD', at: 1, source: 'test' },
    },
    fetchedAt: 1,
    source: 'test',
  };
  assert.equal(portfolioDayChange({ ...data, quotes }), undefined);
  assert.equal(portfolioDayChangePct({ ...data, quotes }), undefined);
});

/* ---------------- allocation ---------------- */

test('the allocation pie converts every slice into the display currency', () => {
  // The bug this pins: multiplying by the GBP rate without converting to the
  // display currency is only correct when the display currency is GBP. With the
  // display currency set to USD the pie must change, because the USD holding is
  // no longer converted.
  const colors = { Stock: '#1', ETF: '#2', Fund: '#3', 'Money market': '#4', Crypto: '#5' };
  const inGbp = allocationByType({ ...data, displayCurrency: 'GBP' }, colors);
  const inUsd = allocationByType({ ...data, displayCurrency: 'USD' }, colors);
  const total = (rows) => rows.reduce((s, r) => s + r.value, 0);
  assert.ok(total(inGbp) > 0);
  assert.notEqual(total(inGbp), total(inUsd));
  // And the pie total must equal the portfolio value in the same currency.
  assert.ok(Math.abs(total(inGbp) - portfolioValue({ ...data, displayCurrency: 'GBP' })) < 1e-6);
});

test('allocation by type groups and sorts largest first', () => {
  const colors = { Stock: '#1', ETF: '#2', Fund: '#3', 'Money market': '#4', Crypto: '#5' };
  const rows = allocationByType(data, colors);
  const names = rows.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, 'each type once');
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].value >= rows[i].value);
  // Every holding is represented: the slice values sum to the portfolio.
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.value, 0) - portfolioValue(data)) < 1e-6);
});

test('allocation by sector groups every holding and sums to the portfolio', () => {
  const colors = { Technology: '#1', Energy: '#2', Diversified: '#3' };
  const rows = allocationBySector(data, colors);
  // Every holding is represented: the slices sum to the portfolio value.
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.value, 0) - portfolioValue(data)) < 1e-6);
  // Sorted largest first, one slice per sector.
  const names = rows.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, 'each sector once');
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].value >= rows[i].value);
  // The demo's AAPL/MSFT are Technology, so that sector must appear.
  assert.ok(names.includes('Technology'));
});

test('a holding with no sector lands under Unclassified, not dropped', () => {
  // A hand-entered instrument has no catalogue entry, so no sector. It must
  // still be counted — silently dropping it would shrink the pie below the
  // portfolio total. The demo already has one such holding (HSBC-G, a fund with
  // no catalogue entry), so this checks the delta rather than an absolute.
  const before = allocationBySector(data, {}).find((r) => r.name === UNCLASSIFIED_SECTOR)?.value ?? 0;
  const withUnclassified = {
    ...data,
    holdings: [...data.holdings, {
      id: 'h_manual', accountId: 'a_stocks', type: 'Stock', symbol: 'PRIVATE',
      name: 'Unlisted Co', qty: 10, avg: 100, price: 100, currency: 'GBP',
    }],
  };
  const rows = allocationBySector(withUnclassified, {});
  const unclassified = rows.find((r) => r.name === UNCLASSIFIED_SECTOR);
  assert.ok(unclassified, 'an unsectored holding is grouped, not dropped');
  assert.ok(Math.abs(unclassified.value - (before + 1000)) < 1e-6);
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.value, 0) - portfolioValue(withUnclassified)) < 1e-6);
});

test('sector slices follow the display currency like the other groupings', () => {
  const inGbp = allocationBySector({ ...data, displayCurrency: 'GBP' }, {});
  const inUsd = allocationBySector({ ...data, displayCurrency: 'USD' }, {});
  const total = (rows) => rows.reduce((s, r) => s + r.value, 0);
  assert.ok(total(inGbp) > 0);
  assert.notEqual(total(inGbp), total(inUsd));
});


/* ---------------- lookups ---------------- */

test('an unknown category falls back rather than returning undefined', () => {
  assert.equal(categoryById(data, 'nope').name, 'Uncategorised');
});

test('an unknown account returns undefined so callers can check', () => {
  assert.equal(accountById(data, 'nope'), undefined);
});

/* ---------------- periods ---------------- */

test('a period carries the same span one step earlier for comparison', () => {
  const p = periodRange('This month');
  assert.ok(p.prev.end < p.start, 'the previous window must end before this one starts');

  const len = (r) => (new Date(r.end).getTime() - new Date(r.start).getTime()) / 86_400_000;
  assert.ok(Math.abs(len(p) - len(p.prev)) <= 1, `spans differ: ${len(p)} vs ${len(p.prev)}`);
});

test('every named period produces a valid range', () => {
  for (const name of ['This week', 'Last week', 'This month', 'Last month', 'Last 3 months',
    'Last 6 months', 'This year', 'Last year', 'All time']) {
    const p = periodRange(name);
    assert.match(p.start, /^\d{4}-\d{2}-\d{2}$/, `${name} start`);
    assert.match(p.end, /^\d{4}-\d{2}-\d{2}$/, `${name} end`);
    assert.ok(p.start <= p.end, `${name} must not end before it starts`);
  }
});

/* A week runs Monday to today, and last week is the seven days before it. The
   chart's month count comes from the span, so a week is also the shortest
   window the picker can offer without drawing a single point. */
test('this week starts on Monday and ends today', () => {
  const p = periodRange('This week', DEMO_TODAY); // a Friday
  assert.equal(p.start, '2026-11-02', 'Monday of that week');
  assert.equal(p.end, '2026-11-06', 'today, not the coming Sunday');
  const last = periodRange('Last week', DEMO_TODAY);
  assert.equal(last.start, '2026-10-26');
  assert.equal(last.end, '2026-11-01');
  assert.ok(last.end < p.start, 'last week ends before this week starts');
});

/* On a calendar year the two comparisons are the same twelve months: `prev` is
   last year, and "the same period last year" is last year. That is why the chart
   drops the second line rather than drawing one year twice under two names. */
test('a calendar year compares against itself a year earlier, so the two comparison lines coincide', () => {
  const thisYear = periodRange('This year', DEMO_TODAY);
  const lastYear = periodRange('Last year', DEMO_TODAY);
  assert.equal(thisYear.prev.start, lastYear.start);
  assert.equal(thisYear.prev.end, lastYear.end);
  assert.equal(lastYear.prev.start, periodRange('Last year', new Date(2026, 0, 1)).prev.start);
});

test('sameNumbers is a figure-by-figure comparison', () => {
  assert.equal(sameNumbers([1, 2, 3], [1, 2, 3]), true);
  assert.equal(sameNumbers([1, 2, 3], [1, 2, 4]), false);
  assert.equal(sameNumbers([1, 2], [1, 2, 3]), false);
  assert.equal(sameNumbers([], []), true);
  assert.equal(sameNumbers([0, 0], [0, 0]), true);
});

test('a year-long window finds history', () => {
  assert.ok(totalsByCurrency(data, periodRange('This year')).length > 0);
});

test('a custom window ends today and runs the requested number of days', () => {
  const today = data.today;
  const r = customRange(4, 'Day', today);
  assert.equal(r.end, ymd(today));
  // 4 days ending today means today plus the 3 before it — a 4-day span, not 5.
  assert.equal(r.start, ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3)));
  assert.equal(r.label, 'Last 4 days');
});

test('a custom window counts weeks as seven days and months as calendar months', () => {
  const today = data.today;
  const twoWeeks = customRange(2, 'Week', today);
  const span = (r) => (new Date(r.end).getTime() - new Date(r.start).getTime()) / 86_400_000 + 1;
  assert.equal(span(twoWeeks), 14);

  const oneMonth = customRange(1, 'Month', today);
  // A month starts on the 1st and ends today, so it is at least as long as the
  // days elapsed — never a fixed 30.
  assert.ok(oneMonth.start.endsWith('-01'));
  assert.ok(oneMonth.start <= oneMonth.end);
});

test('a custom count is clamped, so a slip cannot run the window backwards', () => {
  const today = data.today;
  assert.equal(customRange(0, 'Day', today).start, ymd(today));
  assert.equal(customRange(-5, 'Day', today).start, ymd(today));
  assert.equal(customRange(2.9, 'Day', today).label, 'Last 2 days');
  // A huge count is capped rather than spanning millennia.
  const huge = customRange(1e9, 'Year', today);
  assert.ok(Number(huge.start.slice(0, 4)) >= today.getFullYear() - CUSTOM_MAX);
});

test('a custom window is compared against the same number of days before it', () => {
  const r = customRange(7, 'Day', data.today);
  const prev = previousSpan(r);
  assert.ok(prev.end < r.start, 'the baseline must end before the window starts');
  const span = (x) => (new Date(x.end).getTime() - new Date(x.start).getTime()) / 86_400_000 + 1;
  assert.equal(span(prev), span(r));
});

test('Previous year shifts the window a year, not a period', () => {
  const r = periodRange('This month', data.today);
  const y = compareRange(r, 'Previous year');
  assert.equal(y.start.slice(0, 4), String(data.today.getFullYear() - 1));
  assert.equal(y.end.slice(0, 4), String(data.today.getFullYear() - 1));
});

test('a past date gives a window of the same length ending on that date', () => {
  const r = periodRange('This month', data.today);
  const past = compareRange(r, 'Past date', '2024-03-10');
  assert.equal(past.end, '2024-03-10');
  const span = (x) => (new Date(x.end).getTime() - new Date(x.start).getTime()) / 86_400_000 + 1;
  assert.equal(span(past), span(r));
});

test('a past date that is missing or malformed falls back to the previous period', () => {
  const r = periodRange('This month', data.today);
  assert.deepEqual(compareRange(r, 'Past date', ''), r.prev);
  assert.deepEqual(compareRange(r, 'Past date', 'not-a-date'), r.prev);
});

test('the days in a month count leap years, so a picker never offers a missing day', () => {
  assert.equal(daysInMonth(2026, 1), 28, 'February 2026');
  assert.equal(daysInMonth(2024, 1), 29, 'February 2024 is a leap year');
  assert.equal(daysInMonth(2000, 1), 29, '2000 is a leap year (divisible by 400)');
  assert.equal(daysInMonth(1900, 1), 28, '1900 is not (divisible by 100, not 400)');
  assert.equal(daysInMonth(2026, 3), 30, 'April');
  assert.equal(daysInMonth(2026, 0), 31, 'January');
});

/* ---------------- transactions ---------------- */

test('transactions stay in their own currency and are never converted', () => {
  const ngnTx = data.transactions.filter((t) => accountById(data, t.accountId)?.currency === 'NGN');
  assert.ok(ngnTx.length > 0);
  for (const t of ngnTx) {
    // A converted NGN amount would be a tiny fraction of a pound; a raw one is large.
    if (t.amount < 0) assert.ok(Math.abs(t.amount) > 1, 'NGN amounts must stay unconverted');
  }
});

test('scoping to a wallet excludes other wallets transactions', () => {
  const range = periodRange('All time');
  const all = txInRange(data, range, null, 'all');
  const savings = txInRange(data, range, null, 'w:savings');
  assert.ok(savings.length < all.length);
  assert.ok(savings.every((t) => accountById(data, t.accountId)?.walletId === 'w:savings'));
});

test('scoping to an account returns only that account', () => {
  const monzo = txInRange(data, periodRange('All time'), null, 'a:a_monzo');
  assert.ok(monzo.length > 0);
  assert.ok(monzo.every((t) => t.accountId === 'a_monzo'));
});

test('filtering by currency returns only that currency', () => {
  const gbp = txInRange(data, periodRange('All time'), 'GBP');
  assert.ok(gbp.length > 0);
  assert.ok(gbp.every((t) => accountById(data, t.accountId)?.currency === 'GBP'));
});

test('currencies present puts GBP first', () => {
  assert.equal(currenciesPresent(data)[0], 'GBP');
});

/* ---------------- comparisons ---------------- */

test('pctChange reports growth from nothing as +100%', () => {
  assert.equal(pctChange(50, 0), 100);
  assert.equal(pctChange(0, 0), 0);
  assert.equal(pctChange(150, 100), 50);
  assert.equal(pctChange(50, 100), -50);
  // A net that climbs out of a loss has risen. Dividing by the signed baseline
  // reported -£1,000 → +£50 as -105%, and the Summary card painted it red.
  assert.equal(pctChange(50, -1000), 105);
  assert.equal(pctChange(-1500, -1000), -50);
});

/* ---------------- budgets and spend ---------------- */

test('spendByCat totals only outgoings, as positive numbers', () => {
  const spend = spendByCat(data);
  assert.ok(spend.c_groceries > 0);
  assert.ok(Object.values(spend).every((v) => v > 0));
});

test('the In/Out figures follow the day the caller passes, not the demo date', () => {
  // The bug this pins: `currencyTotals` defaulted its day to DEMO_TODAY, so the
  // Wallets hero and the currency screen reported the demo month's flows for
  // ever. A ledger with one December expense showed Out £0.00 beside a balance
  // that had moved — which reads as an app that did not record the entry.
  const december = new Date(2026, 11, 1);
  const data = {
    ...demoData(),
    transactions: [
      { id: 't_dec', accountId: 'a_monzo', date: '2026-12-01', cat: 'c_food_dining', payee: 'Coffee', amount: -3.2 },
    ],
  };
  const dec = currencyTotals(data, 'GBP', december);
  assert.equal(dec.expense, 3.2, 'the December expense is in December');
  const nov = currencyTotals(data, 'GBP', DEMO_TODAY);
  assert.equal(nov.expense, 0, 'and it is not in the demo month');
});

/* ---------------- forecast ---------------- */

test('the forecast window runs from today for the configured number of days', () => {
  const w = forecastWindow();
  assert.equal(w.start, '2026-11-06');
  assert.equal(w.end, '2026-12-06');
});

test('daysUntil counts whole days ahead', () => {
  assert.equal(daysUntil('2026-11-06'), 0);
  assert.equal(daysUntil('2026-11-07'), 1);
  assert.equal(daysUntil('2026-11-16'), 10);
});

test('daysUntil counts days, not hours, when today carries a time', () => {
  // The app's `today` is `new Date()`. Subtracting a midnight date from 6:22pm
  // made a payment due today read "in -1 days" and every overdue one a day out.
  const evening = new Date(2026, 10, 6, 18, 22);
  assert.equal(daysUntil('2026-11-06', evening), 0);
  assert.equal(daysUntil('2026-11-07', evening), 1);
  assert.equal(daysUntil('2026-11-05', evening), -1);
});

test('plannedFor keeps only payments inside the window', () => {
  const due = plannedFor(data);
  assert.ok(due.length > 0);
  // A plan's own `next` is the oldest occurrence still owed, which may be
  // months back; the window is about when it is next *due*.
  assert.ok(due.every((p) => plannedNextDue(p, '2026-11-06') <= '2026-12-06'));
  assert.ok(!due.some((p) => p.payee === 'Car insurance'));
  assert.ok(due.some((p) => p.payee === 'Rent — Flat 12'), 'a plan that fell behind still appears');
});

test('plannedLater holds what falls beyond the window, soonest first', () => {
  const later = plannedLater(data);
  assert.ok(later.length > 0);
  assert.ok(later.every((p) => p.next > '2026-12-06'));
  for (let i = 1; i < later.length; i++) {
    assert.ok(later[i - 1].next <= later[i].next, 'must be sorted by date');
  }
});

test('plannedFor can filter to one currency', () => {
  assert.ok(plannedFor(data, 'GBP').every((p) => p.currency === 'GBP'));
});

/* ---------------- active currencies ---------------- */

test('activeCurrencies drops codes the app cannot label', () => {
  assert.deepEqual(activeCurrencies(['GBP', 'XYZ', 'USD']), ['GBP', 'USD']);
});

/* ---------------- first-run currency choice ---------------- */

test('chosenCurrencies opens on exactly the currencies the user picked', () => {
  // The bug this pins: picking only GBP used to leave the demo defaults
  // (USD, EUR, NGN, JPY) on screen, so a first run showed four empty ledgers
  // the user never asked for.
  assert.deepEqual(chosenCurrencies('GBP'), ['GBP']);
  assert.deepEqual(chosenCurrencies('GBP', []), ['GBP']);
});

test('chosenCurrencies keeps the primary first and de-duplicates', () => {
  assert.deepEqual(chosenCurrencies('GBP', ['USD', 'EUR']), ['GBP', 'USD', 'EUR']);
  // The primary must not appear twice when it is also in the extras.
  assert.deepEqual(chosenCurrencies('GBP', ['GBP', 'USD']), ['GBP', 'USD']);
});

test('chosenCurrencies drops extras the app cannot label but never the primary', () => {
  assert.deepEqual(chosenCurrencies('GBP', ['XYZ', 'USD']), ['GBP', 'USD']);
  // A primary the app cannot label is still returned: a first run always needs
  // a currency to lead with, and onboarding only offers real ones anyway.
  assert.deepEqual(chosenCurrencies('XYZ', ['GBP']), ['XYZ', 'GBP']);
});

/* ---------------- the Invest empty state's prerequisite ---------------- */

test('investPrerequisite asks for a wallet before anything else', () => {
  // A brand-new install: no wallets, so there is nothing to hold an account,
  // and no account to hold a holding. "Add a holding" would open a dead end.
  const empty = { ...data, wallets: [], accounts: [], holdings: [] };
  assert.equal(investPrerequisite(empty), 'wallet');
});

test('investPrerequisite asks for an investment account once a wallet exists', () => {
  // Wallets exist, but none of the accounts is typed Investment.
  const noInvest = { ...data, accounts: data.accounts.map((a) => ({ ...a, type: 'Bank' })) };
  assert.equal(investPrerequisite(noInvest), 'account');
});

test('investPrerequisite only offers a holding when both prerequisites are met', () => {
  const withInvest = {
    ...data,
    accounts: [...data.accounts, { ...data.accounts[0], id: 'a_invest', type: 'Investment' }],
  };
  assert.equal(investPrerequisite(withInvest), 'holding');
  // The demo data has an investment account already, so it lands on 'holding'.
  assert.equal(investPrerequisite(data), 'holding');
});

/* ---------------- transfer destinations ---------------- */

test('a transfer to a currency with no wallet offers to create one, not a GBP wallet', () => {
  // The bug this pins: sending from GBP to a currency the user keeps but has no
  // wallet for. The old flow listed every wallet regardless of currency and
  // defaulted the destination to the source's own wallet, so an AED transfer
  // put the money in the GBP wallet.
  const gbp = data.accounts.find((a) => a.currency === 'GBP');
  const dest = transferDestination(data, gbp.id, 'AED');
  assert.equal(dest.needsWallet, true, 'there is no AED wallet yet');
  assert.equal(dest.needsAccount, true, 'and so no AED account either');
  assert.equal(dest.wallets.length, 0, 'no wallet of another currency is offered');
  assert.equal(dest.accounts.length, 0, 'no account of another currency is offered');
});

test('a transfer destination never falls back to a wallet of another currency', () => {
  const gbp = data.accounts.find((a) => a.currency === 'GBP');
  const dest = transferDestination(data, gbp.id, 'EUR');
  assert.ok(dest.wallets.length > 0, 'the EUR wallet is offered');
  assert.ok(dest.wallets.every((w) => w.currency === 'EUR'), 'every offered wallet is EUR');
  assert.ok(dest.accounts.every((a) => a.currency === 'EUR'), 'every offered account is EUR');
  assert.equal(dest.needsWallet, false);
  assert.equal(dest.needsAccount, false);
});

test('a same-currency transfer only offers accounts of that currency', () => {
  const monzo = data.accounts.find((a) => a.id === 'a_monzo');
  const dest = transferDestination(data, monzo.id, 'GBP');
  assert.ok(dest.accounts.length > 0);
  assert.ok(dest.accounts.every((a) => a.currency === 'GBP' && a.id !== monzo.id));
  // Every GBP wallet is a candidate, not just the source's.
  assert.ok(dest.wallets.every((w) => w.currency === 'GBP'));
});

test('two wallets of the same currency are both offered as a destination', () => {
  // The stress data adds a second EUR wallet; both must appear, or the user is
  // silently denied half their accounts.
  const s = stressDemo('GBP');
  const gbp = s.accounts.find((a) => a.currency === 'GBP');
  const dest = transferDestination(s, gbp.id, 'EUR');
  assert.ok(dest.wallets.length >= 2, 'both euro wallets are offered');
  assert.ok(dest.wallets.every((w) => w.currency === 'EUR'));
});

test('the stress data finds its investment wallet by flag, not by id', () => {
  const s = stressDemo('GBP');
  const invest = s.wallets.find((w) => w.investment);
  assert.ok(invest, 'an investment wallet exists');
  assert.ok(!invest.id.startsWith('w_invest'), 'and its id is not the seeded prefix');
  // Renaming it *again* must not move net worth: the rule keys off the flag, so
  // no id can change the figure. (The stress set also adds a euro account, so its
  // total differs from the base demo — the point is that the id does not matter.)
  const renamed = {
    ...s,
    wallets: s.wallets.map((w) => (w.id === invest.id ? { ...w, id: 'w_zzz999' } : w)),
    accounts: s.accounts.map((a) => (a.walletId === invest.id ? { ...a, walletId: 'w_zzz999' } : a)),
  };
  assert.equal(netWorth(renamed), netWorth(s), 'net worth is stable under an id change');
});

test('performanceSeries ends on the same value the hero shows', () => {
  // The curve and the hero must agree on the last figure, or the screen shows
  // two different totals for one portfolio. The final point is today's value,
  // and its cost is the portfolio cost the hero's gain is measured against.
  const series = performanceSeries(data);
  assert.ok(series.length >= 2, 'the demo has trades, so it has more than one point');
  assert.equal(series[series.length - 1].value, portfolioValue(data));
  assert.equal(series[series.length - 1].cost, portfolioCost(data), 'the last cost is the hero\'s cost');
  assert.equal(series[series.length - 1].date, '2026-11-06', 'the last point is today');
});

test('the performance curve plots value against cost, both rising over the span', () => {
  // The Invest card plots the value line with the cost line beneath it, scaled
  // together, so the gap between them is the profit at each point. The value
  // must climb across the span (it is what the demo's two-year history is for),
  // the cost must never sit above the value on a portfolio in profit, and the
  // two must end on the hero's value and cost. A gain line (value - cost) was
  // rejected: it starts flat at zero and hides the span.
  const series = performanceSeries(data);
  const value = series.map((p) => p.value);
  const cost = series.map((p) => p.cost);
  assert.ok(value[value.length - 1] > value[0], 'the value line rises across the span');
  for (let i = 0; i < series.length; i++) {
    assert.ok(cost[i] <= value[i] + 0.01, `cost does not exceed value at ${series[i].date}`);
  }
  // Within a float's noise: the two figures are summed in a different order, so
  // a strict equality fails by one bit once the quantities are fractional.
  assert.ok(Math.abs(value[value.length - 1] - portfolioValue(data)) < 1e-6, 'ends on the hero value');
  assert.ok(Math.abs(cost[cost.length - 1] - portfolioCost(data)) < 1e-6, 'ends on the hero cost');
  assert.ok(value[value.length - 1] - cost[cost.length - 1] > 0, 'the demo ends in profit');
});

test('performanceSeries is ordered by date and holds a known price between trades', () => {
  const series = performanceSeries(data);
  const dates = series.map((p) => p.date);
  assert.deepEqual(dates, [...dates].sort(), 'points are in date order');
  // The demo buys AAPL once, so between its trade and today its price is held
  // flat: every point after the buy and before today carries the same value.
  const aapl = data.holdings.find((h) => h.symbol === 'AAPL');
  const aaplSeries = performanceSeries(data, [aapl]);
  const aaplBuy = data.trades.find((t) => t.holdingId === aapl.id);
  assert.equal(aaplSeries[0].date, aaplBuy.date, 'the series starts at the buy');
  assert.equal(aaplSeries.length, 2, 'one trade and today: two points');
});

test('performanceSeries values a holding with no trades at its current position throughout', () => {
  // A hand-entered holding has no recorded history. It is not dropped and it is
  // not given a fake shape: it is counted at its current value on every point.
  const handEntered = {
    id: 'h_hand', accountId: data.accounts[0].id, type: 'Stock', symbol: 'FOO',
    name: 'Hand entered', qty: 10, avg: 5, price: 8, currency: 'GBP',
  };
  const series = performanceSeries({ ...data, holdings: [...data.holdings, handEntered] }, [handEntered]);
  assert.equal(series.length, 1, 'only today: nothing recorded to draw a line from');
  assert.equal(series[0].value, 80, 'counted at its current value, once');
});

test('performanceSeries counts a fixed-term from its start, at its accrued value', () => {
  const deposit = data.holdings.find((h) => h.term);
  const series = performanceSeries(data, [deposit]);
  assert.equal(series[0].date, deposit.term.start, 'it enters the curve on its start date');
  assert.ok(series[series.length - 1].value > series[0].value, 'and accrues between then and today');
});

test('a top-up does not rewrite the cost of the points before it', () => {
  // The bug this guards: the historical cost was read from the holding's current
  // `avg`, so buying more at a different price moved the cost of every earlier
  // point — a purchase that had earned nothing would suddenly show a loss. The
  // past must stay fixed when money is added later.
  const fund = {
    id: 'h_top', accountId: data.accounts[0].id, type: 'Fund', symbol: 'TOP',
    name: 'Topped fund', qty: 10, avg: 100, price: 110, currency: 'GBP',
  };
  const opening = {
    id: 'tr_open', holdingId: 'h_top', date: '2026-02-01', side: 'Buy',
    qty: 10, price: 100, currency: 'GBP', fee: 0, fxRate: 1, cash: -1000,
  };
  const base = { ...data, holdings: [...data.holdings, fund], trades: [...(data.trades ?? []), opening] };
  const before = performanceSeries(base, [fund]);
  const firstBefore = before[0];

  // Buy 10 more at double the price, later.
  const topped = {
    ...base,
    holdings: base.holdings.map((h) => (h.id === 'h_top' ? { ...h, qty: 20, avg: 150 } : h)),
    trades: [
      { id: 'tr_top', holdingId: 'h_top', date: '2026-09-01', side: 'Buy', qty: 10, price: 200, currency: 'GBP', fee: 0, fxRate: 1, cash: -2000 },
      ...base.trades,
    ],
  };
  const after = performanceSeries(topped, [toppedHolding(topped, 'h_top')]);
  // The first point is the opening buy; it must be byte-for-byte what it was.
  assert.deepEqual(after[0], firstBefore, 'the opening point is untouched by the later top-up');
  // The top-up adds a point, and the cost there reflects both buys.
  const atTop = after.find((p) => p.date === '2026-09-01');
  assert.ok(atTop, 'the top-up adds a point');
  assert.equal(atTop.cost, 3000, 'cost is both buys: 10×100 + 10×200');
  // The final cost matches the holding's own cost — the hero's figure.
  assert.ok(Math.abs(after[after.length - 1].cost - holdingCost(toppedHolding(topped, 'h_top'))) < 1e-9);
});

test('a withdrawal lowers the cost from its own day, leaving earlier points alone', () => {
  // The mirror of a top-up: selling part of a position removes the average cost
  // of the units sold from that date on, and the points before the sale keep the
  // cost they had. A second buy at a different price before the sale makes the
  // per-date cost differ from `units × today's avg`, so this catches the old
  // read-every-date-at-the-current-average mistake too.
  const opening = {
    id: 'tr_o2', holdingId: 'h_sell', date: '2026-02-01', side: 'Buy',
    qty: 10, price: 100, currency: 'GBP', fee: 0, fxRate: 1, cash: -1000,
  };
  const secondBuy = {
    id: 'tr_b2', holdingId: 'h_sell', date: '2026-05-01', side: 'Buy',
    qty: 10, price: 200, currency: 'GBP', fee: 0, fxRate: 1, cash: -2000,
  };
  const sold = {
    id: 'tr_s2', holdingId: 'h_sell', date: '2026-08-01', side: 'Sell',
    qty: 8, price: 120, currency: 'GBP', fee: 0, fxRate: 1, cash: 960,
  };
  const fund = {
    id: 'h_sell', accountId: data.accounts[0].id, type: 'Fund', symbol: 'SEL',
    name: 'Part-sold fund', qty: 12, avg: 150, price: 120, currency: 'GBP',
  };
  const d = { ...data, holdings: [...data.holdings, fund], trades: [sold, secondBuy, opening, ...(data.trades ?? [])] };
  const series = performanceSeries(d, [fund]);
  const atOpening = series.find((p) => p.date === '2026-02-01');
  const afterSale = series.find((p) => p.date === '2026-08-01');
  // The opening buy cost £1,000 — not the £1,500 a read at today's £150 avg gives.
  assert.equal(atOpening.cost, 1000, 'the opening point keeps the cost it had');
  // Twenty units cost £3,000; selling 8 of 20 takes 8/20 of that with them.
  assert.equal(afterSale.cost, 1800, 'the sale removes the average cost of the units sold');
  assert.ok(series[series.length - 1].cost <= afterSale.cost + 1e-9, 'and it stays down');
});

test('a hand-added holding keeps its whole position before a later trade', () => {
  // A fund entered by hand has no opening trade, so the part of the position the
  // trades do not explain is held from the start; the months before a top-up must
  // not show a position the user never had as empty.
  const fund = {
    id: 'h_hand2', accountId: data.accounts[0].id, type: 'Fund', symbol: 'HAN',
    name: 'Hand then topped', qty: 15, avg: 100, price: 100, currency: 'GBP',
  };
  const topUp = {
    id: 'tr_h2', holdingId: 'h_hand2', date: '2026-09-01', side: 'Buy',
    qty: 5, price: 100, currency: 'GBP', fee: 0, fxRate: 1, cash: -500,
  };
  const d = { ...data, holdings: [...data.holdings, fund], trades: [topUp, ...(data.trades ?? [])] };
  const series = performanceSeries(d, [fund]);
  // Before the top-up the £1,000 unexplained position is already there.
  const early = series.find((p) => p.date === '2026-09-01');
  assert.equal(early.cost, 1500, 'the whole £1,500 position, 10 unexplained + 5 bought');
  assert.equal(early.value, 1500, 'counted at its cost when price equals cost');
});

function toppedHolding(d, id) {
  return d.holdings.find((h) => h.id === id);
}


/* ---------------- holdings grouped by type ---------------- */

test('holdingsByType groups by type, largest group first, with no empty group', () => {
  const groups = holdingsByType(data);
  // Every holding appears exactly once, so nothing is dropped or double-counted.
  const total = groups.reduce((n, g) => n + g.holdings.length, 0);
  assert.equal(total, data.holdings.length);
  // Each group's holdings are all of the group's type.
  for (const g of groups) {
    assert.ok(g.holdings.length > 0, 'no empty group is listed');
    assert.ok(g.holdings.every((h) => h.type === g.type), 'a group holds one type only');
  }
  // Sorted by value, biggest first.
  const values = groups.map((g) => g.value);
  assert.deepEqual(values, [...values].sort((a, b) => b - a));
  // The group's value is the sum of its *counted* holdings' display value: a
  // closed term is listed under its type but is not part of the total.
  const live = new Set(countedHoldings(data).map((h) => h.id));
  for (const g of groups) {
    const sum = g.holdings
      .filter((h) => live.has(h.id))
      .reduce((n, h) => n + holdingValueInDisplay(data, h), 0);
    assert.ok(Math.abs(g.value - sum) < 1e-6, `${g.type} total matches its rows`);
  }
});

test('a fund is named "Mutual fund" in the donut and the list heading', () => {
  // One map names a type, so the picker and the chart cannot disagree — the
  // donut used to say "Fund" while the picker said "Mutual fund".
  const withFund = {
    ...data,
    holdings: [{ id: 'h_f', accountId: data.accounts[0].id, type: 'Fund', symbol: 'F', name: 'Fund', qty: 1, avg: 100, price: 100, currency: data.accounts[0].currency }],
  };
  const slice = allocationByType(withFund, {}).find((a) => a.name === 'Mutual fund');
  assert.ok(slice, 'the donut slice is named Mutual fund');
  const group = holdingsByType(withFund).find((g) => g.type === 'Fund');
  assert.equal(group?.label, 'Mutual fund');
});

test('excluding a holding does not move its group', () => {
  // The toggle used to change the figure the list was sorted by, so a group
  // jumped out from under the finger that tapped the row inside it. The order
  // reads every holding; only the heading figure reads the counted set.
  const before = holdingsByType(data).map((g) => g.type);
  const biggest = holdingsByType(data)[0];
  const victim = biggest.holdings[0];
  const after = holdingsByType({
    ...data,
    holdings: data.holdings.map((h) => (h.id === victim.id ? { ...h, excluded: true } : h)),
  }).map((g) => g.type);
  assert.deepEqual(after, before, 'the group order is unchanged by excluding a row');

  // And the heading figure does drop, so the count still tells the truth.
  const counted = holdingsByType({
    ...data,
    holdings: data.holdings.map((h) => (h.id === victim.id ? { ...h, excluded: true } : h)),
  }).find((g) => g.type === biggest.type);
  assert.ok(counted.value < biggest.value, 'the counted total falls');
});

test('a type with one holding is still its own group', () => {
  const single = {
    id: 'h_crypto', accountId: data.accounts[0].id, type: 'Crypto', symbol: 'BTC',
    name: 'Bitcoin', qty: 1, avg: 100, price: 120, currency: 'GBP',
  };
  const groups = holdingsByType({ ...data, holdings: [single] });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].type, 'Crypto');
  assert.equal(groups[0].holdings.length, 1);
});

/* ---------------- the demo exercises the recent features ---------------- */

test('the demo investment history spans about two years, not one quarter', () => {
  // The demo is the only place the app is seen working before a user has data of
  // their own, so its history has to reach back far enough that the year-over-year
  // and "last year" windows have something to show. Trades used to start six
  // months before today, which made every multi-year window look like the same
  // few months. Two years is the floor.
  const first = [...data.trades].sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const spanDays = (data.today.getTime() - new Date(`${first.date}T00:00:00Z`).getTime()) / 86_400_000;
  assert.ok(spanDays > 700, `the oldest trade is ${Math.round(spanDays)} days back; want more than 700`);
});

test('the demo income holdings carry a rate history, so a rate move is visible', () => {
  // A single `rate` is one figure for all time; the forward-only rate change is
  // only exercised when a holding carries a `rateChanges` history with more than
  // one entry. The demo must ship that, or the feature has nothing to show.
  const withHistory = data.holdings.filter((h) => (h.rateChanges?.length ?? 0) > 1);
  assert.ok(withHistory.length >= 1, 'at least one income holding has moved its rate');
  for (const h of withHistory) {
    const froms = h.rateChanges.map((c) => c.from);
    assert.deepEqual(froms, [...froms].sort(), `${h.symbol} rate changes are in date order`);
    assert.equal(h.rateChanges[0].from, h.rateStart, `${h.symbol} starts its history at rateStart`);
  }
});

test('the demo ships every ending a term can have, so each is in the ledger', () => {
  // The examples a user needs in order to see what closing a term does without
  // doing one: a clean maturity, which has no penalty, and three early exits —
  // one for each way a bank states the charge (a share of the money, a share of
  // the interest, a flat fee). Every row is what `redeemTerm`/`withdrawTerm`
  // writes, so the demo cannot show a different picture of a redemption.
  const closed = data.holdings.filter((h) => h.term?.redeemed);
  assert.equal(closed.length, 4, 'one redeemed at maturity and three withdrawn early');

  for (const h of closed) {
    const rows = data.transactions.filter((t) => (t.auto ?? '').startsWith(`maturity:${h.id}`)
      || (t.auto ?? '').startsWith(`withdrawal:${h.id}`));
    const principal = rows.find((t) => t.internal);
    assert.ok(principal, `${h.name}: the principal is in the ledger`);
    assert.equal(principal.amount, h.term.principal, `${h.name}: the principal, not the face value`);
    assert.equal(countedHoldings(data).some((x) => x.id === h.id), false,
      `${h.name}: a closed term is not a live position, so it cannot double-count`);
  }

  const matured = closed.find((h) => h.term.redeemed === h.term.maturity);
  assert.ok(matured, 'the deposit ran to its date');
  const clean = data.transactions.filter((t) => (t.auto ?? '').startsWith(`maturity:${matured.id}`));
  assert.equal(clean.length, 2, 'a maturity has no penalty row');
  const gain = clean.find((t) => !t.internal);
  assert.equal(gain.amount, Math.round((matured.term.faceValue - matured.term.principal) * 100) / 100,
    'the interest is the gain the term made');

  const broken = closed.find((h) => h.term.redeemed < h.term.maturity);
  assert.ok(broken, 'the bill was broken early');
  const early = data.transactions.filter((t) => (t.auto ?? '').startsWith(`withdrawal:${broken.id}`));
  assert.equal(early.length, 3, 'principal, the penalty, and the interest taken back');
  const penalty = early.find((t) => (t.auto ?? '').endsWith(':penalty'));
  const clawback = early.find((t) => (t.auto ?? '').endsWith(':clawback'));
  assert.ok(penalty.amount < 0, 'the charge is a negative entry of its own');
  assert.equal(Math.round(penalty.amount * 100), -Math.round(broken.term.principal * 3),
    'the demo charge is the 3% of the deposit the row was written with');
  // The interest was paid upfront, so nothing of it is still held: the exit is
  // the deposit, less the charge, less the part of that interest not yet earned.
  assert.equal(early.find((t) => t.auto === `withdrawal:${broken.id}`), undefined,
    'no interest row — it was paid on day one, not at the exit');
  assert.ok(clawback.amount < 0, 'the unearned part of the upfront interest goes back');
  assert.equal(Math.round(clawback.amount * 100), -Math.round(broken.term.clawback * 100),
    'and it is the figure the term stores');
  assert.equal(
    Math.round(early.reduce((n, t) => n + t.amount, 0) * 100),
    Math.round(termCashBack(broken.term) * 100),
    'the rows are exactly what the account received',
  );
});

test('a closed term reports what came back, not the face value it never received', () => {
  // A term broken early pays principal + interest earned − penalty. The page used
  // to show the face value and today's accrual beside "WITHDRAWN EARLY", which is
  // money the account never got.
  const broken = data.holdings.find((h) => h.term?.penalty);
  assert.ok(broken, 'the demo has a term that paid a penalty');
  const term = broken.term;
  const cash = termCashBack(term);
  const rows = data.transactions.filter((t) => (t.auto ?? '').startsWith(`withdrawal:${broken.id}`));
  assert.equal(
    Math.round(rows.reduce((n, t) => n + t.amount, 0) * 100),
    Math.round(cash * 100),
    'the page figure and the three ledger rows are the same money',
  );
  assert.ok(cash < term.faceValue, 'early means less than the face value');
  const running = data.holdings.find((h) => h.term && !h.term.redeemed && !h.term.rolledInto);
  assert.equal(termCashBack(running.term), 0, 'a running term has paid nothing back');
});

test('the demo posts interest, so the holding screen is not empty', () => {
  // The posted-interest section only fills when there are entries the app wrote
  // itself (they carry an `auto` key). The demo generates them from the same
  // arithmetic the app posts with, so this pins both that they exist and that
  // they are keyed the way the poster keys them.
  // The poster's own key is `<holdingId>:<date>`. A redemption writes its own
  // `maturity:`/`withdrawal:` keys, which are app-written too but are not the
  // monthly interest this test is about.
  const posted = data.transactions.filter((t) => t.auto && !/^(maturity|withdrawal):/.test(t.auto));
  assert.ok(posted.length > 0, 'the demo has posted some interest');
  // A posting belongs either to a holding set to post as it accrues, or to a term
  // whose whole interest was paid upfront — the discounted deposit, which has no
  // schedule to post on because there is nothing left to accrue.
  const incomeIds = new Set(
    data.holdings.filter((h) => (h.autoPost && !h.term) || h.term?.paid).map((h) => h.id),
  );
  assert.ok(incomeIds.size > 0, 'the demo has a holding set to post');
  for (const t of posted) {
    const holdingId = t.auto.split(':')[0];
    assert.ok(incomeIds.has(holdingId), `posted entry belongs to an auto-post holding (${t.auto})`);
    assert.ok(t.amount > 0, 'posted interest is a credit');
  }
});

test('the demo cash account balance includes the interest it has posted', () => {
  // A posted entry moves the account balance. The seed has to carry the same
  // money, or the demo's cash would be short by exactly what it has paid out and
  // its own figures would not add up.
  const account = data.accounts.find((a) => a.id === 'a_stocks');
  const posted = data.transactions.filter(
    (t) => t.auto && !/^(maturity|withdrawal):/.test(t.auto) && t.accountId === account.id,
  );
  const credited = posted.reduce((s, t) => s + t.amount, 0);
  assert.ok(credited > 0, 'the investment account has posted interest');
  // The balance is the base plus that interest; the base is a clean figure, so the
  // balance carries the credited pennies. Read it back: the two differ by exactly
  // the credited amount, to the penny.
  const base = 411.4;
  assert.ok(Math.abs(account.balance - (base + credited)) < 0.005, 'balance is base plus posted interest');
});

/* ---------------- invoice direction ---------------- */

test('an invoice with no direction is money owed to you', () => {
  assert.equal(invoiceDirection({ id: 'i', payee: 'A', amount: 1, currency: 'GBP', due: '2026-01-01', note: '' }), 'in');
  assert.equal(invoiceDirection({ id: 'i', payee: 'A', amount: 1, currency: 'GBP', due: '2026-01-01', note: '', direction: 'in' }), 'in');
  assert.equal(invoiceDirection({ id: 'i', payee: 'A', amount: 1, currency: 'GBP', due: '2026-01-01', note: '', direction: 'out' }), 'out');
});

test('owed-to-you and you-owe are read from the same list, split by direction', () => {
  const d = {
    ...data,
    invoices: [
      { id: 'a', payee: 'Acme', amount: 100, currency: 'GBP', due: '2026-11-20', note: '' },
      { id: 'b', payee: 'Plumber', amount: 250, currency: 'GBP', due: '2026-11-10', note: '', direction: 'out' },
      { id: 'c', payee: 'Old client', amount: 40, currency: 'GBP', due: '2026-10-01', paid: '2026-10-01', note: '' },
      { id: 'd', payee: 'Old supplier', amount: 60, currency: 'GBP', due: '2026-09-01', paid: '2026-09-02', note: '', direction: 'out' },
    ],
  };
  assert.deepEqual(invoicesOwed(d).map((i) => i.id), ['a']);
  assert.deepEqual(invoicesPayable(d).map((i) => i.id), ['b']);
  assert.deepEqual(invoicesSettled(d).map((i) => i.id), ['c']);
  assert.deepEqual(invoicesSettledIn(d, 'out').map((i) => i.id), ['d']);
});

test('the two directions are never netted into one figure', () => {
  // A debt you owe does not cancel a debt owed to you: netting them would hide a
  // bill behind a credit. Each direction is its own total, per currency.
  const d = {
    ...data,
    invoices: [
      { id: 'a', payee: 'Acme', amount: 100, currency: 'GBP', due: '2026-11-20', note: '' },
      { id: 'b', payee: 'Plumber', amount: 250, currency: 'GBP', due: '2026-11-10', note: '', direction: 'out' },
    ],
  };
  const incoming = invoicesDue(d, 'in');
  const outgoing = invoicesDue(d, 'out');
  assert.equal(incoming.reduce((s, i) => s + i.amount, 0), 100);
  assert.equal(outgoing.reduce((s, i) => s + i.amount, 0), 250);
});

test('each direction is soonest-due first, overdue not separated out', () => {
  const d = {
    ...data,
    invoices: [
      { id: 'later', payee: 'B', amount: 1, currency: 'GBP', due: '2026-12-01', note: '' },
      { id: 'overdue', payee: 'A', amount: 1, currency: 'GBP', due: '2026-10-01', note: '' },
      { id: 'soon', payee: 'C', amount: 1, currency: 'GBP', due: '2026-11-15', note: '' },
    ],
  };
  assert.deepEqual(invoicesOwed(d).map((i) => i.id), ['overdue', 'soon', 'later']);
});

/* ------------------- closed terms are history, not positions ------------------- */

test('an account splits its holdings into live and closed terms', () => {
  const live = { id: 'h1', accountId: 'a1', type: 'Stock', symbol: 'A', name: 'A', qty: 1, avg: 1, price: 1, currency: 'GBP' };
  const redeemed = { ...live, id: 'h2', type: 'Fixed deposit', term: { principal: 1, faceValue: 1, start: '2025-01-01', maturity: '2026-01-01', redeemed: '2026-01-01' } };
  const rolled = { ...live, id: 'h3', type: 'Fixed deposit', term: { principal: 1, faceValue: 1, start: '2025-01-01', maturity: '2026-01-01', rolledInto: 'h4' } };
  const running = { ...live, id: 'h4', type: 'Fixed deposit', term: { principal: 1, faceValue: 1, start: '2026-01-01', maturity: '2027-01-01' } };

  const { live: l, closed: c } = splitClosedHoldings([live, redeemed, rolled, running]);
  assert.deepEqual(l.map((h) => h.id), ['h1', 'h4'], 'a running term and a share are live');
  assert.deepEqual(c.map((h) => h.id), ['h2', 'h3'], 'a redeemed and a rolled-over term are closed');
});

test('a holding that is not a term is never closed', () => {
  const share = { id: 'h1', accountId: 'a1', type: 'Stock', symbol: 'A', name: 'A', qty: 1, avg: 1, price: 1, currency: 'GBP' };
  assert.deepEqual(splitClosedHoldings([share]).closed, [], 'a share has no term and cannot be closed');
});

test('perfWindowStart counts back from today, and MAX covers everything', () => {
  const today = new Date(2026, 10, 15); // 15 November 2026
  assert.equal(perfWindowStart('1D', today), '2026-11-14');
  assert.equal(perfWindowStart('1W', today), '2026-11-08');
  assert.equal(perfWindowStart('1M', today), '2026-10-16');
  assert.equal(perfWindowStart('3M', today), '2026-08-17');
  assert.equal(perfWindowStart('YTD', today), '2026-01-01');
  assert.equal(perfWindowStart('1Y', today), '2025-11-15');
  assert.equal(perfWindowStart('MAX', today), null);
});

test('perfWindowStart takes a custom count, clamped', () => {
  const today = new Date(2026, 10, 15);
  assert.equal(perfWindowStart('CUSTOM', today, { count: 3, unit: 'd' }), '2026-11-12');
  assert.equal(perfWindowStart('CUSTOM', today, { count: 2, unit: 'w' }), '2026-11-01');
  assert.equal(perfWindowStart('CUSTOM', today, { count: 6, unit: 'm' }), '2026-05-19');
  assert.equal(perfWindowStart('CUSTOM', today, { count: 0, unit: 'd' }), '2026-11-14');
  assert.equal(perfWindowStart('CUSTOM', today, { count: -5, unit: 'd' }), '2026-11-14');
  // MAX still means everything, whatever a leftover custom count says.
  assert.equal(perfWindowStart('MAX', today, { count: 3, unit: 'd' }), null);
});

test('every window names itself, so a figure can say which span it covers', () => {
  const today = new Date(2026, 10, 15);
  assert.deepEqual(
    PERF_RANGES.map((r) => perfWindowLabel(r)),
    ['today', 'last 7 days', 'last 30 days', 'last 3 months', 'this year', 'last 12 months', 'all time'],
  );
  // A custom window says its own count rather than borrowing a name.
  assert.equal(perfWindowLabel('CUSTOM', { count: 4, unit: 'd' }), 'last 4d');
  void today;
});

test('a window figure is the gain now minus the gain at the open', () => {
  // The window opened already in profit: only the move since counts.
  const openedUp = [
    { date: '2026-06-01', value: 200, cost: 100 },
    { date: '2026-11-15', value: 300, cost: 100 },
  ];
  assert.deepEqual(windowGainOf(openedUp, 200), { gain: 100, pct: 50 });

  // A top-up inside the window is money put in, not growth: the cost rises
  // with the value, so the gain is unchanged.
  const toppedUp = [
    { date: '2026-06-01', value: 100, cost: 100 },
    { date: '2026-11-15', value: 300, cost: 200 },
  ];
  assert.deepEqual(windowGainOf(toppedUp, 100), { gain: 100, pct: 100 });

  // One point says nothing about a window, so the lifetime figure stands in —
  // measured against what the position cost, which is what the card used to
  // show before the windows existed.
  assert.deepEqual(windowGainOf([{ date: '2026-11-15', value: 500, cost: 250 }], 250), { gain: 250, pct: 100 });
  // Nothing at all: the whole gain, and no percentage invented from a base of
  // nothing.
  assert.deepEqual(windowGainOf([], 250), { gain: 250, pct: 0 });
  assert.deepEqual(windowGainOf([{ date: '2026-11-15', value: 0, cost: 0 }], 10), { gain: 10, pct: 0 });
});

test('seriesWindow keeps the day before the window as its first point', () => {
  const series = [
    { date: '2026-01-01', value: 100, cost: 90 },
    { date: '2026-03-01', value: 140, cost: 110 },
    { date: '2026-06-01', value: 180, cost: 120 },
  ];
  const w = seriesWindow(series, '2026-04-01');
  assert.deepEqual(w, [
    { date: '2026-04-01', value: 140, cost: 110 },
    { date: '2026-06-01', value: 180, cost: 120 },
  ]);
});

test('seriesWindow keeps points inside and after the window, and MAX keeps all', () => {
  const series = [{ date: '2026-06-01', value: 1, cost: 1 }];
  assert.deepEqual(seriesWindow(series, '2026-01-01'), series);
  assert.deepEqual(seriesWindow(series, null), series);
});

test('seriesWindow carries the last point before the window in as its first', () => {
  const series = [{ date: '2026-06-01', value: 1, cost: 1 }];
  assert.deepEqual(seriesWindow(series, '2026-01-01'), series);
  // The value held flat from June, so a July window opens holding it.
  assert.deepEqual(seriesWindow(series, '2026-07-01'), [{ date: '2026-07-01', value: 1, cost: 1 }]);
});

test('the net-worth line is cash rebuilt from the ledger, plus the portfolio', () => {
  const d = demoData();
  const series = netWorthSeries(d, '2025-01-01', ymd(d.today));
  assert.ok(series.length >= 12, 'a year of month ends');
  assert.equal(series[series.length - 1].date, ymd(d.today), 'it ends today');
  // Today's point is today's figure: the stored balances are today's.
  assert.ok(Math.abs(series[series.length - 1].value - netWorth(d)) < 0.02,
    'the last point is the hero figure');
  // Money that arrived after a date is not in that date's balance.
  const before = series[0].value;
  assert.ok(before < series[series.length - 1].value,
    'a ledger that earned over the year is worth less at the start');
  // Every point is a real number, not NaN from a bad conversion.
  for (const pt of series) assert.ok(Number.isFinite(pt.value), pt.date);
  // A window shorter than a month still draws: the window's own first day is a
  // point, or "This month" on the 6th would hold one point and no line.
  const week = netWorthSeries(d, '2026-11-01', '2026-11-06');
  assert.equal(week.length, 2, 'start and end');
  assert.equal(week[0].date, '2026-11-01');
});

/* The cash-flow chart's month count comes from the window, not its name. It
   used to default to six for every period that was not "Last N months", so
   This week, This month and This year all drew the same six bars. */
test('monthsSpanned counts the months a window touches', () => {
  assert.equal(monthsSpanned('2026-01-01', '2026-01-31'), 1, 'one calendar month');
  assert.equal(monthsSpanned('2026-01-20', '2026-02-03'), 2, 'a window over two months');
  assert.equal(monthsSpanned('2026-01-01', '2026-12-31'), 12, 'a whole year');
  assert.equal(monthsSpanned('2025-06-15', '2026-06-14'), 13, 'a rolling year');
  assert.equal(monthsSpanned('2026-12-06', '2026-12-06'), 1, 'a single day');
});

/* A window that begins today — "This week" on a Monday — has no span at all, and
   the card drew no chart because a line needs two points. It now opens on the
   day before, so the line runs flat across the day rather than vanishing. */
test('a one-day window still has a line to draw', () => {
  const s = netWorthSeries(data, '2026-11-06', '2026-11-06');
  assert.ok(s.length >= 2, `expected two points, got ${s.length}`);
  assert.equal(s[s.length - 1].date, '2026-11-06', 'the window still ends today');
  // A float's noise apart: fractional quantities sum in a different order here
  // than in `netWorth`, so a strict equality fails by one bit.
  assert.ok(Math.abs(s[s.length - 1].value - netWorth(data)) < 1e-6, 'and ends on the hero figure');
  assert.ok(s[0].date < '2026-11-06', 'the opening point is the day before');
});

test('dueLabel writes a date that has passed as gone by, never "in -27 days"', () => {
  assert.equal(dueLabel(0), 'today');
  assert.equal(dueLabel(1), 'tomorrow');
  assert.equal(dueLabel(3), 'in 3 days');
  assert.equal(dueLabel(-1), 'yesterday');
  assert.equal(dueLabel(-27), '27 days ago');
});

test('the net-worth line can be drawn for one currency or one wallet', () => {
  const d = demoData();
  const gbp = new Set(d.accounts.filter((a) => a.currency === 'GBP').map((a) => a.id));
  const all = netWorthSeries(d, '2026-01-01', '2026-11-06');
  const part = netWorthSeries(d, '2026-01-01', '2026-11-06', gbp);
  assert.equal(part.length, all.length, 'the same days, so the two charts share an axis');
  assert.ok(part[part.length - 1].value < all[all.length - 1].value, 'a currency is part of the whole');
  const ids = new Set(d.accounts.filter((a) => a.walletId === d.wallets[0].id).map((a) => a.id));
  const wallet = netWorthSeries(d, '2026-01-01', '2026-11-06', ids);
  assert.ok(wallet[wallet.length - 1].value > 0);
});

test('groupByDay keeps one group per day, newest first, with each day\'s net', () => {
  const tx = [
    { id: 'a', date: '2026-11-30', amount: -1000 },
    { id: 'b', date: '2026-11-30', amount: 2500 },
    { id: 'c', date: '2026-11-29', amount: -400 },
    { id: 'd', date: '2026-11-27', amount: -900 },
  ];
  const groups = groupByDay(tx, (t) => t.amount);
  assert.deepEqual(
    groups.map((g) => g.day),
    ['2026-11-30', '2026-11-29', '2026-11-27'],
  );
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[0].net, 1500);
  assert.equal(groups[1].net, -400);
  assert.equal(groups[2].net, -900);
  // The value is the caller's, not the raw amount: a converted figure under
  // "All currencies" and the ledger's own when filtered.
  const converted = groupByDay(tx, () => 7);
  assert.equal(converted[0].net, 14);
  assert.deepEqual(groupByDay([], (t) => t.amount), []);
  // It sorts: an insertion-ordered list must not come back as one group per row
  // in the order it happened to be stored.
  const shuffled = [tx[3], tx[0], tx[2], tx[1]];
  assert.deepEqual(
    groupByDay(shuffled, (t) => t.amount).map((g) => g.day),
    ['2026-11-30', '2026-11-29', '2026-11-27'],
  );
});
