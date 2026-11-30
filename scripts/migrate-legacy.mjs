/**
 * 一次性迁移：旧 data/*.json（单文件 8 卡）→ src/content/daily/<date>/cards.json
 *
 * 旧结构的问题在这里集中消化：字符串数字、手填方向、手调条形宽度、
 * 手工维护的 prev/next、万亿/亿混用、涨跌家数合并写法。
 *
 * 用法：node scripts/migrate-legacy.mjs [--force] [--src=.legacy-tmp/data]
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const argv = process.argv.slice(2);
const FORCE = argv.includes('--force');
const SRC = (argv.find((a) => a.startsWith('--src=')) ?? '--src=.legacy-tmp/data').split('=')[1];
const OUT = 'src/content/daily';

/* ---------- 数值解析 ---------- */

/** "4,057.78" → 4057.78；"+0.83%" → 0.83 */
const num = (v) => {
  if (typeof v === 'number') return v;
  const s = String(v).replace(/<[^>]+>/g, '').replace(/,/g, '').replace(/[%＋+]/g, '').trim();
  const n = Number.parseFloat(s);
  if (Number.isNaN(n)) throw new Error(`无法解析数值：${v}`);
  return n;
};

/** 取第一个数字，忽略单位与文字："含ST 11只" → 11 */
const digits = (v) => {
  const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) throw new Error(`无法提取数字：${v}`);
  return Number.parseFloat(m[0]);
};

/** 成交额统一成「亿」："3.13万亿" → 31300；"27,577亿" → 27577 */
const turnoverE = (v) => {
  const s = String(v).replace(/,/g, '');
  if (s.includes('万亿')) return Math.round(num(s) * 10000);
  return Math.round(num(s));
};

/** "--说区间："+28.72~42.68亿" → 28.72，附注区间 */
const rangeLow = (v) => {
  const s = String(v).replace(/,/g, '').replace(/[＋+]/g, '');
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? Number.parseFloat(m[0]) : undefined;
};
const isRange = (v) => /[~～-]/.test(String(v).replace(/^[+-]/, ''));

/** "91 <span>/</span> 34" → [91, 34] */
const pair = (v) => {
  const parts = String(v)
    .replace(/<[^>]+>/g, ' ')
    .split('/')
    .map((x) => x.trim())
    .filter(Boolean);
  return parts.map((p) => digits(p));
};

/* ---------- 标签 / 色调 ---------- */

const tag = (t) => ({
  text: String(t.text).trim(),
  type: { red: 'up', green: 'down', amber: 'warn', normal: 'default' }[t.type] ?? 'default',
});
const tone = (c) => ({ red: 'up', green: 'down', gold: 'gold' })[c] ?? 'muted';

/* ---------- 单文件迁移 ---------- */

