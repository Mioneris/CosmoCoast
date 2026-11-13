// Headless-прогон GameCore с seeded Rng и модельным временем (docs/spec.md, «Модель игрока для sim»).
// Модель игрока (Допущение, решено Claude в Ф3):
//   - лопается доля config.sim.tapShare заспавненных тел; решение — при спавне, отдельным seeded Rng игрока;
//   - тап по выбранному телу — настоящим tap(x, y) в момент, когда прогресс его жизни u дошёл до случайного TAP_U (для всех траекторий),
//     поэтому хит-тест (ближайшее тело с бо́льшим z) работает как в игре; первое тело лопается сразу;
//   - сектор покупается сразу, как полоска «пыль» на рубеже стала полной (Ф16): тап по полоске → оверлей →
//     «Купить и лететь» (покупка + interstitial `jump` + гиперпрыжок); до Ф16 — через атлас и «Поехали!» без рекламы;
//     темы (по возрастанию цены), затем треки — только после последнего выпущенного сектора;
//   - оверлей прыжка принимается сразу, гиперпрыжок jump.hyperjumpSec входит во время;
//   - реклама (interstitial, ×2, «Редкая находка», темы и треки) не используется: критерий 10 минут должен
//     выполняться без неё;
//   - «Новый вид» (опция discovery, Ф10а): игрок жмёт кнопку при каждом полном заряде, как только она готова;
//     просмотр рекламы модельного времени не занимает (игра на это время стоит); тело награды подсвечено,
//     поэтому игрок тапает его всегда, а не с долей tapShare (Допущение Ф10а). Без опции — прогон без рекламы.
import type { GameEvent } from '../../src/core/events';
import { GameCore } from '../../src/core/game-core';
import type { GameData } from '../../src/core/game-data';
import { createSeededRng, uniform } from '../../src/core/random';

/** Шаг модельного времени, мс (≈20 кадров в секунду; формулы ядра от шага не зависят). */
export const STEP_MS = 50;
/** Прогресс жизни u = возраст / жизнь, на котором игрок тапает выбранное тело: равномерно в этом диапазоне. */
export const TAP_U = { min: 0.3, max: 0.9 } as const;
/** Отдельный поток случайности игрока, чтобы его решения не сдвигали броски ядра. */
const PLAYER_SEED_SALT = 0x9e3779b9;
/** Минуты, на которых фиксируется число interstitial `jump`. */
const JUMP_AD_MARKS = [10, 30] as const;

export interface SimOptions {
  readonly data: GameData;
  readonly seed: number;
  readonly minutes: number;
  /** Жать «Новый вид» на каждом полном заряде (rewarded); по умолчанию нет. */
  readonly discovery?: boolean;
}

export interface SimResult {
  readonly seed: number;
  /** Минута открытия секторов 2..N (null — не открыт за прогон). */
  readonly sectorMinute: Readonly<Record<number, number | null>>;
  readonly allCardsMinute: number | null;
  /** Минута, на которой открыта карточка вида (id → мин); нет ключа — не открыта за прогон. */
  readonly cardMinute: Readonly<Record<string, number>>;
  readonly allPaidThemesMinute: number | null;
  /** Состояние на минуте balanceTargets.firstTenMinutes.minutes. */
  readonly checkpoint: { readonly minute: number; readonly cards: number; readonly maxSector: number };
  /** Сколько раз выдана награда «Новый вид» и сколько её тел дали карточку. */
  readonly discovery: { readonly granted: number; readonly cards: number };
  /** Сколько раз к прыжку по полоске звали interstitial `jump` к 10-й и 30-й минутам (Ф16). */
  readonly jumpAds: { readonly by10: number; readonly by30: number };
  readonly final: { readonly cards: number; readonly maxSector: number; readonly dust: number; readonly spawned: number; readonly popped: number };
}

