# Cosmo Coast — архитектура (контракт для Ф2–Ф9)

Источники: `docs/spec.md` (механика), `docs/STYLE.md` (вид, UI, звук), `CLAUDE.md` (правила). Здесь только устройство кода. Всё, чего нет в этих документах, помечено «Допущение».

## Решено
- Язык: **TypeScript strict** (решение Ильяса, 08.11). `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`; цель ES2022.
- Сборка: Vite, Phaser 3. Тесты: Vitest. Линт: ESLint с `no-restricted-imports` (границы слоёв ниже).
- Холст 540×960, числа только из `config.json`, `themes.json`, `assets/species.json`.
- Звук: только готовые CC0-файлы (запись или обработка в редакторе допустима, синтез кодом и ИИ нет; spec, «Звук»).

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
    music/        каталог, покупка, выбор трека (поле `music` сейва)
    onboarding/   подсказки tapHint / atlasHint / jumpHint, флаги atlasDone и firstJump
    goals/        счётчики «N/K» по сектору и «N/M» по `release.sectors`
    ads/          interstitial-gate: звать ли рекламу в данном месте (без таймеров)
    tempo/        множители `sectorTempo` по максимальному открытому сектору
    save/         схема v, сериализация, миграции, отбрасывание неизвестных id
    game-core.ts  фасад GameCore: команды -> события
    ports.ts      Rng, Clock
  data/       типизированная загрузка JSON (resolveJsonModule), без логики
  services/   ports.ts (Storage, Ads, Audio, Analytics, Platform) + адаптеры: playgama/, local/ (фолбэк), audio/
  game/       Phaser: scenes/, view/ (BodySprite, HUD), fx/, textures/, audio-map/
  main.ts     composition root: собирает адаптеры, GameCore, запускает Phaser
