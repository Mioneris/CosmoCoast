// Когда писать сейв (spec «Сохранения», docs/playgama.md §4; Required step 4 — писать при значимых изменениях):
//   request() — ключевое событие (карточка, покупка, смена темы или трека, закрытие атласа и «Тем», прыжок):
//               запись сразу;
//   tick(dt)  — остальное (пыль, заряд, полоска) склеивается: раз в save.autosaveSec и только если есть
//               несохранённые изменения;
//   flush()   — до и после рекламы, на паузе платформы и при скрытии вкладки: запись, если есть что писать.
// block(причина, вкл): пока реклама открыта (наш показ или чужое окно), в хранилище не пишется ничего —
//   ни автосейв, ни ключевое событие, ни flush; изменения остаются несохранёнными. Когда последняя причина
//   снята, делается один flush: он пишет, только если состояние изменилось (одинаковый JSON не пишется).
// Запись всегда одна: пока идёт вызов хранилища, новые просьбы копятся и уходят одним следующим вызовом.
// Одинаковый JSON второй раз не пишется. Сбой записи оставляет изменения несохранёнными до следующего повода.
import type { StoragePort } from '../ports';

export interface SaveSource {
  serialize(): string;
  hasUnsavedChanges(): boolean;
  markSaved(): void;
}

export class SaveScheduler {
  private sinceWriteMs = 0;
  private writing: Promise<void> | null = null;
  private again = false;
  /** Прошлая запись не удалась: изменения всё ещё не в хранилище. */
  private retry = false;
  private lastWritten: string | null;
  private readonly blocks = new Set<string>();

  constructor(
    private readonly source: SaveSource,
    private readonly storage: StoragePort,
    private readonly autosaveMs: number,
    /** Сейв, с которым стартовала игра: такой же JSON повторно не пишется. */
    loaded: string | null = null,
  ) {
    this.lastWritten = loaded;
  }

  /** Запретить (on) или снова разрешить запись по причине; разрешена, когда причин не осталось. */
  block(reason: string, on: boolean): void {
    if (on) {
      this.blocks.add(reason);
      return;
    }
    if (!this.blocks.delete(reason) || this.blocks.size > 0) return;
    void this.flush().catch(() => undefined);
  }

  /** Ключевое событие (SaveRequested ядра): писать сейчас. */
  request(): void {
    if (this.blocks.size === 0) void this.write();
  }

  /** Кадр игры: автосейв раз в autosaveMs, если есть несохранённые изменения. */
  tick(dtMs: number): void {
    this.sinceWriteMs += dtMs;
    if (this.sinceWriteMs >= this.autosaveMs && this.blocks.size === 0 && this.pending()) void this.write();
  }

  /** Сбросить несохранённое (реклама, пауза платформы, скрытая вкладка). */
  flush(): Promise<void> {
    if (this.blocks.size > 0) return this.writing ?? Promise.resolve();
    return this.pending() || this.writing ? this.write() : Promise.resolve();
  }

  private pending(): boolean {
    return this.retry || this.source.hasUnsavedChanges();
  }

  private write(): Promise<void> {
    if (this.writing) {
      this.again = true;
      return this.writing;
    }
    this.writing = this.writeOnce().finally(() => {
      this.writing = null;
      if (!this.again) return;
      this.again = false;
      if (this.blocks.size === 0 && this.pending()) void this.write();
    });
    return this.writing;
  }

  private async writeOnce(): Promise<void> {
    this.sinceWriteMs = 0;
    this.retry = false;
    const json = this.source.serialize();
    if (json === this.lastWritten) {
      this.source.markSaved();
      return;
    }
    // изменения, пришедшие во время записи, снова пометят источник — их заберёт следующий вызов
    this.source.markSaved();
    try {
      await this.storage.save(json);
      this.lastWritten = json;
    } catch {
      // хранилище недоступно: не крутим повтор сразу, попробуем на следующем поводе (автосейв, flush, событие)
      this.again = false;
      this.retry = true;
    }
  }
}
