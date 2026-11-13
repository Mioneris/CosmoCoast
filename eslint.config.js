// ESLint: правила TypeScript + границы слоёв (docs/architecture.md, «Слои и правило зависимостей»)
// + запрет Web Storage и cookies (Playgama 3.2.1) + строки интерфейса только через t()
// + Playgama Bridge только в src/services/playgama/ (Ф9).
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const layer = (name, message) => ({ regex: `(^|/)${name}(/|$)`, message });

const PHASER = { regex: '^phaser(/|$)', message: 'core и data не зависят от Phaser.' };
const GAME = layer('game', 'Зависимости только вниз: game → core/services/data, не наоборот.');
const SERVICES = layer('services', 'core не знает об адаптерах: нужное описывается портом в core/ports.ts.');
const CORE = layer('core', 'data — нижний слой, только типы и JSON.');
const I18N = layer('i18n', 'core не форматирует строки: тексты — забота game через t().');

// Playgama Bridge (пакет и глобальный объект скрипта) — только в адаптерах src/services/playgama/.
const BRIDGE_MESSAGE = 'Playgama Bridge вызывается только из src/services/playgama/ (docs/architecture.md, «Порты»).';
const BRIDGE = { regex: '^@playgama/bridge(/|$)', message: BRIDGE_MESSAGE };
const BRIDGE_GLOBALS = ['bridge', 'playgamaBridge'];

// Web Storage, IndexedDB и cookies в коде игры запрещены: сейв только через Bridge storage.
const STORAGE_MESSAGE = 'Запрещено (Playgama 3.2.1): сейв только через StoragePort (Bridge storage).';
const STORAGE_GLOBALS = ['localStorage', 'sessionStorage', 'indexedDB'];
const STORAGE_OWNERS = ['window', 'globalThis', 'self'];
const RESTRICTED_STORAGE_GLOBALS = STORAGE_GLOBALS.map((name) => ({ name, message: STORAGE_MESSAGE }));
const RESTRICTED_STORAGE_PROPERTIES = [
  ...STORAGE_OWNERS.flatMap((object) => STORAGE_GLOBALS.map((property) => ({ object, property, message: STORAGE_MESSAGE }))),
  { object: 'document', property: 'cookie', message: STORAGE_MESSAGE },
];
const RESTRICTED_BRIDGE_GLOBALS = BRIDGE_GLOBALS.map((name) => ({ name, message: BRIDGE_MESSAGE }));
const RESTRICTED_BRIDGE_PROPERTIES = STORAGE_OWNERS.flatMap((object) =>
  BRIDGE_GLOBALS.map((property) => ({ object, property, message: BRIDGE_MESSAGE })),
);

// Строки интерфейса только из locales через t(): строковый или шаблонный литерал как текст запрещён.
const UI_TEXT_MESSAGE = 'Строки интерфейса только через t(key) из src/i18n (docs/spec.md, «Язык»).';
const TEXT_LITERAL = (arg) => [
  `[${arg}.type='Literal'][${arg}.value=/./]`,
  `[${arg}.type='TemplateLiteral']`,
];
const UI_TEXT_SELECTORS = [
  ...TEXT_LITERAL('arguments.0').map((a) => `CallExpression[callee.property.name='setText']${a}`),
  ...TEXT_LITERAL('arguments.2').map(
    (a) => `CallExpression[callee.property.name='text'][callee.object.property.name='add']${a}`,
  ),
  ...TEXT_LITERAL('arguments.3').map((a) => `NewExpression[callee.property.name='Text']${a}`),
];

// Ядро чистое: без DOM, без времени и случайности мимо портов Rng и Clock.
const CORE_IMPURE_PROPERTIES = [
  { object: 'Math', property: 'random', message: 'Случайность только через порт Rng (core/ports.ts).' },
  { object: 'Date', property: 'now', message: 'Время только через порт Clock (core/ports.ts).' },
  { object: 'performance', property: 'now', message: 'Время только через порт Clock (core/ports.ts).' },
];

export default tseslint.config(
  { ignores: ['dist/', 'out/', 'node_modules/', 'prototype/', 'tools/assets-gen/', 'tests/fixtures/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    rules: {
      'no-restricted-globals': ['error', ...RESTRICTED_STORAGE_GLOBALS],
      'no-restricted-properties': ['error', ...RESTRICTED_STORAGE_PROPERTIES],
      'no-restricted-syntax': ['error', ...UI_TEXT_SELECTORS.map((selector) => ({ selector, message: UI_TEXT_MESSAGE }))],
    },
  },
  {
    // код игры: Bridge (пакет и глобальный объект скрипта) закрыт везде, кроме src/services/playgama/ ниже
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [BRIDGE] }],
      'no-restricted-globals': ['error', ...RESTRICTED_STORAGE_GLOBALS, ...RESTRICTED_BRIDGE_GLOBALS],
      'no-restricted-properties': ['error', ...RESTRICTED_STORAGE_PROPERTIES, ...RESTRICTED_BRIDGE_PROPERTIES],
    },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [PHASER, GAME, SERVICES, I18N, BRIDGE] }],
      'no-restricted-globals': [
        'error',
        ...RESTRICTED_STORAGE_GLOBALS,
        ...RESTRICTED_BRIDGE_GLOBALS,
        ...['window', 'document', 'navigator', 'performance'].map((name) => ({
          name,
          message: 'core — чистый TS без DOM (docs/architecture.md).',
        })),
      ],
      'no-restricted-properties': [
        'error',
        ...RESTRICTED_STORAGE_PROPERTIES.filter((rule) => rule.object !== 'document'),
        ...RESTRICTED_BRIDGE_PROPERTIES,
        ...CORE_IMPURE_PROPERTIES,
      ],
    },
  },
  {
    files: ['src/data/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [PHASER, GAME, SERVICES, CORE, I18N, BRIDGE] }],
    },
  },
  {
    files: ['src/services/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [GAME, BRIDGE] }],
    },
  },
  {
    // единственное место, где разрешён Bridge; запрет Web Storage и cookies остаётся и здесь
    files: ['src/services/playgama/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [GAME] }],
      'no-restricted-globals': ['error', ...RESTRICTED_STORAGE_GLOBALS],
      'no-restricted-properties': ['error', ...RESTRICTED_STORAGE_PROPERTIES],
    },
  },
  {
    // Ф23: панель аудио-лаборатории — dev-страница, не игра: свои настройки она держит в localStorage своей страницы
    files: ['tools/audio-lab/**/*.ts'],
    rules: { 'no-restricted-globals': 'off', 'no-restricted-properties': 'off' },
  },
  {
    files: ['tests/**/*.ts', 'tools/**/*.mjs', 'tools/vite/**/*.ts', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
);
