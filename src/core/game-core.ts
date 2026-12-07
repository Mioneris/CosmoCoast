// Фасад ядра (docs/architecture.md, «Ядро: GameCore»): одно состояние, меняется только командами;
// каждая команда возвращает GameEvent[] и не делает побочных эффектов (ни Phaser, ни рекламы, ни записи).
// Время — только tick(dtMs) из сцены игры: пока она стоит, стоят полёт, спавн, ×2 и окно «Редкой находки».
import type { Config, Point, Species } from '../data/types';
import { shouldCallInterstitial } from './ads/interstitial-gate';
import { createCatalog, type Catalog } from './catalog/catalog';
import { addCharge, bodyCharge, bodyDust } from './economy/dust';
import { DoubleDust } from './economy/double-dust';
import type { GameEvent, JumpVia, RewardKind } from './events';
import { bodyFrame, type BodyFrame, type FlyingBody } from './flight/body-frame';
import { pickHit } from './flight/hit-test';
import { vanishAt } from './flight/vanishing';
import { applyField, portraitField, type FlightField } from './flight/field';
import { pinnedPoint, remapPath, type FieldFrame } from './flight/remap';
import { zoneArea, type VisibleArea } from './flight/visible';
import type { GameData } from './game-data';
import { atlasGoal, isComplete, sectorGoal, type Counter } from './goals/goals';
import { checkBuyTrack, checkRewardTrack, checkSelectTrack, trackOffers, type TrackOffer } from './music/music';
import { shouldShowAtlasHint, shouldShowJumpHint, shouldShowTapHint } from './onboarding/hints';
import type { Rng } from './ports';
import { addJumpProgress, jumpBarState, type JumpBarState } from './progression/jump-bar';
import { rareFindCandidates } from './progression/rare-find';
import { checkBuySector, maxSector, nextSectorToBuy } from './progression/sectors';
import { cardsCount, type Progress, type SaveFlags } from './save/progress';
import { parseSaveJson, serializeSave, toSave } from './save/save';
import type { SaveV1 } from './save/schema';
import type { BodySpec } from './spawn/body-spec';
import { gapSecFor, isDispenserClosed } from './spawn/dispenser';
import { Spawner, type SpawnContext } from './spawn/spawner';
import { checkApplyTheme, checkBuyTheme, checkRewardTheme } from './themes/themes';

export type Reward =
  | { readonly kind: 'discovery' }
  | { readonly kind: 'doubleDust' }
  | { readonly kind: 'rareFind' }
  | { readonly kind: 'theme'; readonly id: string }
  | { readonly kind: 'track'; readonly id: string };

export interface GameCoreOptions {
  readonly data: GameData;
  readonly rng: Rng;
  /** Строка сейва из хранилища; null или отсутствие — новый игрок. */
  readonly save?: string | null;
}

export interface CoreStatus {
  readonly dust: number;
  readonly charge: number;
  readonly chargeFull: boolean;
  readonly sound: boolean;
  readonly sector: number;
  readonly maxSector: number;
  readonly jumpProgress: number;
  readonly jumpBarFull: boolean;
  /** Режим полоски: «лопания» (jumpProgress / цель) или «пыль» (на рубеже: пыль / цена следующего сектора). */
  readonly jumpBarMode: 'pops' | 'dust' | 'soon';
  /** Доля заливки 0..1 в текущем режиме. */
  readonly jumpBarFill: number;
  readonly jumpTarget: number;
  readonly jumpOverlayOpen: boolean;
  readonly hyperjumping: boolean;
  /** Текущая точка схода V (блуждает в игровом времени, в гиперпрыжке замирает). */
  readonly vanish: Point;
  /** «Новый вид»: в пуле максимального сектора есть неоткрытые виды (иначе кнопка скрыта). */
  readonly discoveryAvailable: boolean;
  /** Награда «Новый вид» выдана, тело ещё не лопнуто (флаг сейва). */
  readonly discoveryPending: boolean;
  /** Тело награды «Новый вид» сейчас летит (спокойные фразы в это время не показываются, spec). */
  readonly discoveryFlying: boolean;
  readonly doubleDust: { readonly active: boolean; readonly remainingMs: number };
  readonly cards: number;
  readonly atlas: Counter;
  readonly sectorGoal: Counter;
  readonly unseenCards: number;
  readonly nextSector: number | null;
  /** Точка на кнопке «Атлас»: есть новая карточка или хватает пыли на следующий сектор. */
  readonly atlasDot: boolean;
  readonly theme: string;
  readonly track: string;
  readonly flags: SaveFlags;
}

export type SectorRowState = 'here' | 'open' | 'buy' | 'locked';

export interface SectorRow {
  readonly id: number;
  readonly price: number;
  readonly state: SectorRowState;
  readonly canAfford: boolean;
  readonly cards: Counter;
  /** Куплен в этой сессии и ещё не посещён: в строке кнопка «Поехали!» (spec, вариант B). В сейв не пишется. */
  readonly fresh: boolean;
}

