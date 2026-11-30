import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';

const BASE = process.env.BASE ?? 'http://localhost:4322';
const OUT = 'shots';

const pages = [
  { name: 'home', path: '/', full: true },
  { name: 'report', path: '/daily/2026-06-04', full: true },
  { name: 'cards', path: '/daily/2026-06-04/cards', full: false },
  { name: 'fallback', path: '/daily/2026-06-03', full: true },
  { name: 'briefing', path: '/briefing/2026-06-07', full: true },
  { name: 'monthly', path: '/monthly/2026-06', full: true },
  { name: 'archive', path: '/archive', full: true },
  { name: 'about', path: '/about', full: true },
];

const mobilePages = [
  { name: 'home', path: '/' },
  { name: 'report', path: '/daily/2026-06-04' },
  { name: 'cards', path: '/daily/2026-06-04/cards' },
];

const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--force-color-profile=srgb', '--hide-scrollbars'],
});

const errors = [];

async function shoot(list, viewport, suffix) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (!u.includes('fonts.g')) errors.push(`[404?] ${u} ${r.failure()?.errorText}`);
  });

  for (const p of list) {
    await page.goto(BASE + p.path, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(400);
    await fs.mkdir(OUT, { recursive: true });
    await page.screenshot({
      path: `${OUT}/${p.name}${suffix}.png`,
      fullPage: Boolean(p.full) && suffix === '',
    });
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    console.log(`${p.name}${suffix}  height=${h}  hOverflow=${overflow}`);
  }
  await ctx.close();
}

await shoot(pages, { width: 1440, height: 900 }, '');
await shoot(mobilePages, { width: 390, height: 844 }, '-m');

await browser.close();

if (errors.length) {
  console.log('\n--- 页面问题 ---');
  console.log([...new Set(errors)].join('\n'));
} else {
  console.log('\n无控制台/资源错误');
}
