// Карта галактики вместо списка секторов (docs/STYLE.md, «Атлас → Карта галактики»). Объекты лежат в слое
// содержимого вкладки (ContentKit): камера области даёт клип по y 188..936 и тап «без сдвига» (ScrollArea).
// Геометрия — layout.ts (GALAXY_MAP), решения (состояния, край тумана, выбор, кадры) — model/galaxy-map-model.ts.
// Карта ничего не знает о правилах: плашка вызывает те же команды, что строка сектора, через onAction.
import type Phaser from 'phaser';
import type { SectorRow } from '../../core/game-core';
import type { Config } from '../../data/types';
import { t } from '../../i18n';
import { GALAXY_MAP, type Box } from '../layout';
import type { ScreenLayout } from '../screen-layout';
import { hexToInt } from '../model/color';
import {
  breathAlpha,
  driftX,
  flickerAlpha,
  fogEdgeAfter,
  galaxyMapView,
  hitRegion,
  plateOffset,
  plateView,
  purchaseFrame,
  selectOnTap,
  type GalaxyMapView,
  type PurchaseFrame,
  type RegionView,
} from '../model/galaxy-map-model';
import type { SectorAction } from '../model/shop-model';
import { mapKey, mapRequests, TEX } from '../model/texture-plan';
import { PRIORITY, type TextureStore } from '../textures/texture-store';
import { GO_PULSE, UI_COLOR } from '../style';
import { pulseScale } from '../model/anim';
import type { ContentKit } from './content-kit';
import type { CrispText } from './crisp-text';
import { addIcon, setEmblem } from './icons';
import { drawButton, drawRow, drawSecondaryButton } from './screen-art';

const M = GALAXY_MAP;
const PLATE_FILL = '#1B1F4A';
const DEPTH_STAR = 0xcfe0ff;
const PRICE_COLOR = UI_COLOR.dust;

/** Действие кнопки плашки: те же вызовы, что у строки сектора. */
export type PlateAction = { readonly action: 'buy' | 'go' | 'fly'; readonly sector: number };

export interface GalaxyMapDeps {
  readonly scene: Phaser.Scene;
  readonly kit: ContentKit;
  readonly store: TextureStore;
  readonly config: Config;
  readonly rows: () => readonly SectorRow[];
  readonly released: number;
  readonly onAction: (a: PlateAction) => void;
  /** Звук тапа по области (как у кнопки). */
  readonly onTapSound: () => void;
  /** Раскладка вкладки: левый край карты, плашка, область (screen-layout.ts, Ф27). */
  readonly sectors: ScreenLayout['sectors'];
  /** Позиция прокрутки области (ландшафт: карта выше области); плашка и её тап следуют за ней. */
  readonly scrollOffset: () => number;
  /** Плавно подъехать к позиции прокрутки (регион над плашкой, центр на секторе). */
  readonly glideTo: (offset: number) => void;
  /** Плашка открылась или закрылась (тост экрана уходит выше неё). */
  readonly onPlateOpen: (open: boolean) => void;
}

interface RegionObjects {
  readonly scene: Phaser.GameObjects.Image;
  readonly name: CrispText;
  readonly progress: CrispText;
  readonly price: CrispText;
  readonly gem: Phaser.GameObjects.Image;
}

interface FogDecor {
  readonly img: Phaser.GameObjects.Image;
  /** Высота над краем тумана, px (растёт вверх). */
  readonly above: number;
  readonly x: number;
  readonly phase: number;
}

/** Детерминированный генератор для раскладки декора (карта выглядит одинаково при каждом открытии). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Край тумана шире холста на дрейф с каждой стороны: качание не открывает щель у границы. */
const FOG_EDGE_BLEED = 8;
const FOG_EDGE_W = 540 + 2 * FOG_EDGE_BLEED;
const y2c = (y: number): number => y - M.top;
/** Регион ближе этого к краю области или к плашке считается «под ней» (ландшафт). */
const REVEAL_MARGIN_PX = 56;

export class GalaxyMap {
  private readonly keys = mapRequests().map((r) => r.key);
  private readonly river: Phaser.GameObjects.Image;
  private readonly fogEdge: Phaser.GameObjects.Image;
  /** Зеркальные копии края тумана слева и справа от карты (ландшафт: область шире карты; в портрете их клипает область). */
  private readonly fogEdgeSides: Phaser.GameObjects.Image[];
  private readonly highlight: Phaser.GameObjects.Graphics;
  private readonly fogFill: Phaser.GameObjects.Graphics;
  private readonly depthG: Phaser.GameObjects.Graphics;
  private readonly glowG: Phaser.GameObjects.Graphics;
  private readonly ringG: Phaser.GameObjects.Graphics;
  private readonly objects = new Map<number, RegionObjects>();
  private readonly decor: FogDecor[] = [];
  private readonly plate: Plate;
  private view: GalaxyMapView;
  private timeMs = 0;
  private selected: number | null = null;
  private purchase: { sector: number; from: number; to: number; ms: number } | null = null;
  private requested = false;
  private texturesApplied = false;
  /** Левый край карты 540 px в координатах зоны (портрет 0). */
  private ox: number;
  private geo: ScreenLayout['sectors'];

