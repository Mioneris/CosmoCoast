// FX лопания (docs/STYLE.md, «Лопание (FX)»): вспышка, кольца, искры, штрихи, обломки, 4-лучевой блик,
// пылинки в счётчик пыли, тряска и виньетка для ★ и ★★. Рецепт — model/fx-recipes.ts, бюджет — единый пул
// ≤ config.particles.max с правилом «вполовину» (model/particle-budget.ts). Всё движется в update() сцены,
// поэтому пауза сцены останавливает и FX.
import Phaser from 'phaser';
import type { Kind, Point, Tier } from '../../data/types';
import { DEPTH, HUD_LAYOUT, dustGemCenter, type HudLayout } from '../layout';
import { easeInQuad, easeOutCubic } from '../model/anim';
import { hexToInt, mixColor } from '../model/color';
import { fxRecipe, particleCount, type FxRecipe, type RingColor } from '../model/fx-recipes';
import { ParticleBudget, splitGranted, type ParticleLimits } from '../model/particle-budget';
import { FX, GLOW_LAYERS } from '../style';
import { TEX } from '../model/texture-plan';
import { ensureVignette } from '../textures/vignette-texture';
import type { ViewRect } from './viewport';

type ParticleKind = 'spark' | 'streak' | 'chunk' | 'dust';

interface Particle {
  readonly img: Phaser.GameObjects.Image;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  ageMs: number;
  lifeMs: number;
  delayMs: number;
  size: number;
  from: Point;
  ctrl: Point;
  active: boolean;
}

interface Ring {
  readonly img: Phaser.GameObjects.Image;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: number;
  ageMs: number;
  delayMs: number;
}

interface Sprite {
  readonly img: Phaser.GameObjects.Image;
  readonly lifeMs: number;
  readonly scaleFrom: number;
  readonly scaleTo: number;
  readonly alphaFrom: number;
  readonly spinRad: number;
  ageMs: number;
}

const WHITE = 0xffffff;
const DEG = Math.PI / 180;

/** Нижняя граница базы кольца: у совсем мелких тел волна всё равно читается. */
const RING_MIN_RADIUS_PX = 16;
/** Доля стороны ring-shock.svg, занятая кругом (r 45 из 50): радиус кольца = сторона × 0,9 / 2. */
const RING_SPRITE_RATIO = 0.9;

export interface PopFx {
  readonly kind: Kind;
  readonly tier: Tier;
  readonly x: number;
  readonly y: number;
  /** Цвет тела (base палитры). */
  readonly color: number;
  readonly boxSidePx: number;
  /** Радиус диска тела в px (STYLE «Радиус диска»): база кольца лопания. */
  readonly discRadiusPx: number;
  /** Ось хвоста (рад) у комет и метеоров: штрихи лопания идут вдоль неё. Нет — вдоль луча от V. */
  readonly tailAxis?: number;
}

export class FxLayer {
  private readonly budget: ParticleBudget;
  private readonly particles: Particle[] = [];
  private readonly free: Particle[] = [];
  private readonly rings: Ring[] = [];
  private readonly sprites: Sprite[] = [];
  private readonly vignette: Phaser.GameObjects.Image;
  private vignetteMs = Number.POSITIVE_INFINITY;
  private vignetteAlpha = 0;
  private shake = { px: 0, ms: 0, ageMs: 0 };
  private hud: HudLayout = HUD_LAYOUT;

  constructor(
    private readonly scene: Phaser.Scene,
    limits: ParticleLimits,
    private readonly random: () => number,
    private vanish: Point,
  ) {
    this.budget = new ParticleBudget(limits);
    ensureVignette(scene.textures);
    this.vignette = scene.add.image(0, 0, TEX.vignette).setOrigin(0, 0).setDepth(DEPTH.vignette).setVisible(false);
  }

  /** Общий пул частиц: им пользуются и звёзды полоски (view/jump-bar-fx.ts). */
  get pool(): ParticleBudget {
    return this.budget;
  }

  get particlesInUse(): number {
    return this.budget.inUse;
  }

  get particlesMax(): number {
    return this.budget.max;
  }

  /** Раскладка сменилась (Ф26): пылинки летят к таблетке пыли новой раскладки, штрихи считаются от новой V. */
  setLayout(hud: HudLayout, vanish: Point): void {
    this.hud = hud;
    this.vanish = vanish;
  }

  fit(view: ViewRect): void {
    this.vignette.setPosition(view.x, view.y).setDisplaySize(view.width, view.height);
  }

  pop(fx: PopFx): void {
    const recipe = fxRecipe(fx.kind, fx.tier);
    this.flash(fx);
    recipe.rings.forEach((ring) => this.addRing(fx, ring.color, ring.delayMs));
    if (recipe.sparkle) this.addSparkle(fx);
    this.burst(fx, recipe);
    if (recipe.shake) this.shake = { px: recipe.shake.px, ms: recipe.shake.ms, ageMs: 0 };
    if (recipe.vignette) {
      this.vignetteAlpha = recipe.vignette.alpha;
      this.vignetteMs = 0;
      this.vignette.setTint(hexToInt(recipe.vignette.color)).setVisible(true);
    }
  }

