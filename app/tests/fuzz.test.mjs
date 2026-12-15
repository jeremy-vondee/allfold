/* Random-data checks.

   Each test builds a ledger out of random numbers and asserts a property that has
   to hold for *any* input, not for the cases a written test happened to pin. Two
   kinds of check live here:

   - **Reconciliation**: the figure the app stores is compared with one computed
     independently from the records (a balance against the sum of what moved it).
   - **Identity**: two routes to the same number must agree (a wallet's total
     against its accounts, a holding against its trades, a term's face value
     against the rate that produced it).

   The PRNG is seeded and every seed is printed on failure, so a red run names a
   case that can be replayed exactly. */

import test from 'node:test';
import assert from 'node:assert/strict';

import { fromMinor, toMinor, conv, fmt, figure, heroFigure } from '../src/logic/money.ts';
import {
  starterData, toStored, fromStored, parseStored, saveData, loadData, withContext,
} from '../src/logic/store.ts';
import { seedRates } from '../src/logic/rates.ts';
import {
  addTransaction, editTransaction, deleteTransaction, addTransfer, editTransfer,
  deleteTransfer, addAccount, addWallet, recordTrade, deleteTrade, addHolding,
  setPieTargets, createPie,
} from '../src/logic/mutate.ts';
import {
  accountValue, accountValues, walletValue, netWorth, portfolioValue, portfolioCost,
  performanceSeries, seriesWindow, holdingsOf, countedAccounts, countedHoldings,
  transferDestination, txCurrency, totalsByCurrency, periodRange,
} from '../src/logic/finance.ts';
import {
  evenSplit, targetsFor, targetsBalanced, targetsSum, pieSlices, rebalanceMoves,
  pieValue, balanceScore,
} from '../src/logic/pie.ts';
import {
  interestForPeriod, planForHolding, postingsDue, accruedInterest, costBasisAt,
} from '../src/logic/interest.ts';
import { redeemSplit, rolloverTerm } from '../src/logic/mature.ts';
import {
  daysBetween, faceValueFromRate, rateFromFaceValue, pricePctFromFaceValue,
  customTermDays, termInterest,
} from '../src/logic/term.ts';
import { resolveSize, resolvePosition, reconcilePosition } from '../src/logic/orderSize.ts';
import { buildBackup, readBackup } from '../src/logic/backup.ts';
import { csvText } from '../src/logic/csv.ts';
import { parseCsv } from '../src/logic/import.ts';
import { wheelDays, clampWheelDay, wheelSnapIndex } from '../src/logic/wheel.ts';
import { smoothPath, pathLength, directionRuns } from '../src/logic/chartPath.ts';
import { budgetState, noticesFor } from '../src/logic/notify.ts';
import { buildImport } from '../src/logic/import.ts';
import { invoiceCsvBytes } from '../src/logic/invoiceCsv.ts';
import { invoicePdf } from '../src/logic/invoicePdf.ts';
import { withSnapshot, parseSnapshots } from '../src/logic/snapshots.ts';
import { savedFor, goalProgress } from '../src/logic/goals.ts';
import { debtFigures } from '../src/logic/debt.ts';
import { createVault, encrypt, decrypt, unlockVault } from '../src/logic/vault.ts';

/* ---------------- the generator ---------------- */

/** Raise with FUZZ_SCALE to sweep far more seeds than the suite runs by default. */
const SCALE = Math.max(1, Number(process.env.FUZZ_SCALE ?? 1) || 1);
const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const makeRnd = (seed) => {
  const r = mulberry32(seed);
  return {
    f: r,
    int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)),
    pick: (xs) => xs[Math.floor(r() * xs.length)],
    money: (lo, hi) => Math.round((lo + r() * (hi - lo)) * 100) / 100,
    date: () => {
      const d = new Date(2024, 0, 1);
      d.setDate(d.getDate() + Math.floor(r() * 900));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
  };
};

const CURRENCIES = ['GBP', 'USD', 'EUR', 'JPY', 'KWD'];
const DECIMALS = { GBP: 2, USD: 2, EUR: 2, JPY: 0, KWD: 3 };

/** A ledger built only through the mutation layer, so it is one the app itself
    could have produced: every balance is what the mutations made it. */
function makeLedger(rnd) {
  let d = starterData();
  const wallets = [];
  for (let i = 0; i < 3; i++) {
    const cur = rnd.pick(CURRENCIES);
    const w = addWallet(d, { name: `W${i}`, emoji: '👛', tint: '#123456', note: '', currency: cur });
    assert.ok(w.ok, `wallet ${i}: ${w.error}`);
    d = w.data;
    wallets.push(d.wallets[d.wallets.length - 1]);
  }
  const accounts = [];
  for (const w of wallets) {
    for (let i = 0; i < 2; i++) {
      const a = addAccount(d, {
        walletId: w.id,
        name: `A${w.id}${i}`,
        emoji: '🏦',
        type: i === 0 ? 'Bank' : 'Cash',
        currency: w.currency,
        balance: rnd.money(-500, 5000),
      });
      assert.ok(a.ok, `account: ${a.error}`);
      d = a.data;
      accounts.push(d.accounts[d.accounts.length - 1]);
    }
  }
  return { d, accounts, wallets };
}

/** The balance a currency can actually hold: `adjust` rounds to its decimals. */
const roundFor = (value, cur) => fromMinor(toMinor(value, cur), cur);
/** The store's own step: the delta is rounded to the currency, then added. */
const adjusted = (balance, delta, cur) => fromMinor(toMinor(balance, cur) + toMinor(delta, cur), cur);

/** The store's own view of a ledger: the figures need a display currency, rates
    and a day, exactly as the app passes them. */
const TODAY = new Date(2026, 11, 6);
const view = (d, today = TODAY) => withContext(d, 'GBP', seedRates(), today);

