#!/usr/bin/env node
/**
 * IndexNow 提交：把站点 URL 主动推给 Bing / Yandex / Naver / Seznam
 *
 * 为什么需要它：Google 与 Bing 都已废弃 sitemap ping（2023 年起），
 * 等爬虫自己发现新日报要几天到几周；IndexNow 是推送通道，几分钟内就会来抓。
 * 它不需要注册账号，只用站点根目录的 key 文件证明归属。
 *
 * 用法：
 *   npm run indexnow -- --dry-run        # 只看要提交哪些 URL
 *   npm run indexnow                     # 提交（会先确认 key 文件已上线）
 *   npm run indexnow -- --dist dist      # 从本地构建产物读 URL，不依赖线上
 *
 * 注意：必须在 Vercel 部署完成后再跑，否则提交的是还没上线的 URL。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d;
};

const DRY = flag('dry-run');
const DIST = opt('dist');
const ENDPOINT = opt('endpoint', 'https://api.indexnow.org/indexnow');
const BATCH = 10000; // IndexNow 单次上限

const fail = (m) => {
  console.error(`\n✕ ${m}\n`);
  process.exit(1);
};

/* ---------- 找 key：public/<key>.txt，文件内容必须等于文件名 ---------- */

async function findKey() {
  const dir = 'public';
  if (!existsSync(dir)) fail('找不到 public/ 目录，请在仓库根目录执行');
  const names = await fs.readdir(dir);
  const candidates = names.filter((n) => /^[a-f0-9]{8,128}\.txt$/i.test(n));
  if (!candidates.length) {
    fail(
      'public/ 里没有 IndexNow key 文件。\n' +
        '  生成方法：node -e "console.log(require(\'crypto\').randomBytes(16).toString(\'hex\'))"\n' +
        '  然后把该值同时作为文件名（<key>.txt）和文件内容写进 public/。'
    );
  }

  for (const n of candidates) {
    const key = n.replace(/\.txt$/, '');
    const body = (await fs.readFile(path.join(dir, n), 'utf8')).trim();
    if (body === key) return { key, file: n };
  }
  fail(`public/ 里的 key 文件名与内容不一致：${candidates.join('、')}`);
}

/* ---------- 取 URL 列表 ---------- */

const locs = (xml) =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => !u.endsWith('.xml'));

async function collectFromWeb(indexUrl) {
  const res = await fetch(indexUrl, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) fail(`拉取 ${indexUrl} 失败：HTTP ${res.status}`);
  const xml = await res.text();

  // index 里列出的是分片，逐个拉
  const shards = [...xml.matchAll(/<loc>([^<]+\.xml)<\/loc>/g)].map((m) => m[1].trim());
  if (!shards.length) return locs(xml);

  const out = [];
  for (const s of shards) {
    const r = await fetch(s, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) fail(`拉取分片 ${s} 失败：HTTP ${r.status}`);
    out.push(...locs(await r.text()));
  }
  return out;
}

async function collectFromDist(dir) {
  if (!existsSync(dir)) fail(`--dist 指定的目录不存在：${dir}`);
  const files = (await fs.readdir(dir)).filter((f) => /^sitemap.*\.xml$/.test(f));
  if (!files.length) fail(`${dir} 里没有 sitemap 文件`);
  const out = [];
  for (const f of files) out.push(...locs(await fs.readFile(path.join(dir, f), 'utf8')));
  return out;
}

/* ---------- 主流程 ---------- */

const { key, file } = await findKey();
const base = (await fs.readFile('astro.config.mjs', 'utf8')).match(/site:\s*['"]([^'"]+)['"]/)?.[1];
if (!base) fail('astro.config.mjs 里找不到 site 配置');
const SITE = base.replace(/\/+$/, '');
const HOST = new URL(SITE).host;

const urls = [
  ...new Set(DIST ? await collectFromDist(DIST) : await collectFromWeb(`${SITE}/sitemap-index.xml`)),
];

if (!urls.length) fail('没有收集到任何 URL');
const foreign = urls.filter((u) => !u.startsWith(SITE));
if (foreign.length) fail(`URL 不属于本站：${foreign.slice(0, 3).join('、')}`);

const keyLocation = `${SITE}/${file}`;

console.log(`\nIndexNow  ${'─'.repeat(46)}`);
console.log(`  站点      ${SITE}`);
console.log(`  key       ${key}`);
console.log(`  key 地址  ${keyLocation}`);
console.log(`  来源      ${DIST ? `本地 ${DIST}` : '线上 sitemap'}`);
console.log(`  URL 数    ${urls.length}`);
for (const u of urls.slice(0, 5)) console.log(`            ${u.replace(SITE, '')}`);
if (urls.length > 5) console.log(`            … 其余 ${urls.length - 5} 条`);

if (DRY) {
  console.log('\ndry-run 结束，未提交。\n');
  process.exit(0);
}

// 提交前确认 key 文件真的能访问，否则引擎一律 403
const probe = await fetch(keyLocation, { signal: AbortSignal.timeout(15000) }).catch(() => null);
if (!probe?.ok) {
  fail(
    `key 文件访问不到：${keyLocation}（HTTP ${probe?.status ?? '连接失败'}）\n` +
      '  先 push 并等 Vercel 部署完成再提交。'
  );
}
const probeBody = (await probe.text()).trim();
if (probeBody !== key) fail(`key 文件内容不匹配，返回的是：${probeBody.slice(0, 60)}`);

let ok = 0;
for (let i = 0; i < urls.length; i += BATCH) {
  const chunk = urls.slice(i, i + BATCH);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key, keyLocation, urlList: chunk }),
    signal: AbortSignal.timeout(30000),
  }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));

  // 200 = 已接受；202 = 已接受但 key 待校验，通常也代表成功
  if (res.status === 200 || res.status === 202) {
    ok += chunk.length;
    console.log(`\n✓ 已提交 ${chunk.length} 条（HTTP ${res.status}）`);
  } else {
    const body = await res.text();
    const hint = {
      400: '请求格式错误',
      403: 'key 校验失败，检查 key 文件是否与内容一致',
      422: 'URL 与 host 不匹配，或全部 URL 无效',
      429: '提交过于频繁，稍后重试',
    }[res.status];
    console.error(`\n✕ 提交失败 HTTP ${res.status}${hint ? `：${hint}` : ''}\n  ${body.slice(0, 300)}`);
  }
}

console.log(`\n结果：${ok}/${urls.length} 条已推送。\n`);
if (ok === 0) process.exit(1);
