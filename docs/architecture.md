# Cosmo Coast — архитектура (контракт для Ф2–Ф9)

Источники: `docs/spec.md` (механика), `docs/STYLE.md` (вид, UI, звук), `CLAUDE.md` (правила). Здесь только устройство кода. Всё, чего нет в этих документах, помечено «Допущение».

## Решено
- Язык: **TypeScript strict** (решение Ильяса, 08.11). `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`; цель ES2022.
- Сборка: Vite, Phaser 3. Тесты: Vitest. Линт: ESLint с `no-restricted-imports` (границы слоёв ниже).
- Холст 540×960, числа только из `config.json`, `themes.json`, `assets/species.json`.
- Звук: только готовые CC0-файлы, синтеза нет (spec, «Звук»).

## Слои и правило зависимостей
```
src/
  core/       чистый TS: без Phaser, DOM, window, Date.now, Math.random. Тестируется в Node.
    catalog/      типы Species, индексы по сектору / тиру / типу
    flight/       формулы z → позиция, масштаб, alpha; радиус зоны попадания; хит-тест
    spawn/        пул по максимальному сектору, броски тира, pity, вес ×3, параметры тела
    economy/      пыль, заряд сверхновой, ×2, бонус карточки
    progression/  полоска прыжка, сектора, покупки, цель прыжка, «редкая находка»
    themes/       список, покупка, применение
    save/         схема v, сериализация, миграции, отбрасывание неизвестных id
    game-core.ts  фасад GameCore: команды -> события
    ports.ts      Rng, Clock
  data/       типизированная загрузка JSON (resolveJsonModule), без логики
  services/   ports.ts (Storage, Ads, Audio) + адаптеры: playgama/, local/ (фолбэк), audio/
  game/       Phaser: scenes/, view/ (BodySprite, HUD), fx/, textures/, audio-map/
  main.ts     composition root: собирает адаптеры, GameCore, запускает Phaser
tests/        зеркалит src/core + data
tools/        assets-gen (есть), sim (Ф3)
```
Зависимости только вниз: `game` -> `core`, `services`, `data`; `services` -> `core` (типы); `core` -> `data` (только типы и константы). `core` не импортирует `phaser`, `game`, `services` (проверяет ESLint). Слой, который нужен `core`, описан интерфейсом в `core/ports.ts`, реализация живёт снаружи.

## Ядро: GameCore
Один объект состояния, меняется только командами `GameCore`. Каждая команда возвращает список событий (`GameEvent[]`); сцены ничего не считают, а реагируют на события.
- Время: `tick(dtMs)` вызывает только `GameScene.update`. Пока открыт атлас, темы, оверлей, пауза или реклама, сцена игры стоит, значит стоят полёт, спавн и таймер ×2 (требование spec «игровое время»).
- Команды: `tick`, `tap(x, y)`, `activateSupernova()` (после награды), `grantRewarded(kind)`, `buySector(id)`, `startJump()`, `buyTheme(id)`, `applyTheme(id)`, `markCardSeen(id)`, `toggleSound()`, `snapshot()`, `load(save)`.
- События: `BodySpawned`, `BodyPopped { id, speciesId, dust, charge, isNewCard }`, `CardUnlocked`, `DustChanged`, `ChargeFull`, `JumpReady`, `JumpStarted`, `SectorBought`, `ThemeChanged`, `SupernovaWave`, `DoubleDustChanged`. Список расширяет Ф3, контракт — «команда -> события, без побочных эффектов».
- Тело описывает `BodySpec`: `speciesId`, `paletteIndex`, `size`, конечная точка E, `lifeSec`, вращение (знак и скорость, `0` для кометы, метеора и корабля), спутники (число и параметры). Позицию, масштаб и alpha в кадре считает `flight` по `z = t / life`, поэтому вид и тесты используют одни формулы.
- Тап: `tap(x, y)` ищет ближайшее к игроку тело (больший `z`) в зоне попадания `max(36, hit_r/100 × сторона бокса)`; центр зоны — `hx,hy` у комет и метеоров. Тап по HUD до `tap` не доходит (см. «Ввод»).
- Случайность и время только через порты `Rng` и `Clock`. В тестах и `sim` подставляется seeded-генератор; в игре `Math.random` и `performance.now` внутри адаптеров.
- Pity и счётчики сессии живут в `GameCore`, в сейв не пишутся (spec). Сейв: `core/save` собирает и разбирает JSON схемы `v`, неизвестные id игнорирует.

