/**
 * 内容 CI：Zod 管结构，这里管语义。
 * 任一条 error 都会让 npm run build 失败，线上保持上一版。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

const ROOT = 'src/content';

/**
 * 日报正文结构：11 个模块（对应「职业交易员复盘」模板）
 * 顺序即模板顺序，校验时按此顺序比对「出现过的章节」是否单调递增。
 */
const FULL_SECTIONS = [
  '市场整体概览',
  '热度板块',
  '资金流向',
  '市场情绪与技术',
  '个股亮点与风险',
  '宏观与政策',
  '市场情绪周期判断',
  '机构与游资',
  '龙头股票挖掘',
  '次日开盘',
  '核心结论与操作建议',
];

/** 条件章节：有对应数据才写，缺失不算错（宏观数据、龙虎榜不是每天都有价值） */
const OPTIONAL_SECTIONS = new Set(['宏观与政策', '机构与游资']);

/** 精简版（历史内容）：五章模板 */
const BRIEF_SECTIONS = ['盘面综述', '板块与资金', '个股与情绪', '明日策略', '风险提示'];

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

/**
 * 卡片结构校验。
 * Zod 只在 astro build 时才报错，而 astro sync 根本不校验 schema，
 * 所以把 AI 最容易写错的几条规则提前到这里，发布时就能拦住。
 */
const CARD_TYPES_ONCE = ['dashboard', 'market', 'flow', 'spotlight', 'thesis', 'watchlist'];

