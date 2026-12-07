// Модель вертикального скролла (docs/STYLE.md, «Атлас → Прокрутка»): перетаскивание с инерцией
// (трение 0.94 за кадр при 60 fps, независимо от fps), колесо, порог «тап или перетаскивание» 12 px,
// индикатор 4 px, затухание краёв 24 px. Без Phaser: время и позиции приходят снаружи.

export const SCROLL = {
  /** Остаток скорости за один кадр 60 fps. */
  frictionPerFrame: 0.94,
  frameMs: 1000 / 60,
  /** Ниже этой скорости (px/мс) инерция останавливается. */
  stopSpeed: 0.01,
  dragThresholdPx: 12,
  indicatorWidthPx: 4,
  indicatorMinLengthPx: 24,
  indicatorAlpha: 0.25,
  /** Ползунок на ПК (STYLE «Прокрутка»): полоса захвата у правого края; при наведении и захвате индикатор шире и ярче. */
  gripWidthPx: 32,
  indicatorHoverWidthPx: 8,
  indicatorHoverAlpha: 0.5,
  edgeFadePx: 24,
  /** Сколько пикселей прокручивает один «щелчок» колеса (deltaY в px приходит как есть). */
  wheelFactor: 1,
  /** Скорость считается по касаниям не старше этого окна. */
  velocityWindowMs: 100,
} as const;

export type PointerOutcome = 'tap' | 'drag';

/** Положение области в зоне: верх и левый край полосы захвата (координаты указателя). Без неё полосы нет. */
export interface ScrollGeometry {
  readonly top: number;
  readonly gripLeft: number;
}

export class ScrollModel {
  private offset = 0;
  private speed = 0;
  private downY: number | null = null;
  private lastY = 0;
  private lastMs = 0;
  private dragging = false;
  private samples: { y: number; ms: number }[] = [];
  /** Режим «ползунок»: смещение захвата внутри ползунка, px; null — обычное перетаскивание. */
  private grabOffset: number | null = null;

  constructor(
    private viewportPx: number,
    private contentPx: number,
    private geometry: ScrollGeometry | null = null,
  ) {}

  /** Область переехала (смена раскладки): верх и полоса захвата. */
  setGeometry(geometry: ScrollGeometry | null): void {
    this.geometry = geometry;
  }

  /** Высота окна. */
  get viewport(): number {
    return this.viewportPx;
  }

  /** Встать на позицию (с отсечением по краям), инерция гаснет. */
  scrollTo(offset: number): void {
    this.speed = 0;
    this.offset = this.clamp(offset);
  }

  /** Ползунок схвачен (указатель нажат в полосе при видимом индикаторе). */
  get isGripping(): boolean {
    return this.grabOffset !== null;
  }

  /** Точка (x, y) в полосе захвата, и индикатор есть. */
  inGrip(x: number, y: number): boolean {
    const g = this.geometry;
    return g !== null && this.maxOffset > 0 && x >= g.gripLeft && y >= g.top && y <= g.top + this.viewportPx;
  }

  get position(): number {
    return this.offset;
  }

  get maxOffset(): number {
    return Math.max(0, this.contentPx - this.viewportPx);
  }

  get isDragging(): boolean {
    return this.dragging;
  }

  get isMoving(): boolean {
    return this.dragging || Math.abs(this.speed) > SCROLL.stopSpeed;
  }

  /** Контент изменился (смена фильтра): новая высота; сбрасывает позицию вверх, если reset. */
  setContent(contentPx: number, reset: boolean): void {
    this.contentPx = contentPx;
    if (reset) this.scrollToTop();
    else this.offset = this.clamp(this.offset);
  }

  setViewport(viewportPx: number): void {
    this.viewportPx = viewportPx;
    this.offset = this.clamp(this.offset);
  }

  scrollToTop(): void {
    this.offset = 0;
    this.speed = 0;
  }

  /** Нажатие. x — координата указателя: в полосе захвата включается режим «ползунок». */
  press(y: number, nowMs: number, x?: number): void {
    this.grabOffset = null;
    if (x !== undefined && this.geometry && this.inGrip(x, y)) this.startGrip(y);
    this.downY = y;
    this.lastY = y;
    this.lastMs = nowMs;
    this.dragging = this.grabOffset !== null;
    this.speed = 0;
    this.samples = [{ y, ms: nowMs }];
  }

