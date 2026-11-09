// Заглушка звука до Ф8: все вызовы ничего не делают (звука в игре ещё нет).
import type { AudioPort } from '../ports';

export class SilentAudio implements AudioPort {
  play(): void {}
  setMusic(): void {}
  previewMusic(): void {}
  stopPreview(): void {}
  setMuted(): void {}
  setPlatformAudio(): void {}
  pauseAll(): void {}
  resumeAll(): void {}
}
