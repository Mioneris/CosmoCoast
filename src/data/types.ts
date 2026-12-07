// Типы данных игры. Источник чисел — JSON в корне репо и assets/species.json;
// здесь только форма, без логики и без значений.

export type Kind = 'comet' | 'star' | 'planet' | 'asteroid' | 'meteor' | 'junk' | 'anomaly' | 'ship';
export type Tier = 'common' | 'rare' | 'legend';
export type PatternId = 'depth' | 'flyby' | 'fall' | 'drift';
export type SizeClass = 'S' | 'M' | 'L';
export type SectorId = 1 | 2 | 3 | 4 | 5;
/** Вид полоски «до прыжка», вариант F (docs/STYLE.md, «Полоска «до прыжка»»). */
export interface JumpBarConfig {
  readonly fillStepMs: number;
  readonly starsPerPop: number;
  readonly starSizes: readonly number[];
  readonly starDelayMs: readonly number[];
  /** [мин, макс] подъём звезды вверх, px. */
  readonly starRisePx: readonly number[];
  readonly starDriftPx: number;
  readonly starLifeMs: number;
  readonly starPoolGuard: number;
  readonly blinkColor: string;
  readonly blinkPeriodSec: number;
  /** Отступы трёх «таблеток» ореола от полоски, px. */
  readonly haloOffsets: readonly number[];
  readonly haloAlpha: readonly number[];
  readonly fadeOutMs: number;
}

export type InterstitialPlacement = 'jump' | 'atlasClose' | 'themesClose' | 'travel';
export type Lang = 'en' | 'ru';
/** Категория задержки AudioContext (latencyHint): малый буфер, средний, надёжный. */
export type LatencyHint = 'interactive' | 'balanced' | 'playback';

export interface Palette {
  readonly base: string;
  readonly light: string;
  readonly dark: string;
  readonly glow: string;
}

/** `particles.cometTrail`: частицы, которые голова кометы и метеора роняет на лету. */
export interface CometTrailConfig {
  /** Частиц в секунду на тело размера M (× `flight.sizeScale`). */
  readonly perSec: number;
  readonly lifeMs: Range;
  readonly sizePx: Range;
  readonly spreadDeg: number;
  readonly speedPxPerSec: Range;
  readonly alpha: number;
  /** Свободно в общем пуле меньше — шлейф не рождается. */
  readonly minFreeInPool: number;
}

/** `flight.tailAnim`: колыхание, дыхание и мерцание хвоста. */
export interface TailAnimConfig {
  readonly ropePoints: number;
  readonly waveAmp: number;
  readonly waveLength: number;
  readonly wavePeriodMs: number;
  readonly stretch: number;
  readonly stretchPeriodMs: number;
  readonly flicker: { readonly min: number; readonly max: number; readonly periodMs: number };
  readonly meteorAmpFactor: number;
}

export interface Species {
  readonly id: string;
  /** Справочное русское имя; на экран идёт t('species.<id>'). */
  readonly name: string;
  readonly kind: Kind;
  readonly tier: Tier;
  readonly palettes: readonly Palette[];
  /** Голова кометы/метеора в единицах бокса 100; у остальных null (центр бокса). */
  readonly hx: number | null;
  readonly hy: number | null;
  /** Радиус зоны попадания в единицах бокса 100. */
  readonly hit_r: number;
  readonly sizes: readonly SizeClass[];
  readonly sector: SectorId;
}

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface SectorConfig {
  readonly id: SectorId;
  /** Справочное имя; на экран идёт t('sector.<id>'). */
  readonly name: string;
  readonly price: number;
  readonly emblem: string;
  readonly nebula: { readonly colors: readonly string[]; readonly alphaMax: number } | null;
}

export type PerSector = readonly number[];

