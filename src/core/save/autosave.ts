// Автосейв (docs/spec.md, «Сохранения»): раз в save.autosaveSec, только если есть несохранённые
// изменения. Ключевые события (карточка, покупка, тема, трек, закрытие экранов, реклама) пишут сразу
// мимо этого гейта — их GameCore отмечает событием SaveRequested. Время — через порт Clock.
import type { Clock } from '../ports';

export class AutosaveGate {
  private lastSaveMs: number;

  constructor(
    private readonly clock: Clock,
    private readonly autosaveSec: number,
  ) {
    this.lastSaveMs = clock.nowMs();
  }

  isDue(hasUnsavedChanges: boolean): boolean {
    return hasUnsavedChanges && this.clock.nowMs() - this.lastSaveMs >= this.autosaveSec * 1000;
  }

  markSaved(): void {
    this.lastSaveMs = this.clock.nowMs();
  }
}
