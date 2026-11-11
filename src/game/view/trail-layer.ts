// Частицы шлейфа комет и метеоров (docs/STYLE.md, «Шлейф комет и метеоров»): спрайты blend ADD, места берутся
// из общего пула частиц (model/particle-budget.ts), как у лопания и звёзд полоски. Что и когда родить, решает
// model/comet-trail.ts; здесь только движение и угасание. Двигаются в update() сцены: пауза стоит вместе с телом.
// Снятое тело частицы не забирает: уже рождённые дотаивают сами.
import type Phaser from 'phaser';
import { hexToInt } from '../model/color';
import type { TrailParticle } from '../model/comet-trail';
import type { ParticleBudget } from '../model/particle-budget';
import { TEX } from '../model/texture-plan';

/** Phaser.BlendModes.ADD (файл импортирует только типы Phaser). */
const BLEND_ADD = 1;

interface Live {
  readonly img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
  sizePx: number;
  alpha: number;
}

export class TrailLayer {
  private readonly live: Live[] = [];
  private readonly free: Live[] = [];
  /** Сколько частиц рождено за сессию (для e2e). */
  private spawned = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly pool: ParticleBudget,
    private readonly random: () => number,
  ) {}

  /** Свободно мест в общем пуле. */
  get freeInPool(): number {
    return this.pool.max - this.pool.inUse;
  }

  /** Родить частицы (в пределах пула) на глубине слоя `depth`. */
  add(particles: readonly TrailParticle[], depth: number): void {
    const granted = this.pool.take(particles.length);
    for (let i = 0; i < granted; i++) {
      const p = particles[i];
      if (p) this.spawn(p, depth);
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      if (!p) continue;
      p.ageMs += dtMs;
      const t = p.ageMs / p.lifeMs;
      if (t >= 1) {
        p.img.setVisible(false);
        this.live.splice(i, 1);
        this.free.push(p);
        this.pool.release(1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.img.setPosition(p.x, p.y).setScale((p.sizePx / p.img.width) * (1 - t)).setAlpha(p.alpha * (1 - t));
    }
  }

  /** Состояние для e2e: рождено за сессию и живые частицы (позиция, возраст, жизнь, текстура). */
  get debug(): { readonly spawned: number; readonly live: readonly { x: number; y: number; ageMs: number; lifeMs: number; texture: string }[] } {
    return { spawned: this.spawned, live: this.live.map((p) => ({ x: p.x, y: p.y, ageMs: p.ageMs, lifeMs: p.lifeMs, texture: p.img.texture.key })) };
  }

  private spawn(particle: TrailParticle, depth: number): void {
    const p = this.free.pop() ?? this.create();
    p.x = particle.x;
    p.y = particle.y;
    p.vx = particle.vx;
    p.vy = particle.vy;
    p.ageMs = 0;
    p.lifeMs = particle.lifeMs;
    p.sizePx = particle.sizePx;
    p.alpha = particle.alpha;
    p.img
      .setTexture(particle.texture === 'dot' ? TEX.dot : TEX.sparkle4)
      .setTint(hexToInt(particle.color))
      .setPosition(p.x, p.y)
      .setRotation(particle.texture === 'sparkle4' ? this.random() * Math.PI : 0)
      .setDepth(depth)
      .setAlpha(particle.alpha)
      .setVisible(true);
    p.img.setScale(particle.sizePx / p.img.width);
    this.live.push(p);
    this.spawned += 1;
  }

  private create(): Live {
    const img = this.scene.add.image(0, 0, TEX.dot).setBlendMode(BLEND_ADD).setVisible(false);
    return { img, x: 0, y: 0, vx: 0, vy: 0, ageMs: 0, lifeMs: 1, sizePx: 1, alpha: 1 };
  }
}
