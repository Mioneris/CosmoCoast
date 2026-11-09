// Фон сцены игры поверх градиента темы (docs/STYLE.md): пятно glow у точки схода V, туманность текущего
// сектора (2 пятна ADD, дрейф) и 3 слоя фоновых звёзд с параллаксом от V (98 спрайтов, в лимит частиц
// не входят). Цвет звёзд — тон частиц темы. Движение звёзд — model/star-field.ts.
import Phaser from 'phaser';
import type { Config, Point, Theme, ThemesFile } from '../../data/types';
import { DEPTH, ZONE } from '../layout';
import { hexToInt } from '../model/color';
import { StarField } from '../model/star-field';
import { TEX } from '../textures/code-textures';
import type { ViewRect } from './viewport';

/** Туманность: пятно внизу слева и вверху справа зоны (STYLE), размер пятна — допущение (Ф4). */
const NEBULA_SPOTS: readonly Point[] = [
  { x: ZONE.width * 0.22, y: ZONE.height * 0.78 },
  { x: ZONE.width * 0.78, y: ZONE.height * 0.24 },
];
const NEBULA_SIZE_PX = 560;
/** Радиус круга дрейфа: скорость driftPxPerSec по окружности этого радиуса. */
const NEBULA_DRIFT_RADIUS_PX = 30;
/** Звезда возрождается у V с z из [0, RESPAWN_Z]. */
const RESPAWN_Z = 0.12;
const STAR_TEXTURE_PX = { dot: 16, sparkle: 128 } as const;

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
  private nebulaMs = 0;
  private view: ViewRect | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: BackdropDeps,
  ) {
    const { config, themes, theme } = deps;
    const { vanishPoint } = config.flight;
    scene.add
      .image(vanishPoint.x, vanishPoint.y, TEX.glow)
      .setTint(hexToInt(theme.glow))
      .setAlpha(themes.glowSpot.alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(themes.glowSpot.radius * 2, themes.glowSpot.radius * 2)
      .setDepth(DEPTH.glowSpot);

    const layers = config.backgroundStars;
    this.field = new StarField(
      layers.map((l) => ({ count: l.count, speedFactor: l.speedFactor })),
      {
        vanish: vanishPoint,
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
        .image(star.x, star.y, sparkle ? TEX.sparkle4 : TEX.dot)
        .setTint(tint)
        .setAlpha(layer?.alpha ?? 1)
        .setDepth(DEPTH.stars + star.layer);
      // точки: размер — диаметр круга (текстура 16 с кругом 14); блик — 4 луча на всю текстуру
      img.setScale(sparkle ? size / STAR_TEXTURE_PX.sparkle : size / (STAR_TEXTURE_PX.dot - 2));
      this.stars.push(img);
    }
  }

  fit(view: ViewRect): void {
    this.view = view;
    this.field.fit(view);
    this.syncStars();
  }

  /** Туманность текущего сектора (не пула): у сектора 1 её нет. */
  setSector(sectorId: number): void {
    for (const img of this.nebula) img.destroy();
    this.nebula = [];
    const sector = this.deps.config.sectors.find((s) => s.id === sectorId);
    if (!sector?.nebula) return;
    const blend = this.deps.config.nebula.blendMode === 'ADD' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL;
    this.nebula = sector.nebula.colors.slice(0, this.deps.config.nebula.blobs).map((color, i) => {
      const spot = NEBULA_SPOTS[i % NEBULA_SPOTS.length] ?? NEBULA_SPOTS[0] ?? { x: 0, y: 0 };
      return this.scene.add
        .image(spot.x, spot.y, TEX.nebula)
        .setTint(hexToInt(color))
        .setAlpha(sector.nebula?.alphaMax ?? 0)
        .setBlendMode(blend)
        .setDisplaySize(NEBULA_SIZE_PX, NEBULA_SIZE_PX)
        .setDepth(DEPTH.nebula);
    });
  }

  update(dtMs: number): void {
    if (!this.view) return;
    this.field.update(dtMs, this.view);
    this.syncStars();
    this.nebulaMs += dtMs;
    const omega = this.deps.config.nebula.driftPxPerSec / NEBULA_DRIFT_RADIUS_PX;
    this.nebula.forEach((img, i) => {
      const spot = NEBULA_SPOTS[i % NEBULA_SPOTS.length] ?? { x: 0, y: 0 };
      const a = (this.nebulaMs / 1000) * omega + i * Math.PI;
      img.setPosition(spot.x + Math.cos(a) * NEBULA_DRIFT_RADIUS_PX, spot.y + Math.sin(a) * NEBULA_DRIFT_RADIUS_PX);
    });
  }

  private syncStars(): void {
    this.field.stars.forEach((s, i) => this.stars[i]?.setPosition(s.x, s.y));
  }
}
