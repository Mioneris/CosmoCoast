// Сцена игры (docs/architecture.md, «Игровой слой»): каждый кадр core.tick(dt), отрисовка тел по core.frames(),
// FX лопания, фон. Механику не считает: тап уходит в core.tap(x, y), на экран идёт то, что вернуло ядро.
// Время ядра идёт только в update() этой сцены: пауза сцены останавливает полёт, спавн и ×2.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config, Species, Theme, ThemesFile } from '../../data/types';
import { fieldFor } from '../../core/flight/field';
import { layoutFor } from '../layout';
import { hyperjumpFrame, nebulaStartMs, type HyperjumpFrame } from '../model/hyperjump-timeline';
import type { PerfStats } from '../perf-stats';
import type { GameSession } from '../session';
import { warmupRequests } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';
import { ensureVignette } from '../textures/vignette-texture';
import { discRadius } from '../model/disc-radius';
import { ThemeBackground } from '../view/background';
import { BodyLayer } from '../view/body-layer';
import { FxLayer } from '../view/fx-layer';
import { TrailLayer } from '../view/trail-layer';
import type { ParticleBudget } from '../model/particle-budget';
import { SpaceBackdrop } from '../view/space-backdrop';
import { attachViewport, zoneCenter, type ViewRect } from '../view/viewport';
import { NEBULA_FADE_MS } from '../style';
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
  readonly store: TextureStore;
  readonly species: readonly Species[];
  /** Первый играбельный кадр после загрузки: сюда подключается game_ready платформы (Ф9). */
  readonly onReady: () => void;
  /** Только dev (?bench=1): хук кадра, держит пул частиц полным (src/dev/bench.ts). */
  readonly devFrame?: (fx: FxLayer) => void;
}

export class GameScene extends Phaser.Scene {
  private background!: ThemeBackground;
  private bodies!: BodyLayer;
  private fx!: FxLayer;
  private trail!: TrailLayer;

  /** Общий пул частиц (звёзды полоски «до прыжка» берут из него места). */
  get particlePool(): ParticleBudget {
    return this.fx.pool;
  }
  private backdrop!: SpaceBackdrop;
  private view: ViewRect | null = null;
  /** Раскладка, под которую ядру сообщено поле: смена ориентации или ширины зоны переносит тела в новое поле. */
  private fieldKey = '';
  private vanish: { x: number; y: number } = { x: 0, y: 0 };
  private readySent = false;
  /** Гиперпрыжок идёт: время считает эта сцена по dt кадра (как ядро), пока игра не на паузе. */
  private hyper: { elapsedMs: number; to: number; nebulaStarted: boolean; announced: boolean } | null = null;

  constructor(private readonly deps: GameSceneDeps) {
    super(SceneKey.Game);
  }

