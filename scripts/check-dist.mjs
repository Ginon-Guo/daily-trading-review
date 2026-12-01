/**
 * 产物校验：build 之后跑，确认生成出来的东西真的能上线。
 *
 * 三层分工：
 *   content.config.ts  管结构（frontmatter 字段、枚举、类型）
 *   check-content.mjs  管语义（章节顺序、字数、卡片分布、违禁词）
 *   check-dist.mjs     管产物（页面存在、sitemap 收录规则、noindex 落地）
 *
 * 用法：node scripts/check-dist.mjs [--dist dist]
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const distIdx = args.indexOf('--dist');
const DIST = distIdx > -1 ? args[distIdx + 1] : 'dist';

const errors = [];
const infos = [];
const err = (m) => errors.push(m);
const info = (m) => infos.push(m);

try {
  await fs.access(DIST);
} catch {
  console.error(`✗ 产物目录不存在：${DIST}（先跑 npm run build）`);
  process.exit(1);
}

const exists = async (p) => {
  try {
    await fs.access(path.join(DIST, p));
    return true;
  } catch {
    return false;
  }
};

// 站点根地址以 astro.config.mjs 为准，避免脚本里再抄一份域名
const config = await fs.readFile('astro.config.mjs', 'utf8');
const siteMatch = config.match(/site:\s*['"]([^'"]+)['"]/);
if (!siteMatch) {
  console.error('✗ astro.config.mjs 里找不到 site 配置');
  process.exit(1);
}
const SITE = siteMatch[1].replace(/\/+$/, '');

// 1) 关键产物必须存在
for (const f of ['index.html', '404.html', 'robots.txt', 'rss.xml', 'sitemap-index.xml']) {
  if (!(await exists(f))) err(`缺少产物：${DIST}/${f}`);
}

// 2) 汇总所有 sitemap 分片里的 <loc>
const sitemapFiles = (await fs.readdir(DIST)).filter((f) => /^sitemap.*\.xml$/.test(f));
if (!sitemapFiles.length) err('没有生成任何 sitemap 文件');

const locs = [];
for (const f of sitemapFiles) {
  const xml = await fs.readFile(path.join(DIST, f), 'utf8');
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const loc = m[1].trim();
    if (loc.endsWith('.xml')) continue; // sitemap-index 里指向分片自身
    locs.push(loc);
  }
}

const seen = new Set();
for (const loc of locs) {
  if (!loc.startsWith(SITE)) err(`sitemap 混入了站外地址：${loc}`);
  if (seen.has(loc)) err(`sitemap 重复收录：${loc}`);
  seen.add(loc);

  // 卡片快简版是详细报告的附属视图，必须 noindex + 不进 sitemap
  if (/\/cards\/?$/.test(loc)) err(`sitemap 不该收录卡片页：${loc}`);
  if (loc.includes('404')) err(`sitemap 不该收录 404：${loc}`);
}
if (locs.length === 0) err('sitemap 一条 URL 都没有');

// 3) sitemap 里每一条 URL 都要有对应的静态文件
const urlToFile = (loc) => {
  const rel = decodeURIComponent(loc.slice(SITE.length)).replace(/\/+$/, '');
  return rel === '' ? 'index.html' : path.join(rel, 'index.html');
};

for (const loc of locs) {
  if (!(await exists(urlToFile(loc)))) err(`sitemap 收录了不存在的页面：${loc}`);
}

// 4) 每天的目录：报告页与卡片页各查各的
let dailyDirs = [];
try {
  dailyDirs = (await fs.readdir(path.join(DIST, 'daily'), { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
} catch {
  err(`缺少产物目录：${DIST}/daily`);
}

let noindexCards = 0;
for (const d of dailyDirs) {
  const report = path.join('daily', d, 'index.html');
  const cards = path.join('daily', d, 'cards', 'index.html');

  const hasReport = await exists(report);
  const hasCards = await exists(cards);
  if (!hasReport && !hasCards) {
    err(`/daily/${d} 既没有报告页也没有卡片页`);
    continue;
  }

  if (hasReport) {
    const html = await fs.readFile(path.join(DIST, report), 'utf8');
    if (/<title>\s*<\/title>/.test(html)) err(`/daily/${d} 报告页 title 为空`);
  }

  if (hasCards) {
    const html = await fs.readFile(path.join(DIST, cards), 'utf8');
    if (!/<meta name="robots" content="noindex/.test(html)) {
      err(`/daily/${d}/cards 缺少 noindex`);
    } else {
      noindexCards += 1;
    }
  }

  if (!hasReport) info(`/daily/${d} 暂无详细报告，报告页已回落卡片视图`);
}

// 5) IndexNow 的 key 文件必须原样出现在产物根目录，否则主动推送一律 403
const publicFiles = await fs.readdir('public').catch(() => []);
const keys = publicFiles.filter((f) => /^[a-f0-9]{8,128}\.txt$/i.test(f));
if (keys.length) {
  const missing = [];
  for (const k of keys) {
    if (!(await exists(k))) missing.push(k);
  }
  for (const k of missing) err(`IndexNow key 文件没有输出到产物：${k}`);
  if (!missing.length) info(`IndexNow key ${keys.length} 个已就位`);
}

// 6) robots.txt 指向 sitemap 的地址要和 site 一致
const robots = await fs.readFile(path.join(DIST, 'robots.txt'), 'utf8').catch(() => '');
if (robots && !robots.includes(`${SITE}/sitemap-index.xml`)) {
  err(`robots.txt 的 Sitemap 地址不是 ${SITE}/sitemap-index.xml`);
}

// 输出
console.log('');
console.log(`产物检查  ${'─'.repeat(52)}`);
console.log(`  产物目录   ${DIST}`);
console.log(`  站点地址   ${SITE}`);
console.log(`  已收录页面 ${locs.length}`);
console.log(`  日报目录   ${dailyDirs.length}（卡片页 ${noindexCards} 个已标 noindex）`);
for (const m of infos) console.log(`  · ${m}`);
console.log('');

const summary = [
  '### 产物检查',
  '',
  `- 站点：${SITE}`,
  `- sitemap 收录：**${locs.length}** 条`,
  `- 日报目录：**${dailyDirs.length}** 个（卡片页 ${noindexCards} 个已标 noindex）`,
  `- 结果：${errors.length ? `❌ ${errors.length} 个错误` : '✅ 通过'}`,
  '',
].join('\n');

if (process.env.GITHUB_STEP_SUMMARY) {
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n').catch(() => {});
}

if (errors.length) {
  console.error(`✗ 产物检查失败，${errors.length} 个错误：`);
  for (const m of errors) console.error(`   - ${m}`);
  process.exit(1);
}
console.log('✓ 产物检查通过');