export interface ShopItem {
  readonly id: string;
  readonly price: number;
  readonly owned: boolean;
  readonly current: boolean;
  readonly adUnlock: boolean;
}

interface Hyperjump {
  readonly from: number;
  readonly to: number;
  readonly via: JumpVia;
  remainingMs: number;
}

const reject = (command: string, reason: string): GameEvent[] => [{ type: 'CommandRejected', command, reason }];

export class GameCore {
  readonly catalog: Catalog;
  private readonly data: GameData;
  private readonly rng: Rng;
  private readonly offers: readonly TrackOffer[];
  private progress: Progress;
  private dirty = false;

  // Сессия: в сейв не пишется.
  private spawner!: Spawner;
  /** Видимая область окна (сцена сообщает при старте и resize); по умолчанию зона. */
  private visible: VisibleArea;
  /** Поле полёта текущей раскладки и числа полёта с его числами (портрет по умолчанию, Ф26). */
  private field: FlightField;
  private flight: Config['flight'];
  private bodies: FlyingBody[] = [];
  /** Игровое время для V(t), мс: идёт только в tick вне гиперпрыжка. */
  private flightMs = 0;
  /** flightMs последней новой карточки; null — таймер дозатора истёк (старт, загрузка, SectorBought). */
  private lastNewCardMs: number | null = null;
  private doubleDust!: DoubleDust;
  private hyperjump: Hyperjump | null = null;
  /** Сектора, купленные в сессии и ещё не посещённые; гаснут при прилёте в сектор любым способом. */
  private freshSectors = new Set<number>();
  /** В этом открытии атласа что-то куплено: закрытие без interstitial. */
  private boughtThisVisit = false;
  /** Осталось ждать до принудительного спавна ★ награды «Редкая находка», мс (окно spawn.rareFindWindowSec). */
  private rareFindWaitMs = 0;
  private jumpOverlayOpen = false;
  private jumpOverlaySeen = false;
  private atlasHintPending = false;
  private tapHintActive = false;
  private firstBodyDue = false;
  private unseen = new Set<string>();

  constructor(options: GameCoreOptions) {
    this.data = options.data;
    this.rng = options.rng;
    const { config } = this.data;
    this.catalog = createCatalog(this.data.species, config.release.sectors, config.sectors.length);
    this.offers = trackOffers(this.data.tracks, config.music);
    this.visible = zoneArea(config.canvas);
    this.field = portraitField(config.flight, config.onboarding.firstBody);
    this.flight = config.flight;
    this.progress = parseSaveJson(options.save ?? null, this.data, this.catalog);
    this.resetSession();
  }

  // ---------- сохранения ----------

  /** Загрузить сейв (строку хранилища) и начать новую сессию. */
  load(json: string | null): GameEvent[] {
    this.progress = parseSaveJson(json, this.data, this.catalog);
    this.dirty = false;
    this.resetSession();
    return [{ type: 'StateLoaded' }];
  }

  snapshot(): SaveV1 {
    return toSave(this.progress, this.data.config.save.schemaVersion);
  }

  serialize(): string {
    return serializeSave(this.progress, this.data.config.save.schemaVersion);
  }

  hasUnsavedChanges(): boolean {
    return this.dirty;
  }

  markSaved(): void {
    this.dirty = false;
  }

  // ---------- время и тапы ----------

  tick(dtMs: number): GameEvent[] {
    const ev: GameEvent[] = [];
    if (!(dtMs > 0)) return ev;
    if (this.hyperjump) {
      this.tickHyperjump(dtMs, ev);
      return ev;
    }
    this.flightMs += dtMs;
    if (this.firstBodyDue) this.spawnFirstBody(ev);
    if (this.doubleDust.tick(dtMs)) ev.push({ type: 'DoubleDustChanged', active: false, remainingMs: 0 });
    this.ageBodies(dtMs, ev);
    if (!this.bodies.some((b) => b.spec.pinned)) this.tickSpawn(dtMs, ev);
    return ev;
  }

  tap(x: number, y: number): GameEvent[] {
    if (this.hyperjump) return [];
    const hit = pickHit(this.frames(), x, y);
    if (!hit) return [];
    const ev: GameEvent[] = [];
    this.popBody(hit.id, ev);
    return ev;
  }

  // ---------- rewarded ----------