  create(): void {
    const { session, config, themes, theme, random } = this.deps;
    ensureVignette(this.textures);
    this.background = new ThemeBackground(this, theme);
    const background = this.background;
    this.backdrop = new SpaceBackdrop(this, { config, themes, theme, random });
    this.backdrop.setSector(session.core.status().sector);
    this.fx = new FxLayer(this, config.particles, random, config.flight.vanishPoint);
    this.trail = new TrailLayer(this, this.fx.pool, random);
    this.bodies = new BodyLayer(this, {
      flight: config.flight,
      speciesById: (id) => this.speciesOf(id),
      store: this.deps.store,
      config,
      trail: this.trail,
      random,
      webgl: this.game.renderer.type === Phaser.WEBGL,
    });
    this.hyper = null;
    this.fieldKey = '';
    attachViewport(
      this,
      (view) => {
        this.view = view;
        this.applyField(view);
        background.fit(view);
        this.backdrop.fit(view);
        this.fx.fit(view);
      },
      { follow: true },
    );

    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => this.onPointerDown(pointer));
  }

  override update(_time: number, delta: number): void {
    if (!this.readySent) {
      this.readySent = true;
      this.deps.onReady();
      // игрок с сейвом выше сектора 1: пул его максимума догружается фоном, ≤2 за кадр (Допущение Ф7)
      this.warmUp(this.deps.session.core.status().maxSector, PRIORITY.background);
    }
    const dt = Math.min(Math.max(0, delta), MAX_FRAME_MS);
    const { session, stats } = this.deps;
    session.run((core) => core.tick(dt));
    const frame = this.stepHyperjump(dt);
    const frames = session.core.frames();
    this.bodies.update(dt, frames);
    // V блуждает в игровом времени ядра; в гиперпрыжке и на паузе ядро её не двигает
    this.backdrop.setVanish(session.core.vanish());
    this.backdrop.update(dt, frame?.speed ?? 1);
    this.background.update(dt);
    this.deps.devFrame?.(this.fx);
    const shake = this.fx.update(dt);
    this.trail.update(dt);
    if (this.view) this.cameras.main.setZoom(this.view.scale * (frame?.zoom ?? 1));
    if (this.view) {
      const center = zoneCenter(this.view);
      this.cameras.main.centerOn(center.x - shake.x, center.y - shake.y);
    }
    stats.bodies = frames.length;
    stats.particles = this.fx.particlesInUse;
    stats.particlesMax = this.fx.particlesMax;
  }

  /**
   * Видимая область и поле полёта ядру (Ф26). Смена ориентации или ширины зоны переносит летящие тела в новое
   * поле (core.setField), обычный ресайз в той же раскладке — только видимая область.
   */
  private applyField(view: ViewRect): void {
    const { session, config } = this.deps;
    const area = { left: view.x, right: view.x + view.width, top: view.y, bottom: view.y + view.height };
    const key = `${view.orientation}:${view.zoneWidth}`;
    // HUD-раскладка (цель пылинок) зависит от сжатия на больших окнах: обновляется на каждый resize
    const syncFx = (): void => this.fx.setLayout(layoutFor(view.orientation, view.zoneWidth, view.hudFit).hud, this.vanish);
    if (key === this.fieldKey) {
      syncFx();
      session.core.setVisibleArea(area);
      return;
    }
    this.fieldKey = key;
    const field = fieldFor(view.orientation, config.flight, config.onboarding.firstBody, view.zoneWidth);
    session.core.setField(field, area);
    this.backdrop.setZone(view.zoneWidth, view.zoneHeight, field.vanishPoint);
    this.vanish = field.vanishPoint;
    syncFx();
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const { session, hudHit } = this.deps;
    // любое касание в полёте сбрасывает «паузу в тапах» спокойных фраз
    session.calm.noteTap();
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
          this.fx.pop({ kind: species.kind, tier: e.tier, x: e.x, y: e.y, color: popped?.color ?? 0xffffff, boxSidePx: popped?.boxSidePx ?? 0, discRadiusPx: ((popped?.boxSidePx ?? 0) * discRadius(species)) / BOX_UNITS, tailAxis: popped && species.hx !== null ? popped.rotation - (3 * Math.PI) / 4 : undefined });
          break;
        }
        case 'JumpStarted':
          // одинаково для via 'bar', 'purchase' и 'travel': тела снимаются, гиперпрыжок начинается с нуля
          this.bodies.clear(e.clearedIds);
          this.warmUp(Math.max(e.to, this.deps.session.core.status().maxSector), PRIORITY.warmup);
          this.hyper = { elapsedMs: 0, to: e.to, nebulaStarted: false, announced: false };
          break;
        case 'SectorBought':
          this.warmUp(e.sector, PRIORITY.warmup);
          break;
        case 'ThemeChanged':
          this.changeTheme(e.id);
          break;
        case 'JumpCompleted':
          this.endHyperjump(e.sector);
          break;
        default:
          break;
      }
    }
  }

  /** Шаг гиперпрыжка: кадр таблицы STYLE по прошедшему игровому времени; null — прыжка нет. */
  private stepHyperjump(dtMs: number): HyperjumpFrame | null {
    const hyper = this.hyper;
    const { session, config } = this.deps;
    if (!hyper) {
      session.hyperjumpFrame = null;
      return null;
    }
    if (!hyper.announced) {
      // первый кадр анимации: звук гиперпрыжка стартует здесь, а не на команде (между ними — реклама)
      hyper.announced = true;
      session.hyperjumpStart();
    }
    hyper.elapsedMs += dtMs;
    const totalMs = config.jump.hyperjumpSec * 1000;
    const frame = hyperjumpFrame(hyper.elapsedMs, { totalMs, flashAlphaMax: config.jump.flashAlphaMax, zoomMax: config.jump.zoomMax });
    if (!hyper.nebulaStarted && hyper.elapsedMs >= nebulaStartMs(totalMs, NEBULA_FADE_MS)) {
      hyper.nebulaStarted = true;
      this.backdrop.setSector(hyper.to, NEBULA_FADE_MS);
    }
    this.backdrop.setHyperjump(frame);
    session.hyperjumpFrame = frame;
    return frame;
  }

  private endHyperjump(sector: number): void {
    this.hyper = null;
    this.deps.session.hyperjumpFrame = null;
    this.backdrop.setHyperjump(null);
    this.backdrop.setSector(sector);
    if (this.view) this.cameras.main.setZoom(this.view.scale);
  }

  /** Тема сменилась в «Темах»: кроссфейд градиента, свечения и тона звёзд без перезапуска сцены (идёт, пока игра не на паузе). */
  private changeTheme(id: string): void {
    const { themes } = this.deps;
    const theme = themes.themes.find((th) => th.id === id);
    if (!theme) return;
    this.background.crossfadeTo(theme, themes.crossfadeMs);
    this.backdrop.setTheme(theme, themes.crossfadeMs);
  }

  /** Прогрев пары «вид + палитра» пула сектора (spec: не больше 4 за кадр — pump хранилища). */
  private warmUp(sector: number, priority: number): void {
    const { store, species } = this.deps;
    store.requestAll(warmupRequests(species, sector, (key) => store.has(key)), priority);
  }

  private speciesOf(id: string): Species {
    const s = this.deps.session.core.catalog.byId(id);
    if (!s) throw new Error(`Неизвестный вид: ${id}`);
    return s;
  }
}
