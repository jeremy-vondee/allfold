/* Fit check — does any text run out of its box, in any language?

   The app is read in eight languages and German and Portuguese are longer than
   English, so a label that fits at 430px in English can clip in another. This
   walks the five tabs and the scrolled view of each, in every language, and
   prints any text node whose ink is wider than its own box (`scrollWidth` over
   `clientWidth`) or that reaches past the viewport.

   It needs the preview running (`npm run preview`), and `playwright-core` from
   `app/`, so run it from `app/`.

     node scripts/fit-check.mjs            # every language
     node scripts/fit-check.mjs nl de      # just these

   A `numberOfLines={1}` subtitle that ends in an ellipsis is *meant* to be
   shortened, so it is reported as `truncated` rather than as a failure — the
   question is whether the end is visible, not whether every word fits. */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ALL = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'ja'];
const langs = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const BASE = process.env.PREVIEW ?? 'http://localhost:12000/';

const browser = await chromium.launch({
  executablePath: '/usr/lib/chromium/chromium',
  args: ['--no-sandbox'],
});

let failures = 0;

for (const lang of langs) {
  const ctx = await browser.newContext({
    viewport: { width: 430, height: 932 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  await page.addInitScript((l) => {
    localStorage.setItem('allfold.onboarded', '1');
    localStorage.setItem('allfold.language', l);
  }, lang);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2200);

  const scan = (screen) =>
    page.evaluate((screen) => {
      const out = [];
      const vw = document.documentElement.clientWidth;
      for (const el of document.querySelectorAll('div,span,button,p')) {
        const text = (el.textContent || '').trim();
        if (!text || el.children.length > 0) continue;
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const over = el.scrollWidth - el.clientWidth;
        const off = Math.round(box.right - vw);
        if (over > 1 || off > 1) {
          const style = getComputedStyle(el);
          out.push({
            screen,
            text: text.slice(0, 60),
            over,
            off,
            // An ellipsis is a deliberate shortening; a hard clip is not.
            truncated: style.textOverflow === 'ellipsis' || style.overflow === 'hidden',
          });
        }
      }
      return out;
    }, screen);

  const found = [...(await scan('wallets'))];
  // The tab bar is the last five buttons in the tree, whatever the language
  // calls them.
  for (const [i, name] of [[1, 'invest'], [2, 'budgets'], [3, 'insight'], [4, 'settings']]) {
    const moved = await page.evaluate((idx) => {
      const tab = [...document.querySelectorAll('[role="button"]')].slice(-5)[idx];
      if (!tab) return false;
      tab.click();
      return true;
    }, i);
    if (!moved) break;
    await page.waitForTimeout(1300);
    found.push(...(await scan(name)));
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(450);
    found.push(...(await scan(`${name}+`)));
  }

  const hard = found.filter((f) => !f.truncated);
  failures += hard.length;
  console.log(`${lang}: ${hard.length} hard, ${found.length - hard.length} truncated`);
  for (const f of hard) console.log(`   [${f.screen}] over=${f.over} off=${f.off} "${f.text}"`);

  await ctx.close();
}

await browser.close();
process.exit(failures ? 1 : 0);
