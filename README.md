# 市场纪事 · Market Chronicle

**A股每日行情复盘站点** — 结构化的每日市场快照，助你快速掌握盘面脉络。

## 站点概览

- **首页** (`/`) — 所有复盘日期的索引列表，高亮最新日期
- **复盘详情** (`/date/2026-06-04`) — 当日 8 张行情卡片轮播
- **数据驱动** — 所有内容由 `data/` 目录下的 JSON 文件驱动

## 快速开始

本地无需构建工具，直接使用任意 HTTP 服务器即可：

```bash
# 使用 Python
python -m http.server 8080

# 或使用 Node.js
npx serve .
```

访问 `http://localhost:8080` 即可浏览。

## 目录结构

```
/
├── index.html               # 首页 — 日期列表索引
├── review.html              # 复盘详情页 — 卡片轮播
├── 404.html                 # 404 页面
├── vercel.json              # Vercel 部署配置
│
├── data/                    # 数据文件（JSON）
│   ├── index.json           #   — 日期索引元数据
│   ├── 2026-06-03.json      #   — 2026-06-03 复盘数据
│   └── 2026-06-04.json      #   — 2026-06-04 复盘数据
│
├── assets/
│   ├── css/main.css         # 全局设计系统
│   └── js/
│       ├── data.js          # 数据加载层
│       ├── carousel.js      # 轮播引擎
│       └── app.js           # 应用逻辑
│
└── TradingInfos/            # 原始 HTML 文件归档
```

## 添加新日期

1. 创建 `data/YYYY-MM-DD.json`，按 schema 填写当日行情数据
2. 在 `data/index.json` 的 `dates` 数组中插入新条目，确保 `prevDate`/`nextDate` 链正确
3. 推送到 GitHub，Vercel 自动部署

## 部署

### Vercel（推荐）

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new)

1. 将仓库导入 Vercel
2. 框架预设选择 **Static**
3. 部署完成即可访问

### Cloudflare Pages

1. 连接 GitHub 仓库
2. 构建命令留空（纯静态）
3. 输出目录：`/`

## 技术栈

- 纯静态 HTML/CSS/JS（零构建，零依赖）
- 数据驱动渲染（JSON → DOM）
- Vercel Rewrites（clean URL 支持 `/date/:slug`）
- 响应式设计（桌面 / 平板 / 手机）

## 设计语言

- **风格**：深色财经 · 数据驱动 · 编辑质感
- **主色**：金色 `#d4a853` / 深空蓝 `#070b15`
- **涨跌色**：红涨 `#ef4444` / 绿跌 `#22c55e`（A 股惯例）
- **字体**：Noto Serif SC（标题）+ JetBrains Mono（数据）+ Noto Sans SC（正文）

## 免责声明

本站点所有数据来源于公开市场信息，仅供参考学习，不构成任何投资建议。
市场有风险，投资需谨慎。

---

&copy; 2026 Market Chronicle
