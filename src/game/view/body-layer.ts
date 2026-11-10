// Тела на экране: рисует по core.frames() (позиция, масштаб, alpha, порядок по z), вращение и спутники.
// Механику не считает: траекторию, z и зону попадания даёт ядро. Хвост кометы и метеора (вид с головой hx,hy)
// повёрнут против вектора движения кадра. После BodyExpired тело в ядре снято: depth-тело вид дотягивает
// за край той же формулой пути и гасит; боковые траектории кончаются за краем сами (STYLE, «Холст и глубина z»).
import type Phaser from 'phaser';
import { bodyFrame, type BodyFrame } from '../../core/flight/body-frame';
import type { BodySpec } from '../../core/spawn/body-spec';
import type { Config, Species } from '../../data/types';
import { DEPTH } from '../layout';
import { hexToInt } from '../model/color';
import { BODY_LOOK, FX } from '../style';
import { MOON_DISC_UNITS, TEX, bodyRequest } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';

const BOX_UNITS = 100;
const DEG = Math.PI / 180;
/** Phaser.BlendModes.ADD (модуль импортирует только типы Phaser). */
const BLEND_ADD = 1;
/** Порядок по z: depth = bodies + z × шаг, спутники ±половина шага. */
const Z_DEPTH_STEP = 10;

interface Moon {
  readonly image: Phaser.GameObjects.Image;
  readonly orbit: number;
  readonly periodMs: number;
  readonly phase: number;
}

interface BodyView {
  readonly spec: BodySpec;
  readonly species: Species;
  readonly image: Phaser.GameObjects.Image;
  readonly moons: Moon[];
  /** Кольцо-подсветка тела награды («Редкая находка», «Новый вид»); у обычных тел null. */
  readonly ring: Phaser.GameObjects.Image | null;
  readonly textureKey: string;
  /** Текстура вида ещё не собрана (ленивая сборка): тело скрыто, пока store её не отдаст. */
  textured: boolean;
  ageMs: number;
  /** Время после BodyExpired; null — тело ещё в ядре. */
  exitMs: number | null;
}

export interface BodyLayerDeps {
  readonly flight: Config['flight'];
  readonly speciesById: (id: string) => Species;
  readonly store: TextureStore;
}

