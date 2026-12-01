# 市场纪事 · Market Chronicle

A 股行情复盘站。每个交易日一份**详细报告** + 一套**卡片速览**，每周日一篇**周末要闻**，每月一份**月度报告**。

- 站点：Astro 静态输出，零前端框架、零数据库
- 内容：仓库里的文件就是数据库，新增一期 = 加文件 + push
- 校验：Zod + 语义规则脚本，内容不合格构建失败，线上保持上一版
- 部署：Vercel（纯静态产物，可直接迁移到任意 CDN）

## 内容结构

| 类型 | 路径 | 说明 |
|---|---|---|
| 详细报告 | `src/content/daily/<date>/report.md` | 长文，11 个固定模块（宏观政策 / 机构游资为条件章节） |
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
npm run check      # 内容规则校验（构建前自动跑）
npm run build      # check + astro build → dist/
npm run check:dist # 产物校验（构建后跑，查页面与 sitemap）
npm run indexnow   # 部署完成后把 sitemap 推给 Bing / Yandex 等
npm run preview    # 预览 dist
```

截图巡检（需要本机 Edge）：

```bash
npm run preview                              # 另开一个终端
BASE=http://127.0.0.1:4322 npm run shot
```

## 新增一期

日常走技能产出，一条命令搬运：

```bash
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘"            # 正式写入
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --dry-run  # 只看会写什么
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --force
```

`--src` 指向技能工作区（含 `daily_reports/` 与 `daily_cards/`），不给就用当前目录。
输出固定落在**本仓库**的 `src/content/daily/<date>/`，所以从任意目录执行都可以；
`--out` 可改，但改成仓库外就不会自动跑内容检查了。

`scripts/publish.mjs` 做四件事：解析报告末尾的 `site-meta` 元数据块 → 生成 frontmatter →
搬运 `cards.json` → 跑内容检查。**任何一步不合格都会在写文件前失败**（比如 `scenarios`
概率合计不是 100、`cards` 不是 8 张、`outflow` 金额写成正数）。

| 参数 | 作用 |
|---|---|
| `--date` | 必填，`20261130` 或 `2026-11-30` |
| `--src` | 技能工作区根目录，默认当前目录 |
| `--out` | 输出目录，默认 `src/content/daily` |
| `--report` / `--cards` | 显式指定源文件，跳过自动查找 |
| `--status draft` | 先落草稿，确认后再改 `published` |
| `--dry-run` | 只打印，不落盘 |
| `--force` | 覆盖已存在的日期目录（默认拒绝，防止手改被冲掉） |
| `--commit` | 校验通过后自动 `git add` + `git commit` |
| `--build` | 额外跑一次完整构建（Zod schema 只在构建期校验） |
| `--no-verify` | 跳过内容检查 |

手动新增也可以：

1. 新建 `src/content/daily/2026-06-05/cards.json`，8 张卡，`slot` 必须是 1–8
2. 同目录新建 `report.md`，frontmatter 填 `date/title/summary/keyPoints`，正文按 11 模块结构写
3. `npm run check` 通过后 push，Vercel 自动构建

完整操作手册（参数、校验规则、常见失败、回滚）见 [docs/publish-guide.md](docs/publish-guide.md)。

**约定**：数值一律存数字（`4057.78` 而不是 `"4057.78"`）；涨跌方向、条形宽度、星期、上/下期、
阅读时长全部由程序推导，不手写。格式化集中在 `src/lib/format.ts`。

## 质量守门

三道关，层层往下，任一处失败线上保持上一版：

| 关卡 | 谁在管 | 管什么 |
|---|---|---|
| 结构 | `src/content.config.ts`（Zod） | frontmatter 字段、枚举、卡片判别联合 |
| 语义 | `scripts/check-content.mjs` | 章节顺序与编号、字数、卡片分布、概率合计、违禁词 |
| 产物 | `scripts/check-dist.mjs` | 页面是否真的生成、sitemap 有无漏收或错收、卡片页 `noindex` 是否落地 |

`.github/workflows/ci.yml` 在 push 到 `main` 和所有 PR 上跑 `npm ci → npm run build → npm run check:dist`，
构建命令与 Vercel 完全一致，所以 CI 绿了就等于线上能构建。**CI 只做守门，不负责部署**，部署由 Vercel
监听 `main` 自动完成。

产物校验里有两条专门盯收录规则，改 `astro.config.mjs` 的 sitemap filter 时容易被它们拦下来：

- `/daily/<date>/cards` 属于详细报告的附属视图，必须 `noindex` 且不进 sitemap
- sitemap 里的每条 URL 都必须有对应的静态文件，反之亦然

## 搜索引擎

`robots.txt` 动态生成并声明 sitemap 地址；`public/<key>.txt` 是 IndexNow 的归属证明文件。
发布并部署完成后跑 `npm run indexnow`，URL 会在几分钟内被 Bing / Yandex / Naver 收录（不覆盖百度）。

各平台的后台提交与验证步骤见 [docs/seo-submit.md](docs/seo-submit.md)。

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
├─ check-content.mjs     # 内容 CI（语义 + 卡片结构）
├─ check-dist.mjs        # 产物 CI（页面存在 + sitemap 收录）
├─ indexnow.mjs          # 主动推送 URL 给搜索引擎
├─ publish.mjs           # 技能产物 → content/ 搬运
├─ migrate-legacy.mjs    # 旧 data/*.json 一次性迁移
└─ shot.mjs              # Playwright 截图巡检
.github/workflows/ci.yml # 守门：check + build + 产物校验
```

## 设计语言

深色财经 · 编辑质感。主色金 `#d4a853`，底色 `#070b15`；
**涨红 `#ef4444` / 跌绿 `#22c55e`**（A 股惯例）；标题 Noto Serif SC，数据 JetBrains Mono。

## 免责声明

本站所有内容仅为公开市场信息的整理与复盘记录，**不构成任何投资建议**，
不提供买卖指令，不承诺收益。市场有风险，投资需谨慎。

&copy; 2026 市场纪事
