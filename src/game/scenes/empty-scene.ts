// Пустая сцена Ф2: только фон темы по умолчанию на всё окно. Полёт и HUD — Ф4.
import Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { ThemeBackground } from '../view/background';
import { attachViewport } from '../view/viewport';
import { SceneKey } from './keys';

export interface EmptySceneDeps {
  readonly theme: Theme;
  readonly renderScale: number;
}

export class EmptyScene extends Phaser.Scene {
  constructor(private readonly deps: EmptySceneDeps) {
    super(SceneKey.Empty);
  }

  create(): void {
    const background = new ThemeBackground(this, this.deps.theme);
    attachViewport(this, this.deps.renderScale, (view) => background.fit(view));
  }
}