  /** Смещение камеры от тряски (логические px). */
  update(dtMs: number): Point {
    this.updateParticles(dtMs);
    this.updateRings(dtMs);
    this.updateSprites(dtMs);
    this.updateVignette(dtMs);
    return this.shakeOffset(dtMs);
  }

  // ---------- частицы пула ----------

  private burst(fx: PopFx, r: FxRecipe): void {
    const groups = [r.sparks, r.streaks, r.chunks, r.dust];
    const granted = this.budget.take(particleCount(r));
    const [sparks = 0, streaks = 0, chunks = 0, dust = 0] = splitGranted(groups, granted);
    const sparkTint =
      r.sparkColor === 'rare'
        ? mixColor(fx.color, hexToInt(FX.rare.color), 0.5)
        : mixColor(fx.color, WHITE, r.sparkColor === 'metal' ? FX.spark.metalWhiteMix : FX.spark.whiteMix);
    for (let i = 0; i < sparks; i++) {
      const a = this.random() * Math.PI * 2;
      const v = this.between(FX.spark.speedPx.min, FX.spark.speedPx.max);
      this.emit('spark', TEX.spark, fx.x, fx.y, Math.cos(a) * v, Math.sin(a) * v, FX.spark.lifeMs, FX.spark.sizePx, sparkTint);
    }
    // штрихи по оси хвоста (против движения), разлёт вдоль неё в обе стороны
    const axis = fx.tailAxis ?? Math.atan2(fx.y - this.vanish.y, fx.x - this.vanish.x);
    for (let i = 0; i < streaks; i++) {
      const a = axis + (this.random() < 0.5 ? 0 : Math.PI) + (this.random() - 0.5) * 0.6;
      const v = this.between(FX.streak.speedPx.min, FX.streak.speedPx.max);
      const p = this.emit('streak', TEX.streak, fx.x, fx.y, Math.cos(a) * v, Math.sin(a) * v, FX.streak.lifeMs, FX.streak.lengthPx, mixColor(fx.color, WHITE, 0.3));
      p.img.setRotation(a - Math.PI / 2);
    }
    for (let i = 0; i < chunks; i++) {
      const a = this.random() * Math.PI * 2;
      const v = this.between(FX.chunk.speedPx.min, FX.chunk.speedPx.max);
      const p = this.emit('chunk', TEX.chunk, fx.x, fx.y, Math.cos(a) * v, Math.sin(a) * v, FX.chunk.lifeMs, FX.chunk.sizePx, fx.color);
      p.spin = (this.random() - 0.5) * 8;
    }
    const target = dustGemCenter(this.hud);
    for (let i = 0; i < dust; i++) {
      const p = this.emit('dust', TEX.dust, fx.x, fx.y, 0, 0, FX.dust.flyMs, FX.dust.sizePx, hexToInt(FX.dust.color));
      p.from = { x: fx.x + (this.random() - 0.5) * 40, y: fx.y + (this.random() - 0.5) * 40 };
      p.ctrl = { x: (p.from.x + target.x) / 2 + (this.random() - 0.5) * FX.dust.arcPx * 2, y: Math.min(p.from.y, target.y) - FX.dust.arcPx };
      p.delayMs = i * 15;
      p.img.setVisible(false);
    }
  }

  private emit(kind: ParticleKind, texture: string, x: number, y: number, vx: number, vy: number, lifeMs: number, size: number, tint: number): Particle {
    const p = this.free.pop() ?? this.create();
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.spin = 0;
    p.ageMs = 0;
    p.lifeMs = lifeMs;
    p.delayMs = 0;
    p.size = size;
    p.active = true;
    p.img.setTexture(texture).setTint(tint).setPosition(x, y).setRotation(0).setAlpha(1).setVisible(true);
    if (kind === 'streak') p.img.setDisplaySize(size / 4, size);
    else p.img.setDisplaySize(size, size);
    this.particles.push(p);
    return p;
  }

  private create(): Particle {
    const img = this.scene.add.image(0, 0, TEX.spark).setDepth(DEPTH.fx).setVisible(false);
    return { img, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, spin: 0, ageMs: 0, lifeMs: 1, delayMs: 0, size: 1, from: { x: 0, y: 0 }, ctrl: { x: 0, y: 0 }, active: false };
  }