  constructor(private readonly deps: GalaxyMapDeps) {
    const { kit } = deps;
    this.geo = deps.sectors;
    this.ox = deps.sectors.mapLeft;
    this.view = galaxyMapView(deps.rows(), deps.released);
    this.river = kit.sprite('__DEFAULT').setOrigin(0, 0).setPosition(this.ox, 0).setDisplaySize(540, M.height).setVisible(false);
    this.highlight = kit.add(deps.scene.add.graphics());
    for (const geo of M.regions) this.objects.set(geo.id, this.buildRegionScene(geo.id));
    this.fogFill = kit.add(deps.scene.add.graphics());
    this.fogEdge = kit.sprite('__DEFAULT').setOrigin(0, 0).setDisplaySize(FOG_EDGE_W, M.fog.edgeTextureHeight).setVisible(false);
    this.fogEdgeSides = [0, 1].map(() => kit.sprite('__DEFAULT').setOrigin(0, 0).setDisplaySize(FOG_EDGE_W, M.fog.edgeTextureHeight).setFlipX(true).setVisible(false));
    this.depthG = kit.add(deps.scene.add.graphics());
    this.buildDecor();
    this.glowG = kit.add(deps.scene.add.graphics());
    for (const geo of M.regions) this.buildLabels(geo.id);
    this.ringG = kit.add(deps.scene.add.graphics());
    this.plate = new Plate(deps, (a) => this.onPlateAction(a));
    this.applyView(false);
  }

  /** Данные для e2e и dev: что выбрано, край тумана, готовы ли текстуры. */
  get debug(): { readonly selected: number | null; readonly edge: number | null; readonly texturesReady: boolean; readonly plate: { readonly visible: boolean; readonly action: SectorAction | null; readonly sector: number | null; readonly goWidth: number }; readonly purchasing: boolean } {
    return { selected: this.selected, edge: this.currentEdge(), texturesReady: this.texturesApplied, plate: this.plate.debug, purchasing: this.purchase !== null };
  }

  get selection(): number | null {
    return this.selected;
  }

  /** Вкладка «Сектора» открыта в первый раз (или снова): поставить текстуры карты в очередь. */
  open(): void {
    if (!this.requested) {
      this.requested = true;
      this.deps.store.requestAll(mapRequests(), PRIORITY.visible);
    }
  }

  /**
   * Атлас спрятан: текстуры карты выгружаются, спрайты возвращаются на заглушку (сцена живёт дальше и откроется заново).
   * Покупка в анимации и выбранная область сбрасываются; следующий open() запросит текстуры снова.
   */
  release(): void {
    this.deps.store.release(this.keys);
    this.requested = false;
    this.purchase = null;
    this.select(null);
    if (!this.texturesApplied) return;
    this.texturesApplied = false;
    this.river.setTexture('__DEFAULT').setVisible(false);
    this.fogEdge.setTexture('__DEFAULT').setVisible(false);
    for (const side of this.fogEdgeSides) side.setTexture('__DEFAULT').setVisible(false);
    for (const o of this.objects.values()) o.scene.setTexture('__DEFAULT').setDisplaySize(M.sceneSize, M.sceneSize).setVisible(false);
  }

  /** Данные ядра изменились, пока карта была спрятана: состояния и подписи без анимации покупки. */
  resync(): void {
    this.view = galaxyMapView(this.deps.rows(), this.deps.released);
    this.applyView(false);
  }

  /** Смена вкладки: плашка закрывается. */
  leave(): void {
    this.select(null);
  }

  /** Тап (координаты содержимого вкладки). Возвращает true, если тап обработан картой. */
  tap(x: number, y: number): boolean {
    if (this.plate.contains(x, y)) {
      this.plate.tap(x, y);
      return true;
    }
    const hit = hitRegion(x - this.ox, y + M.top);
    this.deps.onTapSound();
    this.select(selectOnTap(this.selected, hit, this.view.regions));
    return true;
  }

