// Загрузочный экран: ждёт шрифт, показывает посылку игры и строку загрузки (docs/spec.md, «Цель и прогресс»),
// затем переходит в пустую сцену. В Ф2 грузить больше нечего; JSON, текстуры сектора 1 — Ф3/Ф7.
import Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { t } from '../../i18n';
import { BOOT_LAYOUT, DEPTH } from '../layout';
import { FONT_SIZE, UI_COLOR, fontSpec } from '../style';
import { ThemeBackground } from '../view/background';
import { CrispText } from '../view/crisp-text';
import { attachViewport, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

export interface BootSceneDeps {
  readonly theme: Theme;
  /** Только dev (?hold=1): не уходить с загрузочного экрана. */
  readonly holdBoot: boolean;
}

export class BootScene extends Phaser.Scene {
  private texts: CrispText[] = [];
  private view: ViewRect | null = null;

  constructor(private readonly deps: BootSceneDeps) {
    super(SceneKey.Boot);
  }

  create(): void {
    this.texts = [];
    const background = new ThemeBackground(this, this.deps.theme);
    attachViewport(this, (view) => {
      this.view = view;
      background.fit(view);
      for (const text of this.texts) text.layout(view);
    });

    const tagline = t('ui.boot.tagline');
    const loading = t('ui.boot.loading');
    void waitForFont(tagline + loading).then(() => {
      if (!this.sys.isActive() || !this.view) return;
      this.showTexts(tagline, loading, this.view);
      if (!this.deps.holdBoot) this.scene.start(SceneKey.Empty);
    });
  }

  private showTexts(tagline: string, loading: string, view: ViewRect): void {
    const { tagline: tl, loading: ld } = BOOT_LAYOUT;
    this.texts = [
      new CrispText(
        this,
        tagline,
        { x: tl.x, y: tl.y, fontSize: tl.fontSize, color: UI_COLOR.text, wrapWidth: tl.wrapWidth, lineSpacing: tl.lineSpacing },
        view,
      ),
      new CrispText(this, loading, { x: ld.x, y: ld.y, fontSize: ld.fontSize, color: UI_COLOR.textMuted }, view),
    ];
    for (const text of this.texts) text.object.setDepth(DEPTH.ui);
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
