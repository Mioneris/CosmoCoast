// Хранилище в памяти для тестов и sim (docs/architecture.md, «Порты»: StoragePort).
// В игре единственный адаптер — Playgama Bridge storage (Ф9).
import type { StoragePort } from '../ports';

export class MemoryStorage implements StoragePort {
  private value: string | null;
  /** Сколько раз писали — для проверок частоты записи. */
  writes = 0;

  constructor(initial: string | null = null) {
    this.value = initial;
  }

  load(): Promise<string | null> {
    return Promise.resolve(this.value);
  }

  save(json: string): Promise<void> {
    this.value = json;
    this.writes += 1;
    return Promise.resolve();
  }
}
