// Карточка атласа: набор объектов из пула, привязывается к виду при показе ряда (ленивая отрисовка).
// Рамка и таблетки — общие текстуры; арт — плейсхолдер-текстура вида (основная палитра), силуэт — она же однотонно.
import type Phaser from 'phaser';
import type { Species } from '../../data/types';
import { t } from '../../i18n';
import { ATLAS_LAYOUT } from '../layout';
import type { CardView } from '../model/atlas-model';
import { hexToInt } from '../model/color';
import type { CellPos } from '../model/grid-model';
import { SCREEN_COLOR, UI_COLOR } from '../style';
import { bodyRequest, iconKey } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';
import type { ContentKit } from './content-kit';
import type { CrispText } from './crisp-text';
import { kindIconName, paintImage } from './icons';
import { drawCardFrame, drawPill } from './screen-art';

const L = ATLAS_LAYOUT;
const SILHOUETTE = hexToInt(SCREEN_COLOR.silhouette);

export class AtlasCard {
  private readonly bg: Phaser.GameObjects.Image;
  private readonly art: Phaser.GameObjects.Image;
  private readonly kind: Phaser.GameObjects.Image;
  private readonly marks: Phaser.GameObjects.Image[];
  /** Ключ текстуры вида, который ждёт карточка (ленивая сборка); null — арт уже на месте. */
  private waiting: string | null = null;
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
    private readonly store: TextureStore,
  ) {
    const c = L.card;
    const g = L.grid;
    this.bg = kit.image('card:o:common', g.cellWidth, g.cellHeight, (gg) => drawCardFrame(gg, 'common', true));
    this.art = kit.sprite('__DEFAULT');
    this.kind = kit.icon(kindIconName('comet'), 0, 0, c.kindIcon.size, { tint: UI_COLOR.text });
    this.marks = [kit.icon('star-rare', 0, 0, c.tierMark.size), kit.icon('star-rare', 0, 0, c.tierMark.size)];
    this.name = kit.text('', { x: 0, y: 0, fontSize: c.name.fontSize, color: UI_COLOR.text, wrapWidth: c.name.wrapWidth, lineSpacing: c.name.lineSpacing, align: 'center' });
    this.countBg = kit.image('count', c.count.width, c.count.height, (gg) => drawPill(gg, c.count.width, c.count.height, UI_COLOR.shade, 0.8));
    this.count = kit.text('', { x: 0, y: 0, fontSize: c.count.fontSize, color: UI_COLOR.text });
    this.newBg = kit.image('new', c.newBadge.width, c.newBadge.height, (gg) => drawPill(gg, c.newBadge.width, c.newBadge.height, UI_COLOR.dot));
    this.newText = kit.text(t('ui.new'), { x: 0, y: 0, fontSize: c.newBadge.fontSize, color: UI_COLOR.white });
    this.question = kit.text(t('ui.locked'), { x: 0, y: 0, fontSize: c.question.fontSize, color: SCREEN_COLOR.question });
    this.all = [this.bg, this.art, this.kind, ...this.marks, this.name.object, this.countBg, this.count.object, this.newBg, this.newText.object, this.question.object];
    this.hide();
  }

  bind(card: CardView, species: Species, pos: CellPos, showNew: boolean): void {
    const c = L.card;
    const g = L.grid;
    const view = this.kit.contentView;
    this.id = card.id;
    this.isNew = showNew && card.isNew;
    this.bg.setTexture(this.kit.textures.ensure(`card:${card.opened ? 'o' : 'c'}:${card.tier}`, g.cellWidth, g.cellHeight, (gg) => drawCardFrame(gg, card.tier, card.opened)));
    this.bg.setPosition(pos.x - 4, pos.y - 4);

    // арт — канонический вид (палитра 0); закрытая карточка — тот же рисунок однотонным #1B2250 (STYLE «Атлас»)
    const request = bodyRequest(species, 0);
    this.art.setPosition(pos.x + c.art.cx, pos.y + c.art.cy);
    this.waiting = request.key;
    this.art.setVisible(false);
    if (this.store.request(request, PRIORITY.visible)) this.sync();
    if (card.opened) this.art.clearTint();
    else this.art.setTintFill(SILHOUETTE);

    this.kind.setTexture(iconKey(kindIconName(card.kind)));
    this.kind.setPosition(pos.x + c.kindIcon.x + c.kindIcon.size / 2, pos.y + c.kindIcon.y + c.kindIcon.size / 2);
    this.placeMarks(card, pos);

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

  /** ★ / ★★ (star-rare): розовая на ★, две золотых на ★★ (STYLE «Атлас», тиры). */
  private placeMarks(card: CardView, pos: CellPos): void {
    const g = L.grid;
    const m = L.card.tierMark;
    const [first, second] = this.marks;
    if (!first || !second) return;
    first.setVisible(card.tier !== 'common');
    second.setVisible(card.tier === 'legend');
    if (card.tier === 'rare') {
      paintImage(first.setDisplaySize(m.size, m.size).setPosition(pos.x + g.cellWidth - m.right - m.size / 2, pos.y + m.top + m.size / 2));
    } else if (card.tier === 'legend') {
      const size = m.size - 4;
      const y = pos.y + m.top + 4 + size / 2;
      paintImage(first.setDisplaySize(size, size).setPosition(pos.x + g.cellWidth - m.right - size * 1.4 - 2, y), { fill: UI_COLOR.dust });
      paintImage(second.setDisplaySize(size, size).setPosition(pos.x + g.cellWidth - m.right - size / 2 - 2, y), { fill: UI_COLOR.dust });
    }
  }

  /** Текстура вида собралась — показать арт (звать каждый кадр, пока карточка ждёт). */
  sync(): void {
    if (this.waiting === null || !this.store.ready(this.waiting)) return;
    // размер — после текстуры: setDisplaySize считает масштаб от текущего кадра, а у новой карточки
    // это __DEFAULT 32×32 (арт 256×256 выходил в 8 раз больше рамки, баг атласа из QA Tool)
    this.art.setTexture(this.waiting).setDisplaySize(L.card.art.size, L.card.art.size).setVisible(true);
    this.waiting = null;
  }

  get isWaiting(): boolean {
    return this.waiting !== null;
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
    this.waiting = null;
    this.isNew = false;
    for (const o of this.all) (o as Phaser.GameObjects.Image).setVisible(false);
  }

  get visible(): boolean {
    return this.id !== null;
  }
}
