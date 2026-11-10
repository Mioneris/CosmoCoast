# Cosmo Coast — сторонние компоненты

Звуки и музыка — `assets/audio/LICENSES.md`.

| Компонент | Версия | Лицензия | Как используется |
|---|---|---|---|
| [Playgama Bridge](https://github.com/Playgama/bridge) (`@playgama/bridge`) | 2.4.1 | LGPL-3.0-or-later | Файл `playgama-bridge.js` кладётся в сборку без правок (побайтно совпадает с `node_modules/@playgama/bridge/dist/playgama-bridge.js`, проверяет `tools/check-urls.mjs`) и подключается отдельным скриптом, с кодом игры не сливается. Исходники и текст лицензии — в репозитории проекта и в пакете npm. |
