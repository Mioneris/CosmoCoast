// Тела на экране: рисует по core.frames() (позиция, масштаб, alpha, порядок по z), вращение и спутники.
// Механику не считает: z, позицию и зону попадания даёт ядро. После BodyExpired тело в ядре снято,
// а вид дотягивает пролёт за край той же формулой пути и гасит его (STYLE, «Холст и глубина z»).
import type Phaser from 'phaser';
import type { BodyFrame } from '../../core/flight/body-frame';
import { alphaAt, positionAt, scaleAt } from '../../core/flight/depth';
import type { BodySpec } from '../../core/spawn/body-spec';
import type { Config, Species } from '../../data/types';
import { DEPTH } from '../layout';
import { hexToInt } from '../model/color';
import { BODY_LOOK, FX } from '../style';
import { TEX } from '../textures/code-textures';
import { ensureBodyTexture } from '../textures/body-placeholder';

const BOX_UNITS = 100;
const DEG = Math.PI / 180;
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
  ageMs: number;
  /** Время после BodyExpired; null — тело ещё в ядре. */
  exitMs: number | null;
}

export interface BodyLayerDeps {
  readonly flight: Config['flight'];
  readonly speciesById: (id: string) => Species;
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
    const key = ensureBodyTexture(this.scene.textures, species, spec.paletteIndex, this.deps.flight.satellites);
    const image = this.scene.add.image(spec.end.x, spec.end.y, key);
    image.setOrigin((species.hx ?? BOX_UNITS / 2) / BOX_UNITS, (species.hy ?? BOX_UNITS / 2) / BOX_UNITS);
    const { moon } = BODY_LOOK;
    const moons = spec.satellites.map((phase, i, all) => {
      const k = all.length > 1 ? i / (all.length - 1) : 0.5;
      return {
        image: this.scene.add.image(0, 0, TEX.moon).setTint(hexToInt(moon.color)),
        orbit: moon.orbit.min + (moon.orbit.max - moon.orbit.min) * k,
        periodMs: (moon.periodSec.min + (moon.periodSec.max - moon.periodSec.min) * phase) * 1000,
        phase,
      };
    });
    this.views.set(spec.id, { spec, species, image, moons, ageMs: 0, exitMs: null });
  }

  /** Тело лопнуто: scale ×1.25 и fade за 90 мс, затем удаление. Возвращает цвет тела для FX. */
  pop(id: number): { color: number; boxSidePx: number; rotation: number } | null {
    const view = this.views.get(id);
    if (!view) return null;
    this.views.delete(id);
    const palette = view.species.palettes[view.spec.paletteIndex] ?? view.species.palettes[0];
    const { image } = view;
    for (const m of view.moons) m.image.destroy();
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
    if (view) view.exitMs = 0;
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
      const frame = view.exitMs === null ? byId.get(id) : this.exitFrame(view);
      if (!frame || (view.exitMs !== null && view.exitMs >= BODY_LOOK.exitFadeMs)) {
        this.destroy(id);
        continue;
      }
      this.draw(view, frame, view.exitMs === null ? 1 : 1 - view.exitMs / BODY_LOOK.exitFadeMs);
    }
  }

  private exitFrame(view: BodyView): BodyFrame {
    const { flight } = this.deps;
    const z = view.ageMs / (view.spec.lifeSec * 1000);
    const p = positionAt(z, flight.vanishPoint, view.spec.end, flight.positionExponent);
    const scale = scaleAt(z, flight.scale);
    return {
      id: view.spec.id,
      z,
      x: p.x,
      y: p.y,
      scale,
      alpha: alphaAt(z, flight.alpha),
      boxSidePx: flight.boxPxAtZ1 * flight.sizeScale[view.spec.size] * scale,
      hitRadiusPx: 0,
    };
  }

  private draw(view: BodyView, frame: BodyFrame, fade: number): void {
    const { image, spec } = view;
    const { vanishPoint } = this.deps.flight;
    const depth = DEPTH.bodies + frame.z * Z_DEPTH_STEP;
    image.setPosition(frame.x, frame.y).setDisplaySize(frame.boxSidePx, frame.boxSidePx).setAlpha(frame.alpha * fade).setDepth(depth);
    if (view.species.hx !== null) {
      // хвост на V: rotation = atan2(V − P) − 225°
      image.setRotation(Math.atan2(vanishPoint.y - frame.y, vanishPoint.x - frame.x) - BODY_LOOK.tailTextureDeg * DEG);
    } else {
      image.setRotation(spec.rotationDegPerSec * DEG * (view.ageMs / 1000));
    }
    const unit = frame.boxSidePx / BOX_UNITS;
    for (const m of view.moons) {
      const a = (view.ageMs / m.periodMs + m.phase) * Math.PI * 2;
      const behind = Math.sin(a) < 0;
      m.image
        .setPosition(frame.x + Math.cos(a) * m.orbit * unit, frame.y + Math.sin(a) * m.orbit * unit * 0.35)
        .setDisplaySize(BODY_LOOK.moon.radius * 2 * unit, BODY_LOOK.moon.radius * 2 * unit)
        .setAlpha(frame.alpha * fade)
        .setDepth(depth + (behind ? -0.5 : 0.5));
    }
  }

  private destroy(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    view.image.destroy();
    for (const m of view.moons) m.image.destroy();
    this.views.delete(id);
  }
}
