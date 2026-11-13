# Генератор SVG-ассетов Cosmo Coast

Скрипты, которыми нарисованы `assets/bodies|fx|bg|icons|emblems`, `assets/species.json` и `assets/preview.html`.

**Источник истины — SVG в `assets/`.** Правки рисунков можно вносить прямо в них; генератор нужен, чтобы быстро пересобрать набор целиком (например, при смене палитры). Скрипты не входят в сборку игры.

**С Ф22 генератор знает только первые 50 видов.** 23 вида роста ×1,3 (сектора 2–5) нарисованы вручную («Стиль», `docs/requests/to-style-9.md`, `to-style-10.md`) и внесены штабом прямо в `assets/bodies/`, `assets/bodies/heads|tails/` и `assets/species.json` (73 вида). Прогон `generate.py` или `make_species.py` поверх `assets/` перепишет `species.json` на 50 видов: собирайте только в `COSMO_ASSETS_OUT` и переносите нужное руками.

## Запуск

Нужны: `python3`, `Pillow`, `numpy`, `rsvg-convert` (librsvg). Без `rsvg-convert` генерация работает, но проверка «рисунок не вылезает за бокс» пропускается.

```
python3 tools/assets-gen/generate.py                       # перезаписать assets/
COSMO_ASSETS_OUT=/tmp/check python3 tools/assets-gen/generate.py   # собрать в другую папку для сверки
diff -r /tmp/check assets                                  # убедиться, что ничего не разошлось
```

`generate.py` по порядку: 50 тел (`b1.py … b5.py`, валидация лимитов) → FX, фоны, иконки, эмблемы (`assets_misc.py`) → `species.json` (`make_species.py`) → `preview.html` (`make_preview.py`).

## Где что менять

- `meta.py` — таблица тел: id, имя, вид, редкость, базовый цвет, второй цвет, сдвиг оттенка, `hx/hy`, размеры.
- `make_species.py` — сектора, ограничения размеров, радиусы зоны попадания `HIT` (`hit_r`), фиксированные палитры `star-gem`.
- `build.py` — палитры (`light` = base +12% L, `dark` = base −18% L, `glow` = base +12% L), проверки, рендер.
- `lib.py` — примитивы (серп тени, блик, полутени, волны).

## Сверка с репозиторием

Регенерация воспроизводит все 94 SVG из `assets/` побайтно; отличия возможны только в `species.json` и `preview.html`, если их правили вручную. После ручной правки SVG прогон `generate.py` затрёт её, поэтому либо вносите правку и в скрипт, либо не запускайте генератор поверх `assets/` (собирайте в `COSMO_ASSETS_OUT`).

## Обложки Playgama

`make_covers.py` (в `generate.py` не входит) собирает `assets/store/cover-square.png` (800×800), `cover-portrait.png` (1080×1920) и `cover-landscape.png` (1920×1080) из SVG игры. Фон — тема «Тихая ночь» (`themes.json`) и туманность сектора 2 (`config.json`), название Nunito 800 переведено в контуры. Нужны `fontTools` и `brotli` (`pip install fonttools brotli`), `rsvg-convert` и `npm ci` (шрифт из `@fontsource/nunito`; другой путь — `COSMO_FONT`). Пишет только в `assets/store` (или `$COSMO_ASSETS_OUT/store`).
