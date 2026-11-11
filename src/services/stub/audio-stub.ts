// Немой звук: тесты, sim и браузер без Web Audio. В игре — адаптер services/audio/game-audio.ts (Ф8).
import type { AudioPort, PreviewStatus } from '../ports';

export class SilentAudio implements AudioPort {
  play(): void {}
  setMusic(): void {}
  previewMusic(): void {}
  stopPreview(): void {}
  previewStatus(): PreviewStatus {
    return { trackId: null, state: 'idle', elapsedMs: 0 };
  }
  setMuted(): void {}
  setPlatformAudio(): void {}
  pauseAll(): void {}
  resumeAll(): void {}
}
