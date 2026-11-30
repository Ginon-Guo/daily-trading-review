# 市场纪事 · A 方案技术方案（Git 当数据库）

> 版本 v1.2 · 2026-11-30（v1.2：需求决策落地，站点已按本方案完成本地构建）
> v1.1 变更：交易日拆为**双产物**——详细报告（长文）+ 卡片快简版（8 张卡），各自独立路由、可独立缺失
> 对应仓库：`Ginon-Guo/daily-trading-review`
> 方案定位：Astro 静态站 + 文件即内容 + 构建期校验 + Vercel 部署，零数据库、零后台服务。

---

## 0. 一页决策摘要

| 决策项 | 结论 | 理由 |
|---|---|---|
| 框架 | Astro 5（`output: 'static'`） | 内容站天然 SSG，零 JS 运行时，Vercel 直接识别 |
| 内容源 | 仓库内 `src/content/` 文件 | 版本可回溯、PR 可预览、无运维 |
| 日报形态 | **一天两产物**：`report.md`（详细报告）+ `cards.json`（卡片快简版），同目录 | 长文与卡片各自独立路由，用户按耐心自选 |
| 内容格式 | 详细报告用 MD，卡片用 JSON，`briefing`/`monthly` 用 MD | 长文用 MD 好写好看，卡片是纯数据 |
| 校验 | Zod schema + 自定义规则脚本 | 给 AI 产出加"内容 CI"，构建失败即拦截 |
| 索引 | **构建期扫目录生成**，不手写 `index.json` | 消除 `prevDate`/`nextDate`/`totalDays` 人工维护 |
| 月报 | 从每日卡片数据**聚合计算** + 手写观点 | 避免每月人工汇总 |
| 搜索 | Pagefind（构建后静态索引） | 无后端全文检索，阶段二再做 |
| 部署 | Vercel 静态 + Preview 预览 + Cron 重建 | 免费额度足够，纯静态产物可迁移 |
| 后台 | **不做**（阶段三再评估 Keystatic/Sanity） | 单人 + AI 流水线，后台 ROI 为负 |

**明确不做**：用户系统、评论、实时行情、ISR/SSR、数据库、CMS 后台。

---

## 1. 目标与验收

### 1.1 重构目标

1. 内容类型从"只有卡片"扩展为 **详细报告 / 卡片快简版 / 周末资讯 / 月报** 四类，互不干扰。
2. 每期内容一个文件，**文件名即 URL**，新增一期 = 加一个文件 + push。
3. 所有派生数据（星期、涨跌方向、条形宽度、占比、上一期/下一期）**由构建计算**，不手填。
4. 内容错误在构建期暴露，而不是上线后被用户发现。
5. 保留旧 URL 可访问（301），不丢已有分享链接和搜索收录。

### 1.2 验收标准（Definition of Done）

- [ ] `npm run build` 在无网络内容请求的情况下 60 秒内完成
- [ ] 新增一期内容只需新增 1~2 个文件（报告 / 卡片），不改任何代码
- [ ] 只有卡片、没有报告的日子，`/daily/:date` 不 404，回落卡片视图并标注进度
- [ ] 故意删掉一张卡 / 写错百分比 → 构建失败并给出中文可读报错
- [ ] `/date/2026-06-04` 旧链接 301 到 `/daily/2026-06-04`
- [ ] Vercel Preview 部署中草稿可见，生产环境不可见
- [ ] 月报页统计数字与手工核算一致（允许四舍五入差异）
- [ ] Lighthouse 移动端 Performance ≥ 95，SEO = 100

---

## 2. 技术栈

```json
{
  "dependencies": {
    "astro": "^5",
    "@astrojs/sitemap": "^3",
    "@astrojs/mdx": "^4",
    "sharp": "^0.33"
  },
  "devDependencies": {
    "pagefind": "^1",
    "typescript": "^5"
  }
}
```

- Node 20+，包管理用 npm（与 Vercel 默认一致）。
- 不引入 UI 框架（React/Vue）。卡片是纯模板 + CSS，现有 `TradingInfos/*.html` 的内联样式可直接抽到 `styles/tokens.css`。
- 字体：本地自托管 `woff2`（Noto Serif SC 子集 + JetBrains Mono），避免 Google Fonts 在国内被墙导致首屏阻塞。

---

## 3. 目录结构

```
daily-trading-review/
├─ astro.config.mjs
├─ package.json
├─ tsconfig.json
├─ vercel.json
├─ public/
│  ├─ favicon.svg
│  ├─ fonts/                    # 自托管 woff2 子集
│  └─ og/                       # 预生成分享图（阶段二）
├─ src/
│  ├─ content.config.ts         # ★ schema 唯一来源
│  ├─ content/
│  │  ├─ daily/
│  │  │  ├─ 2026-06-03/
│  │  │  │  └─ cards.json          # 快简版（仅卡片）
│  │  │  └─ 2026-06-04/
│  │  │     ├─ report.md           # 详细报告（长文，Markdown）
│  │  │     └─ cards.json          # 快简版（8 张卡）
│  │  ├─ briefing/2026-06-07.md
│  │  └─ monthly/2026-06.md
│  ├─ lib/
│  │  ├─ entries.ts             # repository：list / get / latest / paginate
│  │  ├─ metrics.ts             # 派生计算（方向、条形宽度、占比）
│  │  ├─ aggregate.ts           # 月报聚合
│  │  ├─ format.ts              # zh-CN 数字/日期格式化
│  │  └─ seo.ts                 # meta + JSON-LD
│  ├─ components/
│  │  ├─ cards/                 # 7 个卡片组件，与 schema 一一对应
│  │  │  ├─ CardDashboard.astro
│  │  │  ├─ CardMarket.astro
│  │  │  ├─ CardSectors.astro
│  │  │  ├─ CardFlow.astro
│  │  │  ├─ CardSpotlight.astro
│  │  │  ├─ CardThesis.astro
│  │  │  └─ CardWatchlist.astro
│  │  ├─ CardHost.astro         # 按 card.type 分发
│  │  ├─ CardDeck.astro         # 卡片轮播容器（快简版页用）
│  │  ├─ QuickFacts.astro       # 报告页顶部「3 秒速览」条
│  │  ├─ ReportBody.astro       # 长文渲染 + 自动 TOC
│  │  ├─ ViewSwitch.astro       # 报告 ↔ 卡片 互跳按钮
│  │  ├─ DateNav.astro
│  │  ├─ DateCalendar.astro
│  │  ├─ EntryList.astro
│  │  └─ Footer.astro
│  ├─ layouts/
│  │  ├─ Base.astro
│  │  └─ Report.astro
│  ├─ pages/
│  │  ├─ index.astro
│  │  ├─ latest.astro
│  │  ├─ daily/[date].astro        # 详细报告（无报告时回落卡片视图）
│  │  ├─ daily/[date]/cards.astro  # 卡片快简版
│  │  ├─ briefing/[date].astro
│  │  ├─ monthly/[month].astro
│  │  ├─ archive/[year].astro
│  │  ├─ tags/[tag].astro
│  │  ├─ search.astro
│  │  ├─ about.astro
│  │  ├─ rss.xml.ts
│  │  └─ 404.astro
│  └─ styles/
│     ├─ tokens.css             # 旧 CSS 变量体系平移
│     └─ global.css
├─ scripts/
│  ├─ migrate-legacy.mjs        # 一次性迁移
│  ├─ check-content.mjs         # 内容规则校验
│  └─ og-generate.mjs           # 阶段二：分享图
├─ legacy/
│  ├─ data/                     # 原 data/*.json 只读存档
│  └─ html/                     # 原 TradingInfos/*.html 存档
└─ .github/workflows/
   ├─ ci.yml
   └─ rebuild.yml
```

