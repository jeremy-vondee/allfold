#!/usr/bin/env node
/* Sweep the running web build for the two accessibility numbers that cannot be
   read out of source: how tall each control really is, and whether any text is
   under the ramp's 12px floor.

   Why a sweep and not a read: a `Pressable` around a 17px `Text` has no style of
   its own, so the target size only exists once it is laid out — and a `fontSize:
   11` buried in a screen's style block is invisible to a grep that looks for
   tokens.

   Usage, from `app/` with the preview serving on :12000:

       node ../.agents/skills/allfold-design/scripts/measure-targets.mjs
       node .../measure-targets.mjs --url http://localhost:12001/ --min 48

   Exits 1 when it finds a failure, so it can gate a review. Playwright resolves
   from `app/node_modules` via createRequire: ESM ignores NODE_PATH, and this
   script lives outside the package. */

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// app/ is three levels up from .agents/skills/<skill>/scripts/
const APP = resolve(HERE, '../../../../app');
const require = createRequire(resolve(APP, 'package.json'));
const { chromium } = require('playwright-core');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const URL_ = flag('url', 'http://localhost:12000/');
const MIN_TARGET = Number(flag('min', 44));
const MIN_TEXT = Number(flag('text', 12));
const TABS = ['Wallets', 'Invest', 'Budgets', 'Insight', 'Settings'];

/** Interactive roles worth measuring. A row that opens something is a control
    even when it is a `div`, which is why the attribute selectors are here. */
const CONTROL_SELECTOR = '[role="button"], [role="link"], [role="switch"], [role="tab"], button, input, textarea, [tabindex="0"]';

const sweep = (cfg) => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'
      && Number(cs.opacity) > 0.05 && cs.pointerEvents !== 'none';
  };
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 34);

  const smallTargets = [];
  for (const el of document.querySelectorAll(cfg.selector)) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < cfg.min || r.width < 24) {
      smallTargets.push({ name: name(el), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }

  const smallText = [];
  for (const el of document.querySelectorAll('div, span, p')) {
    if (el.children.length || !(el.textContent || '').trim()) continue;
    if (!visible(el)) continue;
    const size = Math.round(parseFloat(getComputedStyle(el).fontSize));
    if (size < cfg.text) smallText.push({ size, text: name(el) });
  }
  return { smallTargets, smallText };
};

const browser = await chromium.launch({ executablePath: '/usr/lib/chromium/chromium', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
// Skip onboarding so the app opens on real screens. The key and the value matter:
// `allfold.onboarded` is stored as '1', and any other value leaves the gate up.
await context.addInitScript(() => localStorage.setItem('allfold.onboarded', '1'));
const page = await context.newPage();

const CFG = { selector: CONTROL_SELECTOR, min: MIN_TARGET, text: MIN_TEXT };
/** A blank page measures nothing and would report PASS, which is the worst
    possible result: it looks like a clean bill of health. The preview has served
    a `dist/index.html` with no bundle script tag before (a rebuild racing a file
    swap), so check the app actually mounted before believing any number. */
const rendered = async () => {
  const r = await page.evaluate(() => ({
    root: document.getElementById('root')?.children.length ?? 0,
    controls: document.querySelectorAll('[role="button"], button, input').length,
    text: (document.body.innerText || '').trim().length,
  }));
  if (r.root > 0 && (r.controls > 0 || r.text > 0)) return;
  console.error(`The app did not render (root children ${r.root}, controls ${r.controls}, text ${r.text}).`);
  console.error('Nothing to measure. Rebuild with `npm run build:web` and check that');
  console.error('`dist/index.html` contains a `/_expo/static/js/web/index-*.js` script tag.');
  process.exit(2);
};

const failures = [];
const report = (where, found) => {
  for (const t of found.smallTargets) {
    failures.push(`${where}: target "${t.name}" is ${t.w}x${t.h}`);
  }
  for (const t of found.smallText) {
    failures.push(`${where}: text ${t.size}px "${t.text}"`);
  }
};

try {
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await rendered();
  report('open screen', await page.evaluate(sweep, CFG));

  for (const tab of TABS) {
    const link = page.getByText(tab, { exact: true }).first();
    if (!(await link.count())) continue;
    await link.click();
    await page.waitForTimeout(800);
    report(tab, await page.evaluate(sweep, CFG));
  }
} finally {
  await browser.close();
}

if (!failures.length) {
  console.log(`PASS — no control under ${MIN_TARGET}px and no text under ${MIN_TEXT}px.`);
  process.exit(0);
}
console.log(`FAIL — ${failures.length} finding(s) on ${URL_}\n`);
for (const line of failures) console.log(`  ${line}`);
console.log(`
A target is grown by \`paddingVertical\` cancelled with the same negative
\`marginVertical\` — never by \`hitSlop\`, which react-native-web does not implement.
A text size under 12 is a literal that should be \`type.tiny\`.`);
process.exit(1);
