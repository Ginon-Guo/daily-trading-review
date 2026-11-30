# 市场纪事 · Market Chronicle

A 股行情复盘站。每个交易日一份**详细报告** + 一套**卡片速览**，每周日一篇**周末要闻**，每月一份**月度报告**。

- 站点：Astro 静态输出，零前端框架、零数据库
- 内容：仓库里的文件就是数据库，新增一期 = 加文件 + push
- 校验：Zod + 语义规则脚本，内容不合格构建失败，线上保持上一版
- 部署：Vercel（纯静态产物，可直接迁移到任意 CDN）

## 内容结构

| 类型 | 路径 | 说明 |
|---|---|---|
| 详细报告 | `src/content/daily/<date>/report.md` | 长文，5 个固定章节，约 1,500–2,500 字 |
| 卡片速览 | `src/content/daily/<date>/cards.json` | 8 张卡，结构化数据，一屏滑完 |
| 周末要闻 | `src/content/briefing/<date>.md` | 周日一篇，覆盖周六日，含下周关注 |
| 月度报告 | `src/content/monthly/<yyyy-mm>.md` | 统计自动算，观点手写，含个股榜单 |

**两个产物互相独立**：只有卡片时 `/daily/<date>` 正常访问（回落为卡片视图并提示"报告撰写中"）；
只有报告时不生成卡片页。这样收盘先出速览、晚上补长文，也不会让分享出去的链接 404。

## 路由

| 路径 | 内容 |
|---|---|
| `/` | 最新一期 + 最近发布 |
| `/daily/<date>` | 详细报告（无报告时回落卡片） |
| `/daily/<date>/cards` | 卡片速览（`noindex`，不参与收录） |
| `/briefing`、`/briefing/<date>` | 周末要闻 |
| `/monthly`、`/monthly/<yyyy-mm>` | 月度报告 |
| `/archive`、`/archive/<yyyy-mm>` | 归档 |
| `/rss.xml`、`/sitemap-index.xml` | 订阅与站点地图 |

## 本地开发

```bash
npm install
npm run dev      # http://localhost:4321
npm run check    # 内容规则校验（构建前自动跑）
npm run build    # check + astro build → dist/
npm run preview  # 预览 dist
```

截图巡检（需要本机 Edge）：

```bash
npm run preview                              # 另开一个终端
BASE=http://127.0.0.1:4322 npm run shot
```

## 新增一期

1. 新建 `src/content/daily/2026-06-05/cards.json`，8 张卡，`slot` 必须是 1–8
2. 同目录新建 `report.md`，frontmatter 填 `date/title/summary/keyPoints`，正文含 5 个 `##` 固定章节
3. `npm run check` 通过后 push，Vercel 自动构建

**约定**：数值一律存数字（`4057.78` 而不是 `"4057.78"`）；涨跌方向、条形宽度、星期、上/下期、
阅读时长全部由程序推导，不手写。格式化集中在 `src/lib/format.ts`。

## 目录

```
src/
├─ content.config.ts     # schema 唯一来源（Zod）
├─ content/              # 内容（文件即数据库）
├─ lib/
│  ├─ entries.ts         # 唯一读取入口：getDay / listDays / neighbours
│  ├─ aggregate.ts       # 月报聚合
│  ├─ format.ts          # 格式化 + 派生计算
│  └─ seo.ts             # meta / JSON-LD
├─ components/           # 7 种卡片 + 轮播 + 列表
├─ layouts/Base.astro
├─ pages/
└─ styles/               # tokens.css + global.css
scripts/
├─ check-content.mjs     # 内容 CI
├─ migrate-legacy.mjs    # 旧 data/*.json 一次性迁移
└─ shot.mjs              # Playwright 截图巡检
```

## 设计语言

深色财经 · 编辑质感。主色金 `#d4a853`，底色 `#070b15`；
**涨红 `#ef4444` / 跌绿 `#22c55e`**（A 股惯例）；标题 Noto Serif SC，数据 JetBrains Mono。

## 免责声明

本站所有内容仅为公开市场信息的整理与复盘记录，**不构成任何投资建议**，
不提供买卖指令，不承诺收益。市场有风险，投资需谨慎。

&copy; 2026 市场纪事