**约定**：`src/content/` 之外不出现任何业务数据；`legacy/` 只读，不进构建；页面不直接 `import` 内容文件，一律走 `lib/entries.ts`。

---

## 4. 内容模型

### 4.1 四种集合

| 集合 | 文件 | 一文件对应 | 用途 |
|---|---|---|---|
| `dailyReport` | `daily/<date>/report.md` | 一个交易日 | **详细报告**（长文）：综述、板块资金、个股情绪、策略、风险 |
| `dailyCards` | `daily/<date>/cards.json` | 同一个交易日 | **快简版**：8 张卡的纯结构化数据 |
| `briefing` | `briefing/<date>.md` | 一个周末/假期 | 资讯条目数组 + 综述正文 |
| `monthly` | `monthly/<yyyy-mm>.md` | 一个自然月 | 聚合统计（自动）+ 月度观点（手写） |

**两者的关系**：同一交易日 = 一份详细报告 + 一套卡片，以 `date` 为唯一键，放在同一个目录里。卡片不是独立内容，而是**报告的速读形态**——用户读不完长文时，跳到 `/daily/2026-06-04/cards` 用 8 张卡看结论。

关键约束：**不强制成对存在**。卡片可以先发、报告后补（收盘速览先行），也可以只有报告没有卡片。缺失时按 §4.3 的降级表处理，绝不因为少一个文件就构建失败。

详细报告用 MD 而不是 JSON，是因为它有几千字正文，MD 的段落、引用、列表、表格都好写；卡片是纯数据，JSON 天然合适，且现有 `data/*.json` 已接近目标形态，迁移近零损耗。

### 4.2 Schema（`src/content.config.ts`）

```ts
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

/* ---------- 基础类型 ---------- */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式必须是 YYYY-MM-DD');

// 行内富文本白名单：只允许强调与换行，防止 AI 产出脏 HTML
const inline = z.string().max(160).refine(
  (s) => !/<(?!\/?(strong|em|br)\b)/i.test(s),
  { message: '仅允许 <strong> <em> <br> 三种行内标签' }
);

const tone = z.enum(['up', 'down', 'gold', 'muted']);          // 语义色，不写死 hex
const tagType = z.enum(['default', 'up', 'down', 'warn']);
const status = z.enum(['draft', 'published']);

const tag = z.object({ text: z.string().max(20), type: tagType.default('default') });
const indexQuote = z.object({ name: z.string().max(10), value: z.number(), changePct: z.number() });

/* ---------- 卡片公共字段 ---------- */
const cardBase = {
  slot: z.number().int().min(1).max(8),   // 第几张，决定展示顺序与 "03 / 08"
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  title: z.string().max(20),
  subtitle: z.string().max(40).optional(),
  tags: z.array(tag).max(4).default([]),
};

/* ---------- 1. 大盘总览 ---------- */
const dashboard = z.object({
  ...cardBase,
  type: z.literal('dashboard'),
  indices: z.array(indexQuote).min(2).max(6),
  summary: inline,                        // 一句话结论，允许 <strong>
});

/* ---------- 2. 市场数据 ---------- */
const market = z.object({
  ...cardBase,
  type: z.literal('market'),
  turnover: z.object({
    value: z.number().positive(),         // 统一用"亿"
    change: z.number().optional(),        // 较前一日增减，正=放量
  }),
  advancers: z.number().int().nonnegative(),
  decliners: z.number().int().nonnegative(),
  limitUp: z.number().int().nonnegative(),
  limitDown: z.number().int().nonnegative(),
  limitUpSt: z.number().int().nonnegative().optional(),
  northbound: z.object({ value: z.number(), note: z.string().max(20).optional() }).optional(),
  extras: z.array(z.object({ label: z.string().max(12), value: z.string().max(16), tone: tone.default('muted') })).max(4).default([]),
});

/* ---------- 3. 板块（领涨 / 领跌各一张） ---------- */
const sectors = z.object({
  ...cardBase,
  type: z.literal('sectors'),
  direction: z.enum(['up', 'down']),
  items: z.array(z.object({
    name: z.string().max(8),
    changePct: z.number(),
    note: z.string().max(60).optional(),
  })).length(5),
});

/* ---------- 4. 资金流向 ---------- */
const flow = z.object({
  ...cardBase,
  type: z.literal('flow'),
  inflow: z.array(z.object({ name: z.string().max(8), amount: z.number().positive() })).max(5),
  outflow: z.array(z.object({ name: z.string().max(8), amount: z.number().negative() })).max(5),
  northbound: z.object({
    rows: z.array(z.object({ label: z.string().max(12), value: z.string().max(20), tone: tone.default('muted') })).max(5),
  }).optional(),
  warning: z.string().max(80).optional(),
});

/* ---------- 5. 盘面聚焦 ---------- */
const spotlight = z.object({
  ...cardBase,
  type: z.literal('spotlight'),
  items: z.array(z.object({
    kind: z.enum(['leader', 'flash', 'risk']),
    label: z.string().max(10),
    title: z.string().max(50),
    note: z.string().max(60).optional(),
  })).min(1).max(4),
});

/* ---------- 6. 核心逻辑 ---------- */
const thesis = z.object({
  ...cardBase,
  type: z.literal('thesis'),
  headline: inline,
  note: inline.optional(),
});

/* ---------- 7. 明日盯盘 ---------- */
const watchlist = z.object({
  ...cardBase,
  type: z.literal('watchlist'),
  forDate: isoDate.optional(),
  items: z.array(z.object({
    text: z.string().max(40),
    note: z.string().max(60).optional(),
  })).min(1).max(8),
  footer: z.string().max(80).optional(),
});

const card = z.discriminatedUnion('type', [dashboard, market, sectors, flow, spotlight, thesis, watchlist]);

/* ---------- dailyCards：快简版（8 张卡） ---------- */
const dailyCards = defineCollection({
  loader: glob({
    pattern: '*/cards.json',
    base: './src/content/daily',
    generateId: ({ entry }) => entry.split('/')[0],   // 2026-06-04/cards.json → 2026-06-04
  }),
  schema: z.object({
    date: isoDate,
    status: status.default('draft'),
    title: z.string().max(30),
    summary: z.string().max(60),
    tags: z.array(z.string().max(10)).max(6).default([]),
    cards: z.array(card).length(8, '每日复盘必须是 8 张卡'),
    sources: z.array(z.string()).default(['东方财富Choice', '同花顺iFinD', 'Wind']),
    publishedAt: z.string().datetime().optional(),
    updatedAt: z.string().datetime().optional(),
  }).superRefine((val, ctx) => {
    const slots = val.cards.map((c) => c.slot).sort((a, b) => a - b);
    if (slots.join(',') !== '1,2,3,4,5,6,7,8') {
      ctx.addIssue({ code: 'custom', message: 'cards 的 slot 必须恰好是 1~8 各一次' });
    }
    const types = val.cards.map((c) => c.type);
    const need = ['dashboard', 'market', 'flow', 'spotlight', 'thesis', 'watchlist'];
    for (const t of need) {
      const n = types.filter((x) => x === t).length;
      if (n !== 1) ctx.addIssue({ code: 'custom', message: `卡片类型 ${t} 必须且只能有 1 张，当前 ${n} 张` });
    }
    if (types.filter((t) => t === 'sectors').length !== 2) {
      ctx.addIssue({ code: 'custom', message: 'sectors 卡必须恰好 2 张（领涨 / 领跌）' });
    }
    for (const c of val.cards) {
      if (c.type === 'sectors') {
        const bad = c.items.filter((i) => (c.direction === 'up' ? i.changePct < 0 : i.changePct > 0));
        if (bad.length) {
          ctx.addIssue({ code: 'custom', message: `sectors[${c.id}] 存在与 direction 相反的涨跌幅：${bad.map((b) => b.name).join('、')}` });
        }
      }
    }
  }),
});

/* ---------- dailyReport：详细报告（长文） ---------- */
const dailyReport = defineCollection({
  loader: glob({
    pattern: '*/report.md',
    base: './src/content/daily',
    generateId: ({ entry }) => entry.split('/')[0],
  }),
  schema: z.object({
    date: isoDate,
    status: status.default('draft'),
    title: z.string().max(40),
    summary: z.string().max(100),
    deck: z.string().max(160).optional(),                        // 导语，报告页副标题
    tags: z.array(z.string().max(10)).max(6).default([]),
    keyPoints: z.array(z.string().max(60)).min(3).max(5),        // 「3 秒速览」用
    author: z.string().max(20).default('市场纪事'),
    publishedAt: z.string().datetime().optional(),
    updatedAt: z.string().datetime().optional(),
  }),
});

/* ---------- briefing ---------- */
const briefing = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/briefing' }),
  schema: z.object({
    date: isoDate,                                  // 发布日
    kind: z.enum(['weekend', 'holiday', 'premarket']).default('weekend'),
    status: status.default('draft'),
    title: z.string().max(40),
    summary: z.string().max(80),
    tags: z.array(z.string().max(10)).max(6).default([]),
    coverage: z.object({ from: isoDate, to: isoDate }),   // 覆盖区间
    news: z.array(z.object({
      headline: z.string().max(60),
      source: z.string().max(20).optional(),
      impact: z.enum(['bullish', 'bearish', 'neutral']),
      sectors: z.array(z.string().max(8)).max(3).default([]),
      note: z.string().max(80).optional(),
      url: z.string().url().optional(),
    })).min(3),
    watch: z.array(z.string().max(40)).max(6).default([]),   // 下周关注
    publishedAt: z.string().datetime().optional(),
  }),
});

/* ---------- monthly ---------- */
const monthly = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/monthly' }),
  schema: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    status: status.default('draft'),
    title: z.string().max(40),
    summary: z.string().max(80),
    tags: z.array(z.string().max(10)).max(6).default([]),
    publishedAt: z.string().datetime().optional(),
  }),
});

export const collections = { dailyReport, dailyCards, briefing, monthly };
```