tests/        зеркалит src/core + data
tools/        assets-gen (есть), sim (Ф3)
```
Зависимости только вниз: `game` -> `core`, `services`, `data`; `services` -> `core` (типы); `core` -> `data` (только типы и константы). `core` не импортирует `phaser`, `game`, `services` (проверяет ESLint). Слой, который нужен `core`, описан интерфейсом в `core/ports.ts`, реализация живёт снаружи.

## Ядро: GameCore
Один объект состояния, меняется только командами `GameCore`. Каждая команда возвращает список событий (`GameEvent[]`); сцены ничего не считают, а реагируют на события.
- Время: `tick(dtMs)` вызывает только `GameScene.update`. Пока открыт атлас, темы, оверлей, пауза или реклама, сцена игры стоит, значит стоят полёт, спавн и таймер ×2 (требование spec «игровое время»).
- Команды (с Ф3, полная таблица с событиями — `reports/F3.md`): `tick(dtMs)`, `tap(x, y)`, `grantRewarded(reward)`, `activateSupernova()`, `openJumpOverlay()`, `dismissJumpOverlay()`, `startJump()`, `openAtlas()`, `closeAtlas()`, `buySector(id)`, `flyToBoughtSector()` (с Ф6, вариант B: прыжок по кнопке «Поехали!» в строке купленного сектора; `closeAtlas()` больше не прыгает), `markCardSeen(id)`, `closeThemes()`, `buyTheme(id)`, `applyTheme(id)`, `buyTrack(id)`, `selectTrack(id)`, `toggleSound()`, `load(json)`; без событий: `snapshot()`, `serialize()`, `hasUnsavedChanges()`, `markSaved()`; запросы для сцен: `status()`, `frames()`, `sectorRows()`, `themeItems()`, `trackItems()`, `unseenIds()` (id непросмотренных карточек для NEW и точек на чипах, с Ф5). Данные приходят в `GameCore` явно (`GameData`).
- События (`core/events.ts`): `BodySpawned`, `BodyExpired`, `BodyPopped`, `CardUnlocked`, `CardSeen`, `SectorCompleted`, `AtlasComplete`, `DustChanged`, `ChargeChanged`, `ChargeFull`, `JumpProgressChanged`, `JumpReady`, `JumpOverlayClosed`, `JumpStarted { via: bar | purchase }`, `JumpCompleted`, `SectorBought`, `RareFindArmed`, `ThemeUnlocked`, `ThemeChanged`, `TrackUnlocked`, `TrackChanged`, `SupernovaWave`, `SupernovaWaveEnded`, `DoubleDustChanged`, `HintShown`, `HintDismissed`, `AtlasOpened`, `InterstitialGate { placement, call }`, `SoundChanged`, `SaveRequested`, `StateLoaded`, `CommandRejected`. Контракт — «команда -> события, без побочных эффектов». Покупка темы или трека сразу применяет его.
- **Траектории (с Ф6б):** `core/flight/patterns/` — по одной чистой функции на траекторию (`depth`, `flyby`, `fall`, `drift`): параметры при спавне (`BodySpec.path`) → кадр по прогрессу `u = t / life` (позиция, `z`, масштаб, alpha, направление движения); тип → траектория из `config.flight.patternByKind`. Блуждающая V — чистая функция игрового времени (`core/flight/vanishing.ts`), ядро отдаёт текущую V в `status()`/кадре для фона.
- Тело описывает `BodySpec`: `speciesId`, `paletteIndex`, `size`, конечная точка E, `lifeSec`, вращение (знак и скорость, `0` для кометы, метеора и корабля), спутники (число и параметры). Позицию, масштаб и alpha в кадре считает `flight` по `z = t / life`, поэтому вид и тесты используют одни формулы.
- Тап: `tap(x, y)` ищет ближайшее к игроку тело (больший `z`) в зоне попадания `max(36, hit_r/100 × сторона бокса)`; центр зоны — `hx,hy` у комет и метеоров. Тап по HUD до `tap` не доходит (см. «Ввод»).
- Случайность и время только через порты `Rng` и `Clock`. В тестах и `sim` подставляется seeded-генератор; в игре `Math.random` и `performance.now` внутри адаптеров.
- Pity и счётчики сессии живут в `GameCore`, в сейв не пишутся (spec). Сейв: `core/save` собирает и разбирает JSON схемы `v`, неизвестные id игнорирует.

## Текстуры (с Ф7)
- `game/textures/`: SVG импортируются строками (`?raw`), палитра подставляется чистой функцией, ключ кеша «вид:палитра»; растеризация через очередь `RasterQueue` с приоритетами (стартовый набор → прогрев нового сектора на `JumpStarted`/`SectorBought` → ленивые по первому спавну → фоновая догрузка пула после `game_ready`), не больше 4 текстур за кадр. Очередь и кеш тикают глобально (`store.tick()` в `PRE_STEP` игры). Тело скрыто, пока его текстура не готова. Выгрузки нет.

## Порты (services/ports.ts)
- С Ф4 в `ports.ts` есть `AdsPort`, `AudioPort`, `AdResult`, `SilenceReason` (форма по разделу ниже, принята); `SoundSlot` с Ф8 — 14 слотов `SOUND_SLOTS` (`docs/requests/to-audio.md`; файла `pop-legend` нет). Адаптеры игры: `services/random/math-rng.ts`, `services/clock/perf-clock.ts`, заглушки `services/stub/`. Dev-доступ `window.__cosmoGame`/`__cosmoFrames` — только `import.meta.env.DEV`, в сборке его нет (проверка grep по `dist/`).
- `PlatformPort { language(): string; gameReady(): void; isAudioEnabled(): boolean; onAudioStateChanged(cb): void; onPauseStateChanged(cb): void }` (с Ф2; `gameReady` с Ф7 — один раз на первом играбельном кадре после стартовых текстур; три метода звука и паузы с Ф8, заглушка хранит подписки; в Ф9 адаптер Bridge: `platform.language`, `isAudioEnabled`, `AUDIO_STATE_CHANGED`, `PAUSE_STATE_CHANGED`, по нужде `device.safeArea`). В Ф2 заглушка возвращает `'en'`; в dev параметр `?lang=ru|en` (только `import.meta.env.DEV`).
- `StoragePort { load(): Promise<string | null>; save(json: string): Promise<void> }`. Сохраняем по триггерам из spec («Сохранения»), в том числе `flush` до и после рекламы и на паузе платформы; запись склеивается, если с прошлой не прошло `save.autosaveSec` (кроме ключевых событий). Форма результата `storage.get` для массива ключей в wiki не описана: адаптер принимает и массив значений, и объект «ключ → значение»; `tryParseJson` передаётся явно; отсутствующий ключ (`null`) — новый игрок. Адаптеры: Playgama Bridge storage (единственный в игре) и `MemoryStorage` для тестов и `sim`. `localStorage`, `sessionStorage`, IndexedDB и cookies в коде игры запрещены (Playgama 3.2.1; ESLint `no-restricted-globals`).
- `AdsPort { isRewardedAvailable(): boolean; showInterstitial(): Promise<AdResult>; showRewarded(): Promise<RewardedResult> }`. Награда выдаётся только после `RewardedResult.ok`, отказ и ошибка ничего не меняют; недоступна реклама — кнопка скрыта. Когда interstitial реально показывается, решает Bridge (своих таймеров и счётчиков нет, SDK Required step 7); игра вызывает `showInterstitial()` в паузах из `config.json → ads.interstitialPlacements` (`jump`, `atlasClose`, `themesClose`; закрытие атласа после покупки сектора рекламы не вызывает; места из `ads.requireFirstJump` молчат, пока в сейве нет флага `firstJump`) и продолжает при любом исходе. Решение «звать ли рекламу» — чистая функция `core/ads/interstitial-gate.ts` (`placement`, флаги, «только что куплен сектор» → да/нет), без таймеров. Методы показа Bridge возвращают `void`, результат приходит событиями, и порядок `closed` / `rewarded` не гарантирован (проверено на Bridge 2.4.0, `docs/playgama.md`, §3). Поэтому адаптер: (1) ждёт после `closed` окно `ads.lateRewardMs` и выдаёт награду, только если пришло состояние `rewarded`; (2) после любой рекламы сам возобновляет цикл Phaser и звук (реклама забирает фокус окна, флаг паузы снимается только на `window.focus`), награда ставится в очередь и применяется, когда сцена снова активна; (3) пишет журнал `[bridge-ads]` (состояния рекламы, паузы платформы, видимости страницы) в консоль и dev-панель; (4) возвращает исход `watched | closed | unavailable | error`, любой, кроме `watched`, ничего не отнимает.
- `AudioPort { play(slot: SoundSlot, opts?): void; setMusic(trackId: string | null): void /* кроссфейд audio.musicCrossfadeMs */; previewMusic(trackId: string): void /* audio.musicPreviewMs с previewStartSec трека */; stopPreview(): void; previewStatus(): PreviewStatus /* для дуги загрузки */; setMuted(muted: boolean): void; setPlatformAudio(enabled: boolean): void; pauseAll(reason: SilenceReason): void; resumeAll(reason: SilenceReason): void }`, где `SilenceReason = 'ad' | 'platform' | 'hidden' | 'pause'` (`pause` — экран паузы игры, с Ф8). Что звучит, решает один `AudioDirector` (`game/audio-map/`: чистая `audio-map`, `ToneGate`, `VoicePool`); звук гиперпрыжка — по сигналу сцены `hyperjumpStart` (первый кадр анимации, после рекламы), а не по команде ядра. Музыка — состояние, а не событие, поэтому отдельный `setMusic`. Слоты эффектов — `docs/requests/to-audio.md`, каталог музыки — `music.json`.
- Адаптер аудио (`services/audio/`) держит единый `VolumeController`: звук есть, только пока нет ни одной причины тишины (игрок через `setMuted`, платформа через `setPlatformAudio`, пауза платформы, реклама, скрытая вкладка; spec, «Звук»). Музыка стримится через две постоянные деки `HTMLAudioElement → MediaElementSource → GainNode` в контексте Phaser (Ф8): при смене трека у свободной деки меняется `src`, число элементов не растёт; кроссфейд и плавный повтор считает кадр игры. Превью ставит деку текущего трека на паузу и возвращает с того же места. Эффекты — буферы в одном формате (`canPlayType`: OGG, иначе MP3). Фильтр темы `audio.lp` — в «Отложено» spec. Автопауза Phaser по фокусу выключена: видимостью управляет только `VolumeController`.
- Playgama Bridge подключается только в `services/playgama/`. **Решено Claude 08.11 (по wiki Playgama):** пакет `@playgama/bridge` из npm с Vite-плагином `playgamaBridge({ mode: 'local' })` (самодостаточная сборка: внешних скриптов нет, чек-лист 1.2.5), SDK — первый скрипт в `<head>`, `bridge.initialize()` завершается до загрузки движка и ассетов, `public/playgama-bridge-config.json` лежит рядом с `index.html` (без него автопроверка сборки падает), `base: './'`. `platform.sendMessage('game_ready')` — когда на экране первый играбельный кадр, не на загрузочном экране.
- Реклама: перед показом `AdFlow` сохраняет сейв, ставит игру на паузу и выключает звук, после — снова сохраняет и восстанавливает (spec). Пауза и звук на время рекламы приходят через общие `PAUSE_STATE_CHANGED` и `AUDIO_STATE_CHANGED` (одно место подписки в адаптере аудио и в `AdFlow`); на старте проверяется `interstitialState`, и если он `opened`, звук сразу выключен.
- `AnalyticsPort { send(name: string, data?: Record<string, string | number | boolean>): void }`. Адаптер Bridge вызывает `bridge.analytics.send` и глотает любые ошибки; на `localhost`, `file://` и вне Playgama вызовы ничего не делают. Версия игры: `bridge.gameVersion = <версия из package.json>`. Внешней аналитики нет.
- Bridge: версия не ниже 2.3.0, закрепить в `package-lock.json`; `playgama-bridge.js` кладётся в сборку без правок (лицензия LGPL-3.0-or-later, упомянуть в `docs/CREDITS.md`). Минимум `public/playgama-bridge-config.json`: `{ "device": { "useBuiltInOrientationPopup": true, "supportedOrientations": ["portrait"] } }`; рекламные настройки по умолчанию не менять. Сбой или молчание `initialize` (таймаут ≈8 с) игру не роняет: старт на безопасных значениях. Подгрузка после `game_ready` (сектора, музыка) сопровождается сообщениями платформы `in_game_loading_started` / `in_game_loading_stopped` (точный вызов проверить по `get_bridge_sdk_docs`).

