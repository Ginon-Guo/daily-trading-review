import type { APIRoute } from 'astro';
import { timeline } from '../lib/entries';
import { SITE } from '../lib/seo';

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const GET: APIRoute = async () => {
  const items = await timeline(50);

  const body = items
    .map((it) => {
      const url = `${SITE.url}${it.href}`;
      const label = it.kind === 'daily' ? '日报' : it.kind === 'briefing' ? '周末要闻' : '月报';
      return `    <item>
      <title>${esc(`[${label}] ${it.title}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${it.date}T20:30:00+08:00`).toUTCString()}</pubDate>
      <description>${esc(it.summary)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE.name} · ${SITE.en}</title>
    <link>${SITE.url}</link>
    <description>${esc(SITE.desc)}</description>
    <language>zh-CN</language>
    <atom:link href="${SITE.url}/rss.xml" rel="self" type="application/rss+xml" />
${body}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
