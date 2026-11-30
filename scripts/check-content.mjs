/**
 * 内容 CI：Zod 管结构，这里管语义。
 * 任一条 error 都会让 npm run build 失败，线上保持上一版。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

const ROOT = 'src/content';
const REQUIRED_SECTIONS = ['盘面综述', '板块与资金', '个股与情绪', '明日策略', '风险提示'];
const FORBIDDEN = [
  '建议买入',
  '建议卖出',
  '强烈推荐',
  '必涨',
  '稳赚',
  '目标价',
  '抄底必',
  '闭眼买',
  '保底收益',
  '翻倍',
];

const errors = [];
const warns = [];
const infos = [];

const err = (msg) => errors.push(msg);
const warn = (msg) => warns.push(msg);
const info = (msg) => infos.push(msg);

async function walk(dir) {
  let out = [];
  try {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out = out.concat(await walk(p));
      else out.push(p);
    }
  } catch {
    /* 目录不存在 */
  }
  return out;
}

async function readFrontmatter(file) {
  const text = await fs.readFile(file, 'utf8');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { data: null, body: text };
  return { data: parseYaml(m[1]), body: m[2] };
}

const cjkCount = (s) => (s.match(/[\u4e00-\u9fa5]/g) ?? []).length;

/* ---------- 1. 日报：cards + report 配对 ---------- */
const dailyDirs = (await fs.readdir(path.join(ROOT, 'daily'), { withFileTypes: true }).catch(() => []))
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

for (const date of dailyDirs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    err(`[daily] 目录名不是日期：${date}`);
    continue;
  }
  const hasCards = await fs.access(path.join(ROOT, 'daily', date, 'cards.json')).then(() => true, () => false);
  const reportPath = path.join(ROOT, 'daily', date, 'report.md');
  const hasReport = await fs.access(reportPath).then(() => true, () => false);

  if (!hasCards && !hasReport) {
    err(`[daily/${date}] 目录里既没有 cards.json 也没有 report.md`);
    continue;
  }

  if (hasCards) {
    const json = JSON.parse(await fs.readFile(path.join(ROOT, 'daily', date, 'cards.json'), 'utf8'));
    if (json.date !== date) err(`[daily/${date}/cards.json] date 字段是 ${json.date}，与目录名不一致`);
    if (json.status === 'published' && hasReport) {
      const r = await readFrontmatter(reportPath);
      if (r.data && r.data.summary === json.summary) {
        info(`[daily/${date}] 卡片与报告的 summary 逐字相同，快简版没做压缩`);
      }
    }
  }

  if (hasReport) {
    const { data, body } = await readFrontmatter(reportPath);
    if (!data) {
      err(`[daily/${date}/report.md] 缺少 frontmatter`);
      continue;
    }
    if (data.date !== date) err(`[daily/${date}/report.md] date 字段是 ${data.date}，与目录名不一致`);

    const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
    const missing = REQUIRED_SECTIONS.filter((s) => !headings.some((h) => h.includes(s)));
    if (missing.length) {
      err(`[daily/${date}/report.md] 缺少固定章节：${missing.join('、')}`);
    }
    const order = REQUIRED_SECTIONS.map((s) => headings.findIndex((h) => h.includes(s)));
    const ordered = order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]));
    if (!ordered) warn(`[daily/${date}/report.md] 章节顺序与模板不一致`);

    const words = cjkCount(body);
    if (words < 800) warn(`[daily/${date}/report.md] 正文仅 ${words} 字，「详细报告」偏短`);

    if (!hasCards) warn(`[daily/${date}] 有报告无卡片，快简版是分享主力，建议补发`);
  }
}

/* ---------- 2. 周末 / 月报 ---------- */
for (const file of await walk(path.join(ROOT, 'briefing'))) {
  if (!file.endsWith('.md')) continue;
  const { data } = await readFrontmatter(file);
  if (!data) {
    err(`[${file}] 缺少 frontmatter`);
    continue;
  }
  const slug = path.basename(file, '.md');
  if (data.date !== slug) err(`[${file}] date(${data.date}) 与文件名(${slug})不一致`);
  const d = new Date(`${data.date}T12:00:00+08:00`);
  if (d.getDay() !== 0 && data.kind === 'weekend') {
    warn(`[${file}] kind=weekend 但 ${data.date} 不是周日`);
  }
  const cover = data.coverage ?? {};
  if (cover.from && cover.to && cover.from > cover.to) err(`[${file}] coverage 起止反了`);
}

for (const file of await walk(path.join(ROOT, 'monthly'))) {
  if (!file.endsWith('.md')) continue;
  const { data } = await readFrontmatter(file);
  if (!data) {
    err(`[${file}] 缺少 frontmatter`);
    continue;
  }
  const slug = path.basename(file, '.md');
  if (data.month !== slug) err(`[${file}] month(${data.month}) 与文件名(${slug})不一致`);
}

/* ---------- 3. 合规词 ---------- */
for (const file of await walk(ROOT)) {
  if (!/\.(md|json)$/.test(file)) continue;
  const text = await fs.readFile(file, 'utf8');
  for (const w of FORBIDDEN) {
    if (text.includes(w)) err(`[${file}] 命中合规违禁词：「${w}」`);
  }
}

/* ---------- 输出 ---------- */
const line = '─'.repeat(52);
console.log(`\n内容检查  ${line}`);
for (const i of infos) console.log(`  ·  ${i}`);
for (const w of warns) console.log(`  !  ${w}`);
for (const e of errors) console.log(`  ✕  ${e}`);
console.log(
  `\n结果：${errors.length} error · ${warns.length} warn · ${infos.length} info\n`
);

if (errors.length) {
  console.error('内容检查未通过，构建中止。\n');
  process.exit(1);
}
