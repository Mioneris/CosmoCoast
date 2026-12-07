// Фон сцены игры поверх градиента темы (docs/STYLE.md): пятно glow у точки схода V, туманность текущего
// сектора (2 пятна ADD, дрейф) и 3 слоя фоновых звёзд с параллаксом от V (98 спрайтов, в лимит частиц
// не входят). Цвет звёзд — тон частиц темы. Движение звёзд — model/star-field.ts.
import Phaser from 'phaser';
import type { Config, Point, Theme, ThemesFile } from '../../data/types';
import { DEPTH, ZONE } from '../layout';
import { hexToInt, mixColor } from '../model/color';
import { Fade } from '../model/fade';
import { StarField } from '../model/star-field';
import { HYPERJUMP, GLOW_LAYERS } from '../style';
import { TEX } from '../model/texture-plan';
import { ensureVignette } from '../textures/vignette-texture';
import type { ViewRect } from './viewport';

/** Туманность: пятно внизу слева и вверху справа зоны (STYLE), размер пятна — допущение (Ф4). Доли ширины и высоты зоны. */
const NEBULA_SHARES: readonly Point[] = [
  { x: 0.22, y: 0.78 },
  { x: 0.78, y: 0.24 },
];
const nebulaSpots = (width: number, height: number): readonly Point[] => NEBULA_SHARES.map((p) => ({ x: width * p.x, y: height * p.y }));
const NEBULA_SIZE_PX = 560;
/** Радиус круга дрейфа: скорость driftPxPerSec по окружности этого радиуса. */
const NEBULA_DRIFT_RADIUS_PX = 30;
/** Звезда возрождается у V с z из [0, RESPAWN_Z]. */
const RESPAWN_Z = 0.12;
/** star-dot.svg: ядро r 22 из 100, диаметр ядра = 0,44 стороны; star-spark.svg: лучи на всю сторону. */
const STAR_DOT_CORE_SHARE = 0.44;
/** Размер фоновой звезды: диаметр ядра точки или сторона блика → масштаб спрайта. */
const starScale = (img: Phaser.GameObjects.Image, sparkle: boolean, size: number): number => size / (sparkle ? img.width : img.width * STAR_DOT_CORE_SHARE);
const HYPER_DARK = 0x05060f;

/** Что гиперпрыжок требует от фона в этом кадре (подмножество HyperjumpFrame). */
export interface BackdropHyperjump {
  readonly streakLength: number;
  readonly glowAlpha: number;
  readonly vignetteAlpha: number;
}

export interface BackdropDeps {
  readonly config: Config;
  readonly themes: ThemesFile;
  readonly theme: Theme;
  readonly random: () => number;
}

