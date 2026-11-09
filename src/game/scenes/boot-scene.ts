// Загрузочный экран: ждёт шрифт, показывает посылку игры и строку загрузки (docs/spec.md, «Цель и прогресс»),
// затем переходит в пустую сцену. В Ф2 грузить больше нечего; JSON, текстуры сектора 1 — Ф3/Ф7.
import Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { t } from '../../i18n';
import { BOOT_LAYOUT, DEPTH } from '../layout';
import { FONT_FAMILY, FONT_SIZE, FONT_WEIGHT, UI_COLOR, fontSpec } from '../style';
import { ThemeBackground } from '../view/background';
import { attachViewport } from '../view/viewport';
import { SceneKey } from './keys';

export interface BootSceneDeps {
  readonly theme: Theme;
  readonly renderScale: number;
  /** Только dev (?hold=1): не уходить с загрузочного экрана. */
  readonly holdBoot: boolean;
}

export class BootScene extends Phaser.Scene {
  constructor(private readonly deps: BootSceneDeps) {
    super(SceneKey.Boot);
  }

  create(): void {
    const background = new ThemeBackground(this, this.deps.theme);
    attachViewport(this, this.deps.renderScale, (view) => background.fit(view));

    const tagline = t('ui.boot.tagline');
    const loading = t('ui.boot.loading');
    void waitForFont(tagline + loading).then(() => {
      if (!this.sys.isActive()) return;
      this.showTexts(tagline, loading);
      if (!this.deps.holdBoot) this.scene.start(SceneKey.Empty);
    });
  }

  private showTexts(tagline: string, loading: string): void {
    const { tagline: tl, loading: ld } = BOOT_LAYOUT;
    const base = {
      fontFamily: FONT_FAMILY,
      fontStyle: String(FONT_WEIGHT),
      align: 'center',
      resolution: this.deps.renderScale,
    } as const;

    this.add
      .text(tl.x, tl.y, tagline, {
        ...base,
        fontSize: `${tl.fontSize}px`,
        color: UI_COLOR.text,
        wordWrap: { width: tl.wrapWidth, useAdvancedWrap: true },
        lineSpacing: tl.lineSpacing,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.ui);

    this.add
      .text(ld.x, ld.y, loading, { ...base, fontSize: `${ld.fontSize}px`, color: UI_COLOR.textMuted })
      .setOrigin(0.5)
      .setDepth(DEPTH.ui);
  }
}

/**
 * Ждёт Nunito 800 (STYLE: «Перед create ждём document.fonts.load»). Передаём сам текст экрана,
 * чтобы браузер подгрузил нужные подмножества (latin и/или cyrillic). Сбой загрузки игру не держит.
 */
async function waitForFont(sample: string): Promise<void> {
  try {
    await document.fonts.load(fontSpec(FONT_SIZE.S), sample);
  } catch {
    // шрифт не загрузился — рисуем запасным, игра продолжается
  }
}
