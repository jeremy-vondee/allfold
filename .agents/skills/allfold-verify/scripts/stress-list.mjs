#!/usr/bin/env node
/* Allfold — unbounded-list stress probe.

   Extends the probe.mjs boilerplate (same launch/seed/reload shape) with the two
   things a list measurement needs: a seeded stress dataset and CDP CPU
   throttling. Insight, per screen:

     - DOM node count after mount, against a budget
     - time to interactive under a named throttle rate
     - the main-thread freeze (long-task duration), if any

   Usage (run from app/ so Node resolves playwright-core):
     node ../../.agents/skills/allfold-verify/scripts/stress-list.mjs --throttle=4
     node ../../.agents/skills/allfold-verify/scripts/stress-list.mjs --throttle=1 --screens=budgets,currency

   Flags:
     --throttle=N   CDP Emulation.setCPUThrottlingRate (default 4)
     --screens=a,b  which screens to measure (default all)
     --rows=N       rows per stress list (default 3000)
     --budget=N     DOM-node budget to report against (default 2000) */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = process.env.ALLFOLD_APP || resolve(HERE, '../../../../app');
const { chromium } = createRequire(resolve(APP, 'package.json'))('playwright-core');

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : dflt;
};
const THROTTLE = Number(flag('throttle', 4));
const ROWS = Number(flag('rows', 3000));
const BUDGET = Number(flag('budget', 2000));
const SCREENS = String(flag('screens', 'wallets,invest,budgets,reports,settings,currency')).split(',');
const URL = flag('url', 'http://localhost:12000/');
const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium';

/* ---- the stress dataset ----

   The shape the store accepts: minor units, valid currencies, every row passing
   the ok* predicates. Large *lists* are what the bug class is about, so every
   list a screen can render is seeded to ROWS. `next` for planned payments sits
   inside the forecast window (today .. today+30) or `plannedFor` filters them
   away and the row never mounts. */
function stressSeed(rows) {
  const cat = (i) => `cat_${i % 40}`;
  const ymd = (d) => d.toISOString().slice(0, 10);
  const today = new Date('2026-11-18T00:00:00Z');
  const soon = new Date(today.getTime() + 10 * 86400000);
  return {
    version: 1,
    catalogueVersion: 1,
    wallets: [
      { id: 'w_stress', name: 'Stress', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' },
    ],
    accounts: Array.from({ length: rows }, (_, i) => ({
      id: `a_${i}`, walletId: 'w_stress', name: `Account ${i}`, emoji: '🟠', type: 'Bank',
      currency: 'GBP', balanceMinor: 100000,
    })),
    holdings: [],
    categories: Array.from({ length: 40 }, (_, i) => ({
      id: `cat_${i}`, name: `Category ${i}`, emoji: '🏷️', color: '#2f6bff',
    })),
    transactions: Array.from({ length: rows }, (_, i) => ({
      id: `tx_${i}`, accountId: 'a_stress', date: ymd(today), amountMinor: -1000 - i, cat: cat(i), payee: `Payee ${i}`,
    })),
    transfers: [],
    trades: [],
    budgets: Array.from({ length: rows }, (_, i) => ({
      id: `b_${i}`, cat: cat(i), limitMinor: 100000, spentMinor: 40000,
    })),
    planned: Array.from({ length: rows }, (_, i) => ({
      id: `pl_${i}`, payee: `Plan ${i}`, amountMinor: -2500, currency: 'GBP',
      cat: cat(i), next: ymd(soon), freq: 'Monthly',
    })),
    invoices: [
      ...Array.from({ length: rows }, (_, i) => ({
        id: `in_${i}`, payee: `Debtor ${i}`, amountMinor: 5000, currency: 'GBP',
        due: ymd(soon), note: '',
      })),
      ...Array.from({ length: rows }, (_, i) => ({
        id: `out_${i}`, payee: `Creditor ${i}`, amountMinor: 5000, currency: 'GBP',
        direction: 'out', due: ymd(soon), note: '',
      })),
    ],
  };
}

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const client = await context.newCDPSession(page);

await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate((seed) => {
  localStorage.setItem('allfold.data.v1', JSON.stringify(seed));
  localStorage.setItem('allfold.primary', 'GBP');
  localStorage.setItem('allfold.active', 'GBP');
  localStorage.setItem('allfold.onboarded', '1');
}, stressSeed(ROWS));

// The throttle is part of the measurement: every number below is "at Nx".
await client.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

// Reload under throttle, then wait past the font gate.
const navStart = Date.now();
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(5500);
const bootMs = Date.now() - navStart;

// Long-task observer, so the freeze is measured by the platform, not guessed.
await page.evaluate(() => {
  window.__long = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__long.push(e.duration);
    }).observe({ entryTypes: ['longtask'] });
  } catch { /* longtask unsupported: fall back to click timing */ }
});

const nodes = () => page.evaluate(() => document.querySelectorAll('*').length);

const results = [];

console.log(`\nAllfold list stress — throttle ${THROTTLE}x, rows ${ROWS}, DOM budget ${BUDGET}`);
console.log(`boot to first paint: ${bootMs}ms (throttled reload)\n`);

const tabFor = { wallets: 'Wallets', invest: 'Invest', budgets: 'Budgets', insights: 'Insight', settings: 'Settings' };

async function measure(screen, clickFn) {
  await page.evaluate(() => { window.__long.length = 0; });
  const t0 = Date.now();
  await clickFn();
  const clickMs = Date.now() - t0;
  // A 0ms macrotask: how long it waits before running IS the blocked time.
  const settle = await page.evaluate(() => new Promise((r) => {
    const t = performance.now();
    setTimeout(() => r(Math.round(performance.now() - t)), 0);
  }));
  const nodeCount = await nodes();
  const long = await page.evaluate(() => window.__long.slice());
  const maxLong = long.length ? Math.round(Math.max(...long)) : 0;
  const row = { screen, clickMs, settle, nodes: nodeCount, maxLong, longCount: long.length };
  results.push(row);
  console.log(`  ${screen.padEnd(9)} click ${String(clickMs).padStart(5)}ms  settle ${String(settle).padStart(5)}ms  nodes ${String(nodeCount).padStart(6)}  freeze ${String(maxLong).padStart(5)}ms (${long.length} long tasks)`);
}

for (const screen of SCREENS) {
  if (tabFor[screen]) {
    const tab = page.getByText(tabFor[screen], { exact: true }).first();
    if (!(await tab.count())) { console.log(`  ${screen}: tab not found (SKIP)`); continue; }
    await measure(screen, () => tab.click());
  } else if (screen === 'currency') {
    // Reach a CurrencyScreen from Wallets: tap the GBP ledger card.
    await page.getByText('Wallets', { exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    // The ledger card's title is the currency code, exactly.
    const gbp = page.getByText('GBP', { exact: true }).first();
    if (!(await gbp.count())) { console.log('  currency: no GBP ledger link (SKIP)'); continue; }
    await measure('currency', () => gbp.click().catch(() => {}));
  }
}

console.log('\nSummary (throttle ' + THROTTLE + 'x):');
for (const r of results) {
  if (r.clickMs === undefined) continue;
  const verdict = r.nodes > BUDGET ? 'OVER BUDGET' : 'within budget';
  console.log(`  ${r.screen.padEnd(9)} nodes ${String(r.nodes).padStart(6)} (${verdict})  freeze ${r.maxLong}ms  click ${r.clickMs}ms`);
}

await browser.close();
