import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/* ============================================================
   基础类型
   ============================================================ */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式必须是 YYYY-MM-DD');
const isoDateTime = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), '需要合法的 ISO 时间字符串');

/** 行内富文本白名单：只允许强调与换行，挡住 AI 产出的脏 HTML */
const inline = z
  .string()
  .max(180)
  .refine((s) => !/<(?!\/?(strong|em|br)\b)/i.test(s), '仅允许 <strong> <em> <br> 三种行内标签');

/** 语义色，不写死 hex；由 CSS 映射为红涨绿跌 */
const tone = z.enum(['up', 'down', 'gold', 'muted']);
const tagType = z.enum(['default', 'up', 'down', 'warn']);
const status = z.enum(['draft', 'published']);

const tag = z.object({ text: z.string().max(20), type: tagType.default('default') });

const indexQuote = z.object({
  name: z.string().max(12),
  value: z.number(),
  changePct: z.number(),
});

/* ============================================================
   卡片：7 种类型，按 type 判别
   ============================================================ */

const cardBase = {
  slot: z.number().int().min(1).max(8),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'id 只能是小写字母/数字/连字符'),
  title: z.string().max(20),
  subtitle: z.string().max(40).optional(),
  tags: z.array(tag).max(4).default([]),
};

const dashboard = z.object({
  ...cardBase,
  type: z.literal('dashboard'),
  indices: z.array(indexQuote).min(2).max(6),
  summary: inline,
});

const market = z.object({
  ...cardBase,
  type: z.literal('market'),
  turnover: z.object({
    value: z.number().positive(),
    change: z.number().optional(),
  }),
  advancers: z.number().int().nonnegative(),
  decliners: z.number().int().nonnegative(),
  limitUp: z.number().int().nonnegative(),
  limitDown: z.number().int().nonnegative(),
  limitUpSt: z.number().int().nonnegative().optional(),
  northbound: z.object({ value: z.number(), note: z.string().max(20).optional() }).optional(),
  extras: z
    .array(z.object({ label: z.string().max(12), value: z.string().max(16), tone: tone.default('muted') }))
    .max(4)
    .default([]),
});

const sectors = z.object({
  ...cardBase,
  type: z.literal('sectors'),
  direction: z.enum(['up', 'down']),
  items: z
    .array(
      z.object({
        name: z.string().max(10),
        changePct: z.number(),
        note: z.string().max(70).optional(),
      })
    )
    .length(5, '板块卡必须正好 5 行'),
});

const flow = z.object({
  ...cardBase,
  type: z.literal('flow'),
  inflow: z.array(z.object({ name: z.string().max(10), amount: z.number().positive() })).max(5),
  outflow: z.array(z.object({ name: z.string().max(10), amount: z.number().negative() })).max(5),
  northbound: z
    .object({
      rows: z
        .array(z.object({ label: z.string().max(14), value: z.string().max(22), tone: tone.default('muted') }))
        .max(5),
    })
    .optional(),
  warning: z.string().max(90).optional(),
});

const spotlight = z.object({
  ...cardBase,
  type: z.literal('spotlight'),
  items: z
    .array(
      z.object({
        kind: z.enum(['leader', 'flash', 'risk']),
        label: z.string().max(10),
        title: z.string().max(50),
        note: z.string().max(60).optional(),
      })
    )
    .min(1)
    .max(4),
});

const thesis = z.object({
  ...cardBase,
  type: z.literal('thesis'),
  headline: inline,
  note: inline.optional(),
});

const watchlist = z.object({
  ...cardBase,
  type: z.literal('watchlist'),
  forDate: isoDate.optional(),
  items: z
    .array(z.object({ text: z.string().max(40), note: z.string().max(60).optional() }))
    .min(1)
    .max(8),
  footer: z.string().max(90).optional(),
});

const card = z.discriminatedUnion('type', [
  dashboard,
  market,
  sectors,
  flow,
  spotlight,
  thesis,
  watchlist,
]);

/* ============================================================
   dailyCards：快简版（8 张卡）
   ============================================================ */

const dailyCards = defineCollection({
  loader: glob({
    pattern: '*/cards.json',
    base: './src/content/daily',
    generateId: ({ entry }) => entry.split('/')[0], // 2026-06-04/cards.json → 2026-06-04
  }),
  schema: z
    .object({
      date: isoDate,
      status: status.default('draft'),
      title: z.string().max(30),
      summary: z.string().max(60),
      tags: z.array(z.string().max(10)).max(6).default([]),
      cards: z.array(card).length(8, '每日复盘必须是 8 张卡'),
      sources: z.array(z.string()).default(['东方财富Choice', '同花顺iFinD', 'Wind']),
      publishedAt: isoDateTime.optional(),
      updatedAt: isoDateTime.optional(),
    })
    .superRefine((val, ctx) => {
      const slots = val.cards.map((c) => c.slot).sort((a, b) => a - b);
      if (slots.join(',') !== '1,2,3,4,5,6,7,8') {
        ctx.addIssue({ code: 'custom', message: 'cards 的 slot 必须恰好是 1~8 各一次' });
      }

      const types = val.cards.map((c) => c.type);
      for (const t of ['dashboard', 'market', 'flow', 'spotlight', 'thesis', 'watchlist'] as const) {
        const n = types.filter((x) => x === t).length;
        if (n !== 1) {
          ctx.addIssue({ code: 'custom', message: `卡片类型 ${t} 必须且只能有 1 张，当前 ${n} 张` });
        }
      }
      if (types.filter((t) => t === 'sectors').length !== 2) {
        ctx.addIssue({ code: 'custom', message: 'sectors 卡必须恰好 2 张（领涨 / 领跌）' });
      }

      for (const c of val.cards) {
        if (c.type === 'sectors') {
          const bad = c.items.filter((i) => (c.direction === 'up' ? i.changePct < 0 : i.changePct > 0));
          if (bad.length) {
            ctx.addIssue({
              code: 'custom',
              message: `sectors[${c.id}] 存在与 direction 相反的涨跌幅：${bad.map((b) => b.name).join('、')}`,
            });
          }
        }
      }
    }),
});

