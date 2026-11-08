#!/usr/bin/env node
/* Allfold — currency-mixing audit.

   The one-currency-per-wallet rule, checked against the app's own logic rather
   than against a running screen. It loads the demo dataset, exercises the
   mutation layer the UI calls, and reports PASS/FAIL per rule with measured
   values. Exit code is 1 if anything fails, so it can gate a run.

   Usage (from app/, or with ALLFOLD_APP pointing at it):
     node ../../.agents/skills/allfold-verify/scripts/currency-audit.mjs

   Run from app/ so Node resolves the .ts sources. */

import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = process.env.ALLFOLD_APP || resolve(HERE, '../../../../app');
const load = (rel) => import(new URL(`file://${resolve(APP, rel)}`));

const { demoData, stressDemo } = await load('src/data/demo.ts');
const finance = await load('src/logic/finance.ts');
const mutate = await load('src/logic/mutate.ts');
const money = await load('src/logic/money.ts');

const results = [];
const record = (name, pass, detail) => results.push({ name, pass, detail });

const data = demoData('GBP');

/* 1. Every wallet is single-currency — except an investment wallet, which is
      the one carve-out: it may hold accounts in several currencies, each shown
      in its own, because an instrument need not be priced in the wallet's
      reporting currency. `mutate.ts` exempts investment wallets from the
      currency guard, so this must exempt them too or it flags a legal state. */
{
  const bad = [];
  for (const w of data.wallets) {
    if (w.investment) continue;
    const held = data.accounts.filter((a) => a.walletId === w.id);
    const others = held.filter((a) => a.currency !== w.currency);
    if (others.length) {
      bad.push(`${w.id} declares ${w.currency} but holds ${[...new Set(others.map((a) => a.currency))].join('/')}`);
    }
  }
  record('every non-investment wallet is single-currency', bad.length === 0,
    bad.join('; ') || `${data.wallets.filter((w) => !w.investment).length} wallets checked`);
}

/* 2. An investment wallet's hero equals its own parts (its cash + its own
      holdings, all valued in the wallet's currency). The cash must be converted
      per account: an investment wallet may hold a USD account, and summing raw
      balances would count a dollar as a pound. */
{
  const bad = [];
  for (const w of data.wallets.filter((x) => x.investment)) {
    const accounts = data.accounts.filter((a) => a.walletId === w.id);
    const cash = accounts.reduce(
      (s, a) => s + money.conv(a.balance, a.currency, w.currency, data.rates.gbpPerUnit), 0);
    const holdingsValue = data.holdings
      .filter((h) => accounts.some((a) => a.id === h.accountId))
      .reduce(
        (s, h) =>
          s +
          money.conv(
            // Value the holding the way the app does. A fixed-term holding is not
            // quoted: its price is the value accrued to today, so `qty * price`
            // on the stored price would understate it by the interest so far.
            finance.holdingValue(h, finance.holdingPrice(data, h).price),
            h.currency,
            w.currency,
            data.rates.gbpPerUnit,
          ),
        0,
      );
    const hero = cash + holdingsValue;
    const sliceSum = finance.walletAllocationByKind(data, w.id).reduce((s, p) => s + p.value, 0);
    if (Math.abs(sliceSum - hero) > 0.01) {
      bad.push(`${w.id}: slices ${sliceSum.toFixed(2)} vs hero ${hero.toFixed(2)}`);
    }
  }
  record("an investment wallet's slices sum to its hero", bad.length === 0,
    bad.join('; ') || 'all investment wallets reconcile');
}

/* 3. Investment wallets are found by their flag, not an id prefix. */
{
  const moved = {
    ...data,
    wallets: data.wallets.map((w) => (w.investment ? { ...w, id: 'w_ab12cd' } : w)),
    accounts: data.accounts.map((a) => (a.walletId === 'w_invest' ? { ...a, walletId: 'w_ab12cd' } : a)),
  };
  const same = Math.abs(finance.netWorth(moved) - finance.netWorth(data)) < 0.01;
  record('net worth is stable when an investment wallet id changes', same,
    `demo ${finance.netWorth(data).toFixed(2)} vs renamed ${finance.netWorth(moved).toFixed(2)}`);
}

/* 4. Adding an account in a wallet's second currency is refused. */
{
  const wallet = data.wallets.find((w) => w.currency === 'GBP');
  const other = data.wallets.find((w) => w.currency !== 'GBP');
  const r = mutate.addAccount(data, {
    walletId: wallet.id, name: 'Mixer', emoji: '🏦', type: 'Bank',
    currency: other.currency, balance: 0,
  });
  record("an account cannot be added in a wallet's second currency", r.ok === false,
    r.ok ? 'the add was accepted — a wallet can now hold two currencies' : r.error);
}

/* 5. A wallet's currency cannot change under its accounts. */
{
  const wallet = data.wallets.find((w) => w.currency === 'GBP');
  const r = mutate.updateWallet(data, wallet.id, { currency: 'USD' });
  record("a wallet's currency cannot change under its accounts", r.ok === false,
    r.ok ? 'the change was accepted — accounts are now stranded' : r.error);
}

/* 6. A transfer to a currency with no wallet is not routed into a wallet of
      another currency. This is the GBP->AED case: the user keeps AED, has no AED
      wallet, and the destination must offer to create one — never silently
      reuse the GBP wallet. */
{
  const gbp = data.accounts.find((a) => a.currency === 'GBP');
  const dest = finance.transferDestination(data, gbp.id, 'AED');
  const ok = dest.needsWallet && dest.wallets.length === 0 && dest.accounts.length === 0;
  record('a transfer to a walletless currency offers to create one', ok,
    ok ? 'no foreign-currency wallet or account is offered' :
      `${dest.wallets.length} wallets and ${dest.accounts.length} accounts offered for AED`);
}

/* 7. Every offered destination wallet and account is in the chosen currency.
      Checked across every currency present, including two-wallet currencies. */
{
  const s = stressDemo('GBP');
  const bad = [];
  for (const c of [...new Set(s.wallets.map((w) => w.currency))]) {
    const src = s.accounts.find((a) => a.currency !== c) ?? s.accounts[0];
    const dest = finance.transferDestination(s, src.id, c);
    const wrongW = dest.wallets.filter((w) => w.currency !== c);
    const wrongA = dest.accounts.filter((a) => a.currency !== c);
    if (wrongW.length || wrongA.length) {
      bad.push(`${c}: ${wrongW.length} wallets, ${wrongA.length} accounts of another currency`);
    }
  }
  record('a transfer destination never offers another currency', bad.length === 0,
    bad.join('; ') || 'every offered wallet and account is in the chosen currency');
}

/* 8. Two wallets of one currency are both offered, so no account is hidden. */
{
  const s = stressDemo('GBP');
  const gbp = s.accounts.find((a) => a.currency === 'GBP');
  const dest = finance.transferDestination(s, gbp.id, 'EUR');
  const euroWallets = s.wallets.filter((w) => w.currency === 'EUR').length;
  const ok = dest.wallets.length === euroWallets && euroWallets >= 2;
  record('both wallets of a currency are offered as a destination', ok,
    ok ? `${dest.wallets.length} euro wallets offered` :
      `${dest.wallets.length} of ${euroWallets} euro wallets offered`);
}

let failed = 0;
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
  if (!r.pass) failed++;
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
