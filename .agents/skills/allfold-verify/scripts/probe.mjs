#!/usr/bin/env node
/* Allfold — Playwright probe harness.

   The boilerplate every verification check needs: launch Chromium, seed
   localStorage, reload, screenshot, and expose small helpers for asserting on
   the live DOM. Extend this rather than rewriting it each run.

   Usage:
     node probe.mjs                      # fresh profile, screenshot each tab
     node probe.mjs --empty              # seed the valid-but-empty dataset
     node probe.mjs --demo               # seed the sample dataset
     node probe.mjs --keep               # leave the browser open (headed=false)

   Run from app/ so Node resolves playwright-core. */

import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/* playwright-core is an app devDependency, and ESM ignores NODE_PATH, so a plain
   `import 'playwright-core'` fails from inside .agents/. Resolve it from the app
   directory, derived from this file's location. Override with ALLFOLD_APP. */
const HERE = dirname(fileURLToPath(import.meta.url));
const APP = process.env.ALLFOLD_APP || resolve(HERE, '../../../../app');
const { chromium } = createRequire(resolve(APP, 'package.json'))('playwright-core');

const args = process.argv.slice(2);
const URL = (() => {
  const i = args.indexOf('--url');
  return i >= 0 ? args[i + 1] : 'http://localhost:12000/';
})();
const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium';
const OUT = '.probe';
mkdirSync(OUT, { recursive: true });

const EMPTY = {
  version: 1, wallets: [], accounts: [], holdings: [], categories: [],
  transactions: [], transfers: [], budgets: [], planned: [],
};

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(`console: ${m.text()}`);
});

await page.goto(URL, { waitUntil: 'networkidle' });

if (args.includes('--empty')) {
  await page.evaluate((d) => {
    localStorage.setItem('allfold.data.v1', JSON.stringify(d));
    localStorage.setItem('allfold.primary', 'GBP');
    localStorage.setItem('allfold.active', 'GBP');
    localStorage.setItem('allfold.onboarded', '1');
  }, EMPTY);
  await page.reload({ waitUntil: 'networkidle' });
} else if (args.includes('--demo')) {
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
} else {
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
}

// Past the font gate.
await page.waitForTimeout(5500);

const tabs = ['Wallets', 'Invest', 'Budgets', 'Insight', 'Settings'];
for (const t of tabs) {
  const el = page.getByText(t, { exact: true }).first();
  if (await el.count()) {
    await el.click().catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/tab-${t.toLowerCase()}.png`, fullPage: true });
  }
}

console.log(`screenshots -> ${OUT}/`);
console.log(`console errors: ${consoleErrors.length}`);
for (const e of consoleErrors) console.log('  ' + e);

await browser.close();
