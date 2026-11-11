// Тела на экране: рисует по core.frames() (позиция, масштаб, alpha, порядок по z), вращение и спутники.
// Механику не считает: траекторию, z и зону попадания даёт ядро. Комета и метеор (вид с головой hx,hy) в полёте —
// два слоя (Ф19, STYLE «Живой хвост»): голова и хвост-лента Rope под ней, оба повёрнуты против вектора движения кадра;
// хвост колышется, дышит и мерцает (model/tail-wave.ts), голова роняет частицы шлейфа (model/comet-trail.ts). Видимое тело всегда кликабельно: угасание идёт внутри жизни (alpha кадра),
// после BodyExpired спрайт исчезает сразу (STYLE, «Холст и глубина z», с Ф17).
import type Phaser from 'phaser';
import type { BodyFrame } from '../../core/flight/body-frame';
import { exitFade } from '../../core/flight/patterns/depth';
import type { BodySpec } from '../../core/spawn/body-spec';
import type { Config, Species } from '../../data/types';
import { DEPTH } from '../layout';
import { hexToInt } from '../model/color';
import { BODY_LOOK, FX } from '../style';
import { TrailEmitter } from '../model/comet-trail';
import { tailShape } from '../model/tail-wave';
import { MOON_DISC_UNITS, TAIL_TEXTURE_PX, TEX, flightRequests, hasSplitTail, tailKey } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';
import type { TrailLayer } from './trail-layer';

const BOX_UNITS = 100;
const DEG = Math.PI / 180;
/** Phaser.BlendModes.ADD (модуль импортирует только типы Phaser). */
const BLEND_ADD = 1;
/** Порядок по z: depth = bodies + z × шаг, спутники ±половина шага. */
const Z_DEPTH_STEP = 10;
/** Хвост лежит под шлейфом, шлейф под головой (STYLE: частицы позади головы, поверх хвоста). */
const TAIL_DEPTH_OFFSET = -0.6;
const TRAIL_DEPTH_OFFSET = -0.3;

/** Хвост: лента Rope (WebGL) или обычный спрайт (Canvas, без колыхания). */
type Tail = Phaser.GameObjects.Rope | Phaser.GameObjects.Image;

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
  /** Текстура головы (или целого тела). */
  readonly textureKey: string;
  /** Текстуры, без которых тело не показывается: голова и (у кометы, метеора) хвост. */
  readonly neededKeys: readonly string[];
  /** Хвост-слой и эмиттер шлейфа — только у комет и метеоров. */
  tail: Tail | null;
  /** Сколько частиц шлейфа решил родить эмиттер этого тела (для e2e). */
  emitted: number;
  readonly emitter: TrailEmitter | null;
  /** Текстура вида ещё не собрана (ленивая сборка): тело скрыто, пока store её не отдаст. */
  textured: boolean;
  ageMs: number;
}

