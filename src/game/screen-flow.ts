// Открытие и закрытие экранов поверх игры (атлас, «Темы»): игра на паузе, HUD спрятан и не ловит ввод.
// Закрытие: команда ядра → при InterstitialGate { call: true } показ interstitial через AdsPort → InputGuard
// (палец, закрывший экран, не нажмёт кнопку под собой). Решение «звать ли рекламу» принимает ядро.
import type Phaser from 'phaser';
import type { GameEvent } from '../core/events';
import type { GameCore } from '../core/game-core';
import type { AdsPort } from '../services/ports';
import { SceneKey } from './scenes/keys';
import { canOpenScreenNow, sceneState, type SceneState } from './model/screen-rules';
import type { GameSession } from './session';

export type ScreenKind = 'atlas' | 'themes';

/** Что нужно HUD, чтобы спрятаться под экраном. */
export interface Coverable {
  setCovered(covered: boolean): void;
}

const closeCommand = (kind: ScreenKind): ((core: GameCore) => ReturnType<GameCore['closeAtlas']>) =>
  kind === 'atlas' ? (core) => core.closeAtlas() : (core) => core.closeThemes();

export interface ScreenDeps {
  readonly session: GameSession;
  readonly ads: AdsPort;
}

export interface CloseOptions {
  /** Своя команда закрытия вместо closeAtlas / closeThemes: перелёт «Лететь» (ядро само отвечает о interstitial `travel`). */
  readonly command?: (core: GameCore) => readonly GameEvent[];
  /** Не звать interstitial при любом ответе ядра: закрытие атласа кнопкой «Поехали!» в строке сектора (spec, вариант B). */
  readonly skipInterstitial?: boolean;
  /** После возврата в игру (игра уже идёт, ввод заглушен): например, команда гиперпрыжка. */
  readonly after?: () => void;
}

/** Закрыть экран `scene`: ядро, реклама по ответу ядра, возврат в игру. */
export async function closeScreen(scene: Phaser.Scene, deps: ScreenDeps, kind: ScreenKind, options: CloseOptions = {}): Promise<void> {
  const { command } = options;
  const events = deps.session.run(command ? (core) => [...command(core)] : closeCommand(kind));
  const gate = events.find((e) => e.type === 'InterstitialGate');
  if (gate?.type === 'InterstitialGate' && gate.call && !options.skipInterstitial) await deps.ads.showInterstitial(gate.placement);
  deps.session.armGuard();
  const plugin = scene.scene;
  (plugin.get(SceneKey.Hud) as unknown as Coverable).setCovered(false);
  plugin.resume(SceneKey.Game);
  // экран не разбирается: он прячется и открывается заново с обновлёнными данными (spec «Экраны без подвисания»)
  plugin.sleep();
  options.after?.();
}

const stateOf = (plugin: Phaser.Scenes.ScenePlugin, key: string): SceneState => sceneState(plugin.manager.getScene(key)?.sys.getStatus());

/** Экран можно открыть: игра идёт, пауза и другие экраны закрыты (спящий экран закрыт). */
export function canOpenScreen(from: Phaser.Scene): boolean {
  const plugin = from.scene;
  return canOpenScreenNow({ game: stateOf(plugin, SceneKey.Game), pause: stateOf(plugin, SceneKey.Pause), atlas: stateOf(plugin, SceneKey.Atlas), themes: stateOf(plugin, SceneKey.Themes) });
}

/** Открыть экран поверх игры: пауза игры, HUD спрятан; спящий экран просыпается, ещё не созданный запускается. */
export function openScreen(from: Phaser.Scene, key: string, data?: object): void {
  const plugin = from.scene;
  if (!canOpenScreen(from)) return;
  plugin.pause(SceneKey.Game);
  (from as unknown as Coverable).setCovered(true);
  if (plugin.isSleeping(key)) plugin.wake(key, data);
  else plugin.launch(key, data);
}
