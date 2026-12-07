// Пауза (docs/STYLE.md, «UI»; spec «Экраны и флоу»): затемнение, «Продолжить» и «Звук».
// Сцена игры на это время стоит (core.tick не идёт). После «Продолжить» — InputGuard на input.guardMs,
// чтобы палец, закрывший паузу, не лопнул тело и не нажал кнопку HUD под собой.
import Phaser from 'phaser';
import { t } from '../../i18n';
import { layoutFor, type LayoutSet } from '../layout';
import type { ButtonPress } from '../model/button-press';
import { hexToInt } from '../model/color';
import type { GameSession } from '../session';
import type { Config } from '../../data/types';
import type { AudioPort } from '../../services/ports';
import { CALM, PAUSE_DIM, UI_COLOR } from '../style';
import { CalmLine } from '../view/calm-line';
import { CrispText } from '../view/crisp-text';
import { surfaceRoundRect } from '../view/hud-widgets';
import { addIcon, paintImage, setIcon } from '../view/icons';
import { attachViewport, viewOf, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

type PauseButton = 'resume' | 'sound';

export interface PauseSceneDeps {
  readonly session: GameSession;
  readonly audio: AudioPort;
  readonly calm: Config['calm'];
}

export class PauseScene extends Phaser.Scene {
  private press!: ButtonPress<PauseButton>;
  private soundIcon!: Phaser.GameObjects.Image;
  private calmLine!: CalmLine;

  constructor(private readonly deps: PauseSceneDeps) {
    super(SceneKey.Pause);
  }

  private set!: LayoutSet;
  private view!: ViewRect;
  private texts: CrispText[] = [];
  private keep = new Set<Phaser.GameObjects.GameObject>();

  create(): void {
    const { session } = this.deps;
    this.press = session.buttonPress<PauseButton>();
    // экран паузы — причина тишины (spec «Звук»): звук возвращается, когда пауза закрыта и других причин нет
    this.deps.audio.pauseAll('pause');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.deps.audio.resumeAll('pause'));
    const dim = this.add.rectangle(0, 0, 1, 1, hexToInt(PAUSE_DIM.color), PAUSE_DIM.alpha).setOrigin(0, 0);
    // затемнение ловит все тапы: сквозь паузу ни тело, ни HUD не нажимаются
    dim.setInteractive();
    this.view = viewOf(this, this.scale.gameSize.width, this.scale.gameSize.height, { follow: true });
    this.set = layoutFor(this.view.orientation, this.view.zoneWidth);
    this.build();

    // момент остановки: спокойная фраза под кнопками, пока пауза открыта
    this.calmLine = new CalmLine(this, { x: this.set.zoneWidth / 2, y: this.set.calm.pauseY, fontSize: CALM.fontSize, alpha: CALM.alpha }, this.view, 0);
    this.calmLine.show(t(`calm.${session.calm.moment()}`), Number.POSITIVE_INFINITY);
    this.keep = new Set<Phaser.GameObjects.GameObject>([dim, this.calmLine.text.object]);

    this.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (!over.some((o) => o.name === 'resume' || o.name === 'sound')) this.press.cancel();
    });

    attachViewport(
      this,
      (v: ViewRect) => {
        this.view = v;
        const next = layoutFor(v.orientation, v.zoneWidth);
        if (next.orientation !== this.set.orientation || next.zoneWidth !== this.set.zoneWidth) {
          // смена раскладки (Ф26): кнопки и тексты пересобираются на месте, фраза переезжает
          for (const child of [...this.children.list]) if (!this.keep.has(child)) child.destroy();
          this.press.cancel();
          this.set = next;
          this.build();
          this.calmLine.moveTo(next.zoneWidth / 2, next.calm.pauseY, v);
        }
        dim.setPosition(v.x, v.y).setSize(v.width, v.height);
        dim.input?.hitArea.setTo(0, 0, v.width, v.height);
        for (const c of this.texts) c.layout(v);
        this.calmLine.layout(v);
      },
      { follow: true },
    );
  }

  /** Заголовок, кнопки и их зоны нажатия текущей раскладки. */
  private build(): void {
    const L = this.set.pause;
    const view = this.view;
    this.texts = [];
    const text = (content: string, x: number, y: number, fontSize: number): CrispText => {
      const c = new CrispText(this, content, { x, y, fontSize, color: UI_COLOR.text }, view);
      this.texts.push(c);
      return c;
    };
    text(t('ui.pause.title'), L.title.cx, L.title.cy, L.title.fontSize);

    const g = this.add.graphics();
    for (const b of [L.resume, L.sound]) surfaceRoundRect(g, b.cx - b.width / 2, b.cy - b.height / 2, b.width, b.height, b.height / 2);
    const iconX = (b: { cx: number; width: number }): number => b.cx - b.width / 2 + 52;
    paintImage(addIcon(this, 'play', iconX(L.resume), L.resume.cy, 40), { tint: UI_COLOR.accent });
    this.soundIcon = addIcon(this, 'sound-on', iconX(L.sound), L.sound.cy, 48);
    text(t('ui.pause.resume'), L.resume.cx + 16, L.resume.cy, L.resume.fontSize);
    text(t('ui.pause.sound'), L.sound.cx + 16, L.sound.cy, L.sound.fontSize);
    this.drawSound();
    this.button('resume', L.resume);
    this.button('sound', L.sound);
  }

  override update(_time: number, delta: number): void {
    this.calmLine.update(delta, this.deps.calm.fadeMs);
  }

  private button(id: PauseButton, b: { cx: number; cy: number; width: number; height: number }): void {
    const zone = this.add.zone(b.cx - b.width / 2, b.cy - b.height / 2, b.width, b.height).setOrigin(0, 0).setName(id).setInteractive();
    const now = (): number => this.deps.session.nowMs();
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.press.down(id, now()));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.press.out(id));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      const fired = this.press.up(id, now());
      if (fired === 'resume') this.resumeGame();
      if (fired === 'sound') {
        this.deps.session.run((core) => core.toggleSound());
        this.drawSound();
      }
    });
  }

  private drawSound(): void {
    setIcon(this.soundIcon, this.deps.session.core.status().sound ? 'sound-on' : 'sound-off');
  }

  private resumeGame(): void {
    this.deps.session.armGuard();
    this.scene.resume(SceneKey.Game);
    this.scene.stop();
  }
}