### 4.3 三条硬规则（针对现有问题）

| 问题（现状） | 规则 | 收益 |
|---|---|---|
| `value: "4057.78"`、`change: "-0.64%"` 存字符串 | **数字存数字**，格式化在渲染层做 | 可直接比较、聚合、画 sparkline |
| `direction: "down"` 手工标注，容易与数值矛盾 | **方向从符号推导**（`changePct < 0 ? 'up-colored-green' : ...`） | 消灭"跌了标红"的经典事故 |
| 条形宽度 `pct: 52.2` 手工调 | **由列表内最大绝对值归一化** | 换数据不用重调样式 |
| `weekday` / `weekdayLabel` 手填 | 由 `date` 用 `Intl` 推导 | 不会写错星期 |
| `prevDate` / `nextDate` / `totalDays` 手维护 | 构建期排序推导 | 第 100 天不会断链 |
| 首页摘要 `indices` 与卡片内 `indices` 两处 | 只存卡片，首页从 dashboard 卡读取 | 消除双份漂移 |

### 4.3.1 双产物的缺失处理

同一交易日的两个集合独立生成路由，缺失时按此表降级，不做强制成对校验：

| 情况 | `/daily/:date`（报告页） | `/daily/:date/cards`（快简版） |
|---|---|---|
| 报告 + 卡片都有 | 详细报告，顶部「卡片速览」入口 | 卡片，底部「读完整报告」入口 |
| 只有报告 | 详细报告，隐藏卡片入口 | **不生成**（404） |
| 只有卡片 | 回落为卡片视图 + 顶部提示"详细报告撰写中" | 正常生成，`canonical` 指向 `/daily/:date` |
| 都没有 | 404 | 404 |

"只有卡片"这条是给现实的：收盘后先出版速览，报告晚上再补，这期间任何分享出去的 `/daily/:date` 链接都不能 404。

### 4.4 样例：`src/content/daily/2026-06-04/cards.json`

