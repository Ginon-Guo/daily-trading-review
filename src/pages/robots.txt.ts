import type { APIRoute } from 'astro';

/**
 * robots.txt 在构建期生成，域名取自 astro.config.mjs 的 site。
 * 避免域名改一处、robots 里还留着旧地址。
 */
export const GET: APIRoute = ({ site }) => {
  const base = (site?.href ?? 'https://trading-review.ginonhub.com/').replace(/\/+$/, '');
  const body = [
    'User-agent: *',
    'Allow: /',
    // 卡片速览页是详情页的轻量版本，避免与报告页争同一批关键词
    'Disallow: /*/cards',
    '',
    `Sitemap: ${base}/sitemap-index.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