export interface BodyLayerDeps {
  readonly flight: Config['flight'];
  readonly speciesById: (id: string) => Species;
  readonly store: TextureStore;
  readonly config: Pick<Config, 'particles'>;
  readonly trail: TrailLayer;
  readonly random: () => number;
  /** Рендер WebGL: хвост лентой Rope; иначе спрайтом. */
  readonly webgl: boolean;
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
    const requests = flightRequests(species, spec.paletteIndex);
    const request = requests[0];
    if (!request) throw new Error(`Нет текстур вида ${species.id}`);
    // запросить надо все слои (every остановился бы на первом неготовом)
    const textured = requests.map((r) => this.deps.store.request(r, PRIORITY.visible)).every(Boolean);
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
    const split = hasSplitTail(species);
    const { flight } = this.deps;
    const emitter = split ? new TrailEmitter({ trail: this.deps.config.particles.cometTrail, sizeScale: flight.sizeScale, exitFadeMs: flight.depthMotion.exitFadeMs }) : null;
    const view: BodyView = { spec, species, image, moons, ring, textureKey: request.key, neededKeys: requests.map((r) => r.key), tail: null, emitted: 0, emitter, textured, ageMs: 0 };
    if (textured) this.attachTail(view);
    this.views.set(spec.id, view);
  }

  /** Слои тел с хвостом (для e2e): есть ли голова и хвост, тип хвоста, точки ленты (локальные, до масштаба). */
  tailDebug(): { id: number; kind: string; ageMs: number; emitted: number; head: boolean; tail: 'rope' | 'sprite' | null; points: { x: number; y: number }[]; alpha: number }[] {
    return [...this.views.values()]
      .filter((v) => v.emitter)
      .map((v) => ({
        id: v.spec.id,
        kind: v.spec.kind,
        ageMs: v.ageMs,
        emitted: v.emitted,
        head: v.image.visible,
        tail: v.tail ? ('points' in v.tail ? 'rope' : 'sprite') : null,
        points: v.tail && 'points' in v.tail ? v.tail.points.map((p) => ({ x: p.x, y: p.y })) : [],
        alpha: v.tail?.alpha ?? 0,
      }));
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
    // голова и хвост исчезают вместе (STYLE «Живой хвост»)
    for (const target of [image, view.tail]) {
      if (!target) continue;
      this.scene.tweens.add({
        targets: target,
        scaleX: target.scaleX * FX.bodyPop.scale,
        scaleY: target.scaleY * FX.bodyPop.scale,
        alpha: 0,
        duration: FX.bodyPop.ms,
        onComplete: () => target.destroy(),
      });
    }
    return { color: hexToInt(palette?.base ?? '#FFFFFF'), boxSidePx: image.displayWidth, rotation: image.rotation };
  }

  /** Ядро сняло тело (жизнь кончилась, оно уже погасло): спрайт исчезает сразу — видимое тело всегда кликабельно. */
  expire(id: number): void {
    this.destroy(id);
  }

  /** Все тела сразу (гиперпрыжок, Ф6): убрать без анимации. */
  clear(ids: readonly number[]): void {
    for (const id of ids) this.destroy(id);
  }

  update(dtMs: number, frames: readonly BodyFrame[]): void {
    const byId = new Map(frames.map((f) => [f.id, f]));
    for (const [id, view] of this.views) {
      view.ageMs += dtMs;
      if (!view.textured) {
        if (!view.neededKeys.every((key) => this.deps.store.ready(key))) {
          // тело ещё не нарисовано: полёт идёт в ядре, на экране его пока нет
          if (!byId.has(id)) this.destroy(id);
          continue;
        }
        view.textured = true;
        view.image.setTexture(view.textureKey).setVisible(true);
        this.attachTail(view);
      }
      const frame = byId.get(id);
      if (!frame) {
        this.destroy(id);
        continue;
      }
      this.draw(view, frame);
      this.emitTrail(view, frame, dtMs);
    }
  }

  /** Хвост кометы или метеора (после того как собраны обе текстуры). */
  private attachTail(view: BodyView): void {
    if (!view.emitter) return;
    const key = tailKey(view.species.id, view.spec.paletteIndex);
    const { x, y } = view.image;
    // точки ленты зададим сами каждый кадр (drawTail); число — из config
    const points = Array.from({ length: Math.max(2, this.deps.flight.tailAnim.ropePoints) }, () => ({ x: 0, y: 0 }));
    view.tail = this.deps.webgl ? this.scene.add.rope(x, y, key, undefined, points, true) : this.scene.add.image(x, y, key).setOrigin(1, 0.5);
  }

  /** Шлейф: эмиттер решает, сколько частиц родить; места берёт общий пул (TrailLayer). */
  private emitTrail(view: BodyView, frame: BodyFrame, dtMs: number): void {
    if (!view.emitter || !view.textured) return;
    const { spec, species } = view;
    const palette = species.palettes[spec.paletteIndex] ?? species.palettes[0];
    if (!palette) return;
    const isDepth = spec.path.pattern === 'depth';
    const fresh = view.emitter.step(
      {
        dtMs,
        x: frame.x,
        y: frame.y,
        vx: frame.vx,
        vy: frame.vy,
        size: spec.size,
        kind: spec.kind,
        palette,
        headRadiusPx: (species.hit_r / BOX_UNITS) * frame.boxSidePx,
        depth: isDepth ? { scale: frame.scale, alpha: frame.alpha, msLeft: (1 - frame.u) * spec.lifeSec * 1000 } : null,
        freeInPool: this.deps.trail.freeInPool,
      },
      this.deps.random,
    );
    view.emitted += fresh.length;
    if (fresh.length > 0) this.deps.trail.add(fresh, DEPTH.bodies + frame.z * Z_DEPTH_STEP + TRAIL_DEPTH_OFFSET);
  }

  /** Хвост в кадре: поворот по скорости, масштаб бокса, волна по точкам ленты, дыхание и мерцание. */
  private drawTail(view: BodyView, frame: BodyFrame, depth: number): void {
    const { tail } = view;
    if (!tail) return;
    const shape = tailShape(view.spec.id, view.spec.kind, view.ageMs, this.deps.flight.tailAnim);
    const scale = frame.boxSidePx / TAIL_TEXTURE_PX.width;
    tail.setPosition(frame.x, frame.y).setRotation(Math.atan2(frame.vy, frame.vx)).setAlpha(frame.alpha * shape.alpha).setDepth(depth + TAIL_DEPTH_OFFSET);
    if (!('points' in tail)) {
      tail.setScale(scale * shape.length, scale);
      return;
    }
    tail.setScale(scale);
    const length = TAIL_TEXTURE_PX.width * shape.length;
    const n = shape.offsets.length;
    // точки ленты идут от кончика (u = 0 в текстуре) к голове; голова в (0, 0), хвост уходит в −x
    tail.points.forEach((point, i) => {
      const j = n - 1 - i;
      point.x = -(j / (n - 1)) * length;
      point.y = (shape.offsets[j] ?? 0) * length;
    });
    tail.setDirty();
  }

  private draw(view: BodyView, frame: BodyFrame): void {
    const { image, spec } = view;
    const depth = DEPTH.bodies + frame.z * Z_DEPTH_STEP;
    image.setPosition(frame.x, frame.y).setDisplaySize(frame.boxSidePx, frame.boxSidePx).setAlpha(frame.alpha).setDepth(depth);
    if (view.species.hx !== null) {
      // хвост против движения: rotation = atan2(−v) − 225°
      image.setRotation(Math.atan2(-frame.vy, -frame.vx) - BODY_LOOK.tailTextureDeg * DEG);
      this.drawTail(view, frame, depth);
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
        .setAlpha((h.alpha.max - (h.alpha.max - h.alpha.min) * k) * (spec.path.pattern === 'depth' ? exitFade(frame.u, spec.lifeSec, this.deps.flight.depthMotion.exitFadeMs) : 1))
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
        .setAlpha(frame.alpha)
        .setDepth(depth + (behind ? -0.5 : 0.5));
    }
  }

  private destroy(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    view.image.destroy();
    view.tail?.destroy();
    view.ring?.destroy();
    for (const m of view.moons) m.image.destroy();
    this.views.delete(id);
  }
}