## Порты (services/ports.ts)
- `StoragePort { load(): Promise<string | null>; save(json: string): Promise<void> }`. Адаптеры: Playgama Bridge storage (единственный в игре) и `MemoryStorage` для тестов и `sim`. `localStorage`, `sessionStorage`, IndexedDB и cookies в коде игры запрещены (Playgama 3.2.1; ESLint `no-restricted-globals`).
- `AdsPort { isRewardedAvailable(): boolean; showInterstitial(): Promise<AdResult>; showRewarded(): Promise<RewardedResult> }`. Награда выдаётся только после `RewardedResult.ok`, отказ и ошибка ничего не меняют; недоступна реклама — кнопка скрыта. Когда interstitial реально показывается, решает Bridge (своих таймеров и счётчиков нет, SDK Required step 7); игра вызывает `showInterstitial()` на каждом «Лететь» и продолжает прыжок при любом исходе, placement берётся из `config.json → ads.interstitialPlacement`.
- `AudioPort { play(slot: SoundSlot, opts?): void; setMusic(trackId: string | null, opts?: { fadeMs?: number }): void; previewMusic(trackId: string): void /* 15 с с `previewStartSec` трека */; stopPreview(): void; setMuted(muted: boolean): void; setPlatformAudio(enabled: boolean): void; pauseAll(reason: SilenceReason): void; resumeAll(reason: SilenceReason): void }`, где `SilenceReason = 'ad' | 'platform' | 'hidden'`. Музыка — состояние, а не событие, поэтому отдельный `setMusic`. Слоты эффектов — `docs/requests/to-audio.md`, каталог музыки — `music.json`.
- Адаптер аудио (`services/audio/`) держит единый `VolumeController`: звук есть, только пока нет ни одной причины тишины (игрок через `setMuted`, платформа через `setPlatformAudio`, пауза платформы, реклама, скрытая вкладка; spec, «Звук»). Музыка стримится через `HTMLAudioElement`, подключённый к общему `AudioContext` (громкость и фильтр темы `audio.lp` — узлами `GainNode` и `BiquadFilterNode`, это же работает на iOS); эффекты — буферы. Один активный поток музыки, превью использует его же, возврат после превью — кроссфейдом.
- Playgama Bridge подключается только в `services/playgama/`. **Решено Claude 08.11 (по wiki Playgama):** пакет `@playgama/bridge` из npm с Vite-плагином `playgamaBridge({ mode: 'local' })` (самодостаточная сборка: внешних скриптов нет, чек-лист 1.2.5), SDK — первый скрипт в `<head>`, `bridge.initialize()` завершается до загрузки движка и ассетов, `public/playgama-bridge-config.json` лежит рядом с `index.html` (без него автопроверка сборки падает), `base: './'`. `platform.sendMessage('game_ready')` — когда на экране первый играбельный кадр, не на загрузочном экране.
- Реклама: перед показом `AdFlow` ставит игру на паузу и выключает звук, после — восстанавливает (spec).