```json
{
  "date": "2026-06-04",
  "status": "published",
  "title": "极致分化 · 科技局部行情",
  "summary": "电子 +535 亿 vs 4,100 只个股下跌",
  "tags": ["结构性行情", "科技主线", "存量博弈"],
  "cards": [
    {
      "slot": 1,
      "id": "dashboard",
      "type": "dashboard",
      "title": "大盘总览",
      "subtitle": "极致分化 · 科技局部行情",
      "tags": [
        { "text": "结构性行情", "type": "default" },
        { "text": "科技主线", "type": "up" },
        { "text": "存量博弈", "type": "warn" }
      ],
      "indices": [
        { "name": "上证指数", "value": 4057.78, "changePct": -0.64 },
        { "name": "深证成指", "value": 15661.57, "changePct": -0.27 },
        { "name": "创业板指", "value": 4088.88, "changePct": -0.83 },
        { "name": "科创50", "value": 1738.06, "changePct": 0.83 }
      ],
      "summary": "全市场超 <strong>4,100 只</strong> 个股下跌 · 电子逆势吸金 <strong>535 亿</strong>"
    },
    {
      "slot": 2,
      "id": "market",
      "type": "market",
      "title": "市场数据",
      "subtitle": "缩量普跌",
      "tags": [
        { "text": "存量博弈", "type": "warn" },
        { "text": "地量 2.75 万亿", "type": "default" }
      ],
      "turnover": { "value": 27577, "change": -3726 },
      "advancers": 1344,
      "decliners": 4121,
      "limitUp": 91,
      "limitDown": 34,
      "limitUpSt": 11,
      "northbound": { "value": 12.59, "note": "龙虎榜口径" },
      "extras": [
        { "label": "封板率", "value": "73.39%", "tone": "up" },
        { "label": "连板", "value": "10 只", "tone": "gold" },
        { "label": "涨跌比", "value": "1:3", "tone": "down" }
      ]
    },
    {
      "slot": 3,
      "id": "sectors-up",
      "type": "sectors",
      "title": "领涨 TOP 5",
      "direction": "up",
      "tags": [
        { "text": "电子 +2.26%", "type": "up" },
        { "text": "AI 算力主线", "type": "up" }
      ],
      "items": [
        { "name": "电子", "changePct": 2.26, "note": "COMPUTEX AI Agent · DeepSeek 融资 500 亿 · MSCI 纳入" },
        { "name": "煤炭", "changePct": 1.18, "note": "兖矿 164 亿收购催化 · 高股息防御" },
        { "name": "机械设备", "changePct": 1.1, "note": "PCB 钻针 · 半导体扩产溢出效应" },
        { "name": "国防军工", "changePct": 0.13, "note": "中船系活跃 · 国企改革重组预期" },
        { "name": "通信", "changePct": 0.07, "note": "光通信订单饱满 · MSCI/富时调仓" }
      ]
    },
    {
      "slot": 4,
      "id": "sectors-down",
      "type": "sectors",
      "title": "领跌 TOP 5",
      "direction": "down",
      "tags": [
        { "text": "综合 -3.20%", "type": "down" },
        { "text": "周期承压", "type": "down" }
      ],
      "items": [
        { "name": "综合", "changePct": -3.2, "note": "弱势市场边缘板块遭流动性挤出" },
        { "name": "有色金属", "changePct": -2.84, "note": "中国铝业 -9.24% · OECD 下调 GDP 预期" },
        { "name": "商贸零售", "changePct": -2.41, "note": "消费复苏节奏不及预期" },
        { "name": "农林牧渔", "changePct": -2.35, "note": "猪周期预期走弱" },
        { "name": "电力设备", "changePct": -1.96, "note": "宁德时代 -32.73 亿 · 机构系统性减仓" }
      ]
    },
    {
      "slot": 5,
      "id": "flow",
      "type": "flow",
      "title": "资金流向",
      "subtitle": "科技吸金 · 冰火两重天",
      "tags": [
        { "text": "电子 +535 亿", "type": "up" },
        { "text": "电力设备 -187 亿", "type": "down" }
      ],
      "inflow": [
        { "name": "电子", "amount": 535 },
        { "name": "机械设备", "amount": 96 },
        { "name": "汽车", "amount": 30 }
      ],
      "outflow": [
        { "name": "电力设备", "amount": -186.99 },
        { "name": "有色金属", "amount": -116.23 },
        { "name": "计算机", "amount": -59.63 }
      ],
      "northbound": {
        "rows": [
          { "label": "龙虎榜净买入", "value": "+12.59 亿", "tone": "gold" },
          { "label": "深股通", "value": "+15.31 亿", "tone": "up" },
          { "label": "沪股通", "value": "-2.72 亿", "tone": "down" },
          { "label": "买入最多", "value": "京东方A +6.54 亿", "tone": "muted" }
        ]
      },
      "warning": "科技吸金 535 亿 vs 全市场超 4,100 只个股下跌，极致分化不可持续"
    },
    {
      "slot": 6,
      "id": "spotlight",
      "type": "spotlight",
      "title": "盘面聚焦",
      "subtitle": "龙头 · 异动 · 风险",
      "tags": [
        { "text": "东山精密 45.56 亿", "type": "up" },
        { "text": "德明利出货", "type": "warn" }
      ],
      "items": [
        { "kind": "leader", "label": "龙头标杆", "title": "东山精密 涨停 · 4 家机构买入 45.56 亿", "note": "PCB/MLCC 龙头 · 富时中国 A50 新纳入" },
        { "kind": "flash", "label": "激烈异动", "title": "联讯仪器 突破 2000 元 · 本世纪第二只两千元股", "note": "德明利涨停板机构净卖出 2.85 亿 → 高位分歧" },
        { "kind": "risk", "label": "追高风险", "title": "普跌 4,121 只 · 电力设备净流出 186.99 亿", "note": "科技高位分化 · 亨通光电 -21 亿 / 新易盛 -18 亿" }
      ]
    },
    {
      "slot": 7,
      "id": "thesis",
      "type": "thesis",
      "title": "核心逻辑",
      "headline": "当前市场处于<br>{ <em>结构牛</em> }<br>而非 { <em>全面牛</em> }",
      "note": "电子板块主力净流入 535 亿 占全市场绝大多数<br>存量资金高度集中科技方向"
    },
    {
      "slot": 8,
      "id": "watchlist",
      "type": "watchlist",
      "title": "明日盯盘",
      "subtitle": "2026.06.05 周五",
      "forDate": "2026-06-05",
      "tags": [
        { "text": "科技主线延续?", "type": "up" },
        { "text": "量能观测", "type": "warn" }
      ],
      "items": [
        { "text": "东山精密 竞价表现", "note": "高开 > 3% 为强势延续信号" },
        { "text": "科创50 开盘方向", "note": "高开高走 → 科技线强势 · 低开破 5 日线 → 谨慎" },
        { "text": "北向资金 前 30 分钟流向", "note": "净买入 > 10 亿 偏多 · 净卖出 > 5 亿 偏空" },
        { "text": "成交额 变化", "note": "较今日 2.75 万亿：放大则回暖 · 继续缩量则谨慎" },
        { "text": "中国铝业 是否止跌", "note": "周期板块企稳信号 · 游资抄底逻辑验证" }
      ],
      "footer": "数据来源：东方财富Choice / 同花顺iFinD / Wind | 本卡不构成投资建议"
    }
  ],
  "publishedAt": "2026-06-04T20:30:00+08:00"
}
```

### 4.4.1 样例：`src/content/daily/2026-06-04/report.md`

与上面的 `cards.json` 同目录、同 `date`，内容形成"详版 / 简版"对应关系。卡片里的 `thesis.headline` 与报告里的核心结论必须一致——这条由 `check-content.mjs` 校验（见 §8.2）。

```markdown
---
date: "2026-06-04"
status: "published"
title: "极致分化：535 亿涌入电子，4,100 只个股下跌"
summary: "指数只跌 0.64%，但下跌面 75.4%，资金高度集中在科技单极"
deck: "这是一次典型的存量博弈——钱没有变多，只是换了地方。"
tags: ["结构性行情", "科技主线", "存量博弈"]
keyPoints:
  - "沪指 -0.64%，下跌个股 4,121 只，赚钱效应极差"
  - "电子主力净流入 535 亿，占全市场绝大多数"
  - "成交额 2.75 万亿，连续两日缩量"
  - "北向龙虎榜口径净买入 12.59 亿，深股通强于沪股通"
author: "市场纪事"
---

## 盘面综述

指数层面看不出什么，沪指只跌 0.64%，深成指跌 0.27%。但把视角切到个股，
4,121 只下跌、仅 1,344 只上涨，涨跌比 1:3——这是一个"指数体面、账户难看"的交易日。

成交量给不出支撑：2.75 万亿，比前一日缩 3,726 亿。缩量 + 普跌，说明增量资金没有进场，
存量资金在少数方向上反复做多。

## 板块与资金

电子是唯一的赢家：+2.26%，主力净流入 535 亿。催化有三条——COMPUTEX 的 AI Agent 叙事、
DeepSeek 融资 500 亿、MSCI 纳入生效。

对立面是周期与消费：有色 -2.84%（中国铝业 -9.24%）、商贸零售 -2.41%、农林牧渔 -2.35%。
电力设备净流出 186.99 亿，宁德时代单日被减仓 32.73 亿。

## 个股与情绪

东山精密涨停，4 家机构买入 45.56 亿，是当日最确定的资金共识；联讯仪器突破 2,000 元，
成为本世纪第二只两千元股，属于情绪极值信号。德明利涨停板被机构净卖出 2.85 亿，
高位分歧已经开始。

封板率 73.39%、连板 10 只——情绪不差，但集中在科技一条线上。

## 明日策略

盯三个变量：东山精密的竞价高度（>3% 为强势延续）、科创 50 能否站稳 5 日线、
成交额能否回到 3 万亿上方。若高开低走且量能继续萎缩，视为二次分歧，仓位应降不宜加。

## 风险提示

单一板块吸金占比过高，本质是流动性挤压而非增量行情。一旦电子出现放量滞涨，
缺乏第二主线承接，指数回撤会快于预期。

> 本文为行情复盘与信息整理，不构成任何投资建议。市场有风险，投资需谨慎。
```

### 4.5 样例：`src/content/briefing/2026-06-07.md`

