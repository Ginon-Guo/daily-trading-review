#!/usr/bin/env node
/**
 * publish — 把 a-share-daily 技能的产物搬进站点内容目录
 *
 * 输入（默认从当前工作目录找）：
 *   daily_reports/<YYYYMMDD>A股复盘报告.md   末尾需含 ```site-meta 元数据块
 *   daily_cards/<YYYYMMDD>_cards.json        8 张卡的结构化数据
 *
 * 输出：
 *   src/content/daily/<YYYY-MM-DD>/report.md
 *   src/content/daily/<YYYY-MM-DD>/cards.json
 *
 * 用法：
 *   node scripts/publish.mjs --date 20261130 --src "E:/workbuddy-space/每日复盘"
 *   node scripts/publish.mjs --date 2026-11-30 --src ../每日复盘 --dry-run
 *   node scripts/publish.mjs --date 20261130 --src ../每日复盘 --force --commit
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CYCLE_STAGES = ['冰点', '修复', '发酵', '高潮', '分歧', '退潮', '混沌'];
const STANCE_LEVELS = ['aggressive', 'neutral', 'defensive'];

/* ---------------- 参数 ---------------- */

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const rawDate = opt('date');
if (!rawDate) {
  console.error('缺少 --date，例：node scripts/publish.mjs --date 20261130');
  process.exit(1);
}
const date = /^\d{8}$/.test(rawDate)
  ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
  : rawDate;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
  console.error(`日期格式不对：${rawDate}，需要 20261130 或 2026-11-30`);
  process.exit(1);
}
const compact = date.replace(/-/g, '');
const srcRoot = path.resolve(opt('src', process.cwd()));
// 技能工作区与站点仓库通常不是同一个目录，所以输出默认落在本仓库的内容目录
const REPO_CONTENT = path.join(REPO, 'src/content/daily');
const outRoot = path.resolve(opt('out', REPO_CONTENT));
const status = opt('status', flag('draft') ? 'draft' : 'published');
const publishedAt = opt('published-at', `${date}T20:30:00+08:00`);
const dryRun = flag('dry-run');
const force = flag('force');
const commit = flag('commit');
const skipVerify = flag('no-verify');
const isRealTarget = outRoot === REPO_CONTENT;

const fail = (msg) => {
  console.error(`\n✕ ${msg}\n`);
  process.exit(1);
};
const charLen = (s) => [...String(s)].length;

/* ---------------- 定位源文件 ---------------- */

async function findReport() {
  const explicit = opt('report');
  if (explicit) {
    const p = path.resolve(srcRoot, explicit);
    if (!existsSync(p)) fail(`--report 指定的文件不存在：${p}`);
    return p;
  }
  const dir = path.join(srcRoot, 'daily_reports');
  if (!existsSync(dir)) fail(`找不到目录 ${dir}\n  请在技能工作区根目录执行，或用 --src 指定。`);

  const names = await fs.readdir(dir);
  const hits = names
    .filter((n) => n.endsWith('.md') && n.includes(compact) && n.includes('复盘报告'))
    .sort();
  if (!hits.length) {
    const any = names.filter((n) => n.endsWith('.md')).slice(-5);
    fail(
      `daily_reports/ 里找不到 ${compact} 的复盘报告。\n` +
        `  期望文件名形如 ${compact}A股复盘报告.md\n` +
        (any.length ? `  该目录现有：${any.join('、')}` : '')
    );
  }
  if (hits.length > 1) console.warn(`!  匹配到 ${hits.length} 个报告，取第一个：${hits[0]}`);
  return path.join(dir, hits[0]);
}

async function findCards() {
  const explicit = opt('cards');
  if (explicit) {
    const p = path.resolve(srcRoot, explicit);
    if (!existsSync(p)) fail(`--cards 指定的文件不存在：${p}`);
    return p;
  }
  const dir = path.join(srcRoot, 'daily_cards');
  if (!existsSync(dir)) return null;
  const names = await fs.readdir(dir);
  const hits = names.filter((n) => n.endsWith('.json') && n.includes(compact)).sort();
  return hits.length ? path.join(dir, hits[0]) : null;
}

/* ---------------- 解析 site-meta ---------------- */

