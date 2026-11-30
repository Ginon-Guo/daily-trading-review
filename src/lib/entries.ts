import { getCollection, type CollectionEntry } from 'astro:content';

const INCLUDE_DRAFTS = import.meta.env.INCLUDE_DRAFTS === '1';

const visible = (e: { data: { status: 'draft' | 'published' } }) =>
  INCLUDE_DRAFTS || e.data.status === 'published';

export type ReportEntry = CollectionEntry<'dailyReport'>;
export type CardsEntry = CollectionEntry<'dailyCards'>;
export type BriefingEntry = CollectionEntry<'briefing'>;
export type MonthlyEntry = CollectionEntry<'monthly'>;

/** 一个交易日的两档产物，任一可为 null */
export type DayBundle = {
  date: string;
  report: ReportEntry | null;
  cards: CardsEntry | null;
};

/** 取某一天：报告 + 卡片。缺哪个就是 null，绝不抛错 */
export async function getDay(date: string): Promise<DayBundle | null> {
  const [reports, cards] = await Promise.all([
    getCollection('dailyReport', (e) => visible(e) && e.id === date),
    getCollection('dailyCards', (e) => visible(e) && e.id === date),
  ]);
  if (!reports.length && !cards.length) return null;
  return { date, report: reports[0] ?? null, cards: cards[0] ?? null };
}

/** 全部交易日，倒序；两个集合取并集，同一天只出现一次 */
export async function listDays(): Promise<DayBundle[]> {
  const [reports, cards] = await Promise.all([
    getCollection('dailyReport', visible),
    getCollection('dailyCards', visible),
  ]);
  const dates = [...new Set([...reports.map((e) => e.id), ...cards.map((e) => e.id)])].sort().reverse();
  return dates.map((date) => ({
    date,
    report: reports.find((e) => e.id === date) ?? null,
    cards: cards.find((e) => e.id === date) ?? null,
  }));
}

export async function listCardsInMonth(month: string): Promise<CardsEntry[]> {
  const cards = await getCollection('dailyCards', visible);
  return cards.filter((e) => e.id.startsWith(month)).sort((a, b) => a.id.localeCompare(b.id));
}

export async function listAllCards(): Promise<CardsEntry[]> {
  const cards = await getCollection('dailyCards', visible);
  return cards.sort((a, b) => a.id.localeCompare(b.id));
}

export async function latestDay(): Promise<DayBundle | null> {
  return (await listDays())[0] ?? null;
}

/** 上一期 / 下一期交易日 */
export async function neighbours(date: string): Promise<{ prev: DayBundle | null; next: DayBundle | null }> {
  const days = await listDays();
  const i = days.findIndex((d) => d.date === date);
  return { prev: days[i + 1] ?? null, next: days[i - 1] ?? null };
}

export async function listBriefings(): Promise<BriefingEntry[]> {
  const list = await getCollection('briefing', visible);
  return list.sort((a, b) => b.id.localeCompare(a.id));
}

export async function getBriefing(id: string): Promise<BriefingEntry | null> {
  const list = await getCollection('briefing', (e) => visible(e) && e.id === id);
  return list[0] ?? null;
}

export async function listMonthly(): Promise<MonthlyEntry[]> {
  const list = await getCollection('monthly', visible);
  return list.sort((a, b) => b.id.localeCompare(a.id));
}

export async function getMonthly(id: string): Promise<MonthlyEntry | null> {
  const list = await getCollection('monthly', (e) => visible(e) && e.id === id);
  return list[0] ?? null;
}

/** 跨类型时间线：日报 / 周末 / 月报混排，供首页与 RSS */
export type TimelineItem =
  | { kind: 'daily'; date: string; title: string; summary: string; href: string; tags: string[] }
  | { kind: 'briefing'; date: string; title: string; summary: string; href: string; tags: string[] }
  | { kind: 'monthly'; date: string; title: string; summary: string; href: string; tags: string[] };

export async function timeline(limit = 60): Promise<TimelineItem[]> {
  const [days, briefings, monthlies] = await Promise.all([listDays(), listBriefings(), listMonthly()]);
  const items: TimelineItem[] = [
    ...days.map((d) => ({
      kind: 'daily' as const,
      date: d.date,
      title: (d.report?.data.title ?? d.cards?.data.title) as string,
      summary: (d.report?.data.summary ?? d.cards?.data.summary) as string,
      href: `/daily/${d.date}`,
      tags: (d.report?.data.tags ?? d.cards?.data.tags ?? []) as string[],
    })),
    ...briefings.map((b) => ({
      kind: 'briefing' as const,
      date: b.data.date,
      title: b.data.title,
      summary: b.data.summary,
      href: `/briefing/${b.id}`,
      tags: b.data.tags,
    })),
    ...monthlies.map((m) => ({
      kind: 'monthly' as const,
      date: `${m.data.month}-01`,
      title: m.data.title,
      summary: m.data.summary,
      href: `/monthly/${m.data.month}`,
      tags: m.data.tags,
    })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** 标签 → 期数，用于 /tags/[tag] */
export async function allTags(): Promise<Map<string, TimelineItem[]>> {
  const items = await timeline(1000);
  const map = new Map<string, TimelineItem[]>();
  for (const it of items) {
    for (const t of it.tags ?? []) {
      if (!map.has(t)) map.set(t, []);
      map.get(t)!.push(it);
    }
  }
  return map;
}

/** 日期索引：给日历用，产物而非源文件 */
export async function dateIndex() {
  const days = await listDays();
  return days.map((d) => ({
    date: d.date,
    hasReport: Boolean(d.report),
    hasCards: Boolean(d.cards),
  }));
}
