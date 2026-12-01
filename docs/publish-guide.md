# 每日复盘发布指南

把本机技能产出的日报推送上线（`trading-review.ginonhub.com`）的操作手册。

> 本文按 2026-12-01 首期真实内容的上线过程校准，命令与报错文案均取自当前代码。
> 相关实现：`scripts/publish.mjs`、`scripts/check-content.mjs`、`src/content.config.ts`。

## 全流程

```
技能产出                发布脚本                 构建校验              上线
─────────              ─────────              ─────────            ─────
报告 .md     ──┐
               ├──→  publish.mjs  ──→  content/  ──→  CI  ──→  Vercel
8 卡 .json   ──┘      解析 + 校验                          自动部署
```

一共三步：**搬进仓库 → 提交 → 推送**。中间所有校验都是自动的，不需要手动跑构建。

## 一、技能产出的两个文件

| 文件 | 位置 | 作用 |
|:---|:---|:---|
| `YYYYMMDDA股复盘报告.md` | `<技能工作区>/daily_reports/` | 详细报告，11 模块，末尾必须带 `site-meta` 块 |
| `YYYYMMDD_cards.json` | `<技能工作区>/daily_cards/` | 快简版 8 张卡的结构化数据 |

本机技能工作区是 `E:/workbuddy-space/每日复盘`，下文的 `--src` 都指向它。

**报告末尾的 `site-meta` 块**是发布脚本唯一的机器输入，规范见
`~/.workbuddy/skills/a-share-daily/references/report_analyze.md`。要点：

- 只有一个块，且必须在文末（免责声明之后）
- 块内是纯 JSON：双引号、无注释、无尾逗号、数值不加引号
- `keyPoints` 3~5 条，每条 ≤ 70 字
- `scenarios` 概率**合计必须正好 100**
- `cycle.stage` 只能是：冰点 / 修复 / 发酵 / 高潮 / 分歧 / 退潮 / 混沌

**卡片 JSON** 的硬约束（`scripts/check-content.mjs` 会逐条查）：

- 正好 8 张，`slot` 必须是 1~8 各一次
- 类型分布：`dashboard`/`market`/`flow`/`spotlight`/`thesis`/`watchlist` 各 1 张，`sectors` 恰好 2 张
- `sectors` 必须正好 5 行，且涨跌幅符号与 `direction` 一致（`up` 全正、`down` 全负）
- `flow.inflow` 金额为正、`outflow` 金额为负
- `market.turnover.value` 为正数，单位亿元

> 布局经验：`dashboard` 的指数条目**最多放 4 个**。放 5~6 个时移动端卡片高度固定，
> 会把底部摘要挤掉；北证50、科创综指这类补充指数写进 `summary` 文案即可。

## 二、一条命令进站

```bash
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘"
```

先看会写什么，不落盘：

```bash
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --dry-run
```

覆盖已存在的日期（默认拒绝，防止手改被冲掉）：

```bash
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --force
```

输出固定落在**本仓库**的 `src/content/daily/<YYYY-MM-DD>/`，所以从任意目录执行都可以。

### 参数

| 参数 | 作用 |
|:---|:---|
| `--date` | 必填，`20261201` 或 `2026-12-01` |
| `--src` | 技能工作区根目录，默认当前目录 |
| `--out` | 输出目录，默认本仓库 `src/content/daily`；改到仓库外会跳过自动校验 |
| `--report` / `--cards` | 显式指定源文件，跳过按日期自动查找 |
| `--status draft` | 先落草稿，确认后再改 `published` |
| `--published-at` | 覆盖发布时间，默认 `<date>T20:30:00+08:00` |
| `--dry-run` | 只打印计划，不写文件 |
| `--force` | 覆盖已存在的日期目录 |
| `--commit` | 校验通过后自动 `git add` + `git commit`（不含 push） |
| `--build` | 额外跑一次完整构建，用 Zod 校验卡片字段类型 |
| `--no-verify` | 跳过内容检查（不建议） |

### 脚本内部做四件事

1. 解析报告末尾的 `site-meta` 块，剔除该块后写出正文
2. 生成 frontmatter（`title`/`summary`/`cycle`/`stance`/`scenarios` 等）
3. 搬运 `cards.json` 到同目录
4. 跑 `check-content.mjs`

**任何一步不合格都会在写文件前失败**，仓库里不会留下半成品。

## 三、提交与推送

```bash
git add src/content/daily/2026-12-01
git commit -m "content(daily): 2026-12-01"
```

本机访问 GitHub 需要走代理：

```bash
git -c http.proxy=http://127.0.0.1:7897 push origin main
```