```markdown
---
date: "2026-06-07"
kind: "weekend"
status: "published"
title: "周末要闻 · 美股新高与两条产业催化"
summary: "纳指再创新高、稀土出口新规落地，下周关注 CPI 与解禁压力"
tags: ["周末要闻", "海外映射", "政策"]
coverage:
  from: "2026-06-06"
  to: "2026-06-07"
news:
  - headline: "纳指续创新高，AI 算力链集体走强"
    source: "路透"
    impact: "bullish"
    sectors: ["电子", "通信"]
    note: "对 A 股光模块、PCB 形成情绪映射"
  - headline: "稀土出口管理新规发布，配额收紧"
    source: "商务部"
    impact: "bullish"
    sectors: ["有色金属"]
    note: "短期利好稀土永磁，中期看执行力度"
  - headline: "6 月解禁市值约 2,800 亿，环比增四成"
    source: "Wind"
    impact: "bearish"
    sectors: []
    note: "关注高比例解禁个股的减持公告"
watch:
  - "周三 CPI 数据，市场预期 +0.3%"
  - "周一竞价看电子能否延续上周五强势"
  - "稀土板块首日高开幅度"
---

## 一句话结论

海外风险偏好回升 + 产业政策催化，周一大概率高开，但解禁与量能是压制项。

## 逐条拆解

**算力链**：纳指新高主要在 AI 硬件，A 股对应光模块、PCB、铜连接。上周五电子已吸金 535 亿，
本周若高开不回落，说明资金还在场内；高开低走则要防二次分歧。

**稀土**：配额收紧是供给侧逻辑，历史上这类消息通常给 1~3 天情绪窗口……
```

---

## 5. 内容访问层（唯一的读取入口）

页面禁止直接 import 内容文件。所有读取都经过 `src/lib/entries.ts`，这是未来换 CMS 时唯一需要改的地方。

```ts
// src/lib/entries.ts
import { getCollection, type CollectionEntry } from 'astro:content';

const INCLUDE_DRAFTS = import.meta.env.INCLUDE_DRAFTS === '1';
const ok = (e: { data: { status: string } }) => INCLUDE_DRAFTS || e.data.status === 'published';

/** 一个交易日的两档产物，任一可为 null */
export type DayBundle = {
  date: string;
  report: CollectionEntry<'dailyReport'> | null;
  cards: CollectionEntry<'dailyCards'> | null;
};

/** 取某一天：报告 + 卡片。缺哪个就是 null，绝不抛错 */
export async function getDay(date: string): Promise<DayBundle | null> {
  const [reports, cards] = await Promise.all([
    getCollection('dailyReport', (e) => ok(e) && e.id === date),
    getCollection('dailyCards', (e) => ok(e) && e.id === date),
  ]);
  if (!reports.length && !cards.length) return null;
  return { date, report: reports[0] ?? null, cards: cards[0] ?? null };
}

/** 全部交易日，倒序；两个集合取并集，同一天只出现一次 */
export async function listDays(): Promise<DayBundle[]> {
  const [reports, cards] = await Promise.all([
    getCollection('dailyReport', ok),
    getCollection('dailyCards', ok),
  ]);
  const dates = new Set([...reports.map((e) => e.id), ...cards.map((e) => e.id)]);
  return [...dates]
    .sort()
    .reverse()
    .map((date) => ({
      date,
      report: reports.find((e) => e.id === date) ?? null,
      cards: cards.find((e) => e.id === date) ?? null,
    }));
}

/** 最新交易日（首页 hero / /latest 用） */
export async function latestDay(): Promise<DayBundle | null> {
  return (await listDays())[0] ?? null;
}

/** 上一期 / 下一期交易日，构建期推导，替代手写 prevDate / nextDate */
export async function neighbours(date: string) {
  const days = await listDays();
  const i = days.findIndex((d) => d.date === date);
  return { prev: days[i + 1] ?? null, next: days[i - 1] ?? null };
}

/** 跨类型时间线：日报 / 周末 / 月报混排，供首页列表与 RSS */
export async function timeline(): Promise<TimelineItem[]> { /* 按 buildTime 倒序合并三类 */ }
```

`getDay()` 是页面唯一入口：报告页拿 `report`，卡片页拿 `cards`，列表页拿两者算"是否双产物"。

`INCLUDE_DRAFTS` 只在 Vercel 的 Preview 环境设为 `1`，生产环境不设。这样草稿在预览链接里能看到、能走查，但上不了生产。

---

## 6. 路由与页面

### 6.1 URL 设计

| 路径 | 内容 | 备注 |
|---|---|---|
| `/` | 最新一期 + 最近 20 期列表 | 首屏直接给内容，不做跳转 |
| `/latest` | 302 → 最新一期 | 便于外部固定引用 |
| `/daily/2026-06-04` | **详细报告**（长文） | 主入口，canonical 指向自身，进 sitemap |
| `/daily/2026-06-04/cards` | **卡片快简版** | `noindex,follow`，不进 sitemap，避免与报告页争同一关键词 |
| `/briefing/2026-06-07` | 周末资讯 | 与日报同构布局，卡片区换成资讯列表 |
| `/monthly/2026-06` | 月报 | 聚合统计 + 观点 |
| `/archive/2026` | 年度归档 | 按月分组 |
| `/tags/科技主线` | 标签聚合 | URL 编码中文 |
| `/search` | Pagefind 全文检索 | 阶段二 |
| `/about` | 关于 / 免责 | 合规必需 |
| `/rss.xml` | 订阅 | 三类内容合并 |
| `/sitemap-index.xml` | 站点地图 | `@astrojs/sitemap` 自动 |

**两档之间的互跳设计**

- **报告页**：首屏放一条「3 秒速览」——`keyPoints` 4 条 + 三大指数 + 一只「卡片速览 →」按钮，让不想读长文的人三步之内离开，而不是直接跳出站点。正文右侧（桌面）挂自动生成的 TOC。
- **卡片页**：顶部面包屑回到报告；末尾固定「读完整报告 →」。
- **列表页**：每期显示两个入口——`详细报告 · 6 分钟` 和 `卡片速览`，用阅读时长区分，不靠文案解释。
- 分享行为默认给报告页 URL；需要视觉冲击（社交、群里转发）时给卡片页。

**旧链接兼容**（`vercel.json` 里做真 301，不要用 meta refresh）：

```json
{ "source": "/date/:date", "destination": "/daily/:date", "permanent": true },
{ "source": "/review.html", "destination": "/latest", "permanent": true },
{ "source": "/index.html", "destination": "/", "permanent": true }
```

### 6.2 页面生成方式

全部 `getStaticPaths` 预渲染：

```ts
// src/pages/daily/[date].astro  —— 详细报告；当日无报告时回落卡片视图
export async function getStaticPaths() {
  const days = await listDays();
  return Promise.all(
    days.map(async (day) => ({
      params: { date: day.date },
      props: {
        day,
        view: day.report ? 'report' : 'cards-fallback',   // 回落标记，页面顶部出提示
        ...(await neighbours(day.date)),
      },
    }))
  );
}
```

```ts
// src/pages/daily/[date]/cards.astro  —— 快简版，只给有卡片的日期生成
export async function getStaticPaths() {
  const days = await listDays();
  return Promise.all(
    days
      .filter((d) => d.cards)
      .map(async (day) => ({
        params: { date: day.date },
        props: { day, ...(await neighbours(day.date)) },
      }))
  );
}
```

单页渲染顺序由 `slot` 决定，`CardHost.astro` 按 `card.type` 分发到对应组件，组件内不再判断业务逻辑。报告页与卡片页共用 `BaseLayout` 和 `DateNav`，唯一的差异是主体区块与 `ViewSwitch` 的方向。

### 6.3 日历与"哪天有内容"

日期索引在构建期生成一个精简 JSON（`/dates.json`，约 10KB/年），前端日历只读它标记可用日期，避免首屏拉全量内容。这点和现在 `data/index.json` 的区别是：**它是产物，不是源文件**。

---

## 7. 月报聚合

`src/lib/aggregate.ts` 的输出是月报页的"自动区"，与手写正文并列。