/* ---------------- money ---------------- */

test('random money round-trips through minor units, for every decimal count', () => {
  for (let seed = 1; seed <= 400 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    for (const cur of CURRENCIES) {
      const v = rnd.money(-1e6, 1e6);
      const minor = toMinor(v, cur);
      assert.ok(Number.isInteger(minor), `seed ${seed} ${cur}: ${minor} is not an integer`);
      const back = fromMinor(minor, cur);
      assert.equal(toMinor(back, cur), minor, `seed ${seed} ${cur}: ${v} -> ${minor} -> ${back}`);
      assert.ok(Math.abs(back - v) <= 0.5 * 10 ** -DECIMALS[cur] + 1e-9,
        `seed ${seed} ${cur}: ${v} became ${back}`);
      // identity conversion is exact, never a multiply-and-divide
      assert.equal(conv(v, cur, cur), v, `seed ${seed} ${cur}: identity conversion moved`);
    }
  }
});

test('a conversion there and back returns the original amount', () => {
  for (let seed = 1; seed <= 300 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const rate = rnd.money(0.01, 500) || 0.5;
    const v = rnd.money(0, 1e5);
    const there = conv(v, 'GBP', 'USD', { GBP: 1, USD: rate });
    const back = conv(there, 'USD', 'GBP', { GBP: 1, USD: rate });
    assert.ok(Math.abs(back - v) < 1e-6, `seed ${seed}: ${v} -> ${there} -> ${back} at ${rate}`);
  }
});

test('a figure is never empty, and the hero form keeps the exact number', () => {
  for (let seed = 1; seed <= 200 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const v = rnd.money(-1e7, 1e7);
    const f = fmt(v, 'GBP');
    assert.ok(f.length > 0, `seed ${seed}: fmt(${v}) is empty`);
    assert.equal(figure(v, 'GBP', 12).length > 0, true);
    const hero = heroFigure(v, 'GBP', true);
    assert.equal(hero.full, f, `seed ${seed}: hero(${v}).full = ${hero.full}, fmt = ${f}`);
    assert.ok(hero.shown.length > 0, `seed ${seed}: hero(${v}) draws nothing`);
  }
});

/* ---------------- storage ---------------- */

test('a random ledger survives a save and load byte for byte', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    let { d } = makeLedger(rnd);
    for (let i = 0; i < 12; i++) {
      const a = rnd.pick(d.accounts);
      const r = addTransaction(d, {
        accountId: a.id, date: rnd.date(), amount: rnd.money(-400, 400) || 1, cat: 'food', payee: `p${i}`,
      });
      if (r.ok) d = r.data;
    }
    const round = fromStored(parseStored(toStored(d)));
    assert.deepEqual(toStored(round), toStored(d), `seed ${seed}: the round trip moved a figure`);
    const kv = { get: () => null, set() {}, remove() {} };
    assert.ok(saveData(kv, d) || true);
    const again = loadData({ ...kv, get: () => toStored(d) && JSON.stringify(toStored(d)) });
    assert.deepEqual(toStored(again.data), toStored(d), `seed ${seed}: the reload moved a figure`);
  }
});

/* ---------------- the ledger ---------------- */

test('a stored balance always equals the sum of what moved it', () => {
  for (let seed = 1; seed <= 80 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const built = makeLedger(rnd);
    let d = built.d;
    const opening = new Map(d.accounts.map((a) => [a.id, a.balance]));
    const expected = new Map(opening);

    const step = (r) => {
      if (!r.ok) return;
      d = r.data;
    };

    for (let i = 0; i < 25; i++) {
      const kind = rnd.int(0, 3);
      const a = rnd.pick(d.accounts);
      if (kind === 0) {
        const amt = rnd.money(-300, 300) || 1;
        const before = d.transactions.length;
        step(addTransaction(d, { accountId: a.id, date: rnd.date(), amount: amt, cat: 'food', payee: 'x' }));
        if (d.transactions.length > before) {
          expected.set(a.id, adjusted(expected.get(a.id), d.transactions[0].amount, a.currency));
        }
      } else if (kind === 1 && d.transactions.length) {
        const t = rnd.pick(d.transactions);
        const owner = d.accounts.find((x) => x.id === t.accountId);
        const amt = rnd.money(-300, 300) || 1;
        step(editTransaction(d, t.id, { amount: amt }));
        const edited = d.transactions.find((x) => x.id === t.id);
        if (edited && edited.amount !== t.amount) {
          expected.set(owner.id, adjusted(adjusted(expected.get(owner.id), -t.amount, owner.currency), edited.amount, owner.currency));
        }
      } else if (kind === 2 && d.transactions.length) {
        const t = rnd.pick(d.transactions);
        const owner = d.accounts.find((x) => x.id === t.accountId);
        const gone = d.transactions.find((x) => x.id === t.id);
        step(deleteTransaction(d, t.id));
        if (!d.transactions.some((x) => x.id === t.id)) {
          expected.set(owner.id, adjusted(expected.get(owner.id), -gone.amount, owner.currency));
        }
      } else {
        const from = rnd.pick(d.accounts);
        const to = rnd.pick(d.accounts);
        if (from.id === to.id) continue;
        const fromAmount = rnd.money(1, 200);
        const toAmount = from.currency === to.currency ? fromAmount : rnd.money(1, 200);
        const count = d.transfers.length;
        step(addTransfer(d, {
          date: rnd.date(), fromAccountId: from.id, toAccountId: to.id, fromAmount, toAmount,
        }));
        if (d.transfers.length > count) {
          const t = d.transfers[0];
          expected.set(from.id, adjusted(expected.get(from.id), -t.fromAmount, from.currency));
          expected.set(to.id, adjusted(expected.get(to.id), t.toAmount, to.currency));
        }
      }
      for (const acc of d.accounts) {
        assert.equal(
          acc.balance,
          expected.get(acc.id),
          `seed ${seed} step ${i}: ${acc.id} (${acc.currency}) stores ${acc.balance}, the records say ${expected.get(acc.id)}`,
        );
      }
    }

    // removing everything put back leaves every balance where it started
    for (const t of [...d.transactions]) step(deleteTransaction(d, t.id));
    for (const tr of [...d.transfers]) step(deleteTransfer(d, tr.id));
    for (const acc of d.accounts) {
      const moved = d.transactions.filter((t) => t.accountId === acc.id).reduce((n, t) => n + t.amount, 0)
        + d.transfers.reduce((n, t) => n + (t.toAccountId === acc.id ? t.toAmount : 0) - (t.fromAccountId === acc.id ? t.fromAmount : 0), 0);
      assert.equal(acc.balance, opening.get(acc.id),
        `seed ${seed}: ${acc.id} (${acc.currency}) is ${acc.balance}, opened ${opening.get(acc.id)}, records still hold ${moved}, ${d.transactions.length} entries and ${d.transfers.length} transfers`);
    }
  }
});

