// Страница: viewport-meta, фон CSS = верхний цвет темы по умолчанию, запреты выделения и меню (Playgama 1.4.5, 1.6).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultTheme } from '../src/data';

const ROOT = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
const css = readFileSync(resolve(ROOT, 'src/styles.css'), 'utf8');

describe('index.html', () => {
  it('viewport без масштабирования и с viewport-fit=cover', () => {
    const content = /<meta\s+name="viewport"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
    const parts = content.split(',').map((p) => p.trim());
    expect(parts).toEqual(
      expect.arrayContaining([
        'width=device-width',
        'initial-scale=1',
        'maximum-scale=1',
        'user-scalable=no',
        'viewport-fit=cover',
      ]),
    );
  });

  it('название — Cosmo Coast, theme-color = фон темы по умолчанию', () => {
    expect(html).toContain('<title>Cosmo Coast</title>');
    expect(html.toLowerCase()).toContain(`<meta name="theme-color" content="${defaultTheme().top.toLowerCase()}" />`);
  });

  it('внешних адресов нет', () => {
    expect(html).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/https?:\/\//);
  });
});

describe('src/styles.css', () => {
  it('фон страницы — верхний цвет темы по умолчанию', () => {
    expect(css.toLowerCase()).toContain(`background: ${defaultTheme().top.toLowerCase()};`);
  });

  it('нет прокрутки, выделения, лупы и подсветки тапа', () => {
    for (const rule of [
      'overflow: hidden',
      'touch-action: none',
      'user-select: none',
      '-webkit-user-select: none',
      '-webkit-touch-callout: none',
      '-webkit-tap-highlight-color: transparent',
    ]) {
      expect(css, rule).toContain(rule);
    }
  });

  it('Nunito 800 только из локальных woff2, подмножества latin и cyrillic', () => {
    const faces = css.match(/@font-face\s*{[^}]*}/g) ?? [];
    expect(faces).toHaveLength(2);
    for (const face of faces) {
      expect(face).toContain("font-family: 'Nunito'");
      expect(face).toContain('font-weight: 800');
      expect(face).toContain('unicode-range');
      expect(face).toMatch(/url\('\.\.\/node_modules\/@fontsource\/nunito\/files\/nunito-(latin|cyrillic)-800-normal\.woff2'\)/);
    }
  });
});
