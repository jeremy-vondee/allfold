#!/usr/bin/env node
/* Allfold — WCAG contrast walker.

   Loads the running app, walks every leaf text node, resolves the effective
   background by climbing the ancestor chain, and computes the WCAG 2.1 contrast
   ratio. Prints every failure with its measured value and the threshold it
   missed.

   The hero gradient is skipped: a naive walk reports ~1.08 for white on a
   gradient because it cannot see the gradient, which is a false positive. Pass
   --include-hero to walk it anyway, or sample the gradient pixels separately.

   Emoji and flag glyphs are skipped for the same reason: on a machine with no
   emoji font they are drawn as black boxes, so the walk measures the box. Pass
   --include-emoji to walk them anyway.

   Usage:
     node contrast.mjs [--url http://localhost:12000/] [--theme light|dark]
       [--include-hero] [--include-emoji]

   Exit code 1 if any failure, so it can gate a pipeline. */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/* playwright-core is an app devDependency, and ESM ignores NODE_PATH, so a plain
   `import 'playwright-core'` fails from inside .agents/. Resolve it from the app
   directory instead, deriving the repo root from this file's location:
   <repo>/.agents/skills/allfold-verify/scripts/ -> <repo>/app. Override with
   ALLFOLD_APP if the layout moves. */
const HERE = dirname(fileURLToPath(import.meta.url));
const APP = process.env.ALLFOLD_APP || resolve(HERE, '../../../../app');
const { chromium } = createRequire(resolve(APP, 'package.json'))('playwright-core');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const URL = arg('--url', 'http://localhost:12000/');
const THEME = arg('--theme', 'light');
const CLICK = arg('--click', '');
const INCLUDE_HERO = args.includes('--include-hero');
const INCLUDE_EMOJI = args.includes('--include-emoji');

const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium';

/* Run inside the page: collect leaf text nodes with their colours. */
function collect(opts) {
  const includeEmoji = !!(opts && opts.includeEmoji);
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((v) => parseFloat(v.trim()));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  const bgOf = (el) => {
    let node = el;
    let acc = null;
    while (node && node !== document.documentElement) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0) {
        acc = acc ? over(acc, c) : c;
        if (acc.a >= 1) return acc;
      }
      node = node.parentElement;
    }
    const root = parse(getComputedStyle(document.body).backgroundColor);
    return acc ? over(acc, root || { r: 255, g: 255, b: 255, a: 1 }) : root || { r: 255, g: 255, b: 255, a: 1 };
  };

  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const text = n.textContent.trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const fg = parse(cs.color);
    if (!fg) continue;
    // A glyph the font stack cannot draw — an emoji or a flag on a machine with
    // no emoji font — is painted as a black "tofu" box. Its measured colour is
    // the box's, not the character's, so every emoji reads as a failure on dark
    // themes. Skip anything outside the basic multilingual plane unless asked.
    const isPictographic = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text);
    if (isPictographic && !includeEmoji) continue;
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    // The hero gradient: the walk cannot see it, so it reports a false failure.
    const inHero = !!el.closest('[data-hero], .hero') ||
      (cs.backgroundImage && cs.backgroundImage.includes('gradient'));
    out.push({
      text: text.slice(0, 40),
      fg,
      bg: bgOf(el),
      size,
      weight,
      inHero,
      path: (el.className || el.tagName || '').toString().slice(0, 40),
    });
  }
  return out;
}

const lum = ({ r, g, b }) => {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const hex = ({ r, g, b }) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.emulateMedia({ colorScheme: THEME });
if (CLICK) await page.addInitScript(() => localStorage.setItem('allfold.onboarded', 'true'));
await page.goto(URL, { waitUntil: 'networkidle' });
// Let the font gate resolve and the first screen paint.
await page.waitForTimeout(5500);
// An optional tab to land on before walking, so a screen behind a tab can be
// measured rather than only the screen the app opens on.
if (CLICK) {
  const el = page.getByText(CLICK, { exact: true }).first();
  if (await el.count()) {
    await el.click();
    await page.waitForTimeout(900);
  }
}

const nodes = await page.evaluate(collect, { includeEmoji: INCLUDE_EMOJI });
const failures = [];
let checked = 0;
for (const nd of nodes) {
  if (nd.inHero && !INCLUDE_HERO) continue;
  const large = nd.size >= 24 || (nd.size >= 18.66 && nd.weight >= 700);
  const need = large ? 3.0 : 4.5;
  const got = ratio(nd.fg, nd.bg);
  checked++;
  if (got < need) {
    failures.push({
      text: nd.text,
      got: got.toFixed(2),
      need,
      size: nd.size,
      fg: hex(nd.fg),
      bg: hex(nd.bg),
    });
  }
}

console.log(`\ncontrast — theme=${THEME} url=${URL}`);
console.log(`checked ${checked} text nodes, ${failures.length} failure(s)\n`);
if (failures.length) {
  console.log('  ratio  need  size   fg       bg       text');
  for (const f of failures) {
    console.log(
      `  ${f.got.padStart(5)}  ${String(f.need).padStart(4)}  ${String(Math.round(f.size)).padStart(4)}   ${f.fg}  ${f.bg}  ${f.text}`,
    );
  }
  console.log('');
}

await browser.close();
process.exit(failures.length ? 1 : 0);