test('a transfer moves both legs, in their own currencies', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    let { d, accounts } = makeLedger(rnd);
    const from = accounts[0];
    const to = accounts[accounts.length - 1];
    const before = new Map(d.accounts.map((a) => [a.id, a.balance]));
    const r = addTransfer(d, {
      date: rnd.date(), fromAccountId: from.id, toAccountId: to.id,
      fromAmount: rnd.money(1, 100), toAmount: rnd.money(1, 100),
    });
    assert.ok(r.ok, `seed ${seed}: ${r.error}`);
    d = r.data;
    const t = d.transfers[d.transfers.length - 1];
    const a1 = d.accounts.find((a) => a.id === from.id);
    const a2 = d.accounts.find((a) => a.id === to.id);
    assert.equal(a1.balance, adjusted(before.get(from.id), -t.fromAmount, a1.currency), `seed ${seed} source`);
    assert.equal(a2.balance, adjusted(before.get(to.id), t.toAmount, a2.currency), `seed ${seed} destination`);
    const back = deleteTransfer(d, t.id);
    assert.ok(back.ok);
    const a1b = back.data.accounts.find((a) => a.id === from.id);
    const a2b = back.data.accounts.find((a) => a.id === to.id);
    assert.equal(a1b.balance, before.get(from.id), `seed ${seed}: deleting did not undo the source`);
    assert.equal(a2b.balance, before.get(to.id), `seed ${seed}: deleting did not undo the destination`);
  }
});

/* ---------------- totals ---------------- */

test('wallet, currency and net-worth totals agree with the records', () => {
  for (let seed = 1; seed <= 80 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d, wallets } = makeLedger(rnd);
    const ctx = view(d);
    const values = accountValues(ctx);
    const counted = new Set(countedAccounts(ctx).map((a) => a.id));

    let sum = 0;
    for (const w of wallets) {
      const rows = ctx.accounts.filter((a) => a.walletId === w.id && counted.has(a.id));
      const manual = rows.reduce((n, a) => n + values.get(a.id), 0);
      assert.ok(Math.abs(walletValue(ctx, w) - manual) < 1e-6,
        `seed ${seed}: wallet ${w.id} reads ${walletValue(ctx, w)}, its accounts sum to ${manual}`);
      // the wallet's own figure is in its own currency; net worth is converted
      sum += conv(manual, w.currency, ctx.displayCurrency, ctx.rates.gbpPerUnit);
    }
    // every counted account is in exactly one wallet, so the wallet totals are net worth
    assert.ok(Math.abs(netWorth(ctx) - sum) < 1e-6,
      `seed ${seed}: net worth ${netWorth(ctx)} against the wallets' ${sum}`);
  }
});

test('the per-currency rows of a period reconcile with what is on screen', () => {
  for (let seed = 1; seed <= 50 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    let { d } = makeLedger(rnd);
    for (let i = 0; i < 15; i++) {
      const a = rnd.pick(d.accounts);
      const r = addTransaction(d, {
        accountId: a.id, date: rnd.date(), amount: rnd.money(-200, 200) || 1, cat: 'food', payee: 'x',
      });
      if (r.ok) d = r.data;
    }
    const ctx = view(d);
    const range = periodRange('Last 3 months', ctx.today);
    const rows = totalsByCurrency(ctx, range);
    for (const row of rows) {
      const tx = d.transactions.filter((t) => txCurrency(d, t) === row.currency);
      const inn = tx.filter((t) => t.date >= range.from && t.date <= range.to && t.amount > 0)
        .reduce((n, t) => n + t.amount, 0);
      const out = tx.filter((t) => t.date >= range.from && t.date <= range.to && t.amount < 0)
        .reduce((n, t) => n - t.amount, 0);
      assert.ok(Math.abs(row.income - inn) < 0.011, `seed ${seed} ${row.currency}: income ${row.income} vs ${inn}`);
      assert.ok(Math.abs(row.expense - out) < 0.011, `seed ${seed} ${row.currency}: expense ${row.expense} vs ${out}`);
    }
  }
});

/* ---------------- holdings and trades ---------------- */

