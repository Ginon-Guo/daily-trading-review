# 搜索引擎提交清单

站点：`https://trading-review.ginonhub.com`  
sitemap：`https://trading-review.ginonhub.com/sitemap-index.xml`（14 条，按日/月累积增长）  
robots：已放行全站，屏蔽 `/*/cards`（快简版是附属视图），并声明了 Sitemap 地址

## 一、哪些能自动，哪些必须手动

| 渠道                             | 方式                                   | 需要做的事            |
| :----------------------------- | :----------------------------------- | :--------------- |
| Bing / Yandex / Naver / Seznam | **IndexNow**（已实现，`npm run indexnow`） | 每次发布后跑一条命令       |
| Google                         | Search Console 后台提交 sitemap          | 一次性验证域名 + 提交     |
| Bing                           | Webmaster Tools 提交 sitemap           | 一次性（可用 GSC 一键导入） |
| 百度                             | 搜索资源平台提交 sitemap                     | 一次性验证 + 提交，收录最慢  |

Google 与 Bing 都已废弃 sitemap ping（2023 年），没有"ping 一下就通知"的接口了；  
现在只有 IndexNow 是真正的推送通道，其余靠后台提交或爬虫自己发现。

## 二、IndexNow（已接好）

key 文件：`public/2edebc59fe1c69686b062264a7561221.txt`，内容与文件名相同。  
它不是密钥，只是归属证明，公开是设计如此。

```bash
npm run indexnow -- --dry-run   # 看会提交哪些 URL
npm run indexnow                # 提交
```

脚本行为：

1. 自动识别 `public/` 里的 key 文件
2. 从**线上** sitemap 拉取 URL（默认），或 `--dist dist` 从本地产物读
3. 提交前先访问 key 地址自检，访问不到就拒绝提交
4. POST 到 `https://api.indexnow.org/indexnow`，一次最多 1 万条

**顺序很重要**：必须在 Vercel 部署完成后再跑。提交了还没上线的 URL，  
引擎来抓会拿到 404，反而消耗抓取信任。

本机可直连 `api.indexnow.org`（不要挂代理，挂代理反而连不上）。

## 三、Google Search Console（一次性）

1. 打开 <https://search.google.com/search-console> ，用 Google 账号登录
2. 添加资源，选**网址前缀**，填 `https://trading-review.ginonhub.com`  
   （选"域名"资源需要改 DNS TXT，站点在 Vercel 上，能改但没必要）
3. 验证方式选 **HTML 文件**：下载 `googleXXXXXXXX.html`，放进仓库 `public/` 目录，  
   push 等部署完成（约 1 分钟），回到控制台点"验证"
   - 选 HTML 标记也行，把 `<meta>` 加进 `src/layouts/Base.astro` 的 `<head>`
4. 左侧 **索引 → 站点地图**，提交 `sitemap-index.xml`
5. 对新日报可以用 **网址检查** 手动"请求编入索引"，但每天有配额，日常不必

注意：Google 的 Indexing API 只对招聘信息和直播有效，普通文章用它没用，别折腾。

## 四、Bing Webmaster Tools（一次性）

1. 打开 <https://www.bing.com/webmasters> ，用 Microsoft 账号登录
2. 优先选 **从 Google Search Console 导入**，验证和 sitemap 会一起搬过来，最省事
3. 也可以手动添加站点 + 验证（同样支持 HTML 文件放 `public/`）
4. 确认 **站点地图** 里已有 `sitemap-index.xml`
5. 顺手打开 **IndexNow** 开关，之后 `npm run indexnow` 推送的 URL 会在这里显示接收记录

## 五、百度搜索资源平台（一次性，收录最慢）

1. 打开 <https://ziyuan.baidu.com> ，注册/登录百度账号
2. **用户中心 → 站点管理 → 添加站点**，填 `https://trading-review.ginonhub.com`
3. 验证方式选 **文件验证**：下载 `baidu_verify_XXXX.html` 放进 `public/`，push 后点验证
4. **普通收录 → sitemap**，提交 `https://trading-review.ginonhub.com/sitemap-index.xml`
5. 有余力就申请 **API 提交**（主动推送），需要配额，通过后可以接进发布流程
6. 下载 **自动推送 JS** 代码的话不建议接入：站点是纯静态、无客户端脚本，加它得不偿失

百度对新站收录慢是常态（数周起），靠的是持续更新 + 站内链接结构，不是提交动作。  
IndexNow 不覆盖百度。

## 六、提交后怎么验证

| 方法        | 操作                                          | 说明                    |
| :-------- | :------------------------------------------ | :-------------------- |
| GSC 覆盖率   | **索引 → 网页**                                 | 看"已编入索引"数量是否随日报增长     |
| GSC 网址检查  | 输入某篇日报 URL                                  | 显示"网址在 Google 上"即为已收录 |
| 搜索语法      | Google 搜 `site:trading-review.ginonhub.com` | 粗略看收录量，数据滞后           |
| 服务器日志     | Vercel 项目 → Logs，过滤 `Googlebot` / `Bingbot` | 最真实，能看到抓取频率           |
| robots 自检 | 访问 `/robots.txt`                            | 应含 `Sitemap:` 且不误封    |

## 七、每次发布后的固定动作

```bash
# 1. 发布 + 推送（见 docs/publish-guide.md）
npm run publish -- --date 20261202 --src "E:/workbuddy-space/每日复盘" --commit
git -c http.proxy=http://127.0.0.1:7897 push origin main

# 2. 等约 1 分钟部署完成，再推送收录
npm run indexnow
```

Google / Bing / 百度会各自按自己的节奏来抓，不需要每次手动催。

## 八、别做的事

- **不要买"快速收录""SEO 套餐"**：财经内容站是黑产重灾区，轻则无效重则被降权
- **不要为了收录堆关键词**：报告本身就带大量结构化表格，正文密度足够
- **不要给每篇日报加 `noindex` 之外的 robots 限制**：目前只有卡片页屏蔽，是对的
- **不要频繁改 URL 结构**：`/daily/:date` 已经稳定并被 sitemap 收录，改一次等于重新开始