  /** События ядра: покупка → туман отступает; любые изменения строк → состояния и подписи. */
  onCoreChanged(boughtSector: number | null): void {
    const before = this.view;
    const next = galaxyMapView(this.deps.rows(), this.deps.released);
    if (boughtSector !== null) {
      const from = before.edge ?? fogEdgeAfter(boughtSector, this.deps.released);
      const to = fogEdgeAfter(boughtSector, this.deps.released);
      this.purchase = { sector: boughtSector, from, to, ms: 0 };
    }
    this.view = next;
    this.applyView(true);
  }

  update(dtMs: number): void {
    this.timeMs += dtMs;
    this.applyTextures();
    let frame: PurchaseFrame | null = null;
    if (this.purchase) {
      this.purchase.ms += dtMs;
      frame = purchaseFrame(this.purchase.from, this.purchase.to, this.purchase.ms);
      if (frame.done) {
        this.purchase = null;
        this.applyView(false);
        frame = null;
      }
    }
    this.drawFog(frame);
    this.drawHighlight();
    this.drawGlows(frame);
    this.drawRing();
    this.applySceneAlpha(frame);
    this.plate.update(dtMs, this.deps.scrollOffset());
  }

  // ---------- построение ----------

  private buildRegionScene(id: number): RegionObjects {
    const geo = M.regions.find((r) => r.id === id);
    const img = this.deps.kit.sprite('__DEFAULT').setPosition(this.ox + (geo?.x ?? 0), y2c(geo?.y ?? 0)).setDisplaySize(M.sceneSize, M.sceneSize).setVisible(false);
    // подписи создаются позже, поверх тумана; здесь только спрайт сцены
    return { scene: img } as RegionObjects;
  }

  private buildLabels(id: number): void {
    const geo = M.regions.find((r) => r.id === id);
    const { kit } = this.deps;
    if (!geo) return;
    const side = geo.labelSide;
    const x = this.ox + (side === 'right' ? geo.x + M.label.dx : geo.x - M.label.dx);
    const originX = side === 'right' ? 0 : 1;
    const cy = y2c(geo.y);
    const name = kit.text('', { x, y: cy, fontSize: M.label.nameSize, color: '#F4F6FF', originX });
    const progress = kit.text('', { x, y: cy + M.label.progressDy, fontSize: M.label.progressSize, color: UI_COLOR.accent, originX });
    const price = kit.text('', { x, y: cy, fontSize: M.label.nameSize, color: PRICE_COLOR, originX });
    const gem = kit.add(addIcon(this.deps.scene, 'dust-gem', x, cy, M.label.gemPx));
    const prev = this.objects.get(id);
    if (prev) this.objects.set(id, { scene: prev.scene, name, progress, price, gem });
  }

  private buildDecor(): void {
    const { kit } = this.deps;
    const rnd = lcg(1013);
    const f = M.fog;
    for (let i = 0; i < f.stars; i++) {
      const img = kit.sprite(TEX.starDot).setTint(DEPTH_STAR).setAlpha(0.2 + rnd() * 0.25).setDisplaySize(7 + rnd() * 4, 7 + rnd() * 4);
      this.decor.push({ img, above: 70 + rnd() * 540, x: 20 + rnd() * 500, phase: rnd() * 6.28 });
    }
    for (let i = 0; i < f.sparks; i++) {
      const img = kit.sprite(TEX.starSpark).setTint(DEPTH_STAR).setAlpha(0.45).setDisplaySize(f.sparkPx, f.sparkPx);
      this.decor.push({ img, above: 120 + rnd() * 420, x: 40 + rnd() * 460, phase: rnd() * 6.28 });
    }
    this.depthShapes = Array.from({ length: f.depthCount }, () => ({ x: 40 + rnd() * 460, above: 80 + rnd() * 480, rx: 90 + rnd() * 70, ry: 30 + rnd() * 20, phase: rnd() * 6.28 }));
  }

  private depthShapes: { x: number; above: number; rx: number; ry: number; phase: number }[] = [];

  // ---------- состояние ----------

  private currentEdge(): number | null {
    if (this.purchase) return purchaseFrame(this.purchase.from, this.purchase.to, this.purchase.ms).edge;
    return this.view.edge;
  }

