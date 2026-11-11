// Шлейф комет и метеоров (docs/STYLE.md, «Шлейф комет и метеоров»; config.json → particles.cometTrail):
// чистая модель эмиттера. По dt, голове, вектору скорости, размеру и свободному месту в пуле решает, сколько
// и каких частиц родить; рисует их view/trail-layer.ts. Без Phaser, случайность — только из переданного rng.
import type { CometTrailConfig, Kind, Palette, Range, SizeClass } from '../../data/types';
import { TRAIL_LOOK } from '../style';

export type TrailTexture = 'dot' | 'sparkle4';

/** Одна новая частица шлейфа: позиция и скорость в мире, жизнь и вид. Размер и alpha — в начале жизни. */
export interface TrailParticle {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly lifeMs: number;
  readonly sizePx: number;
  readonly alpha: number;
  readonly texture: TrailTexture;
  /** '#RRGGBB': light или glow палитры (у метеора — light или янтарь). */
  readonly color: string;
}

/** Состояние тела на кадре (то, что нужно эмиттеру). */
export interface TrailInput {
  readonly dtMs: number;
  /** Голова тела (P). */
  readonly x: number;
  readonly y: number;
  /** Вектор движения тела: важно только направление. */
  readonly vx: number;
  readonly vy: number;
  readonly size: SizeClass;
  readonly kind: Kind;
  readonly palette: Palette;
  /** Радиус головы, px: частицы рождаются в этом круге. */
  readonly headRadiusPx: number;
  /** Тело «из глубины»: размер и alpha частицы × масштаб и alpha тела, шлейф гаснет на последних exitFadeMs. */
  readonly depth: { readonly scale: number; readonly alpha: number; readonly msLeft: number } | null;
  /** Свободных мест в общем пуле частиц. */
  readonly freeInPool: number;
}

export interface TrailParams {
  readonly trail: CometTrailConfig;
  readonly sizeScale: Readonly<Record<SizeClass, number>>;
  readonly exitFadeMs: number;
}

const DEG = Math.PI / 180;
const between = (r: Range, k: number): number => r.min + (r.max - r.min) * k;

/** Эмиттер одного тела: копит дробную часть темпа между кадрами. */
export class TrailEmitter {
  private carry = 0;

  constructor(private readonly params: TrailParams) {}

  /** Новые частицы за кадр. Пустой массив — шлейф не рождается (пул, угасание, тело стоит). */
  step(input: TrailInput, rng: () => number): TrailParticle[] {
    const { trail, sizeScale, exitFadeMs } = this.params;
    const speed = Math.hypot(input.vx, input.vy);
    const blocked = input.freeInPool < trail.minFreeInPool || (input.depth !== null && input.depth.msLeft <= exitFadeMs) || speed === 0;
    if (blocked || input.dtMs <= 0) {
      // пока шлейф запрещён, темп не копится: после разрешения залпа не будет
      if (blocked) this.carry = 0;
      return [];
    }
    this.carry += (trail.perSec * sizeScale[input.size] * input.dtMs) / 1000;
    const count = Math.floor(this.carry);
    this.carry -= count;
    const back = Math.atan2(-input.vy, -input.vx);
    const out: TrailParticle[] = [];
    for (let i = 0; i < count; i++) out.push(this.particle(input, back, rng));
    return out;
  }

  private particle(input: TrailInput, back: number, rng: () => number): TrailParticle {
    const { trail } = this.params;
    // порядок обращений к rng фиксирован: тесты детерминированы
    const spawnAngle = rng() * Math.PI * 2;
    const spawnR = Math.sqrt(rng()) * input.headRadiusPx * TRAIL_LOOK.spawnRadiusShare;
    const angle = back + (rng() * 2 - 1) * trail.spreadDeg * DEG;
    const speed = between(trail.speedPxPerSec, rng());
    const lifeMs = between(trail.lifeMs, rng());
    const sizePx = between(trail.sizePx, rng());
    const texture: TrailTexture = rng() < TRAIL_LOOK.dotShare ? 'dot' : 'sparkle4';
    const second = rng() < 0.5;
    const k = input.depth;
    return {
      x: input.x + Math.cos(spawnAngle) * spawnR,
      y: input.y + Math.sin(spawnAngle) * spawnR,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      lifeMs,
      sizePx: sizePx * (k ? k.scale : 1),
      alpha: trail.alpha * (k ? k.alpha : 1),
      texture,
      color: second ? (input.kind === 'meteor' ? TRAIL_LOOK.meteorAmber : input.palette.glow) : input.palette.light,
    };
  }
}