function extractMeta(text) {
  const blocks = [...text.matchAll(/```site-meta[^\n]*\r?\n([\s\S]*?)```/g)];
  if (blocks.length === 0) {
    fail(
      '报告里没有 site-meta 元数据块。\n' +
        '  技能产出的报告末尾应有一个 ```site-meta 代码块（纯 JSON）。\n' +
        '  规范见 skill: references/report_analyze.md「站点元数据块」。'
    );
  }
  if (blocks.length > 1) fail(`报告里有 ${blocks.length} 个 site-meta 块，只能有一个。`);

  const raw = blocks[0][1].trim();
  let meta;
  try {
    meta = JSON.parse(raw);
  } catch (e) {
    const pos = /position (\d+)/.exec(e.message)?.[1];
    const around = pos ? raw.slice(Math.max(0, pos - 60), Number(pos) + 60).replace(/\n/g, ' ⏎ ') : '';
    fail(`site-meta 不是合法 JSON：${e.message}${around ? `\n  出错位置附近：…${around}…` : ''}`);
  }
  return { meta, body: text.replace(blocks[0][0], ''), block: blocks[0][0] };
}

/* ---------------- 字段校验 ---------------- */

function validate(meta) {
  const p = [];
  const need = (cond, msg) => cond || p.push(msg);
  const max = (v, n, label) => need(charLen(v) <= n, `${label} 超长（${charLen(v)}/${n}）：${String(v).slice(0, 24)}…`);

  need(meta.date === date, `date 是 ${meta.date}，与 --date ${date} 不一致`);
  need(typeof meta.title === 'string' && meta.title.trim(), '缺 title');
  need(typeof meta.summary === 'string' && meta.summary.trim(), '缺 summary');
  if (meta.title) max(meta.title, 60, 'title');
  if (meta.summary) max(meta.summary, 120, 'summary');
  if (meta.deck) max(meta.deck, 200, 'deck');
  if (meta.session) max(meta.session, 80, 'session');
  if (meta.perspective) max(meta.perspective, 40, 'perspective');
  if (meta.dataNote) max(meta.dataNote, 240, 'dataNote');

  if (meta.tags) {
    need(Array.isArray(meta.tags), 'tags 必须是数组');
    need(meta.tags.length <= 6, `tags 最多 6 个，当前 ${meta.tags.length}`);
    for (const t of meta.tags) need(charLen(t) <= 10, `tag 超长（≤10）：${t}`);
  }

  if (!Array.isArray(meta.keyPoints)) p.push('keyPoints 必须是数组（3~5 条）');
  else {
    need(meta.keyPoints.length >= 3 && meta.keyPoints.length <= 5, `keyPoints 需要 3~5 条，当前 ${meta.keyPoints.length}`);
    meta.keyPoints.forEach((k, i) => max(k, 70, `keyPoints[${i}]`));
  }

  if (meta.cycle) {
    need(CYCLE_STAGES.includes(meta.cycle.stage), `cycle.stage 只能是 ${CYCLE_STAGES.join('/')}，当前「${meta.cycle.stage}」`);
    if (meta.cycle.day != null) need(Number.isInteger(meta.cycle.day) && meta.cycle.day >= 1 && meta.cycle.day <= 60, 'cycle.day 需为 1~60 的整数');
    if (meta.cycle.note) max(meta.cycle.note, 40, 'cycle.note');
  }

  if (meta.stance) {
    need(typeof meta.stance.position === 'string' && meta.stance.position, 'stance.position 必填（如 "6成"）');
    if (meta.stance.position) max(meta.stance.position, 10, 'stance.position');
    if (meta.stance.cash) max(meta.stance.cash, 10, 'stance.cash');
    if (meta.stance.level) need(STANCE_LEVELS.includes(meta.stance.level), `stance.level 只能是 ${STANCE_LEVELS.join('/')}`);
  }

  if (meta.scenarios) {
    need(Array.isArray(meta.scenarios), 'scenarios 必须是数组');
    need(meta.scenarios.length <= 4, `scenarios 最多 4 条，当前 ${meta.scenarios.length}`);
    const sum = meta.scenarios.reduce((a, s) => a + (Number(s.probability) || 0), 0);
    need(sum === 100, `scenarios 概率合计是 ${sum}，必须等于 100`);
    meta.scenarios.forEach((s, i) => {
      max(s.name ?? '', 24, `scenarios[${i}].name`);
      need(Number.isInteger(s.probability) && s.probability >= 0 && s.probability <= 100, `scenarios[${i}].probability 需为 0~100 整数`);
      if (s.trigger) max(s.trigger, 80, `scenarios[${i}].trigger`);
    });
  }

  return p;
}

