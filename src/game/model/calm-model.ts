// Спокойные фразы (spec «Язык → Спокойные фразы», STYLE «Спокойная фраза», config.calm). Чистая модель:
// когда показать фразу в полёте и какую. Время — игровое (двигает вызывающий, только пока идёт сцена игры).
// Поводы в полёте: пауза в тапах idleSec или «шёпот» раз в whisperEverySec; между фразами не меньше
// minGapSec; не до первой карточки; не во время прыжка и подсказок (blocked). Тост задерживает фразу только
// на время своего показа: ждём тот тост, что был на экране, когда фразе пришло время, очередь за ним — нет
// (Ф10а, вариант A: в QA Tool очередь из 5–6 тостов «Открытие» отодвигала фразу на 10–12 с). Моменты остановки
// (загрузка, пауза, прибытие) берут фразу из той же колоды; пауза и прибытие сбрасывают отсчёт промежутка,
// загрузка — нет (Допущение Ф8).
export interface CalmTiming {
  readonly count: number;
  readonly idleSec: number;
  readonly whisperEverySec: number;
  readonly minGapSec: number;
  readonly showSec: number;
  readonly fadeMs: number;
  readonly notBeforeFirstCard: boolean;
}

/** Колода: случайный порядок без повторов, пока не показаны все; после — новая тасовка без повтора на стыке. */
export class CalmDeck {
  private bag: number[] = [];
  private last: number | null = null;

  constructor(
    private readonly count: number,
    private readonly random: () => number,
  ) {}

  /** Номер фразы 1..count (ключ локали calm.<n>). */
  next(): number {
    if (this.bag.length === 0) this.bag = this.shuffled();
    const n = this.bag.pop() ?? 1;
    this.last = n;
    return n;
  }

  private shuffled(): number[] {
    const bag = Array.from({ length: Math.max(1, this.count) }, (_, i) => i + 1);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(this.random() * (i + 1)));
      const a = bag[i] as number;
      bag[i] = bag[j] as number;
      bag[j] = a;
    }
    // фраза, показанная последней, не идёт первой в новой колоде (берём с конца)
    const top = bag.length - 1;
    if (bag.length > 1 && bag[top] === this.last) {
      bag[top] = bag[0] as number;
      bag[0] = this.last;
    }
    return bag;
  }
}

export interface CalmContext {
  /** В атласе есть хотя бы одна карточка. */
  readonly hasCard: boolean;
  /** Сейчас не время: гиперпрыжок, подсказка обучения, другая фраза на экране. */
  readonly blocked: boolean;
  /** Номер тоста, который сейчас на экране (у каждого показа свой); null — тостов нет. */
  readonly toastId?: number | null;
}

export class CalmModel {
  private idleMs = 0;
  private sinceMs = 0;
  private shown = false;
  /** Тост, которого ждёт уже созревшая фраза; null — не ждёт. */
  private heldByToast: number | null = null;

  constructor(
    private readonly timing: CalmTiming,
    private readonly deck: CalmDeck,
  ) {}

  /** Игрок коснулся экрана в полёте. */
  noteTap(): void {
    this.idleMs = 0;
  }

  /** Шаг игрового времени; возвращает номер фразы, которую пора показать, или null. */
  tick(dtMs: number, ctx: CalmContext): number | null {
    const dt = Math.max(0, dtMs);
    this.idleMs += dt;
    this.sinceMs += dt;
    if (ctx.blocked || (this.timing.notBeforeFirstCard && !ctx.hasCard)) return null;
    const idle = this.idleMs >= this.timing.idleSec * 1000;
    const whisper = this.sinceMs >= this.timing.whisperEverySec * 1000;
    const gapOk = !this.shown || this.sinceMs >= this.timing.minGapSec * 1000;
    if (!(idle || whisper) || !gapOk) {
      this.heldByToast = null;
      return null;
    }
    const toastId = ctx.toastId ?? null;
    if (toastId !== null) {
      // фразе пора, но на экране тост: ждём, пока уйдёт именно он; следующий в очереди уже не держит
      this.heldByToast ??= toastId;
      if (this.heldByToast === toastId) return null;
    }
    this.heldByToast = null;
    return this.take();
  }

  /**
   * Момент остановки (пауза, прибытие после прыжка): фраза показывается всегда и сбрасывает отсчёт
   * промежутка в полёте. Загрузочный экран зовёт с startsGap = false: он до игры и отсчёт не трогает,
   * иначе первая фраза в полёте ждала бы minGapSec вместо idleSec.
   */
  moment(startsGap = true): number {
    return startsGap ? this.take() : this.deck.next();
  }

  private take(): number {
    this.shown = true;
    this.sinceMs = 0;
    return this.deck.next();
  }
}

export interface CalmFrame {
  /** 0..1, множитель к базовой непрозрачности фразы. */
  readonly alpha: number;
  /** Подъём в px: фраза всплывает на risePx при появлении. */
  readonly offsetY: number;
}

/** Кадр показа: появление и уход fadeMs внутри showMs, подъём на risePx; null — показ закончен. */
export function calmFrame(elapsedMs: number, showMs: number, fadeMs: number, risePx: number): CalmFrame | null {
  if (elapsedMs < 0 || elapsedMs >= showMs) return null;
  const fade = Math.max(1, Math.min(fadeMs, showMs / 2));
  const enter = Math.min(1, elapsedMs / fade);
  const leave = Math.min(1, (showMs - elapsedMs) / fade);
  return { alpha: Math.min(enter, leave), offsetY: (1 - enter) * risePx };
}
