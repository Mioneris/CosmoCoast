// Фоновые звёзды (docs/STYLE.md, «Фоновые звёзды, 3 слоя (параллакс от V)»): каждая звезда летит от точки
// схода V по лучу по той же формуле пути, что и тела (P = V + dir·R·z^exp), со скоростью «доля от тел».
// Вылетевшая за видимую область звезда возрождается рядом с V. Без Phaser: сцена только рисует.
import type { Point } from '../../data/types';

export interface StarLayerSpec {
  readonly count: number;
  readonly speedFactor: number;
}

export interface Star {
  readonly layer: number;
  dirX: number;
  dirY: number;
  z: number;
  x: number;
  y: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface StarFieldOptions {
  readonly vanish: Point;
  readonly positionExponent: number;
  /** Средняя жизнь тела, с: скорость z тела = 1 / жизнь, звезды — speedFactor / жизнь. */
  readonly bodyLifeSec: number;
  /** Где возрождается звезда: z в [0, respawnZ]. */
  readonly respawnZ: number;
  readonly random: () => number;
}

export class StarField {
  readonly stars: Star[] = [];
  private reach = 1;

  constructor(
    private readonly layers: readonly StarLayerSpec[],
    private readonly options: StarFieldOptions,
  ) {
    layers.forEach((layer, index) => {
      for (let i = 0; i < layer.count; i++) this.stars.push(this.place({ layer: index, dirX: 1, dirY: 0, z: 0, x: 0, y: 0 }, options.random()));
    });
  }

  /** Видимая область изменилась: длина луча — до самого дальнего угла окна (звёзды закрывают всё окно). */
  fit(view: Rect): void {
    const { vanish } = this.options;
    const corners: Point[] = [
      { x: view.x, y: view.y },
      { x: view.x + view.width, y: view.y },
      { x: view.x, y: view.y + view.height },
      { x: view.x + view.width, y: view.y + view.height },
    ];
    this.reach = Math.max(...corners.map((c) => Math.hypot(c.x - vanish.x, c.y - vanish.y)));
    for (const s of this.stars) this.project(s);
  }

  /** Двигает звёзды на dtMs; speedMultiplier — для эффектов (гиперпрыжок в Ф6). */
  update(dtMs: number, view: Rect, speedMultiplier = 1): void {
    const dz = (dtMs / 1000 / this.options.bodyLifeSec) * speedMultiplier;
    for (const s of this.stars) {
      const layer = this.layers[s.layer];
      s.z += dz * (layer?.speedFactor ?? 1);
      this.project(s);
      if (!inside(s, view)) this.place(s, this.options.random() * this.options.respawnZ);
    }
  }

  private place(s: Star, z: number): Star {
    const angle = this.options.random() * Math.PI * 2;
    s.dirX = Math.cos(angle);
    s.dirY = Math.sin(angle);
    s.z = z;
    this.project(s);
    return s;
  }

  private project(s: Star): void {
    const { vanish, positionExponent } = this.options;
    const k = this.reach * Math.max(0, s.z) ** positionExponent;
    s.x = vanish.x + s.dirX * k;
    s.y = vanish.y + s.dirY * k;
  }
}

function inside(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}