**数据来源只有 `dailyCards`**：报告是叙述文本，不参与统计。某天只有报告没有卡片时，那天不计入聚合，覆盖率随之下降——所以卡片其实是"数据底座"，尽量别省。

```ts
export type MonthlyStats = {
  month: string;
  tradingDays: number;
  indices: { name: string; start: number; end: number; changePct: number; high: number; low: number }[];
  upDays: number;
  downDays: number;
  turnover: { total: number; avg: number; max: { date: string; value: number }; min: { date: string; value: number } };
  limitUpTotal: number;
  sentimentAvg: number;          // 日均上涨家数占比
  sectors: { name: string; cumulativePct: number; appearDays: number }[];
  extremes: { bestDay: { date: string; changePct: number }; worstDay: { date: string; changePct: number } };
};
```

计算口径（写进文档也写进代码注释，避免以后扯皮）：

| 指标 | 算法 | 边界处理 |
|---|---|---|
| 指数月涨跌 | `(月末收盘 / 上月末收盘 - 1) × 100` | 缺上月末数据时退化为"本月首个交易日收盘"并标注 `*` |
| 上涨/下跌天数 | 上证 `changePct` 符号计数，0 记平盘单列 | 无 |
| 日均成交额 | `sum(turnover) / tradingDays` | 单位统一为亿 |
| 板块月累计 | 每日 `changePct` 求和（近似，非复利） | 页面注明"累计涨幅为日涨幅加总，与区间真实涨幅有偏差" |
| 最大/最小单日 | 上证 `changePct` 极值 | 无 |
| 数据覆盖率 | `tradingDays / 当月应有交易日` | < 60% 时页面顶部提示"本月数据不完整" |

月报只写观点，不写数字——数字由构建算，改数据后自动更新，不会出现"正文说涨 3%、表格显示 2.8%"。

---

## 8. 内容 CI

### 8.1 三层拦截

1. **Zod**（构建期，`astro build` 自动跑）：字段缺失、类型错误、slot 重复、涨跌方向矛盾。
2. **`scripts/check-content.mjs`**（本地 + CI）：Zod 管不到的语义规则。
3. **`astro check`**：类型与模板语法。

### 8.2 自定义规则清单

| # | 规则 | 级别 |
|---|---|---|
| 1 | 文件名与 `date` 字段一致，且是真实日历日 | error |
| 2 | 相邻两个交易日间隔 > 5 个自然日 → 提示是否漏更（长假白名单 `config/holidays.json`） | warn |
| 3 | `advancers + decliners` 与 A 股总数（约 5,400）偏差 > 8% | warn |
| 4 | `sectors.items` 出现同一板块名两次 | error |
| 5 | `flow.outflow` 出现正数 / `inflow` 出现负数 | error |
| 6 | 月报覆盖的 daily 数量 / 应有交易日 < 0.6 | warn |
| 7 | `tags` 单条 > 10 字符 | warn |
| 8 | 正文出现"建议买入/必涨/目标价"等违禁词 | error（合规） |
| 9 | 同日有报告但无卡片 → 提示补发快简版（快简版是分享主力） | warn |
| 10 | 报告正文 < 800 字（"详细报告"名不副实） | warn |
| 11 | 报告二级标题（`## `）少于 3 个 → TOC 与结构不合格 | warn |
| 12 | 卡片 `summary` 与报告 `summary` 逐字相同（快简版没做压缩） | info |

第 8 条是合规护栏，词表放 `config/forbidden-words.json`，可维护。

```bash
npm run check     # = check-content.mjs && astro check
npm run build     # = check && astro build
```

Vercel 的 Build Command 用 `npm run build`，规则不过 → 部署失败 → 线上保持上一版，天然灰度回滚。

---

## 9. 迁移方案

### 9.1 字段映射

| 旧字段 | 新字段 | 处理 |
|---|---|---|
| `data/index.json` 全文件 | — | **废弃**，索引改构建期生成 |
| `weekday` / `weekdayLabel` | — | 移除，用 `Intl.DateTimeFormat('zh-CN', { weekday: 'long' })` |
| `prevDate` / `nextDate` / `prevTitle` | — | 移除，`neighbours()` 推导 |
| `indices`（顶层） | `cards[dashboard].indices` | 只保留卡片内一份 |
| `cards[].label`（"01 / 08"） | 由 `slot` 生成 | 移除 |
| `"value": "4057.78"` | `value: 4057.78` | `Number(s.replace(/,/g,''))` |
| `"change": "-0.64%"` | `changePct: -0.64` | `parseFloat(s)` |
| `"direction": "down"` | — | 移除，符号推导 |
| `sectors[].pct` | — | 移除，归一化计算 |
| `market-data.card` 的 `stats[]` | 显式字段（`turnover`/`advancers`/…） | 按 label 匹配映射 |
| `sentiment.upPct/downPct` | — | 移除，`advancers/(adv+dec)` 计算 |
| `capital-flow` 的 `items[].value` | `amount: number` | `parseFloat`，带符号 |
| `spotlight.items[].type` | `kind` | `leader/flash/danger → leader/flash/risk` |
| `thesis.data.text` | `headline` | 直传 |
| `watchlist.items[].num` | — | 移除，数组顺序即序号 |
| `TradingInfos/*.html` | — | 移入 `legacy/html/` 只读存档，不参与构建；详细报告按新规范另写 |

### 9.2 迁移脚本（`scripts/migrate-legacy.mjs`）

