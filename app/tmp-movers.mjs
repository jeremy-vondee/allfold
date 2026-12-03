import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/lib/chromium/chromium', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const closeBanners = async () => {
  for (let i = 0; i < 6; i++) {
    const btn = p.locator('[aria-label="Close"]').first();
    if (!(await btn.count())) return;
    await btn.evaluate((el) => el.click());
    await p.waitForTimeout(150);
  }
};
await p.addInitScript(() => { try { localStorage.setItem('allfold.onboarded', '1'); } catch {} });
await p.goto('http://localhost:12000/', { waitUntil: 'networkidle' });
await p.waitForTimeout(2000);
await closeBanners();
await p.getByRole('tab', { name: 'Invest' }).first().evaluate((el) => el.click());
await p.waitForTimeout(4000);
await closeBanners();
const t = await p.locator('body').innerText();
const i = t.indexOf('MOVERS');
console.log('=== MOVERS:\n' + t.slice(i, i + 200));
// every holding row: title + subtitle line after it
const rows = await p.evaluate(() => Array.from(document.querySelectorAll('[role="button"]')).map((e) => e.innerText.replace(/\n+/g, ' | ')).filter((x) => x.length > 4 && x.length < 90));
console.log('=== ROWS:\n' + rows.slice(0, 40).join('\n'));
await b.close();