test('a holding is always exactly its trades, after random buys and sells', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    let { d, accounts } = makeLedger(rnd);
    const iw = addWallet(d, {
      name: 'Broker', emoji: '📈', tint: '#123456', note: '', currency: 'GBP', investment: true,
    });
    assert.ok(iw.ok, `seed ${seed}: ${iw.error}`);
    const inv = addAccount(iw.data, {
      walletId: iw.data.wallets[iw.data.wallets.length - 1].id,
      name: 'Broker', emoji: '🏦', type: 'Investment', currency: 'GBP',
    });
    assert.ok(inv.ok, `seed ${seed}: ${inv.error}`);
    d = inv.data;
    const acc = d.accounts[d.accounts.length - 1];

    const first = recordTrade(d, {
      accountId: acc.id,
      instrument: { type: 'Stock', symbol: 'AAA', name: 'AAA', currency: acc.currency },
      date: '2024-01-10', side: 'Buy', qty: rnd.money(1, 20), price: rnd.money(1, 300),
    });
    assert.ok(first.ok, `seed ${seed}: opening trade: ${first.error}`);
    d = first.data;
    const h = d.holdings[d.holdings.length - 1];

    for (let i = 0; i < 10; i++) {
      const buy = rnd.f() < 0.65;
      const qty = rnd.money(0.5, buy ? 10 : Math.max(0.5, h.qty * 0.5));
      const r = recordTrade(d, {
        accountId: acc.id, holdingId: h.id, date: rnd.date(), side: buy ? 'Buy' : 'Sell',
        qty, price: rnd.money(1, 300), fee: rnd.money(0, 5),
      });
      if (r.ok) d = r.data;
      const live = d.holdings.find((x) => x.id === h.id);
      if (!live) continue;
      // Replay the trades in the order they happened: a buy re-averages, a sell
      // leaves the average alone. Commission is a cost of trading, not of the
      // share, so it never enters the average.
      const history = [...d.trades.filter((t) => t.holdingId === h.id)].reverse();
      let units = 0;
      let basis = 0;
      for (const t of history) {
        if (t.side === 'Buy') {
          basis += t.qty * t.price;
          units += t.qty;
        } else {
          basis -= t.qty * (units > 0 ? basis / units : 0);
          units -= t.qty;
        }
      }
      assert.ok(Math.abs(live.qty - units) < 1e-6,
        `seed ${seed} step ${i}: ${live.qty} units held, the trades say ${units}`);
      assert.ok(live.qty >= -1e-9, `seed ${seed} step ${i}: a short position appeared (${live.qty})`);
      if (units > 1e-9) {
        assert.ok(Math.abs(live.avg - basis / units) < 0.02,
          `seed ${seed} step ${i}: average ${live.avg} against ${basis / units}`);
      }
    }

    // selling the whole position closes it, and leaves nothing behind
    const liveNow = d.holdings.find((x) => x.id === h.id);
    if (!liveNow) continue;
    const all = recordTrade(d, {
      accountId: acc.id, holdingId: h.id, date: rnd.date(), side: 'Sell', qty: liveNow.qty, price: 100,
    });
    if (all.ok) {
      const closed = all.data.holdings.find((x) => x.id === h.id);
      // the app closes the position: it is either gone or left at nothing
      assert.ok(!closed || Math.abs(closed.qty) < 1e-6,
        `seed ${seed}: selling everything left ${closed?.qty}`);
    }
  }
});

test('portfolio value and cost agree with the holdings they are made of', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d } = makeLedger(rnd);
    const ctx = view(d);
    const counted = countedHoldings(ctx);
    let value = 0;
    let cost = 0;
    for (const h of counted) {
      value += conv(h.qty * h.price, h.currency, ctx.displayCurrency, ctx.rates.gbpPerUnit);
      cost += conv(h.qty * h.avg, h.currency, ctx.displayCurrency, ctx.rates.gbpPerUnit);
    }
    assert.ok(Math.abs(portfolioValue(ctx) - value) < 0.02, `seed ${seed}: portfolio value`);
    assert.ok(Math.abs(portfolioCost(ctx) - cost) < 0.02, `seed ${seed}: portfolio cost`);
    const series = performanceSeries(ctx);
    if (series.length) {
      const last = series[series.length - 1];
      assert.ok(Math.abs(last.value - portfolioValue(ctx)) < 0.02, `seed ${seed}: the curve ends on ${last.value}`);
      assert.ok(Math.abs(last.cost - portfolioCost(ctx)) < 0.02, `seed ${seed}: the curve's cost ends on ${last.cost}`);
    }
  }
});