  /** Подписи и видимость сцен по текущему состоянию; при покупке подпись купленной ждёт конца анимации. */
  private applyView(keepBoughtLabel: boolean): void {
    const view = this.deps.kit.contentView;
    for (const r of this.view.regions) {
      const o = this.objects.get(r.id);
      if (!o) continue;
      const hold = keepBoughtLabel && this.purchase?.sector === r.id;
      const showOpen = r.label?.kind === 'open' && !hold;
      const showPrice = r.label?.kind === 'price' || hold;
      o.name.object.setVisible(showOpen);
      o.progress.object.setVisible(showOpen);
      o.price.object.setVisible(showPrice);
      o.gem.setVisible(showPrice);
      if (showOpen && r.label?.kind === 'open') {
        o.name.setContent(t(`sector.${r.label.sector}`), view);
        o.name.object.setAlpha(r.label.current ? M.label.activeAlpha : M.label.restAlpha);
        o.progress.setContent(t('ui.sector.progress', { n: r.label.progress.n, k: r.label.progress.k }), view);
        o.progress.setColor(r.label.progress.complete ? UI_COLOR.success : UI_COLOR.accent, view);
        o.progress.object.setAlpha(M.label.restAlpha);
      }
      if (showPrice) {
        const price = r.label?.kind === 'price' ? r.label.price : (this.deps.config.sectors.find((s) => s.id === r.id)?.price ?? 0);
        const affordable = r.label?.kind === 'price' ? r.label.affordable : true;
        o.price.setContent(t('ui.price', { n: price }), view);
        this.placePrice(r, o);
        const a = affordable ? 1 : 0.5;
        o.price.object.setAlpha(a);
        o.gem.setAlpha(a);
      }
      if (!this.purchase || this.purchase.sector !== r.id) o.scene.setAlpha(1);
    }
    this.plate.setRows(this.deps.rows());
  }

  /** Цена: иконка dust-gem 22 + число; справа от области — иконка слева, слева — текст у точки, иконка левее него. */
  private placePrice(r: RegionView, o: RegionObjects): void {
    const L = M.label;
    const cy = y2c(r.y);
    const view = this.deps.kit.contentView;
    if (r.labelSide === 'right') {
      const gx = this.ox + r.x + L.dx + L.gemPx / 2;
      o.gem.setPosition(gx, cy);
      o.price.moveTo(gx + L.gemPx / 2 + L.gemGap, cy, view);
    } else {
      const tx = this.ox + r.x - L.dx;
      o.price.moveTo(tx, cy, view);
      o.gem.setPosition(tx - o.price.width - L.gemGap - L.gemPx / 2, cy);
    }
  }

  private applyTextures(): void {
    if (this.texturesApplied || !this.requested) return;
    const { store } = this.deps;
    if (!this.keys.every((k) => store.ready(k))) return;
    this.texturesApplied = true;
    this.river.setTexture(mapKey('river')).setDisplaySize(540, M.height).setVisible(true);
    this.fogEdge.setTexture(mapKey('fog-edge')).setDisplaySize(FOG_EDGE_W, M.fog.edgeTextureHeight);
    for (const side of this.fogEdgeSides) side.setTexture(mapKey('fog-edge')).setDisplaySize(FOG_EDGE_W, M.fog.edgeTextureHeight);
    for (const geo of M.regions) {
      const o = this.objects.get(geo.id);
      o?.scene.setTexture(mapKey(`region-${geo.id}`)).setDisplaySize(M.sceneSize, M.sceneSize);
    }
  }

  private applySceneAlpha(frame: PurchaseFrame | null): void {
    for (const r of this.view.regions) {
      const o = this.objects.get(r.id);
      if (!o) continue;
      const bought = this.purchase?.sector === r.id;
      const visible = this.texturesApplied && (r.sceneVisible || bought);
      o.scene.setVisible(visible);
      if (bought && frame) o.scene.setAlpha(frame.sceneAlpha);
    }
  }

  // ---------- рисование ----------