/* ---------------- YAML 输出（不引第三方库） ---------------- */

const scalar = (v) => (typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(String(v)));

function toYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent);
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (!v.length) {
        out.push(`${pad}${k}: []`);
        continue;
      }
      out.push(`${pad}${k}:`);
      for (const item of v) {
        if (item !== null && typeof item === 'object') {
          const entries = Object.entries(item).filter(([, x]) => x !== undefined && x !== null);
          if (entries.some(([, x]) => x !== null && typeof x === 'object')) throw new Error(`YAML 序列化不支持三层嵌套：${k}`);
          const [first, ...rest] = entries;
          out.push(`${pad}  - ${first[0]}: ${scalar(first[1])}`);
          for (const [k2, v2] of rest) out.push(`${pad}    ${k2}: ${scalar(v2)}`);
        } else {
          out.push(`${pad}  - ${scalar(item)}`);
        }
      }
    } else if (typeof v === 'object') {
      out.push(`${pad}${k}:`);
      out.push(...toYaml(v, indent + 2).split('\n'));
    } else {
      out.push(`${pad}${k}: ${scalar(v)}`);
    }
  }
  return out.join('\n');
}

/* ---------------- 主流程 ---------------- */

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  return r.status ?? 1;
}

const started = Date.now();
console.log(`\n发布 ${date}\n${'─'.repeat(52)}`);
console.log(`源目录  ${srcRoot}`);
console.log(`目标    ${path.relative(REPO, path.join(outRoot, date))}`);
console.log(`状态    ${status}${dryRun ? '（dry-run，不写文件）' : ''}\n`);

const reportPath = await findReport();
const rawReport = await fs.readFile(reportPath, 'utf8');
const { meta, body: stripped } = extractMeta(rawReport);

console.log(`报告    ${path.basename(reportPath)}  ${charLen(rawReport)} 字`);

const problems = validate(meta);
if (problems.length) {
  console.error('site-meta 不合法：');
  for (const p of problems) console.error(`  ✕ ${p}`);
  console.error(`\n共 ${problems.length} 处问题，未写入任何文件。\n`);
  process.exit(1);
}

