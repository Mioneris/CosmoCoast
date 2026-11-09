// Карточка атласа: набор объектов из пула, привязывается к виду при показе ряда (ленивая отрисовка).
// Рамка и таблетки — общие текстуры; арт — плейсхолдер-текстура вида (основная палитра), силуэт — она же однотонно.
import type Phaser from 'phaser';
import type { Config, Species } from '../../data/types';
import { t } from '../../i18n';
import { ATLAS_LAYOUT } from '../layout';
import type { CardView } from '../model/atlas-model';
import { hexToInt } from '../model/color';
import type { CellPos } from '../model/grid-model';
import { SCREEN_COLOR, UI_COLOR } from '../style';
import { ensureBodyTexture } from '../textures/body-placeholder';
import type { ContentKit } from './content-kit';
import type { CrispText } from './crisp-text';
import { iconKind } from './hud-widgets';
import { drawCardFrame, drawPill } from './screen-art';

const L = ATLAS_LAYOUT;
const SILHOUETTE = hexToInt(SCREEN_COLOR.silhouette);

export class AtlasCard {
  private readonly bg: Phaser.GameObjects.Image;
  private readonly art: Phaser.GameObjects.Image;
  private readonly kind: Phaser.GameObjects.Image;
  private readonly name: CrispText;
  private readonly countBg: Phaser.GameObjects.Image;
  private readonly count: CrispText;
  private readonly newBg: Phaser.GameObjects.Image;
  private readonly newText: CrispText;
  private readonly question: CrispText;
  private readonly all: Phaser.GameObjects.GameObject[];
  private readonly alphaOf = new Map<Phaser.GameObjects.GameObject, number>();
  /** id вида, показанного сейчас; null — карточка свободна. */
  id: string | null = null;
  isNew = false;

  constructor(
    private readonly kit: ContentKit,
    private readonly scene: Phaser.Scene,
  ) {
    const c = L.card;
    const g = L.grid;
    this.bg = kit.image('card:o:common', g.cellWidth, g.cellHeight, (gg) => drawCardFrame(gg, 'common', true));
    this.art = kit.add(scene.add.image(0, 0, '__DEFAULT').setOrigin(0.5, 0.5));
    this.kind = kit.image(`kind:comet`, c.kindIcon.size, c.kindIcon.size, (gg) => iconKind(gg, 'comet', c.kindIcon.size / 2, c.kindIcon.size / 2, c.kindIcon.size));
    this.name = kit.text('', { x: 0, y: 0, fontSize: c.name.fontSize, color: UI_COLOR.text, wrapWidth: c.name.wrapWidth, lineSpacing: c.name.lineSpacing, align: 'center' });
    this.countBg = kit.image('count', c.count.width, c.count.height, (gg) => drawPill(gg, c.count.width, c.count.height, UI_COLOR.shade, 0.8));
    this.count = kit.text('', { x: 0, y: 0, fontSize: c.count.fontSize, color: UI_COLOR.text });
    this.newBg = kit.image('new', c.newBadge.width, c.newBadge.height, (gg) => drawPill(gg, c.newBadge.width, c.newBadge.height, UI_COLOR.dot));
    this.newText = kit.text(t('ui.new'), { x: 0, y: 0, fontSize: c.newBadge.fontSize, color: UI_COLOR.white });
    this.question = kit.text(t('ui.locked'), { x: 0, y: 0, fontSize: c.question.fontSize, color: SCREEN_COLOR.question });
    this.all = [this.bg, this.art, this.kind, this.name.object, this.countBg, this.count.object, this.newBg, this.newText.object, this.question.object];
    this.hide();
  }

  bind(card: CardView, species: Species, pos: CellPos, showNew: boolean, satellites: Config['flight']['satellites']): void {
    const c = L.card;
    const g = L.grid;
    const view = this.kit.contentView;
    this.id = card.id;
    this.isNew = showNew && card.isNew;
    this.bg.setTexture(this.kit.textures.ensure(`card:${card.opened ? 'o' : 'c'}:${card.tier}`, g.cellWidth, g.cellHeight, (gg) => drawCardFrame(gg, card.tier, card.opened)));
    this.bg.setPosition(pos.x - 4, pos.y - 4);

    const artKey = ensureBodyTexture(this.scene.textures, species, 0, satellites);
    this.art.setTexture(artKey).setPosition(pos.x + c.art.cx, pos.y + c.art.cy).setDisplaySize(c.art.size, c.art.size);
    if (card.opened) this.art.clearTint();
    else this.art.setTintFill(SILHOUETTE);

    this.kind.setTexture(this.kit.textures.ensure(`kind:${card.kind}`, c.kindIcon.size, c.kindIcon.size, (gg) => iconKind(gg, card.kind, c.kindIcon.size / 2, c.kindIcon.size / 2, c.kindIcon.size)));
    this.kind.setPosition(pos.x + c.kindIcon.x - 4, pos.y + c.kindIcon.y - 4);

    this.name.setContent(card.opened ? t(`species.${card.id}`) : t('ui.atlas.unknown'), view);
    this.name.setColor(card.opened ? UI_COLOR.text : UI_COLOR.textMuted, view);
    this.name.moveTo(pos.x + c.name.cx, pos.y + c.name.cy, view);

    this.count.setContent(t('ui.atlas.count', { n: card.count }), view);
    this.count.moveTo(pos.x + g.cellWidth - c.count.right - c.count.width / 2, pos.y + c.count.y + c.count.height / 2, view);
    this.countBg.setPosition(pos.x + g.cellWidth - c.count.right - c.count.width - 4, pos.y + c.count.y - 4);

    this.newBg.setPosition(pos.x + c.newBadge.x - 4, pos.y + c.newBadge.y + c.kindIcon.size + 6 - 4);
    this.newText.moveTo(pos.x + c.newBadge.x + c.newBadge.width / 2, pos.y + c.newBadge.y + c.kindIcon.size + 6 + c.newBadge.height / 2, view);

    const legend = card.tier === 'legend';
    this.question.setColor(legend ? UI_COLOR.dust : SCREEN_COLOR.question, view);
    this.question.moveTo(pos.x + c.question.cx, pos.y + c.question.cy, view);
    this.question.object.setData('baseAlpha', legend ? 0.8 : SCREEN_COLOR.questionAlpha);

    this.bg.setVisible(true);
    this.art.setVisible(true);
    this.name.object.setVisible(true);
    this.kind.setVisible(card.opened);
    this.countBg.setVisible(card.opened);
    this.count.object.setVisible(card.opened);
    this.newBg.setVisible(this.isNew);
    this.newText.object.setVisible(this.isNew);
    this.question.object.setVisible(!card.opened);
    this.alphaOf.set(this.question.object, legend ? 0.8 : SCREEN_COLOR.questionAlpha);
    this.setAlpha(1);
  }

  /** Бейдж NEW погас (карточка просмотрена). */
  clearNew(): void {
    this.isNew = false;
    this.newBg.setVisible(false);
    this.newText.object.setVisible(false);
  }

  setAlpha(alpha: number): void {
    for (const o of this.all) (o as Phaser.GameObjects.Image).setAlpha(alpha * (this.alphaOf.get(o) ?? 1));
  }

  hide(): void {
    this.id = null;
    this.isNew = false;
    for (const o of this.all) (o as Phaser.GameObjects.Image).setVisible(false);
  }

  get visible(): boolean {
    return this.id !== null;
  }
}
