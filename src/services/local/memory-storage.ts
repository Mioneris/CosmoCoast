// Хранилище в памяти (docs/architecture.md, «Порты»: StoragePort): тесты, sim, dev-сейвы (?sector, ?dust…)
// и старт на безопасных значениях, когда Bridge не поднялся. В игре сейв хранит только Playgama Bridge
// storage (services/playgama/bridge-storage.ts).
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
