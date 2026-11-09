// ESLint: правила TypeScript + границы слоёв (docs/architecture.md, «Слои и правило зависимостей»)
// + запрет Web Storage и cookies (Playgama 3.2.1) + строки интерфейса только через t().
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const layer = (name, message) => ({ regex: `(^|/)${name}(/|$)`, message });

const PHASER = { regex: '^phaser(/|$)', message: 'core и data не зависят от Phaser.' };
const GAME = layer('game', 'Зависимости только вниз: game → core/services/data, не наоборот.');
const SERVICES = layer('services', 'core не знает об адаптерах: нужное описывается портом в core/ports.ts.');
const CORE = layer('core', 'data — нижний слой, только типы и JSON.');
const I18N = layer('i18n', 'core не форматирует строки: тексты — забота game через t().');

// Web Storage, IndexedDB и cookies в коде игры запрещены: сейв только через Bridge storage.
const STORAGE_MESSAGE = 'Запрещено (Playgama 3.2.1): сейв только через StoragePort (Bridge storage).';
const STORAGE_GLOBALS = ['localStorage', 'sessionStorage', 'indexedDB'];
const STORAGE_OWNERS = ['window', 'globalThis', 'self'];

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
      'no-restricted-globals': [
        'error',
        ...STORAGE_GLOBALS.map((name) => ({ name, message: STORAGE_MESSAGE })),
      ],
      'no-restricted-properties': [
        'error',
        ...STORAGE_OWNERS.flatMap((object) =>
          STORAGE_GLOBALS.map((property) => ({ object, property, message: STORAGE_MESSAGE })),
        ),
        { object: 'document', property: 'cookie', message: STORAGE_MESSAGE },
      ],
      'no-restricted-syntax': ['error', ...UI_TEXT_SELECTORS.map((selector) => ({ selector, message: UI_TEXT_MESSAGE }))],
    },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [PHASER, GAME, SERVICES, I18N] }],
      'no-restricted-globals': [
        'error',
        ...STORAGE_GLOBALS.map((name) => ({ name, message: STORAGE_MESSAGE })),
        ...['window', 'document', 'navigator', 'performance'].map((name) => ({
          name,
          message: 'core — чистый TS без DOM (docs/architecture.md).',
        })),
      ],
      'no-restricted-properties': [
        'error',
        ...STORAGE_OWNERS.flatMap((object) =>
          STORAGE_GLOBALS.map((property) => ({ object, property, message: STORAGE_MESSAGE })),
        ),
        ...CORE_IMPURE_PROPERTIES,
      ],
    },
  },
  {
    files: ['src/data/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [PHASER, GAME, SERVICES, CORE, I18N] }],
    },
  },
  {
    files: ['src/services/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [GAME] }],
    },
  },
  {
    files: ['tests/**/*.ts', 'tools/**/*.mjs', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
);