## Игровой слой (Phaser)
- Сцены: `BootScene` (шрифт через `document.fonts.load`, JSON, прогрев текстур сектора 1 — 16 штук), `GameScene` (полёт, FX, ввод), `HudScene` (параллельно, поверх), `AtlasScene`, `ThemesScene`, `JumpOverlayScene`, `PauseScene` (запускаются поверх, `GameScene` ставится на паузу).
- Ввод: `HudScene` выше `GameScene`. Кнопки HUD — невидимые зоны (`Zone`, у паузы, звука и сверхновой круглые); `GameScene` отбрасывает тап, если `HudScene.input.hitTestPointer(pointer)` попадает в зону HUD или работает `InputGuard` (плюс `globalTopOnly` Phaser); кнопки — через модель `ButtonPress` (по отпусканию на той же кнопке). Зона скрытой кнопки выключена; зона полоски «до прыжка» включается только при полной полоске (решено Claude по вопросу 9 Ф4). Вся рассылка команд и событий — через `game/session.ts` (`GameSession.run`), там же общий `InputGuard` и часы. Схема принята по Ф4. Тело — по `pointerdown`, кнопка — по `pointerup` на той же кнопке; после закрытия экрана поверх игры и после рекламы общий `InputGuard` (в `game/`) глушит ввод на `input.guardMs` (spec, «Управление»; решено Claude 09.11). Тосты не интерактивны.
- Экран (с Ф2, решено Claude): `Scale.NONE` + свой контроллер `game/view/screen-fit.ts` — холст = round(окно × min(DPR, `config.render.maxDevicePixelRatio`)) пикселей, пересчёт на `resize` и на смену DPR; камера вписывает зону 540×960 по центру (`view/viewport.ts`), фон тянется на видимую область. Видимое поведение = `Scale.EXPAND` + автоцентр, но без пересэмплирования.
- Текст UI — только `game/view/crisp-text.ts` (`CrispText`): растр в пикселях холста, угол на целом пикселе. Голый `add.text` в сценах не используем.
- Текстуры: `TextureFactory` подставляет `{base} {light} {dark} {glow}` в SVG, ключ `speciesId:paletteIndex`, создаёт лениво. Очередь с бюджетом 4 текстуры за кадр: на загрузке (сектор 1) и во время гиперпрыжка (новый пул). Силуэт закрытой карточки строится из текстуры вида (однотонная заливка `#1B2250`); выгрузки текстур нет.
- Лимиты: ≤7 тел, пул частиц ≤300 (при исчерпании новые рождаются вполовину), 98 фоновых звёзд одним батчем отдельно.
- Звук: `audio-map` переводит события ядра в слоты `AudioPort` (тип тела, ★, ★★, UI): не чаще 1 тона на 60 мс (`minToneGapMs`), в волне сверхновой шаг `supernova.popIntervalMs` без паузы 60 мс, не более 6 голосов; задержки искр из `audio.sparkDelayMs`.
- Локализация (spec, «Язык»): `src/i18n` отдаёт `t(key)`; язык один раз из `platform.language` (через порт платформы), запасной `en`; строки — `locales/en.json`, `locales/ru.json`, названия и метки треков — `{ru, en}` в `music.json`. Строк интерфейса в коде нет; тест проверяет, что ключи `en` и `ru` совпадают. Названия секторов и тем в `config.json`/`themes.json` и видов в `species.json` справочные (русские), на экран всё идёт через `t('sector.N')`, `t('theme.<id>')`, `t('species.<id>')`; названия треков берутся из `music.json` (`{ru, en}`).
- Размер, шрифт, цвета, раскладка HUD — по `docs/STYLE.md`; в коде нет магических чисел, только ссылки на конфиг и константы раскладки (допущение: раскладка живёт в `game/layout.ts`, потому что это геометрия сцены, а не баланс).