  /** Награда после успешного просмотра rewarded (отказ и ошибка сюда не приходят). */
  grantRewarded(reward: Reward): GameEvent[] {
    const command = `grantRewarded:${reward.kind satisfies RewardKind}`;
    switch (reward.kind) {
      case 'discovery':
        return this.activateDiscovery();
      case 'doubleDust':
        if (this.doubleDust.active) return reject(command, 'active');
        this.doubleDust.activate();
        return [{ type: 'DoubleDustChanged', active: true, remainingMs: this.doubleDust.remaining }];
      case 'rareFind': {
        if (!this.jumpOverlayOpen) return reject(command, 'noOverlay');
        const target = this.jumpBar().target;
        if (rareFindCandidates(this.catalog, target, this.isDiscovered).length === 0) return reject(command, 'noCandidates');
        if (this.progress.rareFind === target) return reject(command, 'armed');
        this.progress.rareFind = target;
        this.rareFindWaitMs = this.rareFindWindowMs();
        this.dirty = true;
        return [{ type: 'RareFindArmed', sector: target }, { type: 'SaveRequested', reason: 'rareFind' }];
      }
      case 'theme': {
        const check = checkRewardTheme(reward.id, this.progress.themes, this.data.themes);
        if (check !== 'ok') return reject(command, check);
        return this.unlockTheme(reward.id, 'rewarded', []);
      }
      case 'track': {
        const check = checkRewardTrack(reward.id, this.progress.music, this.offers);
        if (check !== 'ok') return reject(command, check);
        return this.unlockTrack(reward.id, 'rewarded', []);
      }
    }
  }

  /**
   * «Новый вид» (после награды rewarded; spec «Новый вид»): заряд обнуляется, следующее тело — ещё не
   * открытый вид пула. Флаг discoveryPending лежит в сейве, пока это тело не лопнуто: улетело — следующий
   * спавн снова «новый вид». Тело приходит сразу, вне очереди спавна (если на экране есть место).
   */
  activateDiscovery(): GameEvent[] {
    if (this.progress.charge < this.data.config.discovery.chargeThreshold) return reject('activateDiscovery', 'notCharged');
    if (this.hyperjump) return reject('activateDiscovery', 'busy');
    if (this.progress.discoveryPending) return reject('activateDiscovery', 'pending');
    if (!this.hasUndiscovered()) return reject('activateDiscovery', 'noUndiscovered');
    this.progress.charge = 0;
    this.progress.discoveryPending = true;
    this.dirty = true;
    const ev: GameEvent[] = [{ type: 'ChargeChanged', charge: 0 }, { type: 'DiscoveryArmed' }];
    const canSpawnNow = this.bodies.length < this.flight.maxBodies && !this.bodies.some((b) => b.spec.pinned);
    if (canSpawnNow) this.addBody(this.spawner.spawn(this.spawnContext()), ev);
    ev.push({ type: 'SaveRequested', reason: 'discovery' });
    return ev;
  }

  // ---------- прыжок ----------

  /** Тап по полной полоске: снова открыть оверлей. */
  openJumpOverlay(): GameEvent[] {
    if (this.hyperjump) return reject('openJumpOverlay', 'hyperjump');
    if (!this.jumpBar().full) return reject('openJumpOverlay', 'barNotFull');
    const ev: GameEvent[] = [];
    this.emitJumpReady(ev);
    return ev;
  }

  /** «×» на оверлее: прыжок отложен, полоска остаётся полной. */
  dismissJumpOverlay(): GameEvent[] {
    if (!this.jumpOverlayOpen) return [];
    this.jumpOverlayOpen = false;
    return [{ type: 'JumpOverlayClosed' }];
  }

  /** «Лететь»: interstitial (если зовём) → гиперпрыжок к цели (рубеж или купленный), полоска обнулится в конце. */
  startJump(): GameEvent[] {
    if (this.hyperjump) return reject('startJump', 'hyperjump');
    // состояние пересчитывается в момент тапа: пыли могло стать меньше, чем при открытии оверлея
    const plan = this.jumpBar();
    if (!plan.full) return reject('startJump', 'barNotFull');
    const ev: GameEvent[] = [];
    if (plan.action === 'buyGo') {
      const bought = this.buySector(plan.target);
      const rejected = bought[0];
      if (rejected?.type === 'CommandRejected') return reject('startJump', rejected.reason);
      ev.push(...bought);
      this.boughtThisVisit = false; // покупка в оверлее не относится к открытию атласа
    }
    const call = shouldCallInterstitial('jump', this.adsContext(false), this.data.config.ads);
    ev.push({ type: 'InterstitialGate', placement: 'jump', call });
    this.beginJump(plan.target, 'bar', ev);
    return ev;
  }

  // ---------- атлас и сектора ----------

  openAtlas(): GameEvent[] {
    const showGoalLine = this.atlasHintPending;
    this.atlasHintPending = false;
    const ev: GameEvent[] = [{ type: 'AtlasOpened', showGoalLine }];
    if (showGoalLine) ev.push({ type: 'HintDismissed', hint: 'atlasHint' });
    return ev;
  }