/* ============================================================
   dailyReport：详细报告（长文，11 模块）
   ============================================================ */

/** 情绪周期档位：冰点 → 修复 → 发酵 → 高潮 → 分歧 → 退潮 → 混沌 */
const cycleStage = z.enum(['冰点', '修复', '发酵', '高潮', '分歧', '退潮', '混沌']);

const dailyReport = defineCollection({
  loader: glob({
    pattern: '*/report.md',
    base: './src/content/daily',
    generateId: ({ entry }) => entry.split('/')[0],
  }),
  schema: z.object({
    date: isoDate,
    status: status.default('draft'),
    title: z.string().max(60),
    summary: z.string().max(120),
    deck: z.string().max(200).optional(),
    tags: z.array(z.string().max(10)).max(6).default([]),

    /** 交易日性质，一句话定性（如「11月收官日 · 政策底确认后的第二根放量长阳」） */
    session: z.string().max(80).optional(),
    /** 报告视角，页面正文顶部展示 */
    perspective: z.string().max(40).default('职业交易员（量化 + 机构投研）'),
    /** 数据口径说明，冲突口径在此集中披露 */
    dataNote: z.string().max(240).optional(),

    /** full = 11 模块完整版；brief = 五章精简版（历史内容） */
    structure: z.enum(['full', 'brief']).default('full'),

    /** 3 秒速览：3~5 条 */
    keyPoints: z.array(z.string().max(70)).min(3).max(5),

    /** 情绪周期定位，驱动首页与速览区的标签 */
    cycle: z
      .object({
        stage: cycleStage,
        day: z.number().int().min(1).max(60).optional(),
        note: z.string().max(40).optional(),
      })
      .optional(),

    /** 仓位框架结论 */
    stance: z
      .object({
        position: z.string().max(10),
        cash: z.string().max(10).optional(),
        level: z.enum(['aggressive', 'neutral', 'defensive']).default('neutral'),
      })
      .optional(),

    /** 次日情景推演，概率合计必须 100（由 check-content 校验） */
    scenarios: z
      .array(
        z.object({
          name: z.string().max(24),
          probability: z.number().int().min(0).max(100),
          trigger: z.string().max(80).optional(),
        })
      )
      .max(4)
      .optional(),

    author: z.string().max(20).default('市场纪事'),
    publishedAt: isoDateTime.optional(),
    updatedAt: isoDateTime.optional(),
  }),
});

/* ============================================================
   briefing：周末 / 假期资讯（周日一篇覆盖周末）
   ============================================================ */

const briefing = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/briefing' }),
  schema: z.object({
    date: isoDate,
    kind: z.enum(['weekend', 'holiday', 'premarket']).default('weekend'),
    status: status.default('draft'),
    title: z.string().max(40),
    summary: z.string().max(90),
    tags: z.array(z.string().max(10)).max(6).default([]),
    coverage: z.object({ from: isoDate, to: isoDate }),
    news: z
      .array(
        z.object({
          headline: z.string().max(60),
          source: z.string().max(20).optional(),
          impact: z.enum(['bullish', 'bearish', 'neutral']),
          sectors: z.array(z.string().max(8)).max(3).default([]),
          note: z.string().max(90).optional(),
          url: z.string().max(300).optional(),
        })
      )
      .min(3),
    watch: z.array(z.string().max(40)).max(6).default([]),
    publishedAt: isoDateTime.optional(),
    updatedAt: isoDateTime.optional(),
  }),
});

/* ============================================================
   monthly：月报（自动聚合 + 手写观点 + 个股维度）
   ============================================================ */

const stockRow = z.object({
  name: z.string().max(12),
  code: z.string().max(10).optional(),
  changePct: z.number(),
  theme: z.string().max(16).optional(),
  note: z.string().max(40).optional(),
});

const monthly = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/monthly' }),
  schema: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/, '月份格式必须是 YYYY-MM'),
    status: status.default('draft'),
    title: z.string().max(40),
    summary: z.string().max(90),
    tags: z.array(z.string().max(10)).max(6).default([]),
    stocks: z
      .object({
        gainers: z.array(stockRow).max(10).default([]),
        losers: z.array(stockRow).max(10).default([]),
        hot: z
          .array(
            z.object({
              name: z.string().max(12),
              code: z.string().max(10).optional(),
              tags: z.array(z.string().max(8)).max(3).default([]),
              note: z.string().max(40).optional(),
            })
          )
          .max(10)
          .default([]),
      })
      .optional(),
    publishedAt: isoDateTime.optional(),
    updatedAt: isoDateTime.optional(),
  }),
});

export const collections = { dailyReport, dailyCards, briefing, monthly };
