// Сцена игры (docs/architecture.md, «Игровой слой»): каждый кадр core.tick(dt), отрисовка тел по core.frames(),
// FX лопания, фон. Механику не считает: тап уходит в core.tap(x, y), на экран идёт то, что вернуло ядро.
// Время ядра идёт только в update() этой сцены: пауза сцены останавливает полёт, спавн и ×2.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config, Species, Theme, ThemesFile } from '../../data/types';
import { ZONE } from '../layout';
import type { PerfStats } from '../perf-stats';
import type { GameSession } from '../session';
import { createCodeTextures } from '../textures/code-textures';
import { ThemeBackground } from '../view/background';
import { BodyLayer } from '../view/body-layer';
import { FxLayer } from '../view/fx-layer';
import { SpaceBackdrop } from '../view/space-backdrop';
import { attachViewport } from '../view/viewport';
import { NEBULA_FADE_MS } from '../style';
import { discRadius } from '../textures/body-placeholder';
import { SceneKey } from './keys';

const BOX_UNITS = 100;

/** Предел шага времени: после долгого кадра (вкладка, отладчик) полёт не перескакивает. */
const MAX_FRAME_MS = 100;

export interface GameSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly themes: ThemesFile;
  readonly theme: Theme;
  readonly random: () => number;
  /** Под указателем есть объект HUD: тап по телу не проходит (кнопка приоритетнее тела). */
  readonly hudHit: (pointer: Phaser.Input.Pointer) => boolean;
  readonly stats: PerfStats;
  /** Только dev (?bench=1): хук кадра, держит пул частиц полным (src/dev/bench.ts). */
  readonly devFrame?: (fx: FxLayer) => void;
}

export class GameScene extends Phaser.Scene {
  private background!: ThemeBackground;
  private bodies!: BodyLayer;
  private fx!: FxLayer;
  private backdrop!: SpaceBackdrop;

  constructor(private readonly deps: GameSceneDeps) {
    super(SceneKey.Game);
  }

  create(): void {
    const { session, config, themes, theme, random } = this.deps;
    createCodeTextures(this.textures);
    this.background = new ThemeBackground(this, theme);
    const background = this.background;
    this.backdrop = new SpaceBackdrop(this, { config, themes, theme, random });
    this.backdrop.setSector(session.core.status().sector);
    this.bodies = new BodyLayer(this, { flight: config.flight, speciesById: (id) => this.speciesOf(id) });
    this.fx = new FxLayer(this, config.particles, random, config.flight.vanishPoint);
    attachViewport(this, (view) => {
      background.fit(view);
      this.backdrop.fit(view);
      this.fx.fit(view);
    });

    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => this.onPointerDown(pointer));
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(Math.max(0, delta), MAX_FRAME_MS);
    const { session, stats } = this.deps;
    session.run((core) => core.tick(dt));
    this.bodies.update(dt, session.core.frames());
    this.backdrop.update(dt);
    this.background.update(dt);
    this.deps.devFrame?.(this.fx);
    const shake = this.fx.update(dt);
    this.cameras.main.centerOn(ZONE.centerX - shake.x, ZONE.centerY - shake.y);
    stats.bodies = session.core.frames().length;
    stats.particles = this.fx.particlesInUse;
    stats.particlesMax = this.fx.particlesMax;
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const { session, hudHit } = this.deps;
    if (session.inputBlocked() || hudHit(pointer)) return;
    const p = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    session.run((core) => core.tap(p.x, p.y));
  }

  private onEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'BodySpawned':
          this.bodies.spawn(e.body);
          break;
        case 'BodyExpired':
          this.bodies.expire(e.id);
          break;
        case 'BodyPopped': {
          const popped = this.bodies.pop(e.id);
          const species = this.speciesOf(e.speciesId);
          this.fx.pop({ kind: species.kind, tier: e.tier, x: e.x, y: e.y, color: popped?.color ?? 0xffffff, boxSidePx: popped?.boxSidePx ?? 0, discRadiusPx: ((popped?.boxSidePx ?? 0) * discRadius(species)) / BOX_UNITS });
          break;
        }
        case 'JumpStarted':
          this.bodies.clear(e.clearedIds);
          // покупка сектора (Ф5): простой переход, туманность нового сектора наплывает за 400 мс; гиперпрыжок — Ф6
          if (e.via === 'purchase') this.backdrop.setSector(e.to, NEBULA_FADE_MS);
          break;
        case 'ThemeChanged':
          this.changeTheme(e.id);
          break;
        case 'JumpCompleted':
          this.backdrop.setSector(e.sector);
          break;
        default:
          break;
      }
    }
  }

  /** Тема сменилась в «Темах»: кроссфейд градиента, свечения и тона звёзд без перезапуска сцены (идёт, пока игра не на паузе). */
  private changeTheme(id: string): void {
    const { themes } = this.deps;
    const theme = themes.themes.find((th) => th.id === id);
    if (!theme) return;
    this.background.crossfadeTo(theme, themes.crossfadeMs);
    this.backdrop.setTheme(theme, themes.crossfadeMs);
  }

  private speciesOf(id: string): Species {
    const s = this.deps.session.core.catalog.byId(id);
    if (!s) throw new Error(`Неизвестный вид: ${id}`);
    return s;
  }
}