## Игровой слой (Phaser)
- Сцены: `BootScene` (шрифт через `document.fonts.load`, JSON, прогрев текстур сектора 1 — 16 штук), `GameScene` (полёт, FX, ввод), `HudScene` (параллельно, поверх), `AtlasScene`, `ThemesScene`, `JumpOverlayScene`, `PauseScene` (запускаются поверх, `GameScene` ставится на паузу).
- Ввод: `HudScene` выше `GameScene`. `GameScene` игнорирует тап, если под курсором есть объект HUD (проверка `currentlyOver`), поэтому кнопка приоритетнее тела под ней. Допущение: схема через `currentlyOver`, детали уточняет Ф4.
- Текстуры: `TextureFactory` подставляет `{base} {light} {dark} {glow}` в SVG, ключ `speciesId:paletteIndex`, создаёт лениво. Очередь с бюджетом 4 текстуры за кадр: на загрузке (сектор 1) и во время гиперпрыжка (новый пул). Силуэт закрытой карточки строится из текстуры вида (однотонная заливка `#1B2250`); выгрузки текстур нет.
- Лимиты: ≤7 тел, пул частиц ≤300 (при исчерпании новые рождаются вполовину), 98 фоновых звёзд одним батчем отдельно.
- Звук: `audio-map` переводит события ядра в слоты `AudioPort` (тип тела, ★, ★★, UI): не чаще 1 тона на 60 мс (`minToneGapMs`), в волне сверхновой интервал `supernovaToneIntervalMs` без паузы 60 мс, не более 6 голосов; задержки искр из `audio.sparkDelayMs`.
- Локализация (spec, «Язык»): `src/i18n` отдаёт `t(key)`; язык один раз из `platform.language` (через порт платформы), запасной `en`; строки — `locales/en.json`, `locales/ru.json`, названия и метки треков — `{ru, en}` в `music.json`. Строк интерфейса в коде нет; тест проверяет, что ключи `en` и `ru` совпадают.
- Размер, шрифт, цвета, раскладка HUD — по `docs/STYLE.md`; в коде нет магических чисел, только ссылки на конфиг и константы раскладки (допущение: раскладка живёт в `game/layout.ts`, потому что это геометрия сцены, а не баланс).

## Данные и проверки
- Типы данных лежат в `src/data/types.ts`; JSON импортируется как есть. Валидатора в рантайме нет (лишний вес), вместо этого `tests/data.test.ts` проверяет: `music.json` (1 ≤ треков ≤ длины `music.priceLadder`, id уникальны, `previewStartSec` если задан — число ≥ 0, первый трек бесплатен, файл каждого трека есть в `assets/audio/music/`, `name`/`mood` с `ru` и `en`),  50 видов, 34 / 13 / 3 по тирам, 8+9+10+11+12 по секторам, `hit_r`, `sizes`, наличие палитр и SVG-файла у каждого id, согласованность `config.sectors` с `species.json`, цены тем и яркость фонов ≤ 0.12.
- Допущение: `config.json` и `themes.json` лежат в корне, в сборку копируются как есть и крутятся без правок кода (spec).
- Правило изменений: баланс правится в данных, механика — сначала в `docs/spec.md`, потом в коде.

## Команды (ведёт Claude Code с Ф2)
| Команда | Что делает |
|---|---|
| `npm run dev` | Vite dev-сервер; dev-панель (ускоритель ×10 для пыли и спавна, сброс сейва) только при `import.meta.env.DEV` или `?dev=1` |
| `npm run build` | продакшн-сборка, `base: './'` (допущение: Playgama принимает архив с относительными путями, уточняет Ф9) |
| `npm run check` | `tsc --noEmit` + `eslint` + `vitest run` (включая проверку данных) |
| `npm run sim` | Ф3: headless-симулятор на `GameCore` с seeded `Rng`, печатает темп по секторам и темам (проверка оценки из spec) |

## Соответствие фазам
| Фаза | Что входит из этой архитектуры |
|---|---|
| Ф2 | каркас Vite + Phaser + TS strict, ESLint с границами слоёв, `npm run check`, `main.ts`, `BootScene` |
| Ф3 | весь `core/` и `data/`, порты `Rng` и `Clock`, тесты, `sim`, схема сейва |
| Ф4 | `GameScene` и `HudScene` на плейсхолдерах, ввод, полёт, лопание, пыль |
| Ф5 | `AtlasScene`, `ThemesScene`, силуэты, вкладки, скролл |
| Ф6 | `JumpOverlayScene`, гиперпрыжок, сектора, сверхновая, ×2, `AdsPort` с заглушкой |
| Ф7 | `TextureFactory` с настоящими SVG, прогрев, замер памяти |
| Ф8 | `AudioPort`, `audio-map`, подключение CC0-файлов |
| Ф9 | адаптеры Playgama: storage, реклама, `AdFlow` |

## Открыто
- Детали API Bridge (события, safe area) — по `get_bridge_sdk_docs` в Ф9; пакет и формат архива решены (см. «Порты»).
- Точная схема `currentlyOver` и отдельный слой ввода — Ф4.
- Список событий `GameCore` расширяется в Ф3 по мере тестов.
