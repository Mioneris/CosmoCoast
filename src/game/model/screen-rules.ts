// Когда экран поверх игры считается открытым (чистое правило без Phaser, используется screen-flow).
// Атлас и «Темы» создаются один раз и при закрытии засыпают: спящий экран не открыт, ввода и кадров у него нет.

/** Состояние сцены Phaser (Systems.getStatus) в словах. */
export type SceneState = 'absent' | 'running' | 'paused' | 'sleeping';

/** Коды Phaser: Scenes.CONST — RUNNING 5, PAUSED 6, SLEEPING 7; остальное (ещё не создана, создаётся, остановлена) — не открыта. */
export function sceneState(status: number | undefined): SceneState {
  switch (status) {
    case 5:
      return 'running';
    case 6:
      return 'paused';
    case 7:
      return 'sleeping';
    default:
      return 'absent';
  }
}

/** Открытым экран считается, только пока он идёт: спящий и ещё не созданный — закрыты. */
export const isScreenOpen = (state: SceneState): boolean => state === 'running';

export interface ScreenStates {
  readonly game: SceneState;
  readonly pause: SceneState;
  readonly atlas: SceneState;
  readonly themes: SceneState;
}

/** Экран можно открыть: игра идёт, пауза и другие экраны (не спящие) закрыты. */
export function canOpenScreenNow(s: ScreenStates): boolean {
  return s.game === 'running' && !isScreenOpen(s.pause) && !isScreenOpen(s.atlas) && !isScreenOpen(s.themes);
}