  buySector(id: number): GameEvent[] {
    const { config } = this.data;
    const check = checkBuySector(id, this.progress.sectors, this.progress.dust, config.sectors, this.catalog.releasedSectors);
    if (check !== 'ok') return reject('buySector', check);
    const price = config.sectors.find((s) => s.id === id)?.price ?? 0;
    this.progress.dust -= price;
    this.progress.sectors = [...this.progress.sectors, id].sort((a, b) => a - b);
    this.freshSectors.add(id);
    this.lastNewCardMs = null;
    this.boughtThisVisit = true;
    this.dirty = true;
    return [
      { type: 'DustChanged', dust: this.progress.dust, delta: -price },
      { type: 'SectorBought', sector: id, price },
      { type: 'SaveRequested', reason: 'purchase' },
    ];
  }

  /** Закрытие атласа: только ответ о interstitial (после покупки на этом открытии — без рекламы), прыжка нет. */
  closeAtlas(): GameEvent[] {
    const call = shouldCallInterstitial('atlasClose', this.adsContext(this.boughtThisVisit), this.data.config.ads);
    this.boughtThisVisit = false;
    return [
      { type: 'InterstitialGate', placement: 'atlasClose', call },
      { type: 'SaveRequested', reason: 'atlasClose' },
    ];
  }

  /** «Поехали!» в строке купленного сектора: гиперпрыжок без оверлея, рекламы, сброса полоски и firstJump. */
  flyToBoughtSector(): GameEvent[] {
    const target = [...this.freshSectors].filter((id) => id !== this.progress.sector).sort((a, b) => a - b)[0];
    if (target === undefined) return reject('flyToBoughtSector', 'noFreshSector');
    return this.flyToSector(target, 'purchase', 'flyToBoughtSector', false);
  }

  /**
   * «Лететь» в строке открытого, не текущего сектора (spec «Экраны → Атлас»): ответ о interstitial `travel`
   * (после первого прыжка по полоске) и гиперпрыжок в этот сектор с надписью прибытия. Полоска «до прыжка»
   * не сбрасывается, firstJump не ставится, пул видов не меняется (он по максимальному открытому сектору).
   */
  travelToSector(id: number): GameEvent[] {
    if (this.hyperjump) return reject('travelToSector', 'hyperjump');
    if (id === this.progress.sector) return reject('travelToSector', 'sameSector');
    if (!this.progress.sectors.includes(id)) return reject('travelToSector', 'notOpen');
    return this.flyToSector(id, 'travel', 'travelToSector', true);
  }

  private flyToSector(target: number, via: JumpVia, command: string, withAd: boolean): GameEvent[] {
    if (this.hyperjump) return reject(command, 'hyperjump');
    const ev: GameEvent[] = [];
    if (withAd) {
      const call = shouldCallInterstitial('travel', this.adsContext(false), this.data.config.ads);
      ev.push({ type: 'InterstitialGate', placement: 'travel', call });
    }
    // атлас закрывается этой командой: «куплено на этом открытии» больше не действует
    this.boughtThisVisit = false;
    this.beginJump(target, via, ev);
    if (withAd) ev.push({ type: 'SaveRequested', reason: 'atlasClose' });
    return ev;
  }

  markCardSeen(id: string): GameEvent[] {
    return this.unseen.delete(id) ? [{ type: 'CardSeen', speciesId: id }] : [];
  }

  // ---------- темы и музыка ----------

  closeThemes(): GameEvent[] {
    const call = shouldCallInterstitial('themesClose', this.adsContext(false), this.data.config.ads);
    return [
      { type: 'InterstitialGate', placement: 'themesClose', call },
      { type: 'SaveRequested', reason: 'themesClose' },
    ];
  }

  buyTheme(id: string): GameEvent[] {
    const check = checkBuyTheme(id, this.progress.themes, this.progress.dust, this.data.themes);
    if (check !== 'ok') return reject('buyTheme', check);
    const price = this.data.themes.find((t) => t.id === id)?.price ?? 0;
    this.progress.dust -= price;
    return this.unlockTheme(id, 'dust', [{ type: 'DustChanged', dust: this.progress.dust, delta: -price }]);
  }

  applyTheme(id: string): GameEvent[] {
    const check = checkApplyTheme(id, this.progress.themes);
    if (check !== 'ok') return reject('applyTheme', check);
    if (this.progress.theme === id) return [];
    this.progress.theme = id;
    this.dirty = true;
    return [
      { type: 'ThemeChanged', id },
      { type: 'SaveRequested', reason: 'theme' },
    ];
  }

  buyTrack(id: string): GameEvent[] {
    const check = checkBuyTrack(id, this.progress.music, this.progress.dust, this.offers);
    if (check !== 'ok') return reject('buyTrack', check);
    const price = this.offers.find((o) => o.id === id)?.price ?? 0;
    this.progress.dust -= price;
    return this.unlockTrack(id, 'dust', [{ type: 'DustChanged', dust: this.progress.dust, delta: -price }]);
  }

