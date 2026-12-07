// Загрузочный экран: ждёт шрифт, показывает посылку игры и строку загрузки (docs/spec.md, «Цель и прогресс»),
// затем запускает HUD и сцену игры. Под строкой загрузки — реальный прогресс: доля собранных стартовых
// текстур из SVG (model/texture-plan.ts: сектор 1, FX, фон, иконки, эмблемы). JSON вшит в бандл.
import Phaser from 'phaser';
import type { Species, Theme } from '../../data/types';
import { t } from '../../i18n';
import { DEPTH, layoutFor, type LayoutSet } from '../layout';
import { CALM, FONT_SIZE, UI_COLOR, fontSpec } from '../style';
import { barFillWidth, bootProgress } from '../model/boot-progress';
import { startRequests, type AssetNames } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';
import { hexToInt } from '../model/color';
import { ThemeBackground } from '../view/background';
import { CalmLine } from '../view/calm-line';
import { CrispText } from '../view/crisp-text';
import { attachViewport, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

export interface BootSceneDeps {
  readonly theme: Theme;
  /** Только dev (?hold=1): не уходить с загрузочного экрана. */
  readonly holdBoot: boolean;
  readonly store: TextureStore;
  readonly species: readonly Species[];
  readonly assetNames: AssetNames;
  /** Регистраций текстур за кадр на загрузке (дальше store возвращается к бюджету игры). */
  readonly bootPerFrame: number;
  readonly gameBudget: { readonly perFrame: number; readonly background: number };
  /** Спокойная фраза под посылкой (момент остановки): текст и время появления calm.fadeMs. */
  readonly calm: { readonly text: () => string; readonly fadeMs: number };
}

const BAR_ACCENT = '#7EE8FF';

export class BootScene extends Phaser.Scene {
  private texts: CrispText[] = [];
  private view: ViewRect | null = null;
  private keys: string[] = [];
  private bar!: Phaser.GameObjects.Graphics;
  private shownProgress = -1;
  /** Раскладка окна (Ф26): загрузка перекладывается на месте при повороте. */
  private set: LayoutSet = layoutFor('portrait');
  private fontReady = false;
  private started = false;
  private calmLine: CalmLine | null = null;

  constructor(private readonly deps: BootSceneDeps) {
    super(SceneKey.Boot);
  }

  create(): void {
    this.texts = [];
    this.fontReady = false;
    this.started = false;
    this.shownProgress = -1;
    this.calmLine = null;
    // стартовый набор ставится в очередь сразу, параллельно ожиданию шрифта
    const requests = startRequests(this.deps.species, this.deps.assetNames);
    this.keys = requests.map((r) => r.key);
    this.deps.store.setBudget(this.deps.bootPerFrame);
    this.deps.store.requestAll(requests, PRIORITY.visible);
    this.bar = this.add.graphics().setDepth(DEPTH.ui);
    const background = new ThemeBackground(this, this.deps.theme);
    attachViewport(
      this,
      (view) => {
        this.view = view;
        this.setSet(view);
        background.fit(view);
        for (const text of this.texts) text.layout(view);
        this.calmLine?.layout(view);
      },
      { follow: true },
    );

    const tagline = t('ui.boot.tagline');
    const loading = t('ui.boot.loading');
    const calm = this.deps.calm.text();
    void waitForFont(tagline + loading + calm).then(() => {
      if (!this.sys.isActive() || !this.view) return;
      this.showTexts(tagline, loading, this.view);
      this.calmLine = new CalmLine(this, { x: this.set.boot.tagline.x, y: this.set.calm.bootY, fontSize: CALM.boot.fontSize, alpha: CALM.boot.alpha }, this.view, DEPTH.ui);
      this.calmLine.show(calm, Number.POSITIVE_INFINITY);
      this.fontReady = true;
    });
  }

  override update(_time: number, delta: number): void {
    this.calmLine?.update(delta, this.deps.calm.fadeMs);
    const progress = bootProgress(this.keys, (key) => this.deps.store.ready(key));
    if (progress !== this.shownProgress) this.drawBar(progress);
    if (progress < 1 || !this.fontReady || this.started || this.deps.holdBoot) return;
    this.started = true;
    this.deps.store.setBudget(this.deps.gameBudget.perFrame, this.deps.gameBudget.background);
    // HUD запускается первым: он подписывается на события ядра до первого tick сцены игры
    // (иначе HintShown(tapHint) первого кадра пройдёт мимо). Поверх игры он по порядку сцен в конфиге.
    this.scene.launch(SceneKey.Hud);
    this.scene.start(SceneKey.Game);
  }

  /** Раскладка по виду; при смене — тексты, фраза и полоса переезжают на новые места. */
  private setSet(view: ViewRect): void {
    const next = layoutFor(view.orientation, view.zoneWidth);
    if (next.orientation === this.set.orientation && next.zoneWidth === this.set.zoneWidth) return;
    this.set = next;
    const [tagline, loading] = this.texts;
    const { tagline: tl, loading: ld } = next.boot;
    tagline?.moveTo(tl.x, tl.y, view);
    loading?.moveTo(ld.x, ld.y, view);
    this.calmLine?.moveTo(tl.x, next.calm.bootY, view);
    if (this.shownProgress >= 0) this.drawBar(this.shownProgress);
  }

  private drawBar(progress: number): void {
    this.shownProgress = progress;
    const b = this.set.boot.bar;
    const left = b.cx - b.width / 2;
    const top = b.cy - b.height / 2;
    this.bar.clear();
    this.bar.fillStyle(0xffffff, b.trackAlpha).fillRoundedRect(left, top, b.width, b.height, b.radius);
    const fill = barFillWidth(progress, b.width, b.minFill);
    if (fill > 0) this.bar.fillStyle(hexToInt(BAR_ACCENT), 1).fillRoundedRect(left, top, fill, b.height, b.radius);
  }

  private showTexts(tagline: string, loading: string, view: ViewRect): void {
    const { tagline: tl, loading: ld } = this.set.boot;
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