  private drawFog(frame: PurchaseFrame | null): void {
    const edge = frame ? frame.edge : this.view.edge;
    const g = this.fogFill.clear();
    const gd = this.depthG.clear();
    const hasFog = edge !== null && edge > M.top - M.edgeGone / 2;
    this.fogEdge.setVisible(hasFog && this.texturesApplied);
    for (const side of this.fogEdgeSides) side.setVisible(hasFog && this.texturesApplied && this.geo.area.width > 540);
    for (const d of this.decor) d.img.setVisible(hasFog);
    if (!hasFog || edge === null) return;
    const fillBottom = y2c(edge - M.fog.fillAbove);
    if (fillBottom > 0) g.fillStyle(hexToInt(M.fog.color), 1).fillRect(this.ox - 400, 0, 540 + 800, fillBottom);
    const driftEdge = driftX(this.timeMs, M.fog.driftEdge.px, M.fog.driftEdge.periodMs);
    const edgeY = y2c(edge + M.fog.edgeTextureBelow - M.fog.edgeTextureHeight);
    this.fogEdge.setPosition(this.ox + driftEdge - FOG_EDGE_BLEED, edgeY);
    // копии лежат вплотную к карте с зеркалом: шов совпадает; качание карты держит их стык
    this.fogEdgeSides[0]?.setPosition(this.ox + driftEdge - FOG_EDGE_BLEED - FOG_EDGE_W + 2 * FOG_EDGE_BLEED, edgeY);
    this.fogEdgeSides[1]?.setPosition(this.ox + driftEdge - FOG_EDGE_BLEED + FOG_EDGE_W - 2 * FOG_EDGE_BLEED, edgeY);
    gd.fillStyle(hexToInt(M.fog.depthColor), M.fog.depthAlpha);
    for (const s of this.depthShapes) {
      const cy = y2c(edge - s.above);
      if (cy < -s.ry || cy > y2c(edge)) continue;
      gd.fillEllipse(this.ox + s.x + driftX(this.timeMs, M.fog.driftDepth.px, M.fog.driftDepth.periodMs, s.phase), cy, s.rx * 2, s.ry * 2);
    }
    for (const d of this.decor) {
      const cy = y2c(edge - d.above);
      d.img.setPosition(this.ox + d.x + driftX(this.timeMs, M.fog.driftDepth.px, M.fog.driftDepth.periodMs, d.phase), cy);
      d.img.setVisible(cy > 0 && cy < y2c(edge - 20));
    }
  }

  private drawHighlight(): void {
    const g = this.highlight.clear();
    const cur = this.view.regions.find((r) => r.highlighted);
    if (!cur) return;
    const breath = breathAlpha(this.timeMs);
    const c = M.current;
    c.radii.forEach((radius, i) => g.fillStyle(hexToInt(cur.main), (c.alphas[i] ?? 0) * breath).fillCircle(this.ox + cur.x, y2c(cur.y), radius));
  }

  private drawGlows(frame: PurchaseFrame | null): void {
    const g = this.glowG.clear();
    const glow = M.glow;
    for (const r of this.view.regions) {
      const bought = this.purchase?.sector === r.id;
      let boost = r.glow;
      let fade = 1;
      if (bought) {
        boost = M.glow.nextBoost;
        fade = frame ? frame.glowAlpha : 0;
      }
      if (boost === null || fade <= 0) continue;
      const k = boost * flickerAlpha(this.timeMs, r.id) * fade;
      const cy = y2c(r.y);
      const rx = this.ox + r.x;
      glow.radii.forEach((radius, i) => g.fillStyle(hexToInt(r.main), (glow.alphas[i] ?? 0) * k).fillCircle(rx, cy, radius));
      g.fillStyle(hexToInt(r.main), glow.coreAlpha * k).fillCircle(rx, cy, glow.coreRadius);
      g.fillStyle(hexToInt(r.second), glow.spotAlpha * k).fillCircle(rx + glow.spotDx, cy + glow.spotDy, glow.spotRadius);
    }
  }

  private drawRing(): void {
    const g = this.ringG.clear();
    const region = this.view.regions.find((r) => r.id === this.selected);
    if (!region) return;
    const ring = M.ring;
    g.lineStyle(ring.strokePx, 0xffffff, ring.alpha);
    const step = (ring.dash + ring.gap) / ring.radius;
    const dashAngle = ring.dash / ring.radius;
    for (let a = 0; a < Math.PI * 2 - 1e-6; a += step) {
      g.beginPath().arc(this.ox + region.x, y2c(region.y), ring.radius, a, a + dashAngle).strokePath();
    }
  }

  // ---------- выбор ----------

  private select(id: number | null): void {
    if (id === this.selected) return;
    const wasOpen = this.selected !== null;
    this.selected = id;
    if (id === null) this.plate.hide();
    else this.plate.show(id, wasOpen);
    this.deps.onPlateOpen(id !== null);
    if (id !== null) this.revealSelected(id);
  }

  /** Карта выше области (ландшафт): регион, оказавшийся под плашкой или за краем, подъезжает на середину части над плашкой. */
  private revealSelected(id: number): void {
    const { area, plateTopInArea } = this.geo;
    if (area.height >= this.geo.mapHeight) return;
    const region = this.view.regions.find((r) => r.id === id);
    if (!region) return;
    const inArea = y2c(region.y) - this.deps.scrollOffset();
    const hiddenByPlate = inArea > plateTopInArea - REVEAL_MARGIN_PX;
    if (!hiddenByPlate && inArea >= REVEAL_MARGIN_PX) return;
    this.deps.glideTo(y2c(region.y) - plateTopInArea / 2);
  }

