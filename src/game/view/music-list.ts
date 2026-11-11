// Список треков (вкладка «Музыка» атласа; docs/STYLE.md, «Вкладка «Музыка»»): строки 496×120, кнопки «Выбрать» / цена,
// rewarded «Открыть», превью с дугой загрузки, эквалайзер у играющего. Экран ничего не считает: состояния строк — model/shop-model.ts,
// покупка и выбор — команды ядра (buyTrack, selectTrack), rewarded — через RewardedGrant, превью — AudioPort.
// Строки строятся лениво: только те, что попадают в окно прокрутки (с запасом), остальные — при прокрутке.
import type Phaser from 'phaser';
import type { MusicTrack } from '../../data/types';
import { config } from '../../data';
import { getLanguage, t } from '../../i18n';
import type { AudioPort } from '../../services/ports';
import { THEMES_LAYOUT, type Box } from '../layout';
import { PREVIEW_IDLE, previewView, type PreviewView } from '../model/preview-view';
import { itemView, trackAction, trackRowView, type ItemView, type TrackAction, type TrackTarget } from '../model/shop-model';
import { eqBarCenter, ellipsize, fitLines, marqueeOffset, trackRowGeometry, trackTextX } from '../model/track-row-model';
import { RewardedGrant } from '../rewarded-grant';
import type { GameSession } from '../session';
import { SCREEN_COLOR, UI_COLOR } from '../style';
import type { ContentKit } from './content-kit';
import { rewardedButton } from './rewarded-button';
import { drawButton, drawRow } from './screen-art';
import { measureText } from './text-measure';

const R = THEMES_LAYOUT.track;
const EQ_PERIOD_MS = 700;
/** Сколько px сверху и снизу от окна прокрутки уже держат построенные строки. */
const BUILD_MARGIN_PX = R.height;

/** Высота списка из n строк с зазорами. */
export const trackListHeight = (n: number): number => n * R.height + Math.max(0, n - 1) * R.gap;

export interface MusicListDeps {
  readonly scene: Phaser.Scene;
  readonly kit: ContentKit;
  readonly session: GameSession;
  readonly audio: AudioPort;
  readonly rewarded: RewardedGrant;
  readonly tracks: readonly MusicTrack[];
  /** Высота окна прокрутки. */
  readonly viewHeight: number;
}

interface Hit {
  readonly box: Box;
  readonly target: TrackTarget;
}

interface RowWidget {
  readonly id: string;
  readonly hits: readonly Hit[];
  readonly refresh: () => void;
  readonly tick: (dtMs: number) => void;
}

export class MusicList {
  private readonly rows = new Map<number, RowWidget>();
  private previewId: string | null = null;
  /** Игровые часы списка (сумма dt): отсчёт превью замирает вместе с кадром, как отсчёт микшера. */
  private clockMs = 0;
  /** Момент (по clockMs), когда звук превью реально пошёл; null — буферизация или превью нет. */
  private previewStartedAt: number | null = null;

  constructor(private readonly deps: MusicListDeps) {}

  /** Высота содержимого для ScrollArea. */
  get contentHeight(): number {
    return trackListHeight(this.deps.tracks.length);
  }

  get builtRows(): number {
    return this.rows.size;
  }

  /** Построить строки, попадающие в окно прокрутки с запасом (offset — верх окна в координатах содержимого). */
  ensureRows(offset: number): void {
    const step = R.height + R.gap;
    const first = Math.max(0, Math.floor((offset - BUILD_MARGIN_PX) / step));
    const last = Math.min(this.deps.tracks.length - 1, Math.floor((offset + this.deps.viewHeight + BUILD_MARGIN_PX) / step));
    for (let i = first; i <= last; i++) {
      if (this.rows.has(i)) continue;
      const track = this.deps.tracks[i];
      if (track) this.rows.set(i, this.buildRow(track, i));
    }
  }

  refresh(): void {
    for (const row of this.rows.values()) row.refresh();
  }

  tick(dtMs: number): void {
    this.clockMs += dtMs;
    this.trackPreviewStart();
    for (const row of this.rows.values()) row.tick(dtMs);
    // превью гаснет само (audio.musicPreviewMs считает адаптер звука) или из-за ошибки сети
    if (this.previewId !== null && this.deps.audio.previewStatus().trackId !== this.previewId) this.dropPreview();
  }

  /** Старт отсчёта — первый кадр, где адаптер звука сообщает state 'playing' для нашего превью. */
  private trackPreviewStart(): void {
    if (this.previewId === null || this.previewStartedAt !== null) return;
    const status = this.deps.audio.previewStatus();
    if (status.trackId === this.previewId && status.state === 'playing') this.previewStartedAt = this.clockMs;
  }

  private dropPreview(): void {
    this.previewId = null;
    this.previewStartedAt = null;
  }

