// Единый контроллер громкости (spec «Звук», чек-лист Playgama 3.3.3–3.3.5 и 2.1.6): звук есть, только
// пока нет ни одной причины тишины. Причины — множество: снять можно только ту, что поставлена, и звук
// возвращается, когда множество пусто. Чистая модель: что делать с узлами громкости, решает подписчик.
export type MuteCause =
  /** Игрок выключил звук кнопкой (поле sound сейва). */
  | 'player'
  /** Платформа выключила звук (platform.isAudioEnabled, AUDIO_STATE_CHANGED). */
  | 'platformAudio'
  /** Пауза платформы (PAUSE_STATE_CHANGED). */
  | 'platform'
  /** Экран паузы игры. */
  | 'pause'
  /** Наш показ рекламы (AdFlow): от вызова показа до исхода. */
  | 'ad'
  /** Окно рекламы открыто по состоянию Bridge (opened … closed), чьё бы оно ни было. */
  | 'adOpen'
  | 'hidden';

export class VolumeController {
  private readonly causes = new Set<MuteCause>();

  constructor(private readonly onChange: (silent: boolean) => void) {}

  /** Поставить (on = true) или снять причину; подписчик зовётся только при смене «звук есть / тишина». */
  set(cause: MuteCause, on: boolean): void {
    const before = this.silent;
    if (on) this.causes.add(cause);
    else this.causes.delete(cause);
    if (this.silent !== before) this.onChange(this.silent);
  }

  get silent(): boolean {
    return this.causes.size > 0;
  }

  list(): MuteCause[] {
    return [...this.causes].sort();
  }
}
