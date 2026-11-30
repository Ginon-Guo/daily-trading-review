type MetaInput = {
  title: string;
  description: string;
  path: string;
  type?: 'article' | 'website';
  publishedTime?: string;
  noindex?: boolean;
  canonical?: string;
};

// 单一来源：域名只在 astro.config.mjs 的 site 里写一次，这里跟随构建期注入的 SITE
const SITE_URL = (import.meta.env.SITE || 'https://trading-review.ginonhub.com').replace(/\/+$/, '');

export const SITE = {
  name: '市场纪事',
  en: 'Market Chronicle',
  desc: 'A 股每日行情复盘、周末要闻与月度报告',
  url: SITE_URL,
};

export function meta({ title, description, path, type = 'article', publishedTime, noindex, canonical }: MetaInput) {
  const full = title.includes(SITE.name) ? title : `${title} · ${SITE.name}`;
  return {
    full,
    description,
    canonical: canonical ?? `${SITE.url}${path}`,
    type,
    publishedTime,
    noindex: Boolean(noindex),
  };
}

export function reportJsonLd(opts: {
  headline: string;
  description: string;
  datePublished: string;
  url: string;
  author?: string;
}) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Report',
    headline: opts.headline,
    description: opts.description,
    datePublished: opts.datePublished,
    url: opts.url,
    inLanguage: 'zh-CN',
    author: { '@type': 'Organization', name: opts.author ?? SITE.name },
    publisher: { '@type': 'Organization', name: SITE.name },
  });
}

export function articleJsonLd(opts: {
  headline: string;
  description: string;
  datePublished: string;
  url: string;
  section?: string;
}) {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: opts.headline,
    description: opts.description,
    datePublished: opts.datePublished,
    url: opts.url,
    articleSection: opts.section,
    inLanguage: 'zh-CN',
    publisher: { '@type': 'Organization', name: SITE.name },
  });
}