  private previewOf(id: string): PreviewView {
    if (this.previewId !== id) return PREVIEW_IDLE;
    return previewView(this.previewStartedAt, this.clockMs, config.audio.musicPreviewMs);
  }

  /** Тап в координатах содержимого. */
  tap(x: number, y: number): void {
    for (const [index, row] of this.rows) {
      const top = index * (R.height + R.gap);
      for (const hit of row.hits) {
        const b = hit.box;
        if (x >= b.x && x <= b.x + b.width && y >= top + b.y && y <= top + b.y + b.height) {
          this.deps.session.uiTap();
          this.run(row.id, hit.target);
          return;
        }
      }
    }
  }

  stopPreview(): void {
    if (this.previewId === null) return;
    this.dropPreview();
    this.deps.audio.stopPreview();
  }

  get previewing(): string | null {
    return this.previewId;
  }

  /** Состояние превью для e2e и отладки: id, отсчёт и дуга (неактивно — нули). */
  get previewDebug(): { readonly id: string | null; readonly secondsLeft: number; readonly arc: number } {
    const v = this.previewId === null ? PREVIEW_IDLE : this.previewOf(this.previewId);
    return { id: this.previewId, secondsLeft: v.secondsLeft, arc: v.arc };
  }

  // ---------- строка ----------

  private view(id: string): ItemView {
    const { session, rewarded } = this.deps;
    const item = session.core.trackItems().find((i) => i.id === id);
    if (!item) throw new Error(`Нет трека ${id}`);
    return itemView(item, session.core.status().dust, rewarded.isAvailable());
  }

  private loading(id: string): boolean {
    const status = this.deps.audio.previewStatus();
    return status.trackId === id && status.state === 'loading';
  }

  private run(id: string, target: TrackTarget): void {
    const action: TrackAction = trackAction(this.view(id), target);
    const { session } = this.deps;
    switch (action) {
      case 'rewarded':
        void this.deps.rewarded.watchAndGrant({ kind: 'track', id });
        break;
      case 'select':
        session.run((core) => core.selectTrack(id));
        break;
      case 'buy':
        session.run((core) => core.buyTrack(id));
        break;
      case 'preview':
        if (this.previewId === id) this.stopPreview();
        else this.startPreview(id);
        break;
      case 'none':
        break;
    }
  }

  private startPreview(id: string): void {
    this.previewId = id;
    this.previewStartedAt = null;
    this.deps.audio.previewMusic(id);
  }