推送后自动发生两件事，不需要人工干预：

- **GitHub Actions**（`.github/workflows/ci.yml`）跑 `npm ci → npm run build → npm run check:dist`
- **Vercel** 监听 `main` 自动构建部署

CI 只做守门，部署由 Vercel 完成。CI 挂了线上保持上一版。

## 四、上线验证

部署大约 30~60 秒。逐条对一遍：

| 检查 | 地址 | 期望 |
|:---|:---|:---|
| 首页 | `/` | 顶部出现当日报告与卡片入口 |
| 详细报告 | `/daily/2026-12-01` | 200，标题与 `site-meta.title` 一致 |
| 快简版 | `/daily/2026-12-01/cards` | 200，`meta robots` 为 `noindex, follow` |
| 归档 | `/archive/2026-12` | 当月能看到该日 |
| sitemap | `/sitemap-0.xml` | 含 `/daily/2026-12-01`，**不含** `/cards` |
| RSS | `/rss.xml` | 含当日条目 |

命令行快速核对：

```bash
curl -s https://trading-review.ginonhub.com/daily/2026-12-01 | grep -o "<title>[^<]*</title>"
curl -s https://trading-review.ginonhub.com/daily/2026-12-01/cards | grep -o 'name="robots" content="[^"]*"'
```

## 五、常见失败

| 报错 | 原因 | 处理 |
|:---|:---|:---|
| `报告里没有 site-meta 元数据块` | 报告是技能升级前产出的，或块被写坏 | 按规范在文末补块，见第六节 |
| `site-meta 不是合法 JSON` | 尾逗号、单引号、注释 | 按提示的出错位置附近修正 |
| `scenarios 概率合计是 98，必须等于 100` | 情景概率没配平 | 调整到加起来正好 100 |
| `cards 必须是 8 张，当前 7 张` | 卡片缺失 | 补齐到 8 张，`slot` 1~8 |
| `涨跌幅与 direction=down 矛盾：XX` | 领跌卡里混进了上涨板块 | 改成负值或换板块 |
| `命中合规违禁词：「目标价」` | 正文用了荐股话术 | 改写为中性表述，见下 |
| `缺少必需章节：资金流向` | 11 模块缺章或被改了标题 | 补齐章节，标题里要含章节名 |
| Zod 报 `Invalid enum value` | `cycle.stage` 等枚举写错 | 只在允许值里选；这类错误只在 `--build` 或 CI 里暴露 |

**违禁词清单**：建议买入、建议卖出、强烈推荐、必涨、稳赚、目标价、抄底必、闭眼买、保底收益、翻倍。

> 注意 `astro sync` 不校验 content schema，别拿它当关口。Zod 只在 `astro build` 时生效，
> 所以卡片字段类型的问题要加 `--build` 或等 CI 才能发现。

## 六、异常处理：产物缺件

2026-12-01 这期就遇到了：报告生成于 22:54，而 skill 的 `site-meta` 规范 23:17 才写完，
于是报告里既没有元数据块，`daily_cards/` 里也没有 JSON。dry-run 直接报
`报告里没有 site-meta 元数据块`。

处理办法是补齐这两样，再带 `--force` 重跑：

1. 从报告正文提取 `title`/`summary`/`keyPoints`/`cycle`/`stance`/`scenarios`，按字段表写块
2. 按 7 种卡片的判别联合手写 8 卡 JSON（可直接参照 `src/content/daily/2026-11-30/cards.json`）
3. `npm run publish -- --date 20261201 --src "..." --force`
4. `npx astro build --outDir dist-verify` 验证 schema（这一步才是卡片字段的真正闸门）

从 2026-12-02 起技能产物自带这两样，正常情况下不需要手工补。

## 七、回滚

单个日期下线：

```bash
git revert <commit>     # 推荐，保留历史
# 或
git rm -r src/content/daily/2026-12-01 && git commit -m "revert: 下线 2026-12-01"
```

Vercel 会重新构建，上一版内容随之消失。只想临时隐藏就把 frontmatter 的
`status` 改成 `draft`，页面与 sitemap 都不再收录。

## 附：一页速查

```bash
# 发布
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘"

# 只看计划
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --dry-run

# 覆盖重发
npm run publish -- --date 20261201 --src "E:/workbuddy-space/每日复盘" --force

# 本地完整验证
npx astro build --outDir dist-verify && node scripts/check-dist.mjs --dist dist-verify

# 提交推送
git add src/content/daily/2026-12-01 && git commit -m "content(daily): 2026-12-01"
git -c http.proxy=http://127.0.0.1:7897 push origin main
```
