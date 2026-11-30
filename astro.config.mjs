import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://trading-review.ginonhub.com',
  output: 'static',
  trailingSlash: 'never',
  build: { inlineStylesheets: 'auto' },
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
