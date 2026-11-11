// Палитра UI по ролям, шрифт и визуальные числа FX (docs/STYLE.md: «Палитра по ролям», «Шрифт», «Язык форм»,
// «Лопание (FX)», «UI», «Радиус диска»). Не зависит от темы. Числа баланса здесь не живут (они в config.json).

export const UI_COLOR = {
  text: '#F4F6FF',
  textMuted: '#A9B1E0',
  textOnAccent: '#0B1026',
  surface: '#161B3F',
  surface2: '#232A5E',
  accent: '#7EE8FF',
  accent2: '#B58CFF',
  success: '#6BE3A0',
  dust: '#FFD36B',
  rare: '#FF7AD9',
  dot: '#FF5A5A',
  shade: '#0B1026',
  white: '#FFFFFF',
  dim: '#05060F',
} as const;

/** Поверхность панелей и кнопок (α .85), обводка UI 3 px белая α .25 (STYLE, «Язык форм»). */
export const UI_SURFACE = { alpha: 0.85, strokePx: 3, strokeAlpha: 0.25, panelRadius: 16 } as const;

export const FONT_FAMILY = 'Nunito';
export const FONT_WEIGHT = 800;

/** Размеры шрифта в логических px холста 540×960: S — подписи, M — кнопки и названия, L — заголовки. */
export const FONT_SIZE = { S: 20, M: 30, L: 44 } as const;

/** CSS-строка шрифта для document.fonts.load и стиля текста Phaser. */
export function fontSpec(sizePx: number): string {
  return `${FONT_WEIGHT} ${sizePx}px ${FONT_FAMILY}`;
}

/** Тела (STYLE «Язык форм», «Радиус диска», «Правила для кода»): сам рисунок — SVG, здесь только числа для кода. */
export const BODY_LOOK = {
  /** Радиус диска в единицах бокса 100: правило 20–30 (STYLE, «Радиус диска»). */
  discRadius: { min: 20, max: 30 },
  /** Исключения STYLE «Радиус диска (исключения)». Головы комет 13–19 берутся из hit_r вида. */
  discRadiusById: { 'star-blue': 10, 'star-pulsar': 8, blackhole: 15, 'planet-ring': 20 } as Readonly<Record<string, number>>,
  cometHead: { min: 13, max: 19 },
  /** Направление хвоста в текстуре: вверх-влево (spec, «Тело и параметры»). */
  tailTextureDeg: 225,
  /** Спутник moon (STYLE, «Правила для кода»): орбита 38–46 ед., период 4–6 с; размер — допущение. */
  moon: { orbit: { min: 38, max: 46 }, periodSec: { min: 4, max: 6 }, radius: 7 },
  /**
   * Кольцо-подсветка тела награды («Редкая находка», «Новый вид»; STYLE, HUD — строка «Новый вид»):
   * спрайт ring-shock вокруг тела, пульс размера и яркости. Числа — Допущение Ф10а (в STYLE их нет).
   */
  highlight: { color: UI_COLOR.dust, scale: { min: 1.15, max: 1.3 }, alpha: { min: 0.55, max: 0.95 }, periodMs: 900 },
} as const;

/** Шлейф комет и метеоров (STYLE «Шлейф комет и метеоров»): числа, которых нет в config.json. */
export const TRAIL_LOOK = {
  /** Доля точек `dot` среди частиц шлейфа (остальное — `sparkle4`): ≈ 2/3. */
  dotShare: 2 / 3,
  /** Второй цвет частиц метеора вместо `glow` палитры. */
  meteorAmber: '#FFD36B',
  /** Радиус рождения от радиуса головы (`hit_r` в единицах бокса): частицы сыплются из головы, не с края зоны. */
  spawnRadiusShare: 0.6,
} as const;

/** Лопание (STYLE, «Лопание (FX)»). */
export const FX = {
  bodyPop: { scale: 1.25, ms: 90 },
  flash: { scaleTo: 1.2, ms: 120, color: '#FFFFFF', baseSizePx: 160 },
  spark: { speedPx: { min: 180, max: 320 }, lifeMs: 450, whiteMix: 0.3, metalWhiteMix: 0.6, sizePx: 12, drag: 0.92 },
  streak: { speedPx: { min: 140, max: 260 }, lifeMs: 450, lengthPx: 34 },
  chunk: { speedPx: { min: 80, max: 200 }, lifeMs: 600, sizePx: 14 },
  ring: { scaleFrom: 0.3, scaleTo: 2.2, strokeFrom: 6, strokeTo: 1, alphaFrom: 0.6, ms: 350 },
  sparkle: { ms: 300, sizePx: 90, spinDeg: 90 },
  dust: { color: UI_COLOR.dust, sizePx: 6, flyMs: 500, arcPx: 80 },
  rare: { color: UI_COLOR.rare, ringDelayMs: 80, sparkMultiplier: 2, dust: 12, shake: { px: 4, ms: 150 }, vignetteAlpha: 0.06 },
  legend: { color: UI_COLOR.dust, ringDelayMs: 160, shake: { px: 4, ms: 200 }, vignetteAlpha: 0.1 },
  /** Виньетка вспыхивает и гаснет за это время. Допущение (Ф4). */
  vignetteMs: 400,
} as const;