export class BodyLayer {
  private readonly views = new Map<number, BodyView>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: BodyLayerDeps,
  ) {}

  get count(): number {
    return this.views.size;
  }

  spawn(spec: BodySpec): void {
    const species = this.deps.speciesById(spec.speciesId);
    const request = bodyRequest(species, spec.paletteIndex);
    const textured = this.deps.store.request(request, PRIORITY.visible);
    const image = this.scene.add.image(spec.end.x, spec.end.y, textured ? request.key : '__DEFAULT').setVisible(textured);
    image.setOrigin((species.hx ?? BOX_UNITS / 2) / BOX_UNITS, (species.hy ?? BOX_UNITS / 2) / BOX_UNITS);
    const { moon } = BODY_LOOK;
    const moons = spec.satellites.map((phase, i, all) => {
      const k = all.length > 1 ? i / (all.length - 1) : 0.5;
      return {
        image: this.scene.add.image(0, 0, TEX.moon),
        orbit: moon.orbit.min + (moon.orbit.max - moon.orbit.min) * k,
        periodMs: (moon.periodSec.min + (moon.periodSec.max - moon.periodSec.min) * phase) * 1000,
        phase,
      };
    });
    const rewarded = spec.forced === 'rareFind' || spec.forced === 'discovery';
    const ring = rewarded ? this.scene.add.image(spec.end.x, spec.end.y, TEX.ringShock).setTint(hexToInt(BODY_LOOK.highlight.color)).setBlendMode(BLEND_ADD).setVisible(false) : null;
    this.views.set(spec.id, { spec, species, image, moons, ring, textureKey: request.key, textured, ageMs: 0, exitMs: null });
  }

  /** Id тел с видимым кольцом-подсветкой (для e2e). */
  highlighted(): number[] {
    return [...this.views.values()].filter((v) => v.ring?.visible).map((v) => v.spec.id);
  }

  /** Тело лопнуто: scale ×1.25 и fade за 90 мс, затем удаление. Возвращает цвет тела для FX. */
  pop(id: number): { color: number; boxSidePx: number; rotation: number } | null {
    const view = this.views.get(id);
    if (!view) return null;
    this.views.delete(id);
    const palette = view.species.palettes[view.spec.paletteIndex] ?? view.species.palettes[0];
    const { image } = view;
    for (const m of view.moons) m.image.destroy();
    view.ring?.destroy();
    this.scene.tweens.add({
      targets: image,
      scaleX: image.scaleX * FX.bodyPop.scale,
      scaleY: image.scaleY * FX.bodyPop.scale,
      alpha: 0,
      duration: FX.bodyPop.ms,
      onComplete: () => image.destroy(),
    });
    return { color: hexToInt(palette?.base ?? '#FFFFFF'), boxSidePx: image.displayWidth, rotation: image.rotation };
  }

  /** Ядро сняло тело (z ≥ 1): дальше только визуальный пролёт за край с fade. */
  expire(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    if (view.spec.path.pattern === 'depth') view.exitMs = 0;
    else this.destroy(id);
  }

  /** Все тела сразу (гиперпрыжок, Ф6): убрать без анимации. */
  clear(ids: readonly number[]): void {
    for (const id of ids) this.destroy(id);
  }

  update(dtMs: number, frames: readonly BodyFrame[]): void {
    const byId = new Map(frames.map((f) => [f.id, f]));
    for (const [id, view] of this.views) {
      view.ageMs += dtMs;
      if (view.exitMs !== null) view.exitMs += dtMs;
      if (!view.textured) {
        if (!this.deps.store.ready(view.textureKey)) {
          // тело ещё не нарисовано: полёт идёт в ядре, на экране его пока нет
          if (!byId.has(id) && view.exitMs === null) this.destroy(id);
          continue;
        }
        view.textured = true;
        view.image.setTexture(view.textureKey).setVisible(true);
      }
      const frame = view.exitMs === null ? byId.get(id) : this.exitFrame(view);
      if (!frame || (view.exitMs !== null && view.exitMs >= BODY_LOOK.exitFadeMs)) {
        this.destroy(id);
        continue;
      }
      this.draw(view, frame, view.exitMs === null ? 1 : 1 - view.exitMs / BODY_LOOK.exitFadeMs);
    }
  }

  private exitFrame(view: BodyView): BodyFrame {
    return bodyFrame({ spec: view.spec, ageMs: view.ageMs }, view.species, this.deps.flight, 0);
  }

  private draw(view: BodyView, frame: BodyFrame, fade: number): void {
    const { image, spec } = view;
    const depth = DEPTH.bodies + frame.z * Z_DEPTH_STEP;
    image.setPosition(frame.x, frame.y).setDisplaySize(frame.boxSidePx, frame.boxSidePx).setAlpha(frame.alpha * fade).setDepth(depth);
    if (view.species.hx !== null) {
      // хвост против движения: rotation = atan2(−v) − 225°
      image.setRotation(Math.atan2(-frame.vy, -frame.vx) - BODY_LOOK.tailTextureDeg * DEG);
    } else {
      image.setRotation(spec.rotationDegPerSec * DEG * (view.ageMs / 1000));
    }
    if (view.ring) {
      const h = BODY_LOOK.highlight;
      const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * view.ageMs) / h.periodMs);
      const side = frame.boxSidePx * (h.scale.min + (h.scale.max - h.scale.min) * k);
      view.ring
        .setVisible(true)
        .setPosition(frame.x, frame.y)
        .setDisplaySize(side, side)
        .setAlpha((h.alpha.max - (h.alpha.max - h.alpha.min) * k) * fade)
        .setDepth(depth - 0.75);
    }
    const unit = frame.boxSidePx / BOX_UNITS;
    // спрайт луны больше диска: в moon.svg диск занимает MOON_DISC_UNITS из 100
    const moonSide = (BODY_LOOK.moon.radius * 2 * unit * BOX_UNITS) / (MOON_DISC_UNITS * 2);
    for (const m of view.moons) {
      const a = (view.ageMs / m.periodMs + m.phase) * Math.PI * 2;
      const behind = Math.sin(a) < 0;
      m.image
        .setPosition(frame.x + Math.cos(a) * m.orbit * unit, frame.y + Math.sin(a) * m.orbit * unit * 0.35)
        .setDisplaySize(moonSide, moonSide)
        .setAlpha(frame.alpha * fade)
        .setDepth(depth + (behind ? -0.5 : 0.5));
    }
  }

  private destroy(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    view.image.destroy();
    view.ring?.destroy();
    for (const m of view.moons) m.image.destroy();
    this.views.delete(id);
  }
}
