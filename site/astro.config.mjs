// NextGen Detector tanıtım sitesi (Astro). Çıktı site/dist'e yazılır; yayınlanan
// sayfalar `npm run yayinla` ile public/'e kopyalanır (scripts/yayinla.mjs):
// satır içi stil öznitelikleri ayrı bir CSS dosyasına taşınır, böylece sitenin
// sıkı Content-Security-Policy'si (style-src 'self', satır içi betik yok) aynen
// kalır. ASTRO_OUT / ASTRO_CACHE ortam değişkenleri aynı anda birden çok
// derlemeyi (ör. ayrı denemeler) ayrı klasörlere yazdırır.
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

const out = process.env.ASTRO_OUT || './dist';
const cache = process.env.ASTRO_CACHE || './node_modules/.astro';

export default defineConfig({
  site: 'https://dalsan.nextgencraft.com',
  outDir: out,
  cacheDir: cache,
  trailingSlash: 'never',
  compressHTML: true,
  build: { format: 'file', inlineStylesheets: 'never' },
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    cacheDir: `${cache}/vite`,
    build: { assetsInlineLimit: 0 },
  },
});