/** Пульс подсказок: scale 1→1.1→1 за 0.9 с (STYLE, «UI»). */
export const PULSE = { amplitude: 0.1, periodMs: 900 } as const;

/** Подсказка-палец: рука 96 px качается ±12 px по Y; период качания и ряби — допущение (Ф4). */
export const HAND_HINT = { sizePx: 96, swingPx: 12, swingPeriodMs: 1200, rippleMs: 1200, rippleMaxScale: 1.8 } as const;

/** Тост: показ 2 с, въезд сверху 200 мс; уход 200 мс — допущение (Ф4). */
export const TOAST = { durationMs: 2000, enterMs: 200, leaveMs: 200, enterFromPx: 40 } as const;

/** Кольцо заряда «Нового вида»: пульс полного заряда scale 1→1.08 за 0.9 с. */
export const CHARGE_RING = { trackAlpha: 0.2, fullPulse: 0.08, fullPeriodMs: 900 } as const;

/** Затемнение паузы (как у оверлея прыжка, STYLE «UI»). */
export const PAUSE_DIM = { color: UI_COLOR.dim, alpha: 0.72 } as const;

/** Экраны «Атлас» и «Темы» (STYLE, «Атлас», «Вкладка «Музыка»»). */
export const SCREEN_COLOR = {
  dim: { color: UI_COLOR.dim, alpha: 0.92 },
  cardClosed: '#0E1230',
  silhouette: '#1B2250',
  question: '#8890C8',
  questionAlpha: 0.7,
  trackName: '#E8F0FF',
  trackMood: '#8890C8',
} as const;

export const CARD_STROKE_PX = 3;
/** Кроссфейд смены темы и туманности сектора, мс (themes.json → crossfadeMs; для туманности — STYLE «Гиперпрыжок»). */
export const NEBULA_FADE_MS = 400;

/** Карточка с NEW считается просмотренной, когда целиком на экране столько мс (допущение Ф5). */
export const CARD_SEEN_DWELL_MS = 1200;

/** Гиперпрыжок (STYLE, «Гиперпрыжок, 1.5 с»): таблица по времени, мс от начала при эталонных 1500 мс. Числа вида — здесь, α вспышки и zoom — config.jump. */
export const HYPERJUMP = {
  referenceMs: 1500,
  accelEndMs: 300,
  cruiseEndMs: 1000,
  flashPeakMs: 1100,
  flashEndMs: 1200,
  labelFadeOutMs: 1350,
  streakMax: 14,
  speedMax: 12,
  glowAlpha: 0.55,
  vignetteAlpha: 0.35,
  /** Базовая длина штриха ×1, px: у точки это её диаметр, но не меньше этого. */
  streakBasePx: 4,
  glowSizePx: 720,
  labelFontSize: 44,
  labelY: 400,
} as const;

/** Вспышка glow (лопание, гиперпрыжок): спрайт кладётся дважды в ADD — у glow.svg центр α ≈ .5 (STYLE «Иконки UI»). */
export const GLOW_LAYERS = 2;

/**
 * Спокойная фраза (STYLE, «Спокойная фраза»): в полёте y=738, под надписью прибытия +56 px, на паузе y=680,
 * на загрузке под посылкой (размер 20, α .6). Времена — config.calm.
 */
export const CALM = {
  color: '#E8F0FF',
  alpha: 0.7,
  fontSize: 22,
  wrapWidth: 480,
  lineSpacing: 4,
  risePx: 8,
  flightY: 738,
  arrivalDy: 56,
  pauseY: 680,
  boot: { y: 506, fontSize: 20, alpha: 0.6 },
} as const;

/** Оверлей прыжка (STYLE, «UI → Оверлей прыжка»). */
export const JUMP_OVERLAY = {
  dim: { color: UI_COLOR.dim, alpha: 0.72 },
  appearScaleFrom: 0.9,
  appearMs: 200,
} as const;

/** Кнопка «Поехали!» в строке сектора: пульс 1→1.06 за 0.9 с (STYLE, «Атлас»). */
export const GO_PULSE = { amplitude: 0.06, periodMs: 900 } as const;