  private buildRow(track: MusicTrack, index: number): RowWidget {
    const { kit, scene } = this.deps;
    const lang = getLanguage();
    const x = R.marginX;
    const y = index * (R.height + R.gap);
    const box: Box = { x, y: 0, width: R.width, height: R.height };
    const bg = kit.image('trow', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, SCREEN_COLOR.cardClosed, false), x, y);
    const bgOn = kit.image('trow:on', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, SCREEN_COLOR.cardClosed, true), x, y);
    const cx = x + 20 + R.circle / 2;
    const cy = y + R.height / 2;
    kit.image('tcircle', R.circle, R.circle, (g) => g.fillStyle(0x232a5e, 1).fillCircle(R.circle / 2, R.circle / 2, R.circle / 2), cx - R.circle / 2, cy - R.circle / 2);
    const note = kit.icon('music-note', cx, cy, 40, { tint: UI_COLOR.accent });
    const arc = kit.add(scene.add.graphics());
    const nameX = trackTextX();
    // название и метка подгоняются под ширину от правых элементов в refresh (зависит от состояния строки)
    const name = kit.text('', { x: nameX, y: y + 44, fontSize: R.nameSize, color: SCREEN_COLOR.trackName, originX: 0, align: 'left' });
    const mood = kit.text('', { x: nameX, y: y + 94, fontSize: R.moodSize, color: SCREEN_COLOR.trackMood, originX: 0 });
    const bx = x + R.width - R.button.right - R.button.width;
    const by = y + (R.height - R.button.height) / 2;
    const accent = kit.image('btn:accent116', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, true), bx, by);
    const surface = kit.image('btn:surface116', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, false), bx, by);
    const label = kit.text('', { x: bx + R.button.width / 2, y: by + R.button.height / 2, fontSize: 24, color: UI_COLOR.textOnAccent });
    const gem = kit.icon('dust-gem', bx + 28, by + R.button.height / 2, 28);
    const playingLabel = t('ui.playing');
    const labelWidth = measureText(playingLabel, 24);
    const playing = kit.text(playingLabel, { x: bx, y: by + R.button.height / 2, fontSize: 24, color: UI_COLOR.accent, originX: 0 });
    const bars = Array.from({ length: R.eq.bars }, (_, k) => kit.add(scene.add.rectangle(bx + k * R.eq.step, by + R.button.height / 2 + 14, R.eq.barWidth, 10, 0x7ee8ff).setOrigin(0.5, 1)));
    const rw = rewardedButton(kit, { x: bx - 8 - R.rewardedButton.width, y: by, width: R.rewardedButton.width, height: R.rewardedButton.height }, null);
    let current = false;
    let eqMs = 0;
    let spinMs = 0;
    let marqueeMs = 0;
    let marqueeOverflow = 0;
    let marqueeWindow = 0;
    let fittedWidth = Number.NaN;
    let textWidth = 0;
    /** Что показано на метке: -1 — настроение, иначе секунды превью; undefined — перерисовать. */
    let moodKey: number | undefined;
    const showMood = (secondsLeft: number): void => {
      const key = secondsLeft > 0 ? secondsLeft : -1;
      if (key === moodKey) return;
      moodKey = key;
      const content = key > 0 ? t('ui.preview', { s: key }) : track.mood[lang];
      mood.setColor(key > 0 ? UI_COLOR.accent : SCREEN_COLOR.trackMood, kit.contentView);
      mood.setContent(ellipsize(content, textWidth, R.moodSize, measureText), kit.contentView);
    };

    const refresh = (): void => {
      const v = trackRowView(this.view(track.id), this.loading(track.id));
      current = v.highlighted;
      const geo = trackRowGeometry(v, labelWidth);
      if (geo.textWidth !== fittedWidth) {
        fittedWidth = geo.textWidth;
        name.setContent(fitLines(track.name[lang], geo.textWidth, 2, R.nameSize, measureText).join('\n'), kit.contentView);
        textWidth = geo.textWidth;
        moodKey = undefined;
        showMood(this.previewOf(track.id).secondsLeft);
      }
      const pl = geo.playing;
      if (pl) {
        bars.forEach((b, k) => b.setX(eqBarCenter(pl.eqLeft, k)));
        playing.moveTo(pl.labelLeft, by + R.button.height / 2, kit.contentView);
        marqueeOverflow = Math.max(0, pl.labelWidth - pl.labelWindow);
        marqueeWindow = pl.labelWindow;
        if (marqueeOverflow === 0) playing.setWindow(null);
      }
      bg.setVisible(!v.highlighted);
      bgOn.setVisible(v.highlighted);
      accent.setVisible(v.showSelect);
      surface.setVisible(v.showPrice);
      gem.setVisible(v.showPrice);
      label.object.setVisible(v.showLabel);
      label.setContent(v.showSelect ? t('ui.select') : t('ui.price', { n: v.price }), kit.contentView);
      label.setColor(v.showSelect ? UI_COLOR.textOnAccent : UI_COLOR.text, kit.contentView);
      label.moveTo(bx + R.button.width / 2 + (v.showPrice ? 14 : 0), by + R.button.height / 2, kit.contentView);
      surface.setAlpha(v.alpha);
      gem.setAlpha(v.alpha);
      label.object.setAlpha(v.alpha);
      playing.object.setVisible(v.showPlaying);
      for (const b of bars) b.setVisible(v.showPlaying);
      rw.setVisible(v.showRewarded);
      note.setVisible(v.showNote);
    };
    const tick = (dt: number): void => {
      if (current) {
        eqMs += dt;
        bars.forEach((b, k) => b.setSize(R.eq.barWidth, 8 + 20 * Math.abs(Math.sin((Math.PI * (eqMs + k * 230)) / EQ_PERIOD_MS))));
        if (marqueeOverflow > 0) {
          marqueeMs += dt;
          playing.setWindow({ offset: marqueeOffset(marqueeOverflow, marqueeMs), width: marqueeWindow });
        }
      }
      arc.clear();
      const loading = this.loading(track.id);
      const pv = this.previewOf(track.id);
      showMood(pv.secondsLeft);
      note.setVisible(!loading);
      if (loading) {
        spinMs += dt;
        const a = (spinMs / 600) * Math.PI * 2;
        arc.lineStyle(4, 0x7ee8ff, 1).beginPath().arc(cx, cy, 16, a, a + Math.PI * 1.3).strokePath();
      } else if (pv.active) {
        const start = -Math.PI / 2;
        arc.lineStyle(4, 0x7ee8ff, 1).beginPath().arc(cx, cy, R.circle / 2 - 2, start, start + Math.PI * 2 * pv.arc).strokePath();
      }
    };
    refresh();
    return {
      id: track.id,
      refresh,
      tick,
      hits: [
        { box: { x: bx - 8 - R.rewardedButton.width, y: by - y, width: R.rewardedButton.width, height: R.rewardedButton.height }, target: 'rewarded' },
        { box: { x: bx, y: by - y, width: R.button.width, height: R.button.height }, target: 'button' },
        { box, target: 'row' },
      ],
    };
  }
}
