// Vite-плагин аудио-лаборатории (Ф23, только dev-сервер: apply 'serve', в сборку не попадает).
// 1) Раздаёт панель /audio-lab/ из tools/audio-lab/index.html со скриптом клиента Vite (/@vite/client): у панели есть
//    import.meta.hot, её TypeScript Vite отдаёт как обычный модуль. transformIndexHtml не зовётся — иначе в панель
//    попал бы скрипт Playgama Bridge (плагин игры).
// 2) Ретранслирует custom events веб-сокета HMR: игры (?lab=1) → все панели (с id игры), панель → одна игра по id.
//    Последний hello каждой игры хранится: панель, открытая позже игры, сразу её видит.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { WebSocketClient, Plugin } from 'vite';
import { LAB_EVENTS } from '../../src/dev/audio-lab/events.ts';
import type { GameMessage, PanelEnvelope } from '../../src/dev/audio-lab/protocol.ts';

const PANEL_PATH = '/audio-lab/';
const PANEL_HTML = resolve(import.meta.dirname, '../audio-lab/index.html');
/** Игра молчит дольше — её hello забывается. */
const GAME_TTL_MS = 60_000;

interface GameEntry {
  client: WebSocketClient;
  hello: GameMessage;
  seenMs: number;
}

/** Сокет закрыт (readyState CLOSING / CLOSED). */
const closed = (client: WebSocketClient): boolean => {
  const state = client.socket.readyState;
  return state === 2 || state === 3;
};

export function audioLabPlugin(): Plugin {
  return {
    name: 'cosmo-audio-lab',
    apply: 'serve',
    configureServer(server) {
      const games = new Map<string, GameEntry>();
      const panels = new Set<WebSocketClient>();
      const toPanels = (message: GameMessage): void => {
        for (const panel of panels) {
          if (closed(panel)) panels.delete(panel);
          else panel.send(LAB_EVENTS.state, message);
        }
      };

      server.ws.on(LAB_EVENTS.game, (message: GameMessage, client: WebSocketClient) => {
        const now = Date.now();
        const known = games.get(message.id);
        if (message.type === 'hello') games.set(message.id, { client, hello: message, seenMs: now });
        else if (known) {
          known.client = client;
          known.seenMs = now;
        }
        toPanels(message);
      });

      server.ws.on(LAB_EVENTS.panelHello, (_data: unknown, client: WebSocketClient) => {
        panels.add(client);
        const now = Date.now();
        for (const [id, game] of games) {
          if (now - game.seenMs > GAME_TTL_MS || closed(game.client)) games.delete(id);
          else client.send(LAB_EVENTS.state, game.hello);
        }
      });

      server.ws.on(LAB_EVENTS.panel, (envelope: PanelEnvelope) => {
        const game = games.get(envelope.to);
        if (game && !closed(game.client)) game.client.send(LAB_EVENTS.command, envelope.command);
      });

      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        const path = url.split('?')[0];
        if (path === '/audio-lab') {
          res.statusCode = 302;
          res.setHeader('Location', PANEL_PATH);
          res.end();
          return;
        }
        if (path !== PANEL_PATH && path !== `${PANEL_PATH}index.html`) {
          next();
          return;
        }
        try {
          const html = readFileSync(PANEL_HTML, 'utf8').replace('<head>', '<head>\n    <script type="module" src="/@vite/client"></script>');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