  selectTrack(id: string): GameEvent[] {
    const check = checkSelectTrack(id, this.progress.music);
    if (check !== 'ok') return reject('selectTrack', check);
    if (this.progress.music.current === id) return [];
    this.progress.music = { ...this.progress.music, current: id };
    this.dirty = true;
    return [
      { type: 'TrackChanged', id },
      { type: 'SaveRequested', reason: 'track' },
    ];
  }

  toggleSound(): GameEvent[] {
    this.progress.sound = !this.progress.sound;
    this.dirty = true;
    return [{ type: 'SoundChanged', on: this.progress.sound }];
  }

  // ---------- запросы (без изменений состояния) ----------

  readonly isDiscovered = (id: string): boolean => (this.progress.species[id] ?? 0) > 0;

  /** Карточки с бейджем NEW (открыты, но ещё не просмотрены в атласе). */
  unseenIds(): readonly string[] {
    return [...this.unseen];
  }

  bodySpecs(): readonly BodySpec[] {
    return this.bodies.map((b) => b.spec);
  }

  frames(): BodyFrame[] {
    const { hit } = this.data.config;
    return this.bodies.map((b) => bodyFrame(b, this.speciesOf(b.spec.speciesId), this.flight, hit.minRadiusPx));
  }

  /** Видимая область окна в логических px: от неё считаются края боковых тел (уже летящие не пересчитываются). */
  setVisibleArea(area: VisibleArea): void {
    this.visible = area;
  }

  /**
   * Смена раскладки (Ф26): новое поле полёта и новая видимая область. Летящие тела переносятся из старого поля
   * в новое линейно по осям (core/flight/remap.ts): не пропадают, остаются на своей доле жизни, тело награды
   * «Новый вид» и закреплённое первое тело — тоже. Время, спавн, баланс не трогаются.
   */
  setField(field: FlightField, view: VisibleArea): void {
    const margin = this.data.config.flight.patterns.edgeMarginPx;
    const from: FieldFrame = { field: this.field, view: this.visible, edgeMarginPx: margin };
    const to: FieldFrame = { field, view, edgeMarginPx: margin };
    this.bodies = this.bodies.map((b) => {
      if (b.spec.pinned) {
        const at = pinnedPoint(to);
        return { spec: { ...b.spec, path: { pattern: 'depth', start: at, end: at }, end: at }, ageMs: b.ageMs };
      }
      const path = remapPath(b.spec.path, from, to);
      const end = path.pattern === 'depth' ? path.end : path.to;
      return { spec: { ...b.spec, path, end }, ageMs: b.ageMs };
    });
    this.field = field;
    this.flight = applyField(this.data.config.flight, field);
    this.visible = view;
    this.spawner.setFlight(this.flight);
  }

  /** Текущая точка схода V (дешёвый запрос для сцены; то же значение в status().vanish). */
  vanish(): Point {
    return vanishAt(this.flightMs / 1000, this.flight.vanishPoint, this.flight.drift);
  }

  status(): CoreStatus {
    const p = this.progress;
    const nextSector = nextSectorToBuy(p.sectors, this.catalog.releasedSectors);
    const nextPrice = this.data.config.sectors.find((s) => s.id === nextSector)?.price;
    const canAffordNext = nextPrice !== undefined && p.dust >= nextPrice;
    const bar = this.jumpBar();
    return {
      dust: p.dust,
      charge: p.charge,
      chargeFull: p.charge >= this.data.config.discovery.chargeThreshold,
      sound: p.sound,
      sector: p.sector,
      maxSector: maxSector(p.sectors),
      jumpProgress: p.jumpProgress,
      jumpBarFull: bar.full,
      jumpBarMode: bar.mode,
      jumpBarFill: bar.fill,
      jumpTarget: bar.target,
      jumpOverlayOpen: this.jumpOverlayOpen,
      hyperjumping: this.hyperjump !== null,
      vanish: this.vanish(),
      discoveryAvailable: this.hasUndiscovered(),
      discoveryPending: p.discoveryPending,
      discoveryFlying: this.bodies.some((b) => b.spec.forced === 'discovery'),
      doubleDust: { active: this.doubleDust.active, remainingMs: this.doubleDust.remaining },
      cards: cardsCount(p),
      atlas: atlasGoal(this.catalog, this.isDiscovered),
      sectorGoal: sectorGoal(this.catalog, p.sector, this.isDiscovered),
      unseenCards: this.unseen.size,
      nextSector,
      atlasDot: this.unseen.size > 0 || canAffordNext,
      theme: p.theme,
      track: p.music.current,
      flags: { ...p.flags },
    };
  }