## Аналитика
События `AnalyticsPort` (имена в `snake_case`, данные плоские; допущение: список можно сузить в Ф9): `load_stage { stage, ms }` (этапы загрузки до `game_ready`), `tutorial_step { step }` (`step` = `tap`, `atlas`, `jump`: три подсказки обучения), `sector_jump { from, to, via }` (`via` = `bar` или `purchase`), `species_found { id, tier }`, `ad_finished { placement, result }`, `rewarded_offered { kind }`, `music_unlocked { id }`, `theme_unlocked { id }`, `performance_sample { fps, bodies, particles }` раз в `analytics.performanceSampleSec`. Не больше 15 событий в минуту в среднем, персональных данных нет. Остальные события — по необходимости с обновлением этого списка.

## Данные и проверки
- Типы данных лежат в `src/data/types.ts`; JSON импортируется как есть. Валидатора в рантайме нет (лишний вес), вместо этого `tests/data.test.ts` проверяет: `music.json` (1 ≤ треков ≤ длины `music.priceLadder`, id уникальны, `previewStartSec` если задан — число ≥ 0, первый трек бесплатен, файл каждого трека есть в `assets/audio/music/`, `name`/`mood` с `ru` и `en`),  50 видов, 34 / 13 / 3 по тирам, 8+9+10+11+12 по секторам, `hit_r`, `sizes`, наличие палитр и SVG-файла у каждого id, согласованность `config.sectors` с `species.json`, цены тем и яркость фонов ≤ 0.12. С 09.11 (решено Claude) ещё: массивы `sectorTempo` (`spawnIntervalFactor`, `lifeFactor`, `sizeWeight.S/M/L`) длиной ровно в число секторов, значения > 0, интервал и жизнь не растут с сектором; `onboarding.firstBodySpeciesId` есть в `species.json` и лежит в секторе 1; `balanceTargets.firstTenMinutes.minSector` ≤ `release.sectors` и `minCards` ≤ числа видов этих секторов; `ads.interstitialPlacements` ⊆ {`jump`, `atlasClose`, `themesClose`}, `ads.requireFirstJump` ⊆ `ads.interstitialPlacements`; файл слота `audio.legendArp.slot` есть в `assets/audio/sfx/` (OGG и MP3); `onboarding.hints` и `input.guardMs` — положительные целые.
- `config.json`, `themes.json`, `music.json`, `locales/*.json`, `assets/species.json` лежат в репо и **вшиваются в бандл** импортом JSON (решено 09.11 по вопросу 2 отчёта Ф2): крутятся правкой файла и пересборкой, без правок кода; отдельными файлами в архив не идут.
- Правило изменений: баланс правится в данных, механика — сначала в `docs/spec.md`, потом в коде.

