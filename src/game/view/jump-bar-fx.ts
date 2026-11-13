// Динамика полоски «до прыжка», вариант F (docs/STYLE.md, «Полоска «до прыжка»»): заливка, звёзды с переднего
// края, накладка и ореол мигающей полной полоски. Решения — model/jump-bar-model.ts; здесь только отрисовка.
// Звёзды берут места из общего пула частиц сцены игры (ParticleBudget) и отдают их по окончании жизни.
import type Phaser from 'phaser';
import type { JumpBarConfig } from '../../data/types';
import { DEPTH } from '../layout';
import { hexToInt } from '../model/color';
import { barOverlay, fillAt, haloRects, starFrame, starPlans, starsWanted, type StarPlan } from '../model/jump-bar-model';
import type { ParticleBudget } from '../model/particle-budget';
import { TEX } from '../model/texture-plan';
import { UI_COLOR } from '../style';

export interface BarGeometry {
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

interface LiveStar {
  readonly img: Phaser.GameObjects.Image;
  plan: StarPlan;
  x: number;
  y: number;
  ageMs: number;
}

export class JumpBarFx {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly stars: LiveStar[] = [];
  private readonly spare: Phaser.GameObjects.Image[] = [];
  private shown = 0;
  private from = 0;
  private to = 0;
  private fillMs = Number.POSITIVE_INFINITY;
  private full = false;
  private blinkMs = 0;
  private notFullMs = Number.POSITIVE_INFINITY;
  private fadeFrom = 0;
  private lastAlpha = 0;
  private initialised = false;
  private drawnKey = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly bar: BarGeometry,
    private readonly cfg: JumpBarConfig,
    /** Контейнер полоски (пульс подсказки масштабирует и заливку, и ореол вместе). */
    container: Phaser.GameObjects.Container,
    private readonly pool: () => ParticleBudget | null,
    private readonly rng: () => number = Math.random,
  ) {
    this.graphics = scene.add.graphics();
    container.add(this.graphics);
  }

  get starsAlive(): number {
    return this.stars.length;
  }

  /** Доля заливки сейчас (для e2e) и мигающий множитель накладки. */
  get debug(): { readonly shown: number; readonly overlayAlpha: number; readonly full: boolean; readonly stars: number } {
    return { shown: this.shown, overlayAlpha: this.lastAlpha, full: this.full, stars: this.stars.length };
  }

  /** Новое состояние полоски (после каждого события): рост и спад доезжают за fillStepMs одним твином. */
  setState(ratio: number, full: boolean): void {
    if (!this.initialised) {
      this.initialised = true;
      this.shown = this.from = this.to = ratio;
    } else if (ratio !== this.to) {
      this.from = this.shown;
      this.to = ratio;
      this.fillMs = 0;
    }
    if (full !== this.full) {
      if (full) {
        this.blinkMs = 0;
      } else {
        this.fadeFrom = this.lastAlpha;
        this.notFullMs = 0;
      }
      this.full = full;
    }
  }

  /** Заливка выросла от лопания (до обновления setState): если пул позволяет — звёзды у переднего края заливки. */
  onGrow(before: number, after: number): void {
    const budget = this.pool();
    const wanted = starsWanted(before, after, budget?.inUse ?? 0, this.cfg);
    if (wanted === 0) return;
    const granted = budget ? budget.take(wanted) : wanted;
    if (granted === 0) return;
    const ratio = this.to === 0 ? 0 : Math.min(1, Math.max(0, this.to));
    const b = this.bar;
    const x = b.cx - b.width / 2 + Math.max(b.width * ratio, b.height);
    const y = b.cy - b.height / 2;
    for (const plan of starPlans(this.cfg, this.rng).slice(0, granted)) this.addStar(plan, x, y);
  }

  /** dtMs — реальное время кадра; blinkRunning — мигание идёт (игра на ходу, ничего не закрыто). */
  update(dtMs: number, blinkRunning: boolean): void {
    if (this.fillMs < this.cfg.fillStepMs) {
      this.fillMs += dtMs;
      this.shown = fillAt(this.from, this.to, this.fillMs, this.cfg.fillStepMs);
    } else {
      this.shown = this.to;
    }
    if (this.full) {
      if (blinkRunning) this.blinkMs += dtMs;
    } else {
      this.notFullMs += dtMs;
    }
    this.updateStars(dtMs);
    this.draw();
  }

  /** Режим soon: звёзды возвращают места в пул, заливка и мигание гаснут (рисует только пустая Graphics). */
  reset(): void {
    for (const s of this.stars) {
      s.img.setVisible(false);
      this.spare.push(s.img);
    }
    this.pool()?.release(this.stars.length);
    this.stars.length = 0;
    this.shown = this.from = this.to = 0;
    this.fillMs = Number.POSITIVE_INFINITY;
    this.full = false;
    this.lastAlpha = 0;
    this.notFullMs = Number.POSITIVE_INFINITY;
    this.drawnKey = '';
    this.graphics.clear();
  }

  destroy(): void {
    for (const s of this.stars) s.img.destroy();
    for (const img of this.spare) img.destroy();
    this.graphics.destroy();
  }

  // ---------- звёзды ----------

  private addStar(plan: StarPlan, x: number, y: number): void {
    const img = this.spare.pop() ?? this.scene.add.image(0, 0, TEX.sparkle4).setDepth(DEPTH.ui + 3);
    img.setPosition(x, y).setDisplaySize(plan.size, plan.size).setVisible(false).setAlpha(0).setRotation(0).setTintFill(0xffffff);
    this.stars.push({ img, plan, x, y, ageMs: 0 });
  }

  private updateStars(dtMs: number): void {
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const star = this.stars[i];
      if (!star) continue;
      star.ageMs += dtMs;
      const f = starFrame(star.plan, star.ageMs, this.cfg.starLifeMs);
      if (f.finished) {
        star.img.setVisible(false);
        this.spare.push(star.img);
        this.stars.splice(i, 1);
        this.pool()?.release(1);
        continue;
      }
      star.img.setVisible(f.visible).setPosition(star.x + f.dx, star.y + f.dy).setRotation(f.rotation).setAlpha(f.alpha);
    }
  }

  // ---------- заливка, накладка, ореол ----------

  private draw(): void {
    const o = barOverlay(this.full, this.blinkMs, this.notFullMs, this.fadeFrom, this.cfg);
    this.lastAlpha = o.visible ? o.alpha : 0;
    const key = `${this.shown.toFixed(4)}|${o.visible ? o.alpha.toFixed(3) : 'x'}`;
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    const b = this.bar;
    const g = this.graphics.clear();
    if (this.shown > 0) {
      g.fillStyle(hexToInt(UI_COLOR.accent), 1).fillRoundedRect(b.cx - b.width / 2, b.cy - b.height / 2, Math.max(b.width * this.shown, b.height), b.height, b.radius);
    }
    if (!o.visible) return;
    const color = hexToInt(this.cfg.blinkColor);
    for (const r of haloRects(b, this.cfg)) g.fillStyle(color, r.alpha * o.alpha).fillRoundedRect(r.x, r.y, r.width, r.height, r.radius);
    g.fillStyle(color, o.alpha).fillRoundedRect(b.cx - b.width / 2, b.cy - b.height / 2, b.width, b.height, b.radius);
  }
}