  private updateParticles(dtMs: number): void {
    const dt = dtMs / 1000;
    const drag = FX.spark.drag ** (dtMs / 16.67);
    const target = dustGemCenter(this.hud);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      if (p.delayMs > 0) {
        p.delayMs -= dtMs;
        continue;
      }
      p.ageMs += dtMs;
      const t = Math.min(1, p.ageMs / p.lifeMs);
      if (t >= 1) {
        this.recycle(i, p);
        continue;
      }
      if (p.kind === 'dust') {
        const k = easeInQuad(t);
        const u = 1 - k;
        p.img
          .setVisible(true)
          .setPosition(u * u * p.from.x + 2 * u * k * p.ctrl.x + k * k * target.x, u * u * p.from.y + 2 * u * k * p.ctrl.y + k * k * target.y);
        continue;
      }
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.img.setPosition(p.x, p.y);
      if (p.kind === 'spark') p.img.setScale((p.size / p.img.width) * (1 - t));
      else if (p.kind === 'chunk') p.img.setRotation(p.img.rotation + p.spin * dt).setAlpha(1 - easeInQuad(t));
      else p.img.setAlpha(1 - t);
    }
  }

  private recycle(index: number, p: Particle): void {
    p.active = false;
    p.img.setVisible(false);
    this.particles.splice(index, 1);
    this.free.push(p);
    this.budget.release(1);
  }

  // ---------- спрайты: вспышка, кольца, блик ----------

  private flash(fx: PopFx): void {
    // glow.svg в центре даёт α ≈ .5: белая вспышка кладётся двумя спрайтами ADD (STYLE «Иконки UI», решено по Ф7)
    for (let i = 0; i < GLOW_LAYERS; i++) {
      const img = this.scene.add.image(fx.x, fx.y, TEX.glow).setDepth(DEPTH.fx + 1).setTint(WHITE).setBlendMode(Phaser.BlendModes.ADD);
      const base = Math.max(fx.boxSidePx, 48) / img.width;
      this.sprites.push({ img, lifeMs: FX.flash.ms, scaleFrom: 0, scaleTo: FX.flash.scaleTo * base, alphaFrom: 1, spinRad: 0, ageMs: 0 });
    }
  }

  private addSparkle(fx: PopFx): void {
    const img = this.scene.add.image(fx.x, fx.y, TEX.sparkle4).setDepth(DEPTH.fx + 1).setTint(mixColor(fx.color, WHITE, 0.5));
    const s = FX.sparkle.sizePx / img.width;
    this.sprites.push({ img, lifeMs: FX.sparkle.ms, scaleFrom: s, scaleTo: s * 1.2, alphaFrom: 1, spinRad: FX.sparkle.spinDeg * DEG, ageMs: 0 });
  }

  private addRing(fx: PopFx, color: RingColor, delayMs: number): void {
    const tint = color === 'rare' ? hexToInt(FX.rare.color) : color === 'legend' ? hexToInt(FX.legend.color) : mixColor(fx.color, WHITE, 0.3);
    // кольцо ring-shock: обводка 6 из 100, круг радиуса 45 — спрайт крупнее радиуса кольца на RING_SPRITE_RATIO
    const img = this.scene.add.image(fx.x, fx.y, TEX.ringShock).setDepth(DEPTH.fx + 2).setTint(tint).setVisible(false);
    this.rings.push({ img, x: fx.x, y: fx.y, radius: Math.max(fx.discRadiusPx, RING_MIN_RADIUS_PX), color: tint, ageMs: 0, delayMs });
  }

  private updateRings(dtMs: number): void {
    const r = FX.ring;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (!ring) continue;
      if (ring.delayMs > 0) {
        ring.delayMs -= dtMs;
        continue;
      }
      ring.ageMs += dtMs;
      const t = Math.min(1, ring.ageMs / r.ms);
      if (t >= 1) {
        ring.img.destroy();
        this.rings.splice(i, 1);
        continue;
      }
      const k = easeOutCubic(t);
      const scale = r.scaleFrom + (r.scaleTo - r.scaleFrom) * k;
      const side = (ring.radius * scale * 2) / RING_SPRITE_RATIO;
      ring.img.setVisible(true).setDisplaySize(side, side).setAlpha(r.alphaFrom * (1 - t));
    }
  }

  private updateSprites(dtMs: number): void {
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i];
      if (!s) continue;
      s.ageMs += dtMs;
      const t = Math.min(1, s.ageMs / s.lifeMs);
      if (t >= 1) {
        s.img.destroy();
        this.sprites.splice(i, 1);
        continue;
      }
      s.img.setScale(s.scaleFrom + (s.scaleTo - s.scaleFrom) * easeOutCubic(t)).setAlpha(s.alphaFrom * (1 - t));
      if (s.spinRad) s.img.setRotation(s.spinRad * t);
    }
  }

  // ---------- виньетка и тряска ----------

  private updateVignette(dtMs: number): void {
    if (this.vignetteMs >= FX.vignetteMs) {
      this.vignette.setVisible(false);
      return;
    }
    this.vignetteMs += dtMs;
    const t = Math.min(1, this.vignetteMs / FX.vignetteMs);
    this.vignette.setAlpha(this.vignetteAlpha * Math.sin(Math.PI * t));
  }

  private shakeOffset(dtMs: number): Point {
    if (this.shake.ageMs >= this.shake.ms) return { x: 0, y: 0 };
    this.shake.ageMs += dtMs;
    const fade = 1 - Math.min(1, this.shake.ageMs / this.shake.ms);
    const px = this.shake.px * fade;
    return { x: (this.random() * 2 - 1) * px, y: (this.random() * 2 - 1) * px };
  }

  private between(min: number, max: number): number {
    return min + (max - min) * this.random();
  }
}