export interface Config {
  readonly version: number;
  readonly canvas: { readonly width: number; readonly height: number };
  readonly flight: {
    readonly vanishPoint: Point;
    readonly spawnIntervalSec: Range;
    readonly maxBodies: number;
    readonly lifeSec: Range;
    readonly positionExponent: number;
    /** Движение «из глубины»: рывок за burstTimeShare жизни на burstPathShare пути, затем круиз (spec «Траектории»). */
    readonly depthMotion: { readonly burstTimeShare: number; readonly burstPathShare: number; readonly exitFadeMs: number };
    readonly scale: { readonly base: number; readonly gain: number; readonly exponent: number };
    readonly alpha: { readonly base: number; readonly gain: number; readonly smoothstepTo: number };
    readonly endZone: {
      readonly xMin: number;
      readonly xMax: number;
      readonly yMin: number;
      readonly yMax: number;
      readonly excluded: { readonly xMin: number; readonly yMax: number };
    };
    /** Живой хвост комет и метеоров (STYLE «Живой хвост», с Ф19). */
    readonly tailAnim: TailAnimConfig;
    readonly boxPxAtZ1: number;
    readonly sizeScale: Readonly<Record<SizeClass, number>>;
    readonly rotationDegPerSec: Range;
    readonly noRotationKinds: readonly Kind[];
    /** Спутники планет (spec, «Тело и параметры»): диапазоны и id кольцевых планет. */
    readonly satellites: {
      readonly planet: Range;
      readonly ring: Range;
      readonly ringIds: readonly string[];
    };
    /** Тип тела → траектория (docs/STYLE.md, «Холст и глубина z»). */
    readonly patternByKind: Readonly<Record<Kind, PatternId>>;
    readonly patterns: {
      readonly depth: { readonly lifeFactor: number; readonly originEllipse: { readonly rx: number; readonly ry: number } };
      readonly flyby: {
        /** Не читается с Ф6в (жизнь = длина пути / скорость); ключ в config.json удалит штаб. */
        readonly lifeFactor?: number;
        /** Скорость по пути, px/с: бросается при спавне. */
        readonly speedPxPerSec: Range;
        readonly z: Range;
        readonly edgeX: { readonly left: number; readonly right: number };
        readonly y: Range;
        readonly sag: Range;
      };
      readonly fall: {
        readonly lifeFactor?: number;
        readonly speedPxPerSec: Range;
        readonly z: Range;
        readonly startY: number;
        readonly endY: number;
        readonly x: Range;
        readonly angleDeg: Range;
      };
      readonly drift: {
        readonly lifeFactor?: number;
        readonly speedPxPerSec: Range;
        readonly z: Range;
        readonly edgeX: { readonly left: number; readonly right: number };
        readonly y: Range;
        readonly rise: { readonly max: number };
        readonly tumbleDegPerSec: Range;
      };
      readonly edgeFadeMs: number;
      /** Откуда считать края боковых тел: видимая область окна (`visible`) или зона 540×960 с `edgeX` (`zone`). */
      readonly edgeFrom: 'visible' | 'zone';
      /** Запас за краем видимой области, px (при `edgeFrom: visible`). */
      readonly edgeMarginPx: number;
    };
    /** Блуждающая точка схода V(t) (docs/STYLE.md, «Блуждающий курс»). */
    readonly drift: {
      readonly amplitude: { readonly x: number; readonly y: number };
      readonly periodSec: { readonly x: number; readonly y: number };
      readonly phaseY: number;
      readonly nebulaShare: number;
    };
    /** Поле полёта ландшафта (Ф26, STYLE «Ландшафт (Ф26)»): x — от центра HUD-зоны или от её края, y — от верха зоны высотой 540. */
    readonly landscape: {
      readonly vanishPoint: { readonly dx: number; readonly y: number };
      readonly drift: { readonly amplitude: { readonly x: number; readonly y: number } };
      readonly endZone: {
        readonly dxMax: number;
        readonly edgeInset: number;
        readonly yMin: number;
        readonly yMax: number;
        readonly excluded: { readonly fromRightPx: number; readonly yMax: number };
      };
      readonly flyby: { readonly y: Range; readonly sag: Range };
      readonly driftBody: { readonly y: Range; readonly rise: { readonly max: number } };
      readonly fall: { readonly startY: number; readonly endY: number; readonly xInset: number };
    };
  };
  /** Раскладка по форме окна (Ф26, spec «Ориентация»). */
  readonly orientation: {
    readonly landscapeFromAspect: number;
    readonly portraitBelowAspect: number;
    readonly landscape: { readonly height: number; readonly minWidth: number; readonly maxWidth: number; readonly margin: number };
  };
  readonly hit: { readonly minRadiusPx: number };
  readonly spawn: {
    readonly legendChance: number;
    readonly rareChance: number;
    readonly pity: { readonly rareAfterSpawns: number; readonly legendAfterSpawns: number };
    readonly undiscoveredWeight: number;
    /** Дозатор новых видов: пауза после новой карточки, с, по максимальному сектору; 0 — выключен. */
    readonly newCardGapSec: readonly number[];
    readonly rareFindWindowSec: number;
  };
  readonly sectorTempo: {
    readonly spawnIntervalFactor: PerSector;
    readonly lifeFactor: PerSector;
    readonly sizeWeight: Readonly<Record<SizeClass, PerSector>>;
  };
  readonly dust: {
    readonly baseByKind: Readonly<Record<Kind, number>>;
    readonly tierMultiplier: Readonly<Record<Tier, number>>;
    readonly newCardBonus: number;
  };
  readonly discovery: { readonly chargeThreshold: number; readonly lifeFactor: number };
  readonly doubleDust: { readonly multiplier: number; readonly durationSec: number };
  readonly jump: {
    readonly progressTarget: number;
    readonly hyperjumpSec: number;
    readonly flashAlphaMax: number;
    readonly zoomMax: number;
    readonly texturesPerFrame: number;
    readonly bar: JumpBarConfig;
  };
  readonly sectors: readonly SectorConfig[];
  readonly nebula: { readonly blobs: number; readonly blendMode: string; readonly driftPxPerSec: number };
  readonly ads: {
    readonly interstitialPlacements: readonly InterstitialPlacement[];
    readonly requireFirstJump: readonly InterstitialPlacement[];
    readonly lateRewardMs: number;
    /** Ожидание ответа Bridge: до первого события и от loading до открытия, мс. */
    readonly waitMs: { readonly start: number; readonly load: number };
  };
  readonly input: { readonly guardMs: number };
  readonly render: { readonly maxDevicePixelRatio: number };
  readonly particles: {
    readonly max: number;
    readonly halfWhenExhausted: boolean;
    /** Шлейф комет и метеоров (STYLE «Шлейф комет и метеоров», с Ф19). */
    readonly cometTrail: CometTrailConfig;
  };
  readonly backgroundStars: readonly {
    readonly layer: string;
    readonly count: number;
    readonly sizePx: number | readonly number[];
    readonly alpha: number;
    readonly speedFactor: number;
  }[];
  readonly audio: {
    readonly minToneGapMs: number;
    readonly maxVoices: number;
    /** Арпеджио ★★: notes нот пентатоники вверх от текущей, шаг gapMs. */
    readonly legendArp: { readonly notes: number; readonly gapMs: number };
    /** Мелодия тапа (spec «Звук тапа: мелодия»): громкость нот, веса шага ±1 и ±2, сдвиг регистра по размеру в ступенях пентатоники. */
    readonly melody: { readonly gainDb: number; readonly stepWeights: readonly number[]; readonly registerSteps: Readonly<Record<SizeClass, number>> };
    readonly hyperjump: { readonly startSec: number; readonly durationSec: number; readonly fadeOutMs: number };
    readonly slotGainDb: Readonly<Record<string, number>>;
    readonly sparkDelayMs: { readonly rare: number; readonly legend: number };
    /** Нота-акцент редких тел ★ / ★★ (spec «Акцент редких тел»): громкость, дБ. */
    readonly accent: { readonly gainDb: number };
    /** Мотив открытия (spec «Звук открытия»): задержка первой ноты, промежуток между нотами, громкость обеих (дБ). */
    readonly newCard: { readonly delayMs: number; readonly noteGapMs: number; readonly gainDb: number };
    readonly musicCrossfadeMs: number;
    readonly musicLoopFadeMs: number;
    readonly musicPreviewMs: number;
    readonly musicGain: number;
    /** Обработка музыки (STYLE «Обработка на выходе»): high-pass (Q 0,707) и low-shelf. */
    readonly musicFilter: { readonly highpassHz: number; readonly lowShelfHz: number; readonly lowShelfGainDb: number };
    /** Мягкий лимитер на общем выходе (DynamicsCompressor). */
    readonly limiter: { readonly thresholdDb: number; readonly kneeDb: number; readonly ratio: number; readonly attackMs: number; readonly releaseMs: number };
    readonly sfxGain: number;
    /** Затухание голоса эффектов при вытеснении и при тишине вместо обрыва, мс (spec «Звук»; 0 — обрыв). */
    readonly evictFadeMs: number;
    /** Размер буфера Web Audio при создании AudioContext (spec «Звук»). */
    readonly latencyHint: LatencyHint;
  };
  readonly music: { readonly priceLadder: readonly number[]; readonly adUnlockMaxPrice: number };
  readonly release: { readonly sectors: number; readonly maxArchiveBytes: number };
  readonly save: { readonly schemaVersion: number; readonly autosaveSec: number };
  readonly analytics: { readonly performanceSampleSec: number; readonly maxEventsPerMinute: number };
  readonly sim: { readonly tapShare: number; readonly seeds: number; readonly minutes: number };
  readonly calm: {
    readonly count: number;
    readonly idleSec: number;
    readonly whisperEverySec: number;
    readonly minGapSec: number;
    readonly showSec: number;
    readonly fadeMs: number;
    readonly notBeforeFirstCard: boolean;
  };
  readonly balanceTargets: {
    readonly firstTenMinutes: { readonly minutes: number; readonly minCards: number; readonly minSector: number };
  };
  readonly onboarding: {
    readonly firstBodySpeciesId: string;
    /** Первое тело сессии (tapHint): точка в зоне и размер из sizes вида. */
    readonly firstBody: { readonly x: number; readonly y: number; readonly size: SizeClass };
    readonly hints: { readonly jumpBarAtBodies: number; readonly pulseCount: number };
  };
}