## Команды (ведёт Claude Code с Ф2)
| Команда | Что делает |
|---|---|
| `npm run dev` | Vite dev-сервер; dev-панель (ускоритель ×10 для пыли и спавна, сброс сейва) только при `import.meta.env.DEV` или `?dev=1` |
| `npm run build` | продакшн-сборка, `base: './'` (допущение: Playgama принимает архив с относительными путями, уточняет Ф9) |
| `npm run check` | `tsc --noEmit` + `eslint` + `vitest run` (включая проверку данных) |
| `npm run pack` | Ф2 (каркас), полностью Ф10: `build`, `check-urls` по `dist/` (внешних адресов нет; исключение только `playgama-bridge.js` по точному имени и побайтному совпадению с `node_modules/@playgama/bridge`), проверка архива (ZIP с `index.html` в корне, имена `[A-Za-z0-9._-]`, файлов ≤ 8000, нет системных файлов, конфиг на месте), печатает размер; имя `cosmo-coast-<версия>-<короткий хэш>.zip` |
| `npm run sim` | Ф3: headless-симулятор на `GameCore` с seeded `Rng`, печатает темп по секторам и темам (проверка оценки из spec) |

## Соответствие фазам
| Фаза | Что входит из этой архитектуры |
|---|---|
| Ф2 | каркас Vite + Phaser + TS strict, ESLint с границами слоёв, `npm run check`, `main.ts`, `BootScene` |
| Ф3 | весь `core/` и `data/`, порты `Rng` и `Clock`, тесты, `sim`, схема сейва, темп секторов (чистая функция множителей по максимальному сектору, `config.sectorTempo`), флаги подсказок |
| Ф4 | `GameScene` и `HudScene` на плейсхолдерах, ввод, полёт, лопание, пыль |
| Ф5 | `AtlasScene`, `ThemesScene`, силуэты, вкладки, скролл |
| Ф6 | `JumpOverlayScene`, гиперпрыжок, сектора, сверхновая, ×2, `AdsPort` с заглушкой |
| Ф7 | `TextureFactory` с настоящими SVG, прогрев, замер памяти |
| Ф8 | `AudioPort`, `audio-map`, подключение CC0-файлов |
| Ф9 | адаптеры Playgama: storage, реклама (самобудящий `Ads`, окно поздней награды, журнал), `AdFlow`, `AnalyticsPort` |

## Открыто
- Детали API Bridge (события, safe area) — по `get_bridge_sdk_docs` и `docs/playgama.md` в Ф9; пакет и формат архива решены (см. «Порты»). Как Bridge сообщает YouTube о первом кадре, не описано (у прошлой игры метод оставлен пустым).
- Список команд и событий `GameCore` зафиксирован по Ф3 (выше); новые добавляет фаза, которой они нужны, с вопросом в отчёте.
