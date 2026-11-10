// Лимит голосов эффектов (spec «Звук»: не более audio.maxVoices, самый старый вытесняется).
export class VoicePool<V> {
  private readonly voices: V[] = [];

  constructor(private readonly max: number) {}

  /** Новый голос; возвращает вытесненные (старейшие), их глушит вызывающий. */
  add(voice: V): V[] {
    this.voices.push(voice);
    const evicted: V[] = [];
    while (this.voices.length > Math.max(1, this.max)) {
      const oldest = this.voices.shift();
      if (oldest !== undefined) evicted.push(oldest);
    }
    return evicted;
  }

  /** Голос доиграл сам. */
  remove(voice: V): void {
    const i = this.voices.indexOf(voice);
    if (i >= 0) this.voices.splice(i, 1);
  }

  /** Снять все голоса (тишина): возвращает их для остановки. */
  drain(): V[] {
    return this.voices.splice(0, this.voices.length);
  }

  get size(): number {
    return this.voices.length;
  }
}