// 正文：去掉 site-meta 与前导标题，从第一个二级标题开始
const cut = stripped.search(/^##\s+/m);
if (cut < 0) fail('正文里没有二级标题（## ），报告结构不对。');
const body = stripped.slice(cut).replace(/\s+$/, '') + '\n';
const h2 = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
const cjk = (body.match(/[\u4e00-\u9fa5]/g) || []).length;

// 卡片
const cardsPath = await findCards();
if (!cardsPath) {
  fail(
    'daily_cards/ 里找不到 ' + compact + ' 的 cards.json。\n' +
      '  Phase 3b 需要先输出结构化 JSON 再渲染 HTML，规范见 skill: references/report2card.md。'
  );
}
const cards = JSON.parse(await fs.readFile(cardsPath, 'utf8'));
if (!Array.isArray(cards.cards) || cards.cards.length !== 8) {
  fail(`cards.json 的 cards 数组必须是 8 张，当前 ${Array.isArray(cards.cards) ? cards.cards.length : '不是数组'}`);
}
const slots = cards.cards.map((c) => c.slot).sort((a, b) => a - b).join(',');
if (slots !== '1,2,3,4,5,6,7,8') fail(`cards 的 slot 必须是 1~8 各一次，当前 ${slots}`);

cards.date = date;
cards.status = status;
cards.publishedAt = cards.publishedAt ?? publishedAt;
cards.sources = cards.sources?.length ? cards.sources : ['东方财富', '同花顺', '财联社'];
cards.title = cards.title ?? `${date} 复盘速览`;
cards.summary = cards.summary ?? meta.summary.slice(0, 60);

// frontmatter
const fm = toYaml({
  date,
  status,
  structure: 'full',
  title: meta.title,
  summary: meta.summary,
  deck: meta.deck,
  tags: meta.tags ?? [],
  session: meta.session,
  perspective: meta.perspective,
  dataNote: meta.dataNote,
  keyPoints: meta.keyPoints,
  cycle: meta.cycle,
  stance: meta.stance,
  scenarios: meta.scenarios,
  author: '市场纪事',
  publishedAt,
});

const reportOut = `---\n${fm}\n---\n\n${body}`;
const targetDir = path.join(outRoot, date);

if (existsSync(targetDir) && !force) {
  fail(
    `目标目录已存在：${targetDir}\n` +
      '  可能是手改过的内容，拒绝覆盖。确认要重写请加 --force。'
  );
}

console.log(`卡片    ${path.basename(cardsPath)}  8 张 · slot 1~8`);
console.log(`正文    ${h2.length} 章 / ${cjk} 汉字`);
console.log(`标签    ${meta.tags?.join(' · ') ?? '—'}`);
console.log(`周期    ${meta.cycle ? `${meta.cycle.stage}${meta.cycle.day ? ` · 第 ${meta.cycle.day} 日` : ''}` : '—'}`);
console.log(`仓位    ${meta.stance ? `${meta.stance.position}${meta.stance.cash ? ` · 现金 ${meta.stance.cash}` : ''}` : '—'}`);
if (meta.scenarios) {
  console.log(`情景    ${meta.scenarios.map((s) => `${s.name} ${s.probability}%`).join(' / ')}`);
}

if (dryRun) {
  console.log(`\n${'─'.repeat(52)}\ndry-run 结束，未写入。待写文件：`);
  console.log(`  ${path.join(targetDir, 'report.md')}`);
  console.log(`  ${path.join(targetDir, 'cards.json')}\n`);
  process.exit(0);
}

await fs.mkdir(targetDir, { recursive: true });
await fs.writeFile(path.join(targetDir, 'report.md'), reportOut, 'utf8');
await fs.writeFile(path.join(targetDir, 'cards.json'), JSON.stringify(cards, null, 2) + '\n', 'utf8');
console.log(`\n✓ 已写入 ${path.relative(REPO, targetDir)}`);

/* ---------- 校验 ---------- */

if (isRealTarget && !skipVerify) {
  console.log(`\n${'─'.repeat(52)}\n内容检查  node scripts/check-content.mjs`);
  const checkCode = run(process.execPath, ['scripts/check-content.mjs'], REPO);
  if (checkCode !== 0) {
    console.error('\n✕ 内容检查未通过，文件已写入但请修正后再提交。');
    process.exit(checkCode);
  }

  if (flag('build')) {
    console.log(`\n完整构建（含 Zod schema 校验）`);
    const buildCode = run('npm', ['run', 'build'], REPO);
    if (buildCode !== 0) {
      console.error('\n✕ 构建失败，多半是卡片字段类型或枚举不合 schema，看上方 Zod 报错。');
      process.exit(buildCode);
    }
  } else {
    console.log('  ~ 已跳过 astro build；加 --build 可跑完整构建（Zod schema 只有构建时才校验）');
  }
}

/* ---------- 提交 ---------- */

if (commit) {
  const rel = path.relative(REPO, targetDir);
  const msg = `content(daily): ${date} 复盘（${meta.title.slice(0, 20)}）`;
  if (run('git', ['add', rel], REPO) !== 0) fail('git add 失败');
  if (run('git', ['commit', '-m', msg], REPO) !== 0) {
    console.error('\n!  git commit 失败（可能没有改动），文件已保留。');
  }
}

console.log(
  `\n${'─'.repeat(52)}\n完成，用时 ${((Date.now() - started) / 1000).toFixed(1)}s\n` +
    (commit ? '' : `下一步：\n  git add ${path.relative(REPO, targetDir)} && git commit -m "content(daily): ${date}"\n  git -c http.proxy=http://127.0.0.1:7897 push origin main\n`)
);