function verifyCards(json) {
  const p = [];
  const cards = Array.isArray(json?.cards) ? json.cards : [];
  if (cards.length !== 8) {
    p.push(`cards 必须是 8 张，当前 ${cards.length} 张`);
    return p;
  }
  const slots = cards.map((c) => c.slot).sort((a, b) => a - b).join(',');
  if (slots !== '1,2,3,4,5,6,7,8') p.push(`slot 必须是 1~8 各一次，当前 ${slots}`);

  const types = cards.map((c) => c.type);
  for (const t of CARD_TYPES_ONCE) {
    const n = types.filter((x) => x === t).length;
    if (n !== 1) p.push(`类型 ${t} 必须恰好 1 张，当前 ${n} 张`);
  }
  const sectorCount = types.filter((t) => t === 'sectors').length;
  if (sectorCount !== 2) p.push(`sectors 必须恰好 2 张（领涨/领跌），当前 ${sectorCount} 张`);

  for (const c of cards) {
    const at = `slot ${c.slot}（${c.type}）`;
    if (!/^[a-z][a-z0-9-]*$/.test(String(c.id ?? ''))) p.push(`${at} id 只能是小写字母/数字/连字符`);
    if ([...(c.title ?? '')].length > 20) p.push(`${at} title 超过 20 字`);
    if (Array.isArray(c.tags) && c.tags.length > 4) p.push(`${at} tags 最多 4 个`);

    if (c.type === 'dashboard') {
      if (!Array.isArray(c.indices) || c.indices.length < 2 || c.indices.length > 6) {
        p.push(`${at} indices 需要 2~6 个指数`);
      }
    }
    if (c.type === 'market') {
      if (!(c.turnover?.value > 0)) p.push(`${at} turnover.value 必须为正数（单位：亿元）`);
      for (const k of ['advancers', 'decliners', 'limitUp', 'limitDown']) {
        if (!Number.isInteger(c[k]) || c[k] < 0) p.push(`${at} ${k} 必须是非负整数`);
      }
    }
    if (c.type === 'sectors') {
      if (!['up', 'down'].includes(c.direction)) p.push(`${at} direction 只能是 up / down`);
      if (!Array.isArray(c.items) || c.items.length !== 5) {
        p.push(`${at} items 必须正好 5 行`);
      } else {
        const bad = c.items.filter((i) => (c.direction === 'up' ? i.changePct <= 0 : i.changePct >= 0));
        if (bad.length) {
          p.push(`${at} 涨跌幅与 direction=${c.direction} 矛盾：${bad.map((b) => b.name).join('、')}`);
        }
      }
    }
    if (c.type === 'flow') {
      (c.inflow ?? []).forEach((i, n) => {
        if (!(i.amount > 0)) p.push(`${at} inflow[${n}] 金额必须为正`);
      });
      (c.outflow ?? []).forEach((i, n) => {
        if (!(i.amount < 0)) p.push(`${at} outflow[${n}] 金额必须为负（用符号表达流出，别靠标签）`);
      });
    }
    if (c.type === 'spotlight') {
      if (!Array.isArray(c.items) || c.items.length < 1 || c.items.length > 4) p.push(`${at} items 需要 1~4 条`);
    }
    if (c.type === 'watchlist') {
      if (!Array.isArray(c.items) || c.items.length < 1 || c.items.length > 8) p.push(`${at} items 需要 1~8 条`);
    }
  }
  return p;
}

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
    for (const msg of verifyCards(json)) err(`[daily/${date}/cards.json] ${msg}`);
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

    const structure = data.structure === 'brief' ? 'brief' : 'full';
    const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());

    if (structure === 'brief') {
      const missing = BRIEF_SECTIONS.filter((s) => !headings.some((h) => h.includes(s)));
      if (missing.length) err(`[daily/${date}/report.md] 精简版缺少章节：${missing.join('、')}`);
      const order = BRIEF_SECTIONS.map((s) => headings.findIndex((h) => h.includes(s)));
      if (!order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]))) {
        warn(`[daily/${date}/report.md] 章节顺序与模板不一致`);
      }
      const words = cjkCount(body);
      if (words < 800) warn(`[daily/${date}/report.md] 正文仅 ${words} 字，精简版也偏短`);
    } else {
      /* ---------- 完整版：11 模块 ---------- */
      const required = FULL_SECTIONS.filter((s) => !OPTIONAL_SECTIONS.has(s));
      const missing = required.filter((s) => !headings.some((h) => h.includes(s)));
      if (missing.length) {
        err(`[daily/${date}/report.md] 缺少必需章节：${missing.join('、')}`);
      }

      // 顺序：按模板顺序取实际位置，必须单调递增
      const positions = FULL_SECTIONS.map((s) => ({
        name: s,
        at: headings.findIndex((h) => h.includes(s)),
      })).filter((x) => x.at >= 0);
      for (let i = 1; i < positions.length; i += 1) {
        if (positions[i].at < positions[i - 1].at) {
          err(
            `[daily/${date}/report.md] 章节顺序错乱：「${positions[i].name}」应排在「${positions[i - 1].name}」之后`
          );
          break;
        }
      }

      // 一级标题必须带中文序号，TOC 与正文才有编号感（附录不计入）
      const appendix = /^(数据来源|免责声明|口径冲突)/;
      const mainHeadings = headings.filter((h) => !appendix.test(h));
      const numbered = mainHeadings.filter((h) => /^[一二三四五六七八九十]+、/.test(h)).length;
      if (numbered > 0 && numbered !== mainHeadings.length) {
        warn(`[daily/${date}/report.md] 章节编号不统一（${numbered}/${mainHeadings.length} 带序号）`);
      }

      const words = cjkCount(body);
      if (words < 4000) {
        warn(`[daily/${date}/report.md] 正文 ${words} 字，完整版建议 4000 字以上`);
      }

      const tables = (body.match(/^\|.+\|\s*$/gm) ?? []).length;
      if (tables < 40) info(`[daily/${date}/report.md] 表格行数 ${tables}，完整版数据密度偏低`);

      const subs = (body.match(/^###\s+/gm) ?? []).length;
      if (subs < required.length) {
        warn(`[daily/${date}/report.md] 小节数 ${subs} 少于章节数，结构可能没展开`);
      }

      // 结构化字段：缺失只提醒，不阻断
      if (!data.cycle?.stage) warn(`[daily/${date}/report.md] 未填写 cycle.stage（情绪周期定位）`);
      if (!data.stance?.position) warn(`[daily/${date}/report.md] 未填写 stance.position（仓位结论）`);

      if (Array.isArray(data.scenarios) && data.scenarios.length) {
        const sum = data.scenarios.reduce((a, s) => a + (s.probability ?? 0), 0);
        if (sum !== 100) {
          err(`[daily/${date}/report.md] scenarios 概率合计 ${sum}，必须等于 100`);
        }
      }
    }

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
