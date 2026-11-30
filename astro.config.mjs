import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import sitemap from '@astrojs/sitemap';

/**
 * 正文增强（构建期完成，不依赖客户端 JS）：
 * 1. 给表格套一层可横向滚动的容器，6~8 列的复盘表在手机上才不会撑破版面
 * 2. 给形如 **+1.89%** / **-1.25%** 的强调文本打上涨跌标记，用红绿语义色渲染
 * 注意：Astro 7 默认 Markdown 引擎已更换，用 rehype 插件需显式依赖 @astrojs/markdown-remark
 */
function rehypeReport() {
  const walk = (node) => {
    if (!Array.isArray(node.children)) return;
    node.children = node.children.map((child) => {
      walk(child); // 先处理子树，表格内的强调文本才会被标记

      if (child.type === 'element' && child.tagName === 'table') {
        return {
          type: 'element',
          tagName: 'div',
          properties: { className: ['table-wrap'] },
          children: [child],
        };
      }

      if (child.type === 'element' && child.tagName === 'strong') {
        const text = (child.children ?? []).map((c) => c.value ?? '').join('').trim();
        const cls = [];
        if (/^[+＋]\s*\d/.test(text)) cls.push('num-up');
        else if (/^[-－−]\s*\d/.test(text)) cls.push('num-down');
        if (cls.length) {
          const prev = child.properties?.className;
          child.properties = {
            ...(child.properties ?? {}),
            className: [...(Array.isArray(prev) ? prev : prev ? [prev] : []), ...cls],
          };
        }
      }

      return child;
    });
  };
  return (tree) => walk(tree);
}

export default defineConfig({
  site: 'https://trading-review.ginonhub.com',
  output: 'static',
  trailingSlash: 'never',
  build: { inlineStylesheets: 'auto' },
  // Astro 7：插件要通过 markdown.processor 传入，旧的 markdown.rehypePlugins 已弃用
  markdown: {
    processor: unified({ rehypePlugins: [rehypeReport] }),
  },
  integrations: [
    sitemap({
      filter: (page) => !page.includes('/search') && !page.endsWith('/cards'),
      serialize: (item) => ({
        ...item,
        changefreq: 'daily',
        priority: item.url.includes('/daily/') ? 0.8 : 0.6,
      }),
    }),
  ],
  prefetch: { prefetchAll: true, defaultStrategy: 'viewport' },
  devToolbar: { enabled: false },
  server: { port: 4321, host: true },
});