  /** Строки вкладки «Сектора»: только выпущенные сектора (spec, «Сокращённый релиз»). */
  sectorRows(): SectorRow[] {
    const p = this.progress;
    const next = nextSectorToBuy(p.sectors, this.catalog.releasedSectors);
    return this.data.config.sectors
      .filter((s) => s.id <= this.catalog.releasedSectors)
      .map((s) => {
        const state: SectorRowState =
          s.id === p.sector ? 'here' : p.sectors.includes(s.id) ? 'open' : s.id === next ? 'buy' : 'locked';
        return {
          id: s.id,
          price: s.price,
          state,
          canAfford: p.dust >= s.price,
          cards: sectorGoal(this.catalog, s.id, this.isDiscovered),
          fresh: state === 'open' && this.freshSectors.has(s.id),
        };
      });
  }

  themeItems(): ShopItem[] {
    return this.data.themes.map((t) => ({
      id: t.id,
      price: t.price,
      owned: this.progress.themes.includes(t.id),
      current: this.progress.theme === t.id,
      adUnlock: t.price > 0,
    }));
  }

  trackItems(): ShopItem[] {
    return this.offers.map((o) => ({
      id: o.id,
      price: o.price,
      owned: this.progress.music.owned.includes(o.id),
      current: this.progress.music.current === o.id,
      adUnlock: o.adUnlock,
    }));
  }

  // ---------- внутреннее ----------

  private resetSession(): void {
    const { config } = this.data;
    this.spawner = new Spawner(config, this.catalog, this.rng);
    this.spawner.setFlight(this.flight);
    this.doubleDust = new DoubleDust(config.doubleDust);
    this.bodies = [];
    this.flightMs = 0;
    this.lastNewCardMs = null;
    this.hyperjump = null;
    this.freshSectors = new Set();
    this.boughtThisVisit = false;
    this.rareFindWaitMs = this.rareFindWindowMs();
    this.dropExhaustedRareFind();
    this.jumpOverlayOpen = false;
    this.jumpOverlaySeen = this.progress.flags.firstJump;
    this.atlasHintPending = false;
    this.tapHintActive = false;
    this.unseen = new Set();
    this.firstBodyDue = cardsCount(this.progress) === 0;
    this.spawner.restartTimer(this.maxSector());
  }

  private maxSector(): number {
    return Math.min(maxSector(this.progress.sectors), this.catalog.releasedSectors);
  }

  private speciesOf(id: string): Species {
    const s = this.catalog.byId(id);
    if (!s) throw new Error(`Неизвестный вид: ${id}`);
    return s;
  }

  private jumpBar(): JumpBarState {
    const p = this.progress;
    return jumpBarState({
      owned: p.sectors,
      current: p.sector,
      dust: p.dust,
      jumpProgress: p.jumpProgress,
      progressTarget: this.data.config.jump.progressTarget,
      sectors: this.data.config.sectors,
      releasedSectors: this.catalog.releasedSectors,
    });
  }

  private adsContext(sectorJustBought: boolean): { firstJump: boolean; sectorJustBought: boolean } {
    return { firstJump: this.progress.flags.firstJump, sectorJustBought };
  }

  private setFlag(key: keyof SaveFlags): void {
    this.progress.flags = { ...this.progress.flags, [key]: true };
    this.dirty = true;
  }

  private spawnFirstBody(ev: GameEvent[]): void {
    this.firstBodyDue = false;
    const body = this.spawner.spawnFirstBody(this.maxSector(), this.vanish(), this.field.firstBody, this.visible);
    this.bodies.push({ spec: body, ageMs: 0 });
    ev.push({ type: 'BodySpawned', body });
    // Флаг tapHint ставится при первом лопании, а не при показе (spec, «Обучение»):
    // перезагрузка до первого тапа снова показывает палец.
    if (shouldShowTapHint(cardsCount(this.progress), this.progress.flags)) {
      this.tapHintActive = true;
      ev.push({ type: 'HintShown', hint: 'tapHint' });
    }
  }

  private ageBodies(dtMs: number, ev: GameEvent[]): void {
    const alive: FlyingBody[] = [];
    for (const b of this.bodies) {
      b.ageMs += dtMs;
      if (!b.spec.pinned && b.ageMs >= b.spec.lifeSec * 1000) ev.push({ type: 'BodyExpired', id: b.spec.id });
      else alive.push(b);
    }
    this.bodies = alive;
  }

  /** В пуле максимального открытого сектора есть виды, ещё не открытые в атласе. */
  private hasUndiscovered(): boolean {
    return this.catalog.pool(this.maxSector()).some((s) => !this.isDiscovered(s.id));
  }

  private spawnContext(): SpawnContext {
    return {
      maxSector: this.maxSector(),
      vanish: this.vanish(),
      view: this.visible,
      isDiscovered: this.isDiscovered,
      // пока тело награды летит, второе не нужно; улетело — следующий спавн снова ★ награды
      rareFind: this.rareFindWanted() ? rareFindCandidates(this.catalog, this.progress.sector, this.isDiscovered) : [],
      // пока тело награды летит, второе не нужно; улетело — следующий спавн снова «новый вид»
      discovery: this.progress.discoveryPending && !this.bodies.some((b) => b.spec.forced === 'discovery'),
      dispenserClosed: isDispenserClosed(this.lastNewCardMs, this.flightMs, gapSecFor(this.data.config.spawn.newCardGapSec, this.maxSector())),
    };
  }