  /** Центр, на который встаёт область при открытии вкладки: текущий сектор (при всех открытых и туман ушёл — он же). */
  focusOffset(): number {
    const current = this.view.regions.find((r) => r.highlighted) ?? this.view.regions[0];
    const y = current ? y2c(current.y) : 0;
    return y - this.geo.area.height / 2;
  }

  /** После покупки область подъезжает к границе тумана (центр края); без края — к текущему сектору. */
  edgeFocusOffset(): number {
    const edge = this.view.edge;
    return edge === null ? this.focusOffset() : y2c(edge) - this.geo.area.height / 2;
  }

  /** Смена раскладки (поворот, ресайз): карта, подписи и плашка переезжают на месте. */
  relayout(sectors: ScreenLayout['sectors']): void {
    this.geo = sectors;
    this.ox = sectors.mapLeft;
    this.river.setPosition(this.ox, 0);
    for (const geo of M.regions) {
      const o = this.objects.get(geo.id);
      if (!o) continue;
      o.scene.setPosition(this.ox + geo.x, y2c(geo.y));
      const side = geo.labelSide;
      const x = this.ox + (side === 'right' ? geo.x + M.label.dx : geo.x - M.label.dx);
      const cy = y2c(geo.y);
      const view = this.deps.kit.contentView;
      o.name.moveTo(x, cy, view);
      o.progress.moveTo(x, cy + M.label.progressDy, view);
      o.price.moveTo(x, cy, view);
      o.gem.setPosition(x, cy);
    }
    this.plate.place(sectors);
    this.applyView(false);
  }

  private onPlateAction(a: PlateAction): void {
    this.deps.onAction(a);
  }
}

// ---------- плашка ----------

class Plate {
  private readonly root: Phaser.GameObjects.Container;
  private readonly name: CrispText;
  private readonly species: CrispText;
  private readonly progress: CrispText;
  private readonly emblem: Phaser.GameObjects.Image;
  private readonly bg: Phaser.GameObjects.Image;
  private readonly bgHere: Phaser.GameObjects.Image;
  private readonly buyBtn: Phaser.GameObjects.Image;
  private readonly gem: Phaser.GameObjects.Image;
  private readonly price: CrispText;
  private readonly lock: Phaser.GameObjects.Image;
  private readonly hereLabel: CrispText;
  private readonly flyBg: Phaser.GameObjects.Image;
  private readonly flyLabel: CrispText;
  private readonly goBg: Phaser.GameObjects.Image;
  private readonly goLabel: CrispText;
  private rows: readonly SectorRow[] = [];
  private clockMs = 0;
  private sector: number | null = null;
  private state: 'hidden' | 'showing' | 'shown' | 'hiding' = 'hidden';
  private ms = 0;
  private fadeMs: number = M.plate.crossfadeMs;
  private action: SectorAction | null = null;
  /** Плашка в координатах зоны по x и в координатах содержимого по y при прокрутке 0 (верх = topInArea). */
  private box: Box;
  private topInArea: number;
  /** Кнопка плашки: x в координатах зоны, y — при прокрутке 0. */
  private button: Box;
  /** Прокрутка области в последнем кадре: верх плашки в содержимом = offset + topInArea. */
  private scroll = 0;

