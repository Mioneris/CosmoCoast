import playgamaBridge from '@playgama/bridge/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { defineConfig } from 'vite';
import { audioLabPlugin } from './tools/vite/audio-lab.ts';
import { musicFieldsPlugin } from './tools/vite/music-fields.ts';

// Сборка: в dist — index.html, JS, CSS, шрифт и аудио (Ф8: assets/audio/** файлами через import.meta.glob '?url').
// JSON данных вшивается в бандл через import (music.json — только поля игры, tools/vite/music-fields.ts);
// assetsInlineLimit = 0 (шрифт и звук лежат отдельными файлами, а не data:-URL).
// Ф9: Playgama Bridge — плагин в режиме local кладёт playgama-bridge.js из node_modules в корень dist без правок
// и ставит его первым скриптом в <head> (не async); public/ несёт только playgama-bridge-config.json.
// Ф23: аудио-лаборатория — плагин только для dev-сервера (apply 'serve'); `npm run dev:lab` (режим lab) добавляет
// самоподписанный https (@vitejs/plugin-basic-ssl): телефону по сети нужен защищённый контекст для AudioWorklet.
export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: 'public',
  plugins: [playgamaBridge({ mode: 'local' }), musicFieldsPlugin(), audioLabPlugin(), ...(mode === 'lab' ? [basicSsl({ name: 'cosmo-coast-dev' })] : [])],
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
}));
