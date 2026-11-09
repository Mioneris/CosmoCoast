// Заглушка звука до Ф8: звука нет. Превью музыки только пишет в консоль (экран «Темы», Ф5).
import type { AudioPort } from '../ports';

export class SilentAudio implements AudioPort {
  play(): void {}
  setMusic(): void {}
  previewMusic(trackId: string): void {
    console.info(`[audio] preview ${trackId} (stub)`);
  }
  stopPreview(): void {
    console.info('[audio] preview stop (stub)');
  }
  setMuted(): void {}
  setPlatformAudio(): void {}
  pauseAll(): void {}
  resumeAll(): void {}
}