```js
import fs from 'node:fs/promises';
import path from 'node:path';

const SRC = 'legacy/data';
const OUT = 'src/content/daily';        // 输出到 src/content/daily/<date>/cards.json

const num = (v) => Number(String(v).replace(/[,%＋+]/g, '').replace('亿', '').trim());
const pct = (v) => parseFloat(String(v).replace(/[%＋+]/g, ''));
const signed = (v) => parseFloat(String(v).replace(/[,亿＋+]/g, ''));

async function migrate(file, { force = false } = {}) {
  const raw = JSON.parse(await fs.readFile(path.join(SRC, file), 'utf8'));
  const byId = Object.fromEntries(raw.cards.map((c) => [c.id, c]));

  const dash = byId.dashboard;
  const market = byId['market-data'];
  const flow = byId['capital-flow'];
  const spot = byId.spotlight;
  const thesis = byId.thesis;
  const watch = byId.watchlist;
  const sectorsUp = raw.cards.find((c) => c.type === 'sectors' && c.direction === 'up');
  const sectorsDown = raw.cards.find((c) => c.type === 'sectors' && c.direction === 'down');

  // stats[] → 显式字段：先按 label 建索引，缺失即报错，防止静默丢数
  const stats = Object.fromEntries((market.data.stats ?? []).map((s) => [s.label, s]));
  const need = (label) => {
    if (!stats[label]) throw new Error(`${file}: 缺少 stats「${label}」`);
    return stats[label];
  };

  const pair = (s) => String(s.value).replace(/<[^>]+>/g, '').split('/').map((x) => Number(x.trim()));

  const out = {
    date: raw.date,
    status: 'published',
    title: raw.title,
    summary: (raw.description ?? '').replace(/\s+/g, ' ').trim(),
    tags: raw.tags ?? [],
    cards: [
      {
        slot: 1, id: 'dashboard', type: 'dashboard',
        title: dash.title, subtitle: dash.subtitle,
        tags: (dash.tags ?? []).map(normalizeTag),
        indices: dash.data.indices.map((i) => ({
          name: i.name, value: num(i.value), changePct: pct(i.change),
        })),
        summary: dash.data.summary,
      },
      {
        slot: 2, id: 'market', type: 'market',
        title: market.title, subtitle: market.subtitle,
        tags: (market.tags ?? []).map(normalizeTag),
        turnover: { value: num(need('两市成交额').value), change: -Math.abs(signed(need('两市成交额').sub)) },
        advancers: num(need('上涨家数').value),
        decliners: num(need('下跌家数').value),
        limitUp: pair(need('涨停 / 跌停'))[0],
        limitDown: pair(need('涨停 / 跌停'))[1],
        limitUpSt: Number((need('涨停 / 跌停').sub ?? '').replace(/\D/g, '')) || undefined,
        northbound: need('北向资金')
          ? { value: signed(need('北向资金').value), note: need('北向资金').sub }
          : undefined,
        extras: (market.data.sentiment?.meta ?? []).map((m) => ({
          label: m.label, value: m.value, tone: toneOf(m.color),
        })),
      },
      {
        slot: 3, id: 'sectors-up', type: 'sectors', direction: 'up',
        title: sectorsUp.title, tags: (sectorsUp.tags ?? []).map(normalizeTag),
        items: sectorsUp.data.sectors.map((s) => ({
          name: s.name, changePct: pct(s.change), note: s.desc,
        })),
      },
      {
        slot: 4, id: 'sectors-down', type: 'sectors', direction: 'down',
        title: sectorsDown.title, tags: (sectorsDown.tags ?? []).map(normalizeTag),
        items: sectorsDown.data.sectors.map((s) => ({
          name: s.name, changePct: pct(s.change), note: s.desc,
        })),
      },
      {
        slot: 5, id: 'flow', type: 'flow',
        title: flow.title, subtitle: flow.subtitle, tags: (flow.tags ?? []).map(normalizeTag),
        inflow: flow.data.inflow.items.map((i) => ({ name: i.name, amount: signed(i.value) })),
        outflow: flow.data.outflow.items.map((i) => ({ name: i.name, amount: -Math.abs(signed(i.value)) })),
        northbound: flow.data.northbound
          ? { rows: flow.data.northbound.rows.map((r) => ({ label: r.label, value: r.value, tone: toneOf(r.color) })) }
          : undefined,
        warning: flow.data.warning,
      },
      {
        slot: 6, id: 'spotlight', type: 'spotlight',
        title: spot.title, subtitle: spot.subtitle, tags: (spot.tags ?? []).map(normalizeTag),
        items: spot.data.items.map((i) => ({
          kind: { leader: 'leader', flash: 'flash', danger: 'risk' }[i.type] ?? 'risk',
          label: i.label, title: i.main, note: i.sub,
        })),
      },
      {
        slot: 7, id: 'thesis', type: 'thesis', title: thesis.title,
        headline: thesis.data.text, note: thesis.data.sub,
      },
      {
        slot: 8, id: 'watchlist', type: 'watchlist',
        title: watch.title, subtitle: watch.subtitle, tags: (watch.tags ?? []).map(normalizeTag),
        forDate: parseForDate(watch.subtitle),
        items: watch.data.items.map((i) => ({ text: i.text, note: i.sub })),
        footer: watch.data.footer,
      },
    ],
    publishedAt: new Date(`${raw.date}T20:30:00+08:00`).toISOString(),
  };

  const dir = path.join(OUT, raw.date);
  const dest = path.join(dir, 'cards.json');
  if (!force) {
    try { await fs.access(dest); console.log(`skip ${dest}（已存在，--force 覆盖）`); return; }
    catch {}
  }
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(dest, JSON.stringify(out, null, 2) + '\n');
  console.log(`ok   ${dest}  （报告未生成，/daily/${raw.date} 将回落卡片视图）`);
}

const normalizeTag = (t) => ({
  text: t.text,
  type: { red: 'up', green: 'down', amber: 'warn', normal: 'default' }[t.type] ?? 'default',
});
const toneOf = (c) => ({ red: 'up', green: 'down', gold: 'gold' }[c] ?? 'muted');
function parseForDate(subtitle) {
  const m = /(\d{4})\.(\d{2})\.(\d{2})/.exec(subtitle ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

const files = (await fs.readdir(SRC)).filter((f) => f !== 'index.json' && f.endsWith('.json'));
for (const f of files) await migrate(f, { force: process.argv.includes('--force') });
console.log(`\n共 ${files.length} 个文件；下一步执行 npm run build 由 Zod 复核。`);
```

**执行顺序**：

```bash
mkdir -p legacy && git mv data legacy/data && git mv TradingInfos legacy/html
node scripts/migrate-legacy.mjs
npm run build          # Zod 校验，失败会精确指出哪张卡哪个字段
git rm -r data         # 确认无误后移除旧目录
```

迁移是**幂等**的：目标文件已存在则跳过，`--force` 才覆盖，可反复跑。

**关于"详细报告"的存量问题**：现有两天只有卡片，没有长文。所以迁移后：

- `content/daily/2026-06-03/cards.json`、`2026-06-04/cards.json` 就位，`report.md` 为空
- `/daily/2026-06-04` 走**回落分支**，渲染卡片视图并提示"详细报告撰写中"，旧链接不断
- `/daily/2026-06-04/cards` 正常可访问，`canonical` 指回 `/daily/2026-06-04`
- `<link rel="canonical">` 两条 URL 归一，避免搜索引擎判定重复内容

这恰好验证了 §4.3.1 的降级路径——不用为缺报告的历史数据编造长文，等新一期开始按双产物生产即可。

### 9.3 回滚

迁移只新增文件、移动旧目录，`git revert` 单个 commit 即可回到旧结构；原 `data/` 与 `TradingInfos/` 完整保存在 `legacy/`，任何时候可重新生成。

---

## 10. 构建与部署

### 10.1 `astro.config.mjs`

```js
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';

export default defineConfig({
  site: 'https://trading-review.ginonhub.com',   // 换自定义域名只改这里
  output: 'static',
  trailingSlash: 'never',
  build: { inlineStylesheets: 'auto' },
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.includes('/search') && !page.endsWith('/cards'),
      serialize: (item) => ({ ...item, changefreq: 'daily', priority: item.url.includes('/daily/') ? 0.8 : 0.6 }),
    }),
  ],
  image: { service: { entrypoint: 'astro/assets/services/sharp' } },
  prefetch: { prefetchAll: true, defaultStrategy: 'viewport' },
});
```

### 10.2 `vercel.json`

```json
{
  "framework": "astro",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "cleanUrls": true,
  "trailingSlash": false,
  "redirects": [
    { "source": "/date/:date", "destination": "/daily/:date", "permanent": true },
    { "source": "/review.html", "destination": "/latest", "permanent": true },
    { "source": "/index.html", "destination": "/", "permanent": true }
  ],
  "headers": [
    {
      "source": "/_astro/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/fonts/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "SAMEORIGIN" }
      ]
    }
  ]
}
```

### 10.3 环境变量

| 变量 | Production | Preview | 用途 |
|---|---|---|---|
| `INCLUDE_DRAFTS` | 不设 | `1` | 预览可见草稿 |
| `VERCEL_DEPLOY_HOOK` | GitHub Secret | — | 定时重建 |

### 10.4 定时发布

纯静态不会"到点自动上线"，需要触发重建。GitHub Actions 每天 15:40（收盘后 10 分钟）和 20:30 各打一次钩子：

```yaml
# .github/workflows/rebuild.yml
name: scheduled-rebuild
on:
  schedule:
    - cron: '40 7 * * 1-5'    # UTC 07:40 = 北京 15:40
    - cron: '30 12 * * 1-5'   # UTC 12:30 = 北京 20:30
  workflow_dispatch:
jobs:
  rebuild:
    runs-on: ubuntu-latest
    steps:
      - run: curl -fsS -X POST "${{ secrets.VERCEL_DEPLOY_HOOK }}"
```

