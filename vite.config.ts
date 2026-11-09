import { defineConfig } from 'vite';

// Сборка Ф2: в dist только index.html, JS и шрифт.
// JSON данных вшивается в бандл через import; assets/ (текстуры — Ф7, звук — Ф8) в сборку не входит,
// поэтому publicDir выключен и assetsInlineLimit = 0 (шрифт лежит отдельным файлом, а не data:-URL).
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    target: 'es2022',
  },
  server: {
    host: false,
  },
});