export function simulate({ data, seed, minutes, discovery = false }: SimOptions): SimResult {
  const core = new GameCore({ data, rng: createSeededRng(seed) });
  const player = createSeededRng((seed ^ PLAYER_SEED_SALT) >>> 0);
  const { config } = data;
  const totalMs = minutes * 60_000;
  const checkpointMinute = config.balanceTargets.firstTenMinutes.minutes;
  const paidThemes = data.themes.filter((t) => t.price > 0).map((t) => t.id);

  const plans = new Map<number, number>();
  const sectorMinute: Record<number, number | null> = {};
  for (let s = 2; s <= core.catalog.releasedSectors; s++) sectorMinute[s] = null;
  let allCardsMinute: number | null = null;
  const cardMinute: Record<string, number> = {};
  let allPaidThemesMinute: number | null = null;
  let checkpoint: SimResult['checkpoint'] | null = null;
  let spawned = 0;
  let popped = 0;
  let nowMs = 0;
  let jumpReady = false;
  let jumpAdCount = 0;
  const jumpAdAt: Record<number, number> = {};
  let discoveryGranted = 0;
  let discoveryCards = 0;
  const discoveryBodies = new Set<number>();
  const minute = (): number => nowMs / 60_000;

  const handle = (events: readonly GameEvent[]): void => {
    for (const e of events) {
      switch (e.type) {
        case 'BodySpawned':
          spawned += 1;
          if (e.body.pinned) plans.set(e.body.id, 0);
          else if (e.body.forced === 'discovery') {
            discoveryBodies.add(e.body.id);
            plans.set(e.body.id, uniform(player, TAP_U.min, TAP_U.max));
          }
          else if (player.next() < config.sim.tapShare) plans.set(e.body.id, uniform(player, TAP_U.min, TAP_U.max));
          break;
        case 'BodyExpired':
          plans.delete(e.id);
          break;
        case 'BodyPopped':
          popped += 1;
          if (discoveryBodies.delete(e.id) && e.isNewCard) discoveryCards += 1;
          plans.delete(e.id);
          break;
        case 'JumpStarted':
          for (const id of e.clearedIds) plans.delete(id);
          break;
        case 'JumpReady':
          jumpReady = true;
          break;
        case 'InterstitialGate':
          if (e.placement === 'jump' && e.call) jumpAdCount += 1;
          break;
        case 'DiscoveryArmed':
          discoveryGranted += 1;
          break;
        case 'SectorBought':
          sectorMinute[e.sector] = minute();
          break;
        case 'CardUnlocked':
          cardMinute[e.speciesId] = minute();
          if (e.atlas.n >= e.atlas.total && allCardsMinute === null) allCardsMinute = minute();
          break;
        case 'ThemeUnlocked': {
          const owned = new Set(core.themeItems().filter((t) => t.owned).map((t) => t.id));
          if (allPaidThemesMinute === null && paidThemes.every((id) => owned.has(id))) allPaidThemesMinute = minute();
          break;
        }
        default:
          break;
      }
    }
    if (jumpReady) {
      jumpReady = false;
      handle(core.startJump());
    }
  };

  const tapReadyBodies = (): void => {
    for (let guard = 0; guard < config.flight.maxBodies; guard++) {
      const ready = core.frames().find((f) => {
        const targetU = plans.get(f.id);
        return targetU !== undefined && f.u >= targetU;
      });
      if (!ready) return;
      const before = popped;
      handle(core.tap(ready.x, ready.y));
      // Тап попал в другое тело (перекрытие): выбранное будет тапнуто на следующем шаге.
      if (popped === before) plans.delete(ready.id);
    }
  };

  const shop = (): void => {
    const status = core.status();
    if (status.hyperjumping) return;
    if (status.nextSector !== null) {
      // На рубеже полоска «пыль» полна ровно тогда, когда хватает на сектор: тап по ней → «Купить и лететь»
      // (interstitial jump). Иначе игрок копит.
      if (status.jumpBarFull && status.jumpTarget === status.nextSector) handle(core.openJumpOverlay());
      return;
    }
    const theme = core.themeItems().filter((t) => !t.owned).sort((a, b) => a.price - b.price)[0];
    if (theme) {
      if (status.dust >= theme.price) handle(core.buyTheme(theme.id));
      return;
    }
    const track = core.trackItems().find((t) => !t.owned);
    if (track && status.dust >= track.price) handle(core.buyTrack(track.id));
  };

  /** «Новый вид»: кнопка готова (полный заряд, есть неоткрытые, прошлая награда получена) — жмём. */
  const pressDiscovery = (): void => {
    const status = core.status();
    if (!status.chargeFull || !status.discoveryAvailable || status.discoveryPending || status.hyperjumping) return;
    handle(core.grantRewarded({ kind: 'discovery' }));
  };

  while (nowMs < totalMs) {
    handle(core.tick(STEP_MS));
    nowMs += STEP_MS;
    tapReadyBodies();
    if (discovery) pressDiscovery();
    shop();
    for (const mark of JUMP_AD_MARKS) if (jumpAdAt[mark] === undefined && minute() >= mark) jumpAdAt[mark] = jumpAdCount;
    if (checkpoint === null && minute() >= checkpointMinute) {
      const s = core.status();
      checkpoint = { minute: checkpointMinute, cards: s.cards, maxSector: s.maxSector };
    }
  }

  const s = core.status();
  return {
    seed,
    sectorMinute,
    allCardsMinute,
    cardMinute,
    allPaidThemesMinute,
    checkpoint: checkpoint ?? { minute: checkpointMinute, cards: s.cards, maxSector: s.maxSector },
    discovery: { granted: discoveryGranted, cards: discoveryCards },
    jumpAds: { by10: jumpAdAt[10] ?? jumpAdCount, by30: jumpAdAt[30] ?? jumpAdCount },
    final: { cards: s.cards, maxSector: s.maxSector, dust: s.dust, spawned, popped },
  };
}

/** Копия данных с sectorTempo из единиц: видно, сколько темпа добавляют множители секторов. */
export function withFlatTempo(data: GameData): GameData {
  const ones = (values: readonly number[]): number[] => values.map(() => 1);
  const t = data.config.sectorTempo;
  return {
    ...data,
    config: {
      ...data.config,
      sectorTempo: {
        spawnIntervalFactor: ones(t.spawnIntervalFactor),
        lifeFactor: ones(t.lifeFactor),
        sizeWeight: { S: ones(t.sizeWeight.S), M: ones(t.sizeWeight.M), L: ones(t.sizeWeight.L) },
      },
    },
  };
}