  /** Схватить: по ползунку — с сохранением смещения, мимо него — ползунок встаёт под указатель центром. */
  private startGrip(y: number): void {
    const ind = this.indicator();
    const top = this.geometry?.top ?? 0;
    if (!ind) return;
    const rel = y - top;
    this.grabOffset = rel >= ind.top && rel <= ind.top + ind.length ? rel - ind.top : ind.length / 2;
    this.gripTo(y);
  }

  private gripTo(y: number): void {
    const ind = this.indicator();
    if (!ind || this.grabOffset === null) return;
    const range = this.viewportPx - ind.length;
    const top = this.geometry?.top ?? 0;
    this.offset = range > 0 ? this.clamp(((y - top - this.grabOffset) / range) * this.maxOffset) : this.offset;
  }

  /** Движение пальца. Меньше порога от точки нажатия — ещё «тап», контент не двигается. */
  move(y: number, nowMs: number): void {
    if (this.downY === null) return;
    if (this.grabOffset !== null) {
      this.gripTo(y);
      return;
    }
    if (!this.dragging) {
      if (Math.abs(y - this.downY) < SCROLL.dragThresholdPx) return;
      this.dragging = true;
      this.lastY = y;
    }
    this.offset = this.clamp(this.offset - (y - this.lastY));
    this.lastY = y;
    this.lastMs = nowMs;
    this.samples.push({ y, ms: nowMs });
    while (this.samples.length > 2 && nowMs - (this.samples[0]?.ms ?? nowMs) > SCROLL.velocityWindowMs) this.samples.shift();
  }

  /** Отпускание: 'tap' (контент не двигался) или 'drag' (запускает инерцию). */
  release(nowMs: number): PointerOutcome {
    const wasDragging = this.dragging;
    const gripped = this.grabOffset !== null;
    this.grabOffset = null;
    if (wasDragging && !gripped) {
      const first = this.samples[0];
      const last = this.samples[this.samples.length - 1];
      const dt = first && last ? last.ms - first.ms : 0;
      const idle = nowMs - this.lastMs;
      // палец постоял перед отпусканием — инерции нет
      this.speed = first && last && dt > 0 && idle < SCROLL.velocityWindowMs ? -(last.y - first.y) / dt : 0;
    }
    this.downY = null;
    this.dragging = false;
    return wasDragging ? 'drag' : 'tap';
  }

  cancel(): void {
    this.grabOffset = null;
    this.downY = null;
    this.dragging = false;
  }

  wheel(deltaY: number): void {
    this.speed = 0;
    this.offset = this.clamp(this.offset + deltaY * SCROLL.wheelFactor);
  }

  /** Шаг инерции: скорость затухает как 0.94^(dt/16.67) независимо от fps. */
  tick(dtMs: number): void {
    if (this.dragging || this.speed === 0) return;
    this.offset += this.speed * dtMs;
    this.speed *= Math.pow(SCROLL.frictionPerFrame, dtMs / SCROLL.frameMs);
    const clamped = this.clamp(this.offset);
    if (clamped !== this.offset) {
      this.offset = clamped;
      this.speed = 0;
    }
    if (Math.abs(this.speed) < SCROLL.stopSpeed) this.speed = 0;
  }

  /** Полоска-индикатор: null, если прокручивать нечего. */
  indicator(): { readonly top: number; readonly length: number } | null {
    if (this.maxOffset <= 0) return null;
    const length = Math.max(SCROLL.indicatorMinLengthPx, (this.viewportPx * this.viewportPx) / this.contentPx);
    const top = (this.offset / this.maxOffset) * (this.viewportPx - length);
    return { top, length };
  }

  private clamp(v: number): number {
    return Math.max(0, Math.min(this.maxOffset, v));
  }
}

/**
 * Прозрачность элемента на отрезке [top, bottom] в окне высотой viewportPx. Края затухают на fadePx:
 * элемент гаснет в последние fadePx пикселей перед тем, как целиком уйти за край окна
 * (допущение Ф5: затухание по элементам, а не по пикселям).
 */
export function edgeAlpha(top: number, bottom: number, viewportPx: number, fadePx: number = SCROLL.edgeFadePx): number {
  if (bottom <= 0 || top >= viewportPx) return 0;
  const fromTop = Math.min(1, bottom / fadePx);
  const fromBottom = Math.min(1, (viewportPx - top) / fadePx);
  return Math.max(0, Math.min(fromTop, fromBottom));
}
