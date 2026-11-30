/** 格式化与派生计算：所有"手填容易错"的东西都在这里算出来 */

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 4)); // 正午附近，避免时区越界
}

export function weekdayCN(date: string): string {
  return WEEK[parseDate(date).getUTCDay()];
}

export function fmtDateDot(date: string): string {
  return date.replaceAll('-', '.');
}

export function fmtDateCN(date: string): string {
  const [y, m, d] = date.split('-');
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

export function fmtMonthCN(month: string): string {
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

export function fmtNum(n: number, digits = 2): string {
  return n.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('zh-CN');
}

export function fmtPct(n: number, digits = 2): string {
  const v = n.toFixed(digits);
  return `${n > 0 ? '+' : ''}${v}%`;
}

export function fmtSigned(n: number, digits = 2): string {
  const v = Math.abs(n).toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${n > 0 ? '+' : n < 0 ? '-' : ''}${v}`;
}

export type Dir = 'up' | 'down' | 'flat';

export function dir(n: number, flatEps = 0.0001): Dir {
  if (n > flatEps) return 'up';
  if (n < -flatEps) return 'down';
  return 'flat';
}

/** 语义色 class：A 股惯例，红涨绿跌 */
export function dirClass(n: number): string {
  const d = dir(n);
  return d === 'up' ? 'up' : d === 'down' ? 'down' : 'muted';
}

/** 归一化条形宽度：列表内最大绝对值为 100% */
export function barWidths(values: number[], minPct = 6): number[] {
  const max = Math.max(...values.map(Math.abs), 0);
  if (!max) return values.map(() => minPct);
  return values.map((v) => Math.max((Math.abs(v) / max) * 100, minPct));
}

/** 中文阅读时长：按 400 字/分钟估算 */
export function readingMinutes(text: string): number {
  const clean = text.replace(/```[\s\S]*?```/g, '').replace(/[#>*\-|`]/g, '');
  const cjk = (clean.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const words = (clean.match(/[a-zA-Z]+/g) ?? []).length;
  return Math.max(1, Math.round((cjk + words * 1.6) / 400));
}

export function countWords(text: string): number {
  const clean = text.replace(/```[\s\S]*?```/g, '');
  return (clean.match(/[\u4e00-\u9fa5]/g) ?? []).length + (clean.match(/[a-zA-Z]+/g) ?? []).length;
}