  constructor(
    private readonly deps: GalaxyMapDeps,
    private readonly onAction: (a: PlateAction) => void,
  ) {
    const { kit } = deps;
    const P = M.plate;
    const g = deps.sectors;
    this.box = g.plate;
    this.topInArea = g.plateTopInArea;
    this.button = { x: 0, y: 0, width: P.button.width, height: P.button.height };
    this.bg = kit.image('plate', g.plate.width, P.height, (gg) => drawRow(gg, g.plate.width, P.height, P.radius, PLATE_FILL, false));
    this.bgHere = kit.image('plate:here', g.plate.width, P.height, (gg) => drawRow(gg, g.plate.width, P.height, P.radius, PLATE_FILL, true));
    this.emblem = kit.emblem(deps.config.sectors[0]?.emblem ?? '', 0, 0, P.emblem.size);
    this.name = kit.text('', { x: 0, y: 0, fontSize: P.name.size, color: UI_COLOR.text, originX: 0 });
    this.species = kit.text('', { x: 0, y: 0, fontSize: 20, color: UI_COLOR.textMuted, originX: 0 });
    this.progress = kit.text('', { x: 0, y: 0, fontSize: 20, color: UI_COLOR.accent, originX: 0 });
    this.buyBtn = kit.image('plate:btn:accent', P.button.width, P.button.height, (gg) => drawButton(gg, P.button.width, P.button.height, true));
    this.gem = kit.icon('dust-gem', 0, 0, P.gemPx);
    this.price = kit.text('', { x: 0, y: 0, fontSize: 24, color: UI_COLOR.textOnAccent });
    this.lock = kit.icon('lock', 0, 0, 40, { tint: UI_COLOR.textMuted });
    this.hereLabel = kit.text(t('ui.sector.here'), { x: 0, y: 0, fontSize: 24, color: UI_COLOR.accent });
    this.flyBg = kit.image('plate:btn:secondary', P.button.width, P.button.height, (gg) => drawSecondaryButton(gg, P.button.width, P.button.height));
    this.flyLabel = kit.text(t('ui.sector.fly'), { x: 0, y: 0, fontSize: 24, color: UI_COLOR.text });
    this.goBg = kit.image('plate:btn:go', P.button.width, P.button.height, (gg) => drawButton(gg, P.button.width, P.button.height, true));
    this.goLabel = kit.text(t('ui.jump.go'), { x: 0, y: 0, fontSize: 24, color: UI_COLOR.textOnAccent });
    const all = [this.bg, this.bgHere, this.emblem, this.name.object, this.species.object, this.progress.object, this.buyBtn, this.gem, this.price.object, this.lock, this.hereLabel.object, this.flyBg, this.flyLabel.object, this.goBg, this.goLabel.object];
    // плашка сдвигается целиком (выезд, прокрутка области): объекты переезжают в контейнер, слой содержимого остаётся прежним
    this.root = deps.scene.add.container(0, 0);
    kit.layer.add(this.root);
    for (const o of all) this.root.add(o);
    this.root.setVisible(false);
    this.place(g);
  }

  /** Плашка встаёт на место раскладки: ширина, положение, кнопка у правого края (в портрете числа прежние). */
  place(g: ScreenLayout['sectors']): void {
    const { kit } = this.deps;
    const P = M.plate;
    this.box = g.plate;
    this.topInArea = g.plateTopInArea;
    const x = g.plate.x;
    const w = g.plate.width;
    const top = g.plateTopInArea;
    const view = kit.contentView;
    kit.textures.resize('plate', w, P.height, (gg) => drawRow(gg, w, P.height, P.radius, PLATE_FILL, false));
    kit.textures.resize('plate:here', w, P.height, (gg) => drawRow(gg, w, P.height, P.radius, PLATE_FILL, true));
    const pad = 4;
    this.bg.setPosition(x - pad, top - pad).setDisplaySize(w + pad * 2, P.height + pad * 2);
    this.bgHere.setPosition(x - pad, top - pad).setDisplaySize(w + pad * 2, P.height + pad * 2);
    this.emblem.setPosition(x + P.emblem.x + P.emblem.size / 2, top + P.emblem.y + P.emblem.size / 2);
    this.name.moveTo(x + P.name.x, top + P.name.y, view);
    this.species.moveTo(x + P.species.x, top + P.species.y, view);
    this.progress.moveTo(x + P.progress.x, top + P.progress.y, view);
    // кнопка держится правого края плашки: в портрете x + 328, у узкой плашки ландшафта — тот же отступ справа (18)
    const bx = x + w - (M.plate.width - P.button.x);
    const by = top + P.button.y;
    const bcx = bx + P.button.width / 2;
    const bcy = by + P.button.height / 2;
    this.button = { x: bx, y: by, width: P.button.width, height: P.button.height };
    this.buyBtn.setPosition(bx - pad, by - pad);
    this.flyBg.setPosition(bx - pad, by - pad);
    this.gem.setPosition(bx + 20 + P.gemPx / 2, bcy);
    this.price.moveTo(bx + 28 + P.gemPx + 6 + 36, bcy, view);
    this.lock.setPosition(bcx, bcy);
    this.hereLabel.moveTo(bcx, bcy, view);
    this.flyLabel.moveTo(bcx, bcy, view);
    this.goLabel.moveTo(bcx, bcy, view);
    this.pulseGo();
    this.syncY();
  }

  get debug(): { readonly visible: boolean; readonly action: SectorAction | null; readonly sector: number | null; readonly goWidth: number } {
    return { visible: this.state !== 'hidden' && this.state !== 'hiding', action: this.action, sector: this.sector, goWidth: this.goBg.displayWidth };
  }

  setRows(rows: readonly SectorRow[]): void {
    this.rows = rows;
    if (this.sector !== null) this.paint(this.sector);
  }

  show(sector: number, switching: boolean): void {
    this.sector = sector;
    this.paint(sector);
    if (switching && this.state !== 'hidden') {
      this.fadeMs = 0; // кроссфейд 120 мс: содержимое меняется сразу, α набирается
      if (this.state === 'hiding') this.begin('showing');
      return;
    }
    this.begin('showing');
  }

