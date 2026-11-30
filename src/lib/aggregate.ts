import type { CardsEntry } from './entries';

type AnyCard = { type: string; [k: string]: any };

export type MonthlyStats = {
  month: string;
  tradingDays: number;
  expectedDays: number;
  coverage: number;
  indices: {
    name: string;
    start: number;
    end: number;
    changePct: number;
    high: number;
    low: number;
    partial: boolean;
  }[];
  upDays: number;
  downDays: number;
  flatDays: number;
  turnover: {
    total: number;
    avg: number;
    max: { date: string; value: number };
    min: { date: string; value: number };
  };
  limitUpTotal: number;
  limitDownTotal: number;
  sentimentAvg: number;
  sectors: { name: string; cumulative: number; appearDays: number }[];
  extremes: { best: { date: string; pct: number }; worst: { date: string; pct: number } };
};

const cardsOf = (entry: CardsEntry): AnyCard[] => entry.data.cards as AnyCard[];
const findCard = (entry: CardsEntry, type: string) => cardsOf(entry).find((c) => c.type === type);

/** 当月应有的交易日（周一至周五，不含节假日表） */
function weekdaysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let n = 0;
  for (let d = 1; d <= days; d++) {
    const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}

/**
 * 月报自动统计。只吃 dailyCards：报告是叙述，不参与计算。
 * 只有报告没有卡片的日子不进聚合，覆盖率会相应下降。
 */
export function monthlyStats(month: string, monthEntries: CardsEntry[], allEntries: CardsEntry[]): MonthlyStats {
  const entries = [...monthEntries].sort((a, b) => a.id.localeCompare(b.id));
  const prevMonth = shiftMonth(month, -1);
  const prevEntries = allEntries.filter((e) => e.id.startsWith(prevMonth)).sort((a, b) => a.id.localeCompare(b.id));

  const names = new Set<string>();
  for (const e of entries) {
    for (const idx of (findCard(e, 'dashboard')?.indices ?? []) as any[]) names.add(idx.name);
  }

  const indices = [...names].map((name) => {
    const series = entries
      .map((e) => {
        const idx = (findCard(e, 'dashboard')?.indices ?? []).find((i: any) => i.name === name);
        return idx ? { date: e.id, value: idx.value as number } : null;
      })
      .filter(Boolean) as { date: string; value: number }[];

    const prevLast = prevEntries
      .map((e) => (findCard(e, 'dashboard')?.indices ?? []).find((i: any) => i.name === name))
      .filter(Boolean)
      .pop();

    const start = prevLast ? (prevLast.value as number) : (series[0]?.value ?? 0);
    const end = series.at(-1)?.value ?? 0;
    return {
      name,
      start,
      end,
      changePct: start ? (end / start - 1) * 100 : 0,
      high: series.length ? Math.max(...series.map((s) => s.value)) : 0,
      low: series.length ? Math.min(...series.map((s) => s.value)) : 0,
      partial: !prevLast,
    };
  });

  const sh = entries.map((e) => {
    const idx = (findCard(e, 'dashboard')?.indices ?? []).find((i: any) => i.name === '上证指数');
    return { date: e.id, pct: idx ? (idx.changePct as number) : 0 };
  });

  const upDays = sh.filter((d) => d.pct > 0).length;
  const downDays = sh.filter((d) => d.pct < 0).length;

  const turnovers = entries.map((e) => ({
    date: e.id,
    value: (findCard(e, 'market')?.turnover?.value ?? 0) as number,
  }));
  const sortedT = [...turnovers].sort((a, b) => a.value - b.value);

  const sentiments = entries.map((e) => {
    const m = findCard(e, 'market');
    const adv = (m?.advancers ?? 0) as number;
    const dec = (m?.decliners ?? 0) as number;
    return adv + dec ? (adv / (adv + dec)) * 100 : 0;
  });

  const sectorMap = new Map<string, { cumulative: number; appearDays: number }>();
  for (const e of entries) {
    for (const c of cardsOf(e)) {
      if (c.type !== 'sectors') continue;
      for (const s of c.items as any[]) {
        const cur = sectorMap.get(s.name) ?? { cumulative: 0, appearDays: 0 };
        cur.cumulative += s.changePct as number;
        cur.appearDays += c.direction === 'up' ? 1 : -1;
        sectorMap.set(s.name, cur);
      }
    }
  }

  const best = [...sh].sort((a, b) => b.pct - a.pct)[0] ?? { date: '', pct: 0 };
  const worst = [...sh].sort((a, b) => a.pct - b.pct)[0] ?? { date: '', pct: 0 };

  const total = turnovers.reduce((s, t) => s + t.value, 0);

  return {
    month,
    tradingDays: entries.length,
    expectedDays: weekdaysInMonth(month),
    coverage: weekdaysInMonth(month) ? entries.length / weekdaysInMonth(month) : 0,
    indices,
    upDays,
    downDays,
    flatDays: sh.length - upDays - downDays,
    turnover: {
      total,
      avg: entries.length ? total / entries.length : 0,
      max: sortedT.at(-1) ?? { date: '', value: 0 },
      min: sortedT[0] ?? { date: '', value: 0 },
    },
    limitUpTotal: entries.reduce((s, e) => s + ((findCard(e, 'market')?.limitUp ?? 0) as number), 0),
    limitDownTotal: entries.reduce((s, e) => s + ((findCard(e, 'market')?.limitDown ?? 0) as number), 0),
    sentimentAvg: sentiments.length ? sentiments.reduce((a, b) => a + b, 0) / sentiments.length : 0,
    sectors: [...sectorMap.entries()]
      .map(([name, v]) => ({ name, cumulative: v.cumulative, appearDays: Math.abs(v.appearDays) }))
      .sort((a, b) => b.cumulative - a.cumulative),
    extremes: { best, worst },
  };
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
