// Имена custom events канала Vite dev-сервера для аудио-лаборатории (Ф23). Отдельный файл без импортов:
// его берёт и плагин dev-сервера (tools/vite/audio-lab.ts), и протокол.
/** Custom events канала Vite dev-сервера (tools/vite/audio-lab.ts ретранслирует их). */
export const LAB_EVENTS = {
  /** игра → сервер: hello и состояние */
  game: 'cosmo-lab:game',
  /** сервер → игра: команда панели */
  command: 'cosmo-lab:command',
  /** панель → сервер: «я панель» (сервер отдаёт ей последние hello игр) */
  panelHello: 'cosmo-lab:panel-hello',
  /** панель → сервер: команда игре с id */
  panel: 'cosmo-lab:panel',
  /** сервер → панели: hello и состояние игр, с id */
  state: 'cosmo-lab:state',
} as const;