async function migrate(file) {
  const raw = JSON.parse(await fs.readFile(path.join(SRC, file), 'utf8'));
  const byId = Object.fromEntries(raw.cards.map((c) => [c.id, c]));
  const byType = (t) => raw.cards.filter((c) => c.type === t);

  const dash = byId.dashboard;
  const marketCard = byId['market-data'];
  const flowCard = byId['capital-flow'];
  const spotCard = byId.spotlight;
  const thesisCard = byId.thesis;
  const watchCard = byId.watchlist;
  const sectorsUp = byType('sectors').find((c) => c.direction === 'up');
  const sectorsDown = byType('sectors').find((c) => c.direction === 'down');

  if (!dash || !marketCard || !flowCard || !spotCard || !thesisCard || !watchCard || !sectorsUp || !sectorsDown) {
    throw new Error(`${file}：卡片类型不完整，无法迁移`);
  }

  /* --- 市场数据：旧版标签不统一，按关键词兜底 --- */
  const stats = marketCard.data.stats ?? [];
  const findStat = (re) => stats.find((s) => re.test(s.label));

  const turnoverStat = findStat(/成交额/);
  const advStat = findStat(/^上涨家数/);
  const decStat = findStat(/^下跌家数/);
  const bothStat = findStat(/涨跌家数/);
  const limitStat = findStat(/涨停/);
  const nbStat = findStat(/北向/);

  if (!turnoverStat) throw new Error(`${file}：缺「成交额」`);
  if (!limitStat) throw new Error(`${file}：缺「涨停 / 跌停」`);

  let advancers;
  let decliners;
  if (advStat && decStat) {
    advancers = num(advStat.value);
    decliners = num(decStat.value);
  } else if (bothStat) {
    [advancers, decliners] = pair(bothStat.value);
  } else {
    throw new Error(`${file}：找不到涨跌家数字段`);
  }

  const [limitUp, limitDown] = pair(limitStat.value);
  const stInLimit = /ST/.test(limitStat.sub ?? '') ? digits(limitStat.sub) : undefined;

  let northbound;
  if (nbStat) {
    const rangeNote = isRange(nbStat.value) ? `区间 ${String(nbStat.value).replace(/[＋+]/g, '')}` : nbStat.sub;
    northbound = {
      value: rangeLow(nbStat.value),
      note: rangeNote ? String(rangeNote).slice(0, 20) : undefined,
    };
  }

  const tChangeRaw = turnoverStat.sub ?? '';
  const turnoverChange = /缩量/.test(tChangeRaw)
    ? -Math.abs(digits(tChangeRaw))
    : /放量|较前日/.test(tChangeRaw)
      ? Math.abs(digits(tChangeRaw))
      : undefined;

  /* --- 组装 --- */
  const out = {
    date: raw.date,
    status: 'published',
    title: raw.title,
    summary: String(raw.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    tags: (raw.tags ?? []).map((t) => String(t).slice(0, 10)).slice(0, 6),
    cards: [
      {
        slot: 1,
        id: 'dashboard',
        type: 'dashboard',
        title: dash.title,
        subtitle: dash.subtitle,
        tags: (dash.tags ?? []).map(tag),
        indices: dash.data.indices.map((i) => ({
          name: i.name,
          value: num(i.value),
          changePct: num(i.change),
        })),
        summary: dash.data.summary,
      },
      {
        slot: 2,
        id: 'market',
        type: 'market',
        title: marketCard.title,
        subtitle: marketCard.subtitle,
        tags: (marketCard.tags ?? []).map(tag),
        turnover: { value: turnoverE(turnoverStat.value), change: turnoverChange },
        advancers,
        decliners,
        limitUp,
        limitDown,
        limitUpSt: stInLimit,
        northbound,
        extras: (marketCard.data.sentiment?.meta ?? []).map((m) => ({
          label: m.label,
          value: String(m.value),
          tone: tone(m.color),
        })),
      },
      {
        slot: 3,
        id: 'sectors-up',
        type: 'sectors',
        title: sectorsUp.title,
        direction: 'up',
        tags: (sectorsUp.tags ?? []).map(tag),
        items: sectorsUp.data.sectors.map((s) => ({
          name: s.name,
          changePct: num(s.change),
          note: s.desc,
        })),
      },
      {
        slot: 4,
        id: 'sectors-down',
        type: 'sectors',
        title: sectorsDown.title,
        direction: 'down',
        tags: (sectorsDown.tags ?? []).map(tag),
        items: sectorsDown.data.sectors.map((s) => ({
          name: s.name,
          changePct: num(s.change),
          note: s.desc,
        })),
      },
      {
        slot: 5,
        id: 'flow',
        type: 'flow',
        title: flowCard.title,
        subtitle: flowCard.subtitle,
        tags: (flowCard.tags ?? []).map(tag),
        inflow: flowCard.data.inflow.items.map((i) => ({
          name: i.name,
          amount: Math.abs(num(i.value)),
        })),
        outflow: flowCard.data.outflow.items.map((i) => ({
          name: i.name,
          amount: -Math.abs(num(i.value)),
        })),
        northbound: flowCard.data.northbound
          ? {
              rows: flowCard.data.northbound.rows.map((r) => ({
                label: r.label,
                value: String(r.value),
                tone: tone(r.color),
              })),
            }
          : undefined,
        warning: flowCard.data.warning,
      },
      {
        slot: 6,
        id: 'spotlight',
        type: 'spotlight',
        title: spotCard.title,
        subtitle: spotCard.subtitle,
        tags: (spotCard.tags ?? []).map(tag),
        items: spotCard.data.items.map((i) => ({
          kind: { leader: 'leader', flash: 'flash', danger: 'risk' }[i.type] ?? 'risk',
          label: i.label,
          title: i.main,
          note: i.sub,
        })),
      },
      {
        slot: 7,
        id: 'thesis',
        type: 'thesis',
        title: thesisCard.title,
        headline: thesisCard.data.text,
        note: thesisCard.data.sub,
      },
      {
        slot: 8,
        id: 'watchlist',
        type: 'watchlist',
        title: watchCard.title,
        subtitle: watchCard.subtitle,
        tags: (watchCard.tags ?? []).map(tag),
        forDate: (watchCard.subtitle ?? '').match(/(\d{4})\.(\d{2})\.(\d{2})/)
          ? (() => {
              const m = watchCard.subtitle.match(/(\d{4})\.(\d{2})\.(\d{2})/);
              return `${m[1]}-${m[2]}-${m[3]}`;
            })()
          : undefined,
        items: watchCard.data.items.map((i) => ({ text: i.text, note: i.sub })),
        footer: watchCard.data.footer,
      },
    ],
    publishedAt: new Date(`${raw.date}T20:30:00+08:00`).toISOString(),
  };

  const dir = path.join(OUT, raw.date);
  const dest = path.join(dir, 'cards.json');
  if (!FORCE) {
    try {
      await fs.access(dest);
      console.log(`skip  ${dest}（已存在，--force 覆盖）`);
      return;
    } catch {
      /* not exists, continue */
    }
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(dest, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`ok    ${dest}   ← ${file}`);
}

const files = (await fs.readdir(SRC)).filter((f) => f !== 'index.json' && f.endsWith('.json'));
if (!files.length) {
  console.error(`没在 ${SRC} 找到待迁移文件`);
  process.exit(1);
}
for (const f of files.sort()) await migrate(f);
console.log(`\n共 ${files.length} 天。下一步：npm run check && npm run build（Zod 会复核字段）。`);