export class SpaceBackdrop {
  private readonly field: StarField;
  private readonly stars: Phaser.GameObjects.Image[] = [];
  private nebula: Phaser.GameObjects.Image[] = [];
  /** Туманность прежнего сектора: гаснет на время смены. */
  private fading: { img: Phaser.GameObjects.Image; alpha: number }[] = [];
  private nebulaTargets: number[] = [];
  private readonly nebulaFade = new Fade();
  private nebulaMs = 0;
  private view: ViewRect | null = null;
  private currentSector: number | null = null;
  /** Текущая V: пятно glow и звёзды идут за ней, туманность смещается на nebulaShare её сдвига. */
  private vanish: Point;
  /** Базовая V и пятна туманности текущей раскладки (Ф26). */
  private vanishBase: Point;
  private spots: readonly Point[] = nebulaSpots(ZONE.width, ZONE.height);
  private readonly glowSpot: Phaser.GameObjects.Image;
  /** Свечение гиперпрыжка у V: GLOW_LAYERS спрайтов ADD. */
  private readonly hyperGlow: Phaser.GameObjects.Image[];
  private readonly hyperVignette: Phaser.GameObjects.Image;
  /** Размер каждой звезды (диаметр / сторона блика) и тип — чтобы вернуть вид после штрихов. */
  private readonly starSize: number[] = [];
  private readonly starSparkle: boolean[] = [];
  private streaking = false;
  private streakLength = 1;
  private readonly themeFade = new Fade();
  private tintFrom: { glow: number; particles: number };
  private tintTo: { glow: number; particles: number };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: BackdropDeps,
  ) {
    const { config, themes, theme } = deps;
    ensureVignette(scene.textures);
    const { vanishPoint } = config.flight;
    this.vanish = vanishPoint;
    this.vanishBase = vanishPoint;
    this.tintFrom = this.tintTo = { glow: hexToInt(theme.glow), particles: hexToInt(theme.particles) };
    this.glowSpot = scene.add
      .image(vanishPoint.x, vanishPoint.y, TEX.glow)
      .setTint(hexToInt(theme.glow))
      .setAlpha(themes.glowSpot.alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(themes.glowSpot.radius * 2, themes.glowSpot.radius * 2)
      .setDepth(DEPTH.glowSpot);

    this.hyperGlow = Array.from({ length: GLOW_LAYERS }, () =>
      scene.add
        .image(vanishPoint.x, vanishPoint.y, TEX.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(HYPERJUMP.glowSizePx, HYPERJUMP.glowSizePx)
        .setDepth(DEPTH.stars + 3)
        .setVisible(false),
    );
    this.hyperVignette = scene.add.image(0, 0, TEX.vignette).setOrigin(0, 0).setTint(HYPER_DARK).setDepth(DEPTH.vignette - 1).setVisible(false);

    const layers = config.backgroundStars;
    this.field = new StarField(
      layers.map((l) => ({ count: l.count, speedFactor: l.speedFactor })),
      {
        vanish: vanishPoint,
        reachMargin: Math.hypot(config.flight.drift.amplitude.x, config.flight.drift.amplitude.y),
        positionExponent: config.flight.positionExponent,
        bodyLifeSec: (config.flight.lifeSec.min + config.flight.lifeSec.max) / 2,
        respawnZ: RESPAWN_Z,
        random: deps.random,
      },
    );
    const tint = hexToInt(theme.particles);
    for (const star of this.field.stars) {
      const layer = layers[star.layer];
      const sizes = layer?.sizePx ?? 2;
      const size = typeof sizes === 'number' ? sizes : (sizes[0] ?? 12) + ((sizes[1] ?? 16) - (sizes[0] ?? 12)) * deps.random();
      const sparkle = typeof sizes !== 'number';
      const img = scene.add
        .image(star.x, star.y, sparkle ? TEX.starSpark : TEX.starDot)
        .setTint(tint)
        .setAlpha(layer?.alpha ?? 1)
        .setDepth(DEPTH.stars + star.layer);
      // точки: размер — диаметр круга (текстура 16 с кругом 14); блик — 4 луча на всю текстуру
      img.setScale(starScale(img, sparkle, size));
      this.stars.push(img);
      this.starSize.push(size);
      this.starSparkle.push(sparkle);
    }
  }

  /** Блуждающая V (Ф6б): двигает пятно glow, вспышку гиперпрыжка и лучи звёзд. */
  setVanish(v: Point): void {
    this.vanish = v;
    this.field.setVanish(v);
    this.glowSpot.setPosition(v.x, v.y);
    for (const glow of this.hyperGlow) glow.setPosition(v.x, v.y);
  }

  /** Раскладка сменилась (Ф26): пятна туманности по размеру зоны, сдвиг туманности — от новой базовой V. */
  setZone(width: number, height: number, vanishBase: Point): void {
    this.spots = nebulaSpots(width, height);
    this.vanishBase = vanishBase;
  }

  fit(view: ViewRect): void {
    this.view = view;
    this.field.fit(view);
    this.hyperVignette.setPosition(view.x, view.y).setDisplaySize(view.width, view.height);
    this.syncStars();
  }

  /**
   * Гиперпрыжок (STYLE, «Гиперпрыжок, 1.5 с»): звёзды-штрихи по лучам от V длиной ×streakLength, glow у V,
   * тёмная виньетка по краям. null — обычный вид (штрихи сжаты обратно в точки).
   */
  setHyperjump(frame: BackdropHyperjump | null): void {
    if (!frame) {
      if (this.streaking) this.endStreaks();
      for (const glow of this.hyperGlow) glow.setVisible(false);
      this.hyperVignette.setVisible(false);
      return;
    }
    if (!this.streaking) this.beginStreaks();
    this.streakLength = frame.streakLength;
    for (const glow of this.hyperGlow) glow.setAlpha(frame.glowAlpha).setVisible(frame.glowAlpha > 0);
    this.hyperVignette.setAlpha(frame.vignetteAlpha).setVisible(frame.vignetteAlpha > 0);
    this.syncStars();
  }

  private beginStreaks(): void {
    this.streaking = true;
    for (const img of this.stars) img.setTexture(TEX.streak).setOrigin(0.5, 1);
  }

  private endStreaks(): void {
    this.streaking = false;
    this.stars.forEach((img, i) => {
      const sparkle = this.starSparkle[i] ?? false;
      const size = this.starSize[i] ?? 2;
      img
        .setTexture(sparkle ? TEX.starSpark : TEX.starDot)
        .setOrigin(0.5, 0.5)
        .setRotation(0)
        .setScale(starScale(img, sparkle, size));
    });
  }

  /** Тема сменилась: пятно glow и тон звёзд плавно переходят за durationMs (themes.json → crossfadeMs). */
  setTheme(theme: Theme, durationMs: number): void {
    this.tintFrom = this.currentTint();
    this.tintTo = { glow: hexToInt(theme.glow), particles: hexToInt(theme.particles) };
    this.themeFade.start(durationMs);
    this.applyTint();
  }

  private currentTint(): { glow: number; particles: number } {
    const k = this.themeFade.progress;
    return { glow: mixColor(this.tintFrom.glow, this.tintTo.glow, k), particles: mixColor(this.tintFrom.particles, this.tintTo.particles, k) };
  }

  private applyTint(): void {
    const tint = this.currentTint();
    this.glowSpot.setTint(tint.glow);
    for (const star of this.stars) star.setTint(tint.particles);
  }

  /** Туманность текущего сектора (не пула): у сектора 1 её нет. fadeMs > 0 — плавная смена, прежняя гаснет. */
  setSector(sectorId: number, fadeMs = 0): void {
    if (this.currentSector === sectorId) return;
    this.currentSector = sectorId;
    for (const f of this.fading) f.img.destroy();
    this.fading = fadeMs > 0 ? this.nebula.map((img) => ({ img, alpha: img.alpha })) : [];
    if (fadeMs <= 0) for (const img of this.nebula) img.destroy();
    const sector = this.deps.config.sectors.find((s) => s.id === sectorId);
    this.nebula = [];
    this.nebulaTargets = [];
    if (sector?.nebula) {
      const blend = this.deps.config.nebula.blendMode === 'ADD' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL;
      this.nebula = sector.nebula.colors.slice(0, this.deps.config.nebula.blobs).map((color, i) => {
        const spot = this.spots[i % this.spots.length] ?? this.spots[0] ?? { x: 0, y: 0 };
        this.nebulaTargets.push(sector.nebula?.alphaMax ?? 0);
        return this.scene.add
          .image(spot.x, spot.y, TEX.nebula)
          .setTint(hexToInt(color))
          .setAlpha(fadeMs > 0 ? 0 : (sector.nebula?.alphaMax ?? 0))
          .setBlendMode(blend)
          .setDisplaySize(NEBULA_SIZE_PX, NEBULA_SIZE_PX)
          .setDepth(DEPTH.nebula);
      });
    }
    this.nebulaFade.start(fadeMs);
  }

  /** speedMultiplier — скорость звёзд в гиперпрыжке (×1 → ×12). */
  update(dtMs: number, speedMultiplier = 1): void {
    if (!this.view) return;
    this.field.update(dtMs, this.view, speedMultiplier);
    this.syncStars();
    this.nebulaMs += dtMs;
    this.updateFades(dtMs);
    const { drift } = this.deps.config.flight;
    const shiftX = (this.vanish.x - this.vanishBase.x) * drift.nebulaShare;
    const shiftY = (this.vanish.y - this.vanishBase.y) * drift.nebulaShare;
    const omega = this.deps.config.nebula.driftPxPerSec / NEBULA_DRIFT_RADIUS_PX;
    this.nebula.forEach((img, i) => {
      const spot = this.spots[i % this.spots.length] ?? { x: 0, y: 0 };
      const a = (this.nebulaMs / 1000) * omega + i * Math.PI;
      img.setPosition(spot.x + Math.cos(a) * NEBULA_DRIFT_RADIUS_PX + shiftX, spot.y + Math.sin(a) * NEBULA_DRIFT_RADIUS_PX + shiftY);
    });
  }

  private updateFades(dtMs: number): void {
    if (this.themeFade.active) {
      this.themeFade.tick(dtMs);
      this.applyTint();
    }
    if (this.nebulaFade.active || this.fading.length > 0) {
      this.nebulaFade.tick(dtMs);
      const k = this.nebulaFade.progress;
      this.nebula.forEach((img, i) => img.setAlpha((this.nebulaTargets[i] ?? 0) * k));
      for (const f of this.fading) f.img.setAlpha(f.alpha * (1 - k));
      if (!this.nebulaFade.active) {
        for (const f of this.fading) f.img.destroy();
        this.fading = [];
      }
    }
  }

  private syncStars(): void {
    this.field.stars.forEach((s, i) => {
      const img = this.stars[i];
      if (!img) return;
      img.setPosition(s.x, s.y);
      if (!this.streaking) return;
      // штрих: голова на звезде, хвост к V; ширина — доля размера, длина — размер × streakLength
      const size = this.starSize[i] ?? 2;
      const length = Math.max(size, HYPERJUMP.streakBasePx) * this.streakLength;
      img.setRotation(Math.atan2(s.dirY, s.dirX) - Math.PI / 2);
      img.setScale(Math.max(2, size * 0.6) / img.width, length / img.height);
    });
  }
}