配合内容里的 `status: draft` + `publishedAt`：脚本在构建期比较 `now >= publishedAt` 才渲染，等于"预排发布"。代价是一次全站重建约 40 秒，可接受。

### 10.5 CI（PR 校验）

```yaml
# .github/workflows/ci.yml
name: ci
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npm run check
      - run: npm run build
```

Vercel 自身也会为每个 PR 生成 Preview 链接，两者互补：CI 保证不破，Preview 保证好看。

### 10.6 国内访问

Vercel 无大陆节点，散户用户可能首屏 1s+。缓解顺序：

1. 先上 `vercel.app`，用真实用户测速（不必先绑域名）。
2. 静态产物不依赖 Vercel 特性（本方案已满足），需要时整体迁到腾讯云 EdgeOne Pages / 阿里云 OSS+CDN，只换上传步骤（自有域名需备案）。
3. 字体、图片全部自托管并压缩，减少跨境请求数。

---

## 11. SEO 与分享

- 每页 `<title>`、`description`、`canonical` 由 `seo.ts` 统一生成，禁止页面内手写。
- **报告页是唯一收录入口**：`/daily/:date/cards` 全站 `noindex,follow`，不进 sitemap；报告缺失时卡片页的 canonical 指向 `/daily/:date`。一个交易日只让搜索引擎收一个 URL。
- JSON-LD：日报用 `Report`，周末/月报用 `Article`，带 `datePublished`、`author`、`publisher`。
- OG 图：阶段二用 `satori` 在构建期生成 1200×630 的静态 PNG（不入运行时函数），每期一张。
- RSS 三类合流，按 `publishedAt` 倒序，全文只放摘要 + 链接（避免内容被聚合站全文抓走）。
- `robots.txt` 显式允许抓取，`sitemap-index.xml` 提交到 Search Console / 百度站长。

---

## 12. 里程碑

| 天 | 任务 | 产出 |
|---|---|---|
| D1 | Astro 骨架 + `content.config.ts` + 样式 token 平移 | `npm run dev` 可跑 |
| D2 | 迁移脚本 + 两个历史日期的卡片 | `legacy/` 归档，`content/daily/<date>/cards.json` |
| D3 | 7 张卡片组件 + `CardDeck` + `/daily/:date/cards` | 快简版页与旧页面视觉一致 |
| D4 | 报告页：MD 渲染 + `QuickFacts` + 自动 TOC + `ViewSwitch` + 回落分支 | 详版 ↔ 简版双向可达 |
| D5 | 首页/归档/标签/`latest`/404 + 日期导航（每期两个入口） | 导航闭环 |
| D6 | `aggregate.ts` + 月报模板 + RSS/sitemap/SEO（含 noindex 规则） | 月报可出 |
| D7 | `check-content.mjs` + Actions + Vercel 配置 + 301 | CI 绿，旧链接通 |
| D8 | 移动端打磨、Lighthouse、真实设备走查 | 达到验收标准 |

阶段二（约 1 周）：Pagefind 搜索、日历选择器、OG 图、**卡片版导出长图**（社交分享主力）、亮色主题、报告页阅读进度条、月报趋势图。

---

## 13. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| AI 产出字段漂移（少卡、错字段名） | 构建失败 | Zod 报错信息中文化；失败时线上仍是上一版，不影响用户 |
| 内容在 Git 里膨胀（图片） | clone 变慢 | 图片走 `public/` 压缩后入库，单张 < 200KB；超量再上对象存储 |
| 每日高频 commit 导致部署次数超限 | 部署排队 | 免费版够用（每天 1~3 次）；批量提交可合并 |
| Vercel 国内访问抖动 | 首屏慢 | 见 10.6，产物可迁移 |
| 月报"累计涨幅"口径被质疑 | 信任问题 | 页面标注算法与偏差说明，不装精确 |
| 合规（个股观点） | 监管风险 | 违禁词校验 + 明确免责 + 不给买卖指令 |
| 单人维护断更 | 站点空窗 | 首页优雅降级到上一期；无交易日不显示空洞日期 |

---

## 14. 已确认的决策（v1.2，已落地）

| # | 决策 | 落地方式 |
|---|---|---|
| 1 | 详细报告**结构固定**：v1.2 为 5 章精简版；v1.3 起改为 **11 模块完整版**（市场整体概览 / 热度板块 / 资金流向 / 情绪与技术 / 个股亮点与风险 / 宏观与政策 / 情绪周期判断 / 机构与游资 / 龙头挖掘 / 次日推演 / 核心结论）。其中「宏观与政策」「机构与游资」为条件章节，有数据才写 | `scripts/check-content.mjs` 按 `structure` 字段分流校验：`full` 要求 9 个必需章节按序出现，`brief` 走旧的 5 章规则；缺章或乱序即 error/warn |
| 2 | 周末内容 **周日一篇覆盖周末** | `briefing.kind = weekend`，`coverage.from/to` 覆盖周六与周日，校验日期必须是周日 |
| 3 | 月报**含个股维度** | `monthly.stocks: { gainers, losers, hot }`，页面渲染涨跌两榜 + 高频异动；文案固定标注"不构成推荐" |
| 4 | 旧 HTML **直接清掉，不做归档** | `TradingInfos/`、`data/`、`index.html`、`review.html`、`404.html` 已删除；旧数据仅经 `migrate-legacy.mjs` 转成新格式 |

**实现偏差记录**（相对 v1.1 文字方案）：

- Astro 实际安装版本为 **7.4.1**，内容层 API 与 5.x 一致（`glob` loader + `generateId`），`z` 从 `astro/zod` 引入（Zod 4）。
- 未引入 `@astrojs/mdx`：长文用纯 Markdown 即可，少一个依赖。
- `briefing` / `monthly` 的列表页（`/briefing`、`/monthly`）v1.1 未列，已补上，否则导航无处可去。
- 旧数据里 `2026-06-03` 的「涨跌家数」是合并写法、成交额用「万亿」、北向是区间值，迁移脚本做了归一化（取区间下界 + 备注）。
- 现有两天只有卡片没有长文，因此 `/daily/2026-06-03` 正好跑通"报告缺失回落卡片视图"的降级路径。

**v1.3 结构升级（对齐实际产出的复盘报告）**

- 日报正文从 5 章精简版升级为 **11 模块完整版**，对应约 1.2 万字、40 张表的职业交易员复盘模板。
- frontmatter 新增 `session`（交易日性质）/ `perspective`（报告视角）/ `dataNote`（数据口径）/ `structure`（full·brief）/ `cycle`（情绪周期定位）/ `stance`（仓位结论）/ `scenarios`（次日情景，概率合计必须 100）。报告页据此在顶部渲染「周期 · 仓位」标签与情景概率条，不必再从正文里解析。
- 正文增强放在构建期：rehype 插件把 `<table>` 包进 `.table-wrap` 横向滚动容器，并给 `**+1.89%**` 这类强调加 `num-up` / `num-down`，按红涨绿跌渲染。
- **Astro 7 的坑**：`markdown.rehypePlugins` 已弃用且不生效，插件必须通过 `markdown.processor = unified({...})` 传入，并显式安装 `@astrojs/markdown-remark`。
- 历史内容（`2026-06-04`）标 `structure: brief`，继续走 5 章校验，不强行改写旧稿。
- 附录章节（数据来源说明、免责声明）不计入目录，也不参与"章节编号"校验。

下一步：确认布局后 `npm run build` → 推送到 main → Vercel 首次部署。