  private addBody(body: BodySpec, ev: GameEvent[]): void {
    this.bodies.push({ spec: body, ageMs: 0 });
    ev.push({ type: 'BodySpawned', body });
    if (body.forced === 'rareFind') {
      this.rareFindWaitMs = this.rareFindWindowMs();
      ev.push({ type: 'RareFindNear', sector: this.progress.sector, bodyId: body.id });
    }
  }

  private rareFindWindowMs(): number {
    return this.data.config.spawn.rareFindWindowSec * 1000;
  }

  /** Заряд «Редкой находки» относится к сектору, в котором игрок сейчас (не в гиперпрыжке). */
  private rareFindActive(): boolean {
    return this.progress.rareFind !== null && this.progress.rareFind === this.progress.sector && !this.hyperjump;
  }

  /** Нужна ★ награды: ожидание идёт и тела награды на экране нет. */
  private rareFindWanted(): boolean {
    return this.rareFindActive() && !this.bodies.some((b) => b.spec.forced === 'rareFind');
  }

  /** В секторе заряда не осталось неоткрытых ★ (поймал обычным спавном): заряд снимается без тоста. */
  private dropExhaustedRareFind(): void {
    const target = this.progress.rareFind;
    if (target === null || rareFindCandidates(this.catalog, target, this.isDiscovered).length > 0) return;
    this.progress.rareFind = null;
    this.dirty = true;
  }

  private tickSpawn(dtMs: number, ev: GameEvent[]): void {
    const ctx = this.spawnContext();
    let body = this.spawner.tick(dtMs, this.bodies.length, ctx);
    if (!body && ctx.rareFind.length > 0) {
      this.rareFindWaitMs -= dtMs;
      // Окно spawn.rareFindWindowSec — гарантия: если обычный спавн не успел, ★ приходит в конце окна.
      if (this.rareFindWaitMs <= 0) body = this.spawner.spawn(ctx);
    }
    if (!body) return;
    this.addBody(body, ev);
  }

  private popBody(id: number, ev: GameEvent[]): void {
    const index = this.bodies.findIndex((b) => b.spec.id === id);
    const body = this.bodies[index];
    if (!body) return;
    const frame = this.frames()[index];
    this.bodies.splice(index, 1);
    const { config } = this.data;
    const species = this.speciesOf(body.spec.speciesId);
    const isNewCard = !this.isDiscovered(species.id);
    const dust = bodyDust(species, config.dust, this.doubleDust.multiplier);
    const charge = bodyCharge(species, config.dust);
    const p = this.progress;
    p.species = { ...p.species, [species.id]: (p.species[species.id] ?? 0) + 1 };
    this.dirty = true;
    ev.push({
      type: 'BodyPopped',
      id,
      speciesId: species.id,
      tier: species.tier,
      x: frame?.x ?? body.spec.end.x,
      y: frame?.y ?? body.spec.end.y,
      dust,
      charge,
      isNewCard,
    });

    if (body.spec.pinned) {
      this.spawner.restartTimer(this.maxSector());
      if (this.tapHintActive) {
        this.tapHintActive = false;
        this.setFlag('tapHint');
        ev.push({ type: 'HintDismissed', hint: 'tapHint' });
      }
    }

    const bonus = isNewCard ? config.dust.newCardBonus : 0;
    p.dust += dust + bonus;
    ev.push({ type: 'DustChanged', dust: p.dust, delta: dust + bonus });
    if (isNewCard) this.onNewCard(species, bonus, ev);

    // награда «Новый вид» получена, когда её тело дало карточку (если вид успели открыть обычным телом,
    // флаг остаётся и следующий спавн снова «новый вид»: купленное не теряется)
    if (body.spec.forced === 'discovery' && isNewCard) p.discoveryPending = false;
    // ★ награды «Редкая находка» лопнута — заряд снят; иначе снимаем, если ★ в секторе кончились
    if (body.spec.forced === 'rareFind') p.rareFind = null;
    else this.dropExhaustedRareFind();

    const charged = addCharge(p.charge, charge, config.discovery.chargeThreshold);
    if (charged.charge !== p.charge) {
      p.charge = charged.charge;
      ev.push({ type: 'ChargeChanged', charge: p.charge });
    }
    if (charged.becameFull) ev.push({ type: 'ChargeFull' });

    const step = addJumpProgress(p.jumpProgress, config.jump.progressTarget);
    if (step.progress !== p.jumpProgress) {
      p.jumpProgress = step.progress;
      ev.push({ type: 'JumpProgressChanged', progress: p.jumpProgress, target: config.jump.progressTarget });
      if (this.jumpBar().mode !== 'soon' && shouldShowJumpHint(p.jumpProgress, p.flags, this.jumpOverlaySeen, config.onboarding.hints)) {
        this.setFlag('jumpHint');
        ev.push({ type: 'HintShown', hint: 'jumpHint' });
      }
    }
    // Оверлей сам открывается только в режиме «лопания»; в режиме «пыль» полная полоска ждёт тапа (spec «Прыжок»).
    if (step.becameFull) {
      const bar = this.jumpBar();
      if (bar.mode === 'pops' && bar.full) this.emitJumpReady(ev);
    }
  }