export interface Theme {
  readonly id: string;
  /** Справочное имя; на экран идёт t('theme.<id>'). */
  readonly name: string;
  readonly price: number;
  readonly top: string;
  readonly bottom: string;
  readonly particles: string;
  readonly glow: string;
  readonly audio: { readonly lp: number | null };
  readonly mood: string;
}

export interface ThemesFile {
  readonly version: number;
  readonly crossfadeMs: number;
  readonly glowSpot: { readonly blendMode: string; readonly alpha: number; readonly radius: number };
  readonly themes: readonly Theme[];
}

export type LocalizedText = Readonly<Record<Lang, string>>;

/**
 * Трек каталога в бандле: только поля игры (сборка отрезает source, author, file, lite —
 * tools/vite/music-fields.ts). Файл трека: assets/audio/music/<id>.mp3.
 */
export interface MusicTrack {
  readonly id: string;
  readonly name: LocalizedText;
  readonly mood: LocalizedText;
  readonly previewStartSec?: number;
  /** Тоника и лад, «C major» / «A minor» / «C drone» (определяет «Звук»); по нему строится мелодия тапа. */
  readonly key: string;
  /** Строй трека относительно A=440, центы; ноты тапа сдвигаются на столько же (необязательно). */
  readonly tuneCents?: number;
}

export interface MusicFile {
  readonly tracks: readonly MusicTrack[];
}

export type LocaleTable = Readonly<Record<string, string>>;
