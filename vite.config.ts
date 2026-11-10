import { defineConfig } from 'vite';
import { musicFieldsPlugin } from './tools/vite/music-fields.ts';

// Сборка: в dist — index.html, JS, CSS, шрифт и аудио (Ф8: assets/audio/** файлами через import.meta.glob '?url').
// JSON данных вшивается в бандл через import (music.json — только поля игры, tools/vite/music-fields.ts);
// publicDir выключен, assetsInlineLimit = 0 (шрифт и звук лежат отдельными файлами, а не data:-URL).
export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [musicFieldsPlugin()],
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