  hide(): void {
    if (this.state === 'hidden' || this.state === 'hiding') return;
    this.begin('hiding');
  }

  /** Тап в координатах содержимого лежит на плашке (она стоит на месте области: её верх = прокрутка + topInArea). */
  contains(x: number, y: number): boolean {
    if (this.state === 'hidden' || this.state === 'hiding') return false;
    const b = this.box;
    const top = this.scroll + this.topInArea;
    return x >= b.x && x <= b.x + b.width && y >= top && y <= top + M.plate.height;
  }

  tap(x: number, y: number): void {
    const b = this.button;
    const by = b.y + this.scroll;
    if (x < b.x || x > b.x + b.width || y < by || y > by + b.height) return;
    if (this.sector === null) return;
    if (this.action === 'buy' || this.action === 'go' || this.action === 'fly') this.onAction({ action: this.action, sector: this.sector });
  }

  /** Выезд снизу или уход вниз: смещение от места в области. */
  private slide(): number {
    const h = M.plate.height;
    if (this.state === 'showing') return plateOffset('showing', Math.min(this.ms, M.plate.slideMs), h);
    if (this.state === 'hiding') return plateOffset('hiding', Math.min(this.ms, M.plate.hideMs), h);
    return 0;
  }

  /** Контейнер плашки следует за прокруткой области и выездом. */
  private syncY(): void {
    this.root.setY(this.scroll + this.slide());
  }

  update(dtMs: number, scroll: number): void {
    this.scroll = scroll;
    if (this.state === 'hidden') return;
    this.clockMs += dtMs;
    this.pulseGo();
    this.ms += dtMs;
    if (this.state === 'showing' && this.ms >= M.plate.slideMs) this.state = 'shown';
    else if (this.state === 'hiding' && this.ms >= M.plate.hideMs) {
      this.state = 'hidden';
      this.root.setVisible(false);
    }
    this.syncY();
    if (this.fadeMs < M.plate.crossfadeMs) {
      this.fadeMs += dtMs;
      this.root.setAlpha(Math.min(1, 0.35 + 0.65 * (this.fadeMs / M.plate.crossfadeMs)));
    } else {
      this.root.setAlpha(1);
    }
  }

  /** «Поехали!» пульсирует 1→1,06 (как в строке сектора, вариант B): пульсирует подложка, подпись на месте. */
  private pulseGo(): void {
    const P = M.plate.button;
    const k = this.action === 'go' ? pulseScale(this.clockMs, Number.POSITIVE_INFINITY, GO_PULSE.periodMs, GO_PULSE.amplitude) : 1;
    const w = (P.width + 8) * k;
    const h = (P.height + 8) * k;
    this.goBg.setDisplaySize(w, h).setPosition(this.button.x + P.width / 2 - w / 2, this.button.y + P.height / 2 - h / 2);
  }

  private begin(state: 'showing' | 'hiding'): void {
    this.state = state;
    this.ms = 0;
    this.root.setVisible(true);
    this.syncY();
  }

  private paint(sector: number): void {
    const row = this.rows.find((r) => r.id === sector);
    if (!row) return;
    const v = plateView(row);
    this.action = v.action;
    const view = this.deps.kit.contentView;
    const cfg = this.deps.config.sectors.find((s) => s.id === sector);
    this.name.setContent(t(`sector.${sector}`), view);
    this.species.setContent(t('ui.sector.species', { n: v.progress.k }), view);
    this.progress.setContent(t('ui.sector.progress', { n: v.progress.n, k: v.progress.k }), view);
    this.progress.setColor(v.progress.complete ? UI_COLOR.success : UI_COLOR.accent, view);
    if (cfg) setEmblem(this.emblem, cfg.emblem);
    const buy = v.action === 'buy';
    this.bg.setVisible(v.action !== 'here');
    this.bgHere.setVisible(v.action === 'here');
    this.buyBtn.setVisible(buy).setAlpha(v.dimmed ? 0.5 : 1);
    this.gem.setVisible(buy).setAlpha(v.dimmed ? 0.5 : 1);
    this.price.object.setVisible(buy).setAlpha(v.dimmed ? 0.5 : 1);
    this.price.setContent(t('ui.price', { n: v.price }), view);
    this.lock.setVisible(v.action === 'locked');
    this.hereLabel.object.setVisible(v.action === 'here');
    this.flyBg.setVisible(v.action === 'fly');
    this.flyLabel.object.setVisible(v.action === 'fly');
    this.goBg.setVisible(v.action === 'go');
    this.goLabel.object.setVisible(v.action === 'go');
  }
}