  private onNewCard(species: Species, bonus: number, ev: GameEvent[]): void {
    const p = this.progress;
    this.unseen.add(species.id);
    this.lastNewCardMs = this.flightMs;
    const atlas = atlasGoal(this.catalog, this.isDiscovered);
    ev.push({ type: 'CardUnlocked', speciesId: species.id, tier: species.tier, bonus, atlas });
    if (isComplete(sectorGoal(this.catalog, species.sector, this.isDiscovered))) {
      ev.push({ type: 'SectorCompleted', sector: species.sector });
    }
    if (isComplete(atlas) && !p.flags.atlasDone) {
      this.setFlag('atlasDone');
      ev.push({ type: 'AtlasComplete' });
    }
    if (shouldShowAtlasHint(cardsCount(p), p.flags)) {
      this.setFlag('atlasHint');
      this.atlasHintPending = true;
      ev.push({ type: 'HintShown', hint: 'atlasHint' });
    }
    ev.push({ type: 'SaveRequested', reason: 'card' });
  }

  private emitJumpReady(ev: GameEvent[]): void {
    const plan = this.jumpBar();
    const target = plan.target;
    this.jumpOverlayOpen = true;
    this.jumpOverlaySeen = true;
    const rareFindOffered =
      this.progress.rareFind !== target && rareFindCandidates(this.catalog, target, this.isDiscovered).length > 0;
    const ready: GameEvent = { type: 'JumpReady', target, mode: plan.action === 'buyGo' ? 'buy' : 'fly', rareFindOffered };
    if (plan.action === 'buyGo') Object.assign(ready, { price: plan.price });
    else if (plan.need !== undefined) Object.assign(ready, { need: plan.need, needSector: plan.needSector });
    ev.push(ready);
  }

  private beginJump(to: number, via: JumpVia, ev: GameEvent[]): void {
    const clearedIds = this.bodies.map((b) => b.spec.id);
    this.bodies = [];
    this.jumpOverlayOpen = false;
    this.firstBodyDue = false;
    this.tapHintActive = false;
    this.hyperjump = { from: this.progress.sector, to, via, remainingMs: this.data.config.jump.hyperjumpSec * 1000 };
    // firstJump — только прыжок по полоске (spec, «Монетизация»): покупочный прыжок рекламу не открывает.
    if (via === 'bar' && !this.progress.flags.firstJump) this.setFlag('firstJump');
    ev.push({ type: 'JumpStarted', from: this.progress.sector, to, via, clearedIds });
  }

  private tickHyperjump(dtMs: number, ev: GameEvent[]): void {
    const jump = this.hyperjump;
    if (!jump) return;
    jump.remainingMs -= dtMs;
    if (jump.remainingMs > 0) return;
    this.hyperjump = null;
    const p = this.progress;
    p.sector = jump.to;
    this.freshSectors.delete(jump.to);
    this.dirty = true;
    if (jump.via === 'bar') {
      p.jumpProgress = 0;
      ev.push({ type: 'JumpProgressChanged', progress: 0, target: this.data.config.jump.progressTarget });
    }
    if (p.rareFind === jump.to) this.rareFindWaitMs = this.rareFindWindowMs();
    this.spawner.restartTimer(this.maxSector());
    ev.push({ type: 'JumpCompleted', sector: jump.to, via: jump.via });
    ev.push({ type: 'SaveRequested', reason: 'jump' });
  }

  private unlockTheme(id: string, via: 'dust' | 'rewarded', ev: GameEvent[]): GameEvent[] {
    this.progress.themes = this.data.themes.map((t) => t.id).filter((t) => t === id || this.progress.themes.includes(t));
    this.progress.theme = id;
    this.dirty = true;
    ev.push({ type: 'ThemeUnlocked', id, via }, { type: 'ThemeChanged', id }, { type: 'SaveRequested', reason: 'purchase' });
    return ev;
  }

  private unlockTrack(id: string, via: 'dust' | 'rewarded', ev: GameEvent[]): GameEvent[] {
    const owned = this.data.tracks.map((t) => t.id).filter((t) => t === id || this.progress.music.owned.includes(t));
    this.progress.music = { owned, current: id };
    this.dirty = true;
    ev.push({ type: 'TrackUnlocked', id, via }, { type: 'TrackChanged', id }, { type: 'SaveRequested', reason: 'purchase' });
    return ev;
  }
}