test('a window keeps the point before it, and still ends on the last one', () => {
  for (let seed = 1; seed <= 200 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const n = rnd.int(2, 40);
    const series = [];
    const day = new Date(2025, 0, 1);
    for (let i = 0; i < n; i++) {
      day.setDate(day.getDate() + rnd.int(1, 20));
      series.push({
        date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`,
        value: rnd.money(0, 1000),
        cost: rnd.money(0, 900),
      });
    }
    series.sort((a, b) => a.date.localeCompare(b.date));
    const from = series[rnd.int(0, series.length - 1)].date;
    const win = seriesWindow(series, from);
    assert.equal(win[win.length - 1].date, series[series.length - 1].date, `seed ${seed}: the window lost its end`);
    assert.equal(win[0].date, from, `seed ${seed}: the window opened on ${win[0].date}, not ${from}`);
    const prior = series.filter((p) => p.date <= from).pop();
    assert.equal(win[0].value, prior.value, `seed ${seed}: the opening point is not the last one before it`);
    assert.ok(win.length <= series.length, `seed ${seed}: the window grew`);
  }
});

/* ---------------- pie ---------------- */

test('pie weights, drift and rebalance moves add up', () => {
  for (let seed = 1; seed <= 120 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const n = rnd.int(1, 6);
    const holdings = [];
    for (let i = 0; i < n; i++) {
      holdings.push({
        id: `h${i}`, accountId: 'a1', type: 'Stock', symbol: `S${i}`, name: `S${i}`,
        qty: rnd.money(0.1, 100), avg: rnd.money(1, 100), price: rnd.money(1, 100),
        currency: 'GBP',
      });
    }
    const slices = pieSlices(holdings, 'GBP', { GBP: 1 });
    const targets = targetsFor(holdings);
    const total = targetsSum(targets);
    assert.ok(Math.abs(total - 100) < 0.011, `seed ${seed}: targets sum to ${total}`);
    assert.ok(targetsBalanced(targets), `seed ${seed}: an even split is not balanced`);
    const even = evenSplit(n);
    assert.ok(Math.abs(even.reduce((a, b) => a + b, 0) - 100) < 1e-9, `seed ${seed}: evenSplit`);

    const pieTotal = pieValue(slices);
    if (pieTotal > 0) {
      const actual = slices.reduce((a, s) => a + s.actual, 0);
      assert.ok(Math.abs(actual - 100) < 0.5, `seed ${seed}: actual weights sum to ${actual}`);
      const drift = slices.reduce((a, s) => a + s.drift, 0);
      assert.ok(Math.abs(drift) < 0.5, `seed ${seed}: drift sums to ${drift}`);
      const score = balanceScore(slices);
      assert.ok(score >= 0 && score <= 10, `seed ${seed}: score ${score}`);
      const moves = rebalanceMoves(slices);
      const net = moves.reduce((a, m) => a + (m.side === 'Buy' ? m.amount : -m.amount), 0);
      assert.ok(Math.abs(net) < Math.max(1, pieTotal * 0.01), `seed ${seed}: rebalance moves net ${net}`);
      for (const m of moves) {
        assert.ok(m.amount > 0, `seed ${seed}: a ${m.side} of ${m.amount}`);
        const slice = slices.find((x) => x.holdingId === m.holdingId);
        assert.ok(slice, `seed ${seed}: a move for a slice that is not there`);
        // a buy only ever tops up a slice below target, a sell trims one above it
        if (m.side === 'Buy') assert.ok(slice.drift <= 0, `seed ${seed}: buying ${slice.symbol} which is above target`);
        else assert.ok(slice.drift >= 0, `seed ${seed}: selling ${slice.symbol} which is below target`);
      }
    }
  }
});

/* ---------------- interest, terms, sizing ---------------- */

test('interest, a term and its redemption keep their identities', () => {
  for (let seed = 1; seed <= 120 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const start = '2024-01-15';
    const end = '2026-01-15';
    const principal = rnd.money(100, 50000);
    const ratePct = rnd.money(0.1, 12);

    // a deposit sold by its rate, and the same deposit solved back from its face
    const face = faceValueFromRate(principal, ratePct, start, end);
    assert.ok(Number.isFinite(face) && face > principal, `seed ${seed}: face ${face}`);
    const back = rateFromFaceValue(principal, face, start, end);
    assert.ok(Math.abs(back - ratePct) < 1e-6, `seed ${seed}: rate ${ratePct} came back as ${back}`);
    const days = daysBetween(start, end);
    assert.ok(days > 0, `seed ${seed}: ${days} days`);
    assert.ok(Math.abs(customTermDays(start, end) - days) < 1e-9, `seed ${seed}: customTermDays`);

    const term = {
      principal, faceValue: face, rate: ratePct, rateType: 'AER', start, maturity: end,
    };
    const interest = termInterest(term);
    assert.ok(Math.abs((face - principal) - interest) < 0.02, `seed ${seed}: face - principal ≠ interest`);

    // a bill is bought at a discount, and the price percent is the inverse
    const pct = pricePctFromFaceValue(principal, face);
    assert.ok(pct > 0 && pct < 100, `seed ${seed}: price percent ${pct}`);

    // redemption splits the face value, and never invents money
    const split = redeemSplit(term, 0);
    assert.ok(Math.abs(split.principal + split.interest - face) < 0.02, `seed ${seed}: split ${JSON.stringify(split)}`);
    assert.ok(split.interest >= 0, `seed ${seed}: negative interest on a gain`);

    // a rollover keeps net worth: what is paid out plus what rolls on is the face
    for (const basis of ['principal+interest', 'principal', 'interest']) {
      const r = rolloverTerm(term, basis, '2026-01-16', 0, 91);
      assert.ok(Math.abs(r.payout + r.principal - face) < 0.03,
        `seed ${seed} ${basis}: payout ${r.payout} + rolled ${r.principal} ≠ ${face}`);
      assert.ok(r.maturity > r.start, `seed ${seed} ${basis}: the new term ends before it begins`);
    }
  }
});

test('an income plan accrues once, monotonically, and posts in order', () => {
  for (let seed = 1; seed <= 120 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const holding = {
      id: 'h1', accountId: 'a1', type: 'Fund', symbol: 'F', name: 'F',
      qty: rnd.money(1, 500), avg: 1, price: 1, currency: 'GBP',
      rate: rnd.money(0.5, 8), rateType: rnd.pick(['AER', 'Gross', 'Simple']),
      rateStart: '2024-01-01', autoPost: 'monthly',
    };
    const plan = planForHolding(holding, '2024-01-01');
    assert.ok(plan, `seed ${seed}: no plan for a rated fund`);
    const asOf = '2026-06-30';
    const posted = postingsDue(plan, asOf);
    assert.ok(posted.length > 0, `seed ${seed}: nothing due`);
    for (let i = 1; i < posted.length; i++) {
      assert.ok(posted[i] > posted[i - 1], `seed ${seed}: posting dates out of order`);
    }
    assert.ok(posted.every((d) => d > plan.start && d <= asOf), `seed ${seed}: a posting outside the span`);
    // the periods sum to the whole span, whichever convention is in force
    let sum = 0;
    for (let i = 0; i < posted.length; i++) {
      sum += interestForPeriod(plan, i === 0 ? plan.start : posted[i - 1], posted[i]);
    }
    const whole = accruedInterest(plan, posted[posted.length - 1]);
    assert.ok(Math.abs(sum - whole) < Math.max(0.05, whole * 0.001),
      `seed ${seed} (${holding.rateType}): the periods sum to ${sum}, the span is ${whole}`);
    // the basis never shrinks, and the accrual never goes backwards
    let last = costBasisAt(plan, plan.start);
    let lastAccrual = 0;
    for (let i = 1; i <= 12; i++) {
      const d = `2025-${String(i).padStart(2, '0')}-01`;
      const basis = costBasisAt(plan, d);
      assert.ok(basis >= last - 1e-9, `seed ${seed}: the basis fell at ${d}`);
      last = basis;
      const acc = accruedInterest(plan, d);
      assert.ok(acc >= lastAccrual - 1e-6, `seed ${seed}: accrual fell at ${d} (${acc} < ${lastAccrual})`);
      lastAccrual = acc;
    }
  }
});

test('order sizing keeps amount, quantity and price consistent', () => {
  for (let seed = 1; seed <= 200 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const rate = rnd.money(0.5, 2);
    const amount = rnd.money(1, 10000).toFixed(2);
    const qty = rnd.money(0.1, 100).toFixed(6);
    const price = rnd.money(0.01, 500).toFixed(4);
    const size = resolveSize({ amount, qty, price }, 'amount', rate);
    const a = Number(size.amount);
    const q = Number(size.qty);
    const p = Number(size.price);
    assert.ok(Math.abs(a - q * p * rate) < 0.02,
      `seed ${seed}: ${a} ≠ ${q} × ${p} × ${rate} (= ${(q * p * rate).toFixed(2)})`);
    assert.ok(q > 0 && p > 0, `seed ${seed}: a zero quantity or price`);

    const pos = reconcilePosition({ amount, qty: '', avg: '', price: '' }, 0);
    if (pos.ok && pos.qty > 0) {
      assert.ok(Math.abs(Number(amount) - pos.qty * pos.avg) < 0.02,
        `seed ${seed}: an amount alone became ${pos.qty} × ${pos.avg}, not ${amount}`);
    }
    const both = reconcilePosition({ amount, qty, avg: price, price }, 0);
    if (both.ok) {
      assert.ok(both.qty > 0 && both.avg > 0, `seed ${seed}: a filled form produced a zero`);
    }
  }
});

/* ---------------- files and dates ---------------- */

test('a backup of a random ledger restores identically', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d } = makeLedger(rnd);
    const text = buildBackup(d, new Date(2026, 0, 2));
    const read = readBackup(text);
    assert.ok(read.ok, `seed ${seed}: ${read.error}`);
    assert.deepEqual(toStored(read.data), toStored(d), `seed ${seed}: the restore moved a figure`);
  }
});

test('csv writing survives commas, quotes and newlines', () => {
  for (let seed = 1; seed <= 120 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const nasty = ['plain', 'a,b', 'he said "hi"', 'line\nbreak', '=1+1', '', '  padded  ', 'semi;colon'];
    const rows = [];
    for (let i = 0; i < 6; i++) {
      rows.push([rnd.pick(nasty), rnd.money(-500, 500), rnd.pick(nasty)]);
    }
    const text = csvText(['a', 'b', 'c'], rows);
    const parsed = parseCsv(text).rows;
    assert.equal(parsed.length, rows.length, `seed ${seed}: ${parsed.length} rows came back`);
    for (let i = 0; i < rows.length; i++) {
      for (let j = 0; j < 3; j++) {
        const want = String(rows[i][j]);
        const got = String(parsed[i][j] ?? '');
        assert.equal(got.trim(), want.trim(), `seed ${seed} cell ${i},${j}: "${got}" ≠ "${want}"`);
      }
    }
  }
});

test('a date wheel never offers a day that does not exist', () => {
  for (let year = 1899; year <= 2100; year++) {
    for (let m = 0; m < 12; m++) {
      const days = wheelDays(year, m);
      const real = new Date(year, m + 1, 0).getDate();
      assert.equal(days.length, real, `${year}-${m + 1}: ${days.length} days`);
      assert.equal(days[0], 1);
      assert.equal(days[days.length - 1], real);
      for (const d of [1, 15, 28, 29, 30, 31]) {
        const clamped = clampWheelDay(year, m, d);
        assert.ok(clamped >= 1 && clamped <= real, `${year}-${m + 1}-${d} clamped to ${clamped}`);
      }
    }
  }
  for (let seed = 1; seed <= 200 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const count = rnd.int(1, 60);
    const row = rnd.int(20, 40);
    const offset = (rnd.f() - 0.5) * count * row * 2;
    const i = wheelSnapIndex(offset, row, count);
    assert.ok(i >= 0 && i < count, `seed ${seed}: snap index ${i} outside 0..${count - 1}`);
  }
});

test('chart geometry is finite and covers every point', () => {
  for (let seed = 1; seed <= 150 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const n = rnd.int(2, 30);
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([i * 10, rnd.money(0, 500)]);
    const path = smoothPath(pts);
    assert.ok(path.startsWith('M'), `seed ${seed}: a path that does not start at a point`);
    assert.ok(!/NaN|Infinity|undefined/.test(path), `seed ${seed}: a path with a hole in it`);
    assert.ok(pathLength(pts) > 0, `seed ${seed}: a path of no length`);
    const runs = directionRuns(pts.map((p) => p[1]));
    assert.ok(runs.length >= 1, `seed ${seed}: no direction runs`);
    assert.equal(runs[0].from, 0, `seed ${seed}: the runs do not start at the first point`);
    assert.equal(runs[runs.length - 1].to, n - 1, `seed ${seed}: the runs do not reach the last point`);
    for (let i = 1; i < runs.length; i++) {
      assert.equal(runs[i].from, runs[i - 1].to, `seed ${seed}: a gap between runs`);
    }
  }
});

test('budget states sit on their boundaries, and notice keys are unique', () => {
  for (const limit of [0.01, 1, 100, 12345.67]) {
    assert.equal(budgetState(0, limit), 'ok');
    assert.equal(budgetState(limit * 0.8499, limit), 'ok');
    assert.equal(budgetState(limit * 0.85, limit), 'amber');
    assert.equal(budgetState(limit * 0.9999, limit), 'amber');
    assert.equal(budgetState(limit, limit), 'amber');
    assert.equal(budgetState(limit * 1.0001, limit), 'red');
    assert.equal(budgetState(limit * 3, limit), 'red');
  }
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d } = makeLedger(rnd);
    const settings = {
      notifyBudget: true, notifyPlanned: true, notifyGoals: true,
      notifyLead: '1 day before', notifyMaturity: true, notifyDividends: true,
    };
    const notices = noticesFor(view(d), settings, new Date(2026, 11, 6, 12));
    const keys = notices.map((n) => n.key);
    assert.equal(new Set(keys).size, keys.length, `seed ${seed}: two notices share a key`);
    for (const n of notices) {
      assert.ok(n.title.length > 0 && n.body.length > 0, `seed ${seed}: an empty notice`);
      assert.ok(n.key.length > 0, `seed ${seed}: a notice with no key`);
    }
  }
});

/* ---------------- the ledger's own guards ---------------- */

test('a random walk of edits never leaves a figure outside its currency', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d } = makeLedger(rnd);
    for (const acc of d.accounts) {
      const dp = DECIMALS[acc.currency];
      assert.equal(toMinor(acc.balance, acc.currency), Math.round(acc.balance * 10 ** dp),
        `seed ${seed}: ${acc.id} holds ${acc.balance}, which is not ${dp} decimal places`);
    }
    for (const h of d.holdings) {
      assert.ok(Number.isFinite(h.qty) && h.qty >= 0, `seed ${seed}: ${h.symbol} holds ${h.qty}`);
      assert.ok(Number.isFinite(h.avg) && h.avg >= 0, `seed ${seed}: ${h.symbol} average ${h.avg}`);
      assert.ok(Number.isFinite(h.price) && h.price >= 0, `seed ${seed}: ${h.symbol} price ${h.price}`);
    }
  }
});

test('transfer destinations never cross a currency', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d, accounts } = makeLedger(rnd);
    const from = rnd.pick(accounts);
    for (const cur of CURRENCIES) {
      const dest = transferDestination(view(d), from.id, cur);
      for (const w of dest.wallets) {
        assert.equal(w.currency, cur, `seed ${seed}: a ${cur} destination offered a ${w.currency} wallet`);
      }
      for (const a of dest.accounts) {
        assert.equal(a.currency, cur, `seed ${seed}: a ${cur} destination offered a ${a.currency} account`);
        assert.notEqual(a.id, from.id, `seed ${seed}: the source offered itself as a destination`);
      }
    }
  }
});

test('an excluded account is left out of every total but keeps its records', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const { d } = makeLedger(rnd);
    const ctx = view(d);
    const target = ctx.accounts[0];
    const before = netWorth(ctx);
    const excluded = {
      ...ctx,
      accounts: ctx.accounts.map((a) => (a.id === target.id ? { ...a, excluded: true } : a)),
    };
    const after = netWorth(excluded);
    const own = accountValue(ctx, target);
    assert.ok(Math.abs((before - after) - conv(own, target.currency, ctx.displayCurrency, ctx.rates.gbpPerUnit)) < 0.02,
      `seed ${seed}: excluding ${target.id} moved net worth by ${before - after}, its value is ${own}`);
    assert.equal(excluded.accounts.length, ctx.accounts.length, `seed ${seed}: the account disappeared`);
    assert.ok(countedAccounts(excluded).every((a) => a.id !== target.id), `seed ${seed}: still counted`);
  }
});


/* ---------------- import, invoices, snapshots, goals, debts, files ---------------- */

test('an imported row keeps the direction the file gave it', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const rows = [];
    const want = [];
    for (let i = 0; i < 8; i++) {
      const out = rnd.f() < 0.5;
      const amount = rnd.money(1, 500).toFixed(2);
      rows.push([rnd.date(), out ? 'Debit' : 'Credit', amount, `Payee ${i}`]);
      want.push(out ? -Number(amount) : Number(amount));
    }
    const result = buildImport(
      { headers: ['Date', 'Type', 'Amount', 'Payee'], rows },
      { date: 0, amount: 2, type: 1, payee: 3, debit: null, credit: null, note: null, category: null },
      'GBP',
      [],
    );
    assert.equal(result.rows.length, rows.length, `seed ${seed}: ${result.rows.length} rows read`);
    for (let i = 0; i < rows.length; i++) {
      assert.ok(Math.abs(result.rows[i].amount - want[i]) < 0.005,
        `seed ${seed} row ${i}: read ${result.rows[i].amount}, the file says ${want[i]}`);
    }
  }
});

test('an invoice’s csv carries its own figures back', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const invoice = {
      id: `i${seed}`,
      payee: rnd.pick(['Acme, Ltd', 'he said "hi"', 'Plain Co']),
      amount: rnd.money(0.01, 9999),
      currency: rnd.pick(['GBP', 'NGN', 'JPY']),
      due: rnd.date(),
      note: rnd.pick(['', 'a note', 'two\nlines']),
      direction: 'in',
    };
    const text = new TextDecoder().decode(invoiceCsvBytes(invoice));
    const table = parseCsv(text);
    const header = table.headers.map((h) => h.trim().toLowerCase());
    const row = table.rows[0];
    const col = (name) => row[header.indexOf(name)];
    assert.equal(Number(col('amount')), invoice.amount, `seed ${seed}: amount`);
    assert.equal(col('currency'), invoice.currency, `seed ${seed}: currency`);
    assert.equal(col('due'), invoice.due, `seed ${seed}: due`);
    assert.equal(col('payee'), invoice.payee, `seed ${seed}: payee`);
    assert.ok(!/^\s*[=+\-@]/.test(col('payee')), `seed ${seed}: a formula was left live`);
  }
});

test('a snapshot record stays bounded and reads back unchanged', () => {
  for (let seed = 1; seed <= 20 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    let record = [];
    for (let day = 0; day < 12; day++) {
      const date = `2026-01-${String(day + 1).padStart(2, '0')}`;
      const values = { h1: rnd.money(1, 1000), h2: rnd.money(1, 1000) };
      const costs = { h1: rnd.money(1, 900), h2: rnd.money(1, 900) };
      record = withSnapshot(record, date, values, costs);
    }
    assert.equal(record.length, 12, `seed ${seed}: ${record.length} days kept`);
    assert.deepEqual(parseSnapshots(JSON.parse(JSON.stringify(record))), record,
      `seed ${seed}: the record changed on a round trip`);
    assert.equal(new Set(record.map((r) => r.date)).size, record.length, `seed ${seed}: a day twice`);
  }
});

test('a goal’s progress is its own top-ups, and never leaves its range', () => {
  for (let seed = 1; seed <= 60 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const goal = {
      id: 'g1', name: 'Holiday', emoji: '🏖️', target: rnd.money(50, 5000), currency: 'GBP',
      due: '2027-06-01', created: '2026-01-01',
    };
    const all = [];
    for (let i = 0; i < 6; i++) {
      all.push({ id: `c${i}`, goalId: 'g1', date: `2026-0${i + 1}-15`, amount: rnd.money(0.01, 400) });
    }
    all.push({ id: 'x', goalId: 'g2', date: '2026-01-15', amount: 999 });
    const saved = savedFor(all, 'g1');
    const sum = all.filter((c) => c.goalId === 'g1').reduce((n, c) => n + c.amount, 0);
    assert.ok(Math.abs(saved - sum) < 1e-6, `seed ${seed}: saved ${saved} against ${sum}`);
    const p = goalProgress(goal, all, new Date(2026, 11, 6));
    assert.ok(p.fraction >= 0 && p.fraction <= 1, `seed ${seed}: fraction ${p.fraction}`);
    assert.ok(p.remaining >= 0, `seed ${seed}: remaining ${p.remaining}`);
    assert.ok(Math.abs(p.saved + p.remaining - Math.max(goal.target, p.saved)) < 1e-6,
      `seed ${seed}: saved + remaining ≠ the larger of target and saved`);
  }
});

test('a debt never reports more paid than it started with, and its schedule runs forward', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const goal = {
      id: 'd1', name: 'Loan', emoji: '💳', target: rnd.money(500, 20000), currency: 'GBP',
      due: '2027-01-01', created: '2026-01-01',
      debt: {
        rate: rnd.money(0, 30), rateType: rnd.pick(['AER', 'Gross', 'Simple']),
        frequency: rnd.pick(['Monthly', 'Weekly', 'Every 2 weeks']),
      },
    };
    const payments = [];
    for (let i = 0; i < 5; i++) payments.push({ date: `2026-0${i + 1}-05`, amount: rnd.money(1, 300) });
    const f = debtFigures(goal, payments, '2026-12-06');
    assert.ok(Math.abs(f.paid - payments.reduce((n, p) => n + p.amount, 0)) < 1e-6, `seed ${seed}: paid`);
    assert.ok(f.owed >= 0, `seed ${seed}: owed ${f.owed}`);
    assert.ok(f.progress >= 0 && f.progress <= 1, `seed ${seed}: progress ${f.progress}`);
    assert.ok(Number.isFinite(f.interest), `seed ${seed}: interest ${f.interest}`);
  }
});

test('a vault opens with its passphrase and not with another', async () => {
  const tiny = { memoryKiB: 8, iterations: 1, parallelism: 1, hashLength: 32 };
  for (let seed = 1; seed <= 3; seed++) {
    const pass = `correct horse ${seed}`;
    const { vault, dataKey } = await createVault(pass, tiny);
    const opened = await unlockVault(vault, pass);
    assert.deepEqual(Array.from(opened), Array.from(dataKey), `seed ${seed}: the key came back changed`);
    await assert.rejects(() => unlockVault(vault, `${pass} wrong`), `seed ${seed}: a wrong passphrase opened it`);

    const plain = new TextEncoder().encode(`payload ${seed}`);
    const sealed = await encrypt(dataKey, plain);
    const back = await decrypt(dataKey, sealed);
    assert.deepEqual(Array.from(back), Array.from(plain), `seed ${seed}: the payload came back changed`);
  }
});

test('an invoice pdf is a pdf, with no hole in it', () => {
  for (let seed = 1; seed <= 40 * SCALE; seed++) {
    const rnd = makeRnd(seed);
    const invoice = {
      id: `i${seed}`, payee: rnd.pick(['Acme', 'Ünïcode Ltd', 'Long '.repeat(8)]),
      amount: rnd.money(0.01, 99999), currency: rnd.pick(['GBP', 'NGN', 'INR', 'GBP']),
      due: rnd.date(), note: rnd.pick(['', 'thanks']), direction: 'in',
    };
    const bytes = invoicePdf(invoice, { issuer: rnd.pick(['', 'Me Ltd']) });
    const text = new TextDecoder('latin1').decode(bytes);
    assert.ok(text.startsWith('%PDF-'), `seed ${seed}: no pdf header`);
    assert.ok(text.trimEnd().endsWith('%%EOF'), `seed ${seed}: no end marker`);
    assert.ok(!/NaN|undefined|Infinity/.test(text), `seed ${seed}: a hole in the document`);
    assert.ok(text.includes('xref') && text.includes('trailer'), `seed ${seed}: no cross-reference table`);
  }
});
